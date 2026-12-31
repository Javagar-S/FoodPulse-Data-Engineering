from datetime import datetime, timedelta, time, timezone
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import selectinload, joinedload
from flask import Blueprint, jsonify, request
from app.extensions import db
from app.models import SalesChannel, Order, OrderItem
from app.services.auth_service import role_required, get_current_user
from app.services.order_service import create_order, serialize_order, OrderError
from app.services.sales_management_service import update_order_details, change_order_status

sales_bp = Blueprint('sales', __name__, url_prefix='/sales')
RESTAURANT_TZ = timezone(timedelta(hours=5, minutes=30))


def failure(message, status=400):
    return jsonify({'status': 'error', 'message': message}), status


def filtered_orders(restaurant_id):
    """Shared filters for transactions and full-dataset analytics."""
    status = request.args.get('status', 'COMPLETED').strip().upper()
    if status not in {'ALL', 'PENDING', 'COMPLETED', 'CANCELLED', 'REFUNDED'}:
        raise ValueError('Invalid order status filter')
    statement = db.select(Order).where(Order.restaurant_id == restaurant_id)
    if status != 'ALL':
        statement = statement.where(Order.status == status)
    channel = request.args.get('channel', '').strip().upper()
    if channel:
        statement = statement.join(Order.channel).where(SalesChannel.code == channel)
    try:
        start_date = request.args.get('start_date')
        end_date = request.args.get('end_date')
        start = datetime.combine(datetime.strptime(start_date, '%Y-%m-%d').date(), time.min, tzinfo=RESTAURANT_TZ) if start_date else None
        end = datetime.combine(datetime.strptime(end_date, '%Y-%m-%d').date() + timedelta(days=1), time.min, tzinfo=RESTAURANT_TZ) if end_date else None
        if start and end and start >= end:
            raise ValueError()
    except (ValueError, OverflowError):
        raise ValueError('Invalid date range. Use YYYY-MM-DD') from None
    if start:
        statement = statement.where(Order.order_date >= start)
    if end:
        statement = statement.where(Order.order_date < end)
    return statement


@sales_bp.get('/channels')
@role_required('OWNER', 'MANAGER')
def get_sales_channels():
    channels = db.session.execute(db.select(SalesChannel).order_by(SalesChannel.name)).scalars().all()
    return jsonify({'status': 'success', 'count': len(channels), 'data': [
        {'id': c.id, 'name': c.name, 'code': c.code, 'commission_rate': float(c.commission_rate), 'is_active': c.is_active}
        for c in channels]})


@sales_bp.post('/orders')
@role_required('OWNER', 'MANAGER')
def record_order():
    user = get_current_user()
    try:
        result = create_order(restaurant_id=user.restaurant_id, data=request.get_json(silent=True))
        return jsonify({'status': 'success', 'message': 'Order recorded successfully', 'data': result}), 201
    except OrderError as error:
        return failure(str(error))


@sales_bp.get('/orders')
@role_required('OWNER', 'MANAGER')
def get_orders():
    user = get_current_user()
    page = max(1, request.args.get('page', default=1, type=int))
    limit = max(1, min(request.args.get('limit', default=20, type=int), 100))
    try:
        statement = filtered_orders(user.restaurant_id)
    except ValueError as error:
        return failure(str(error))
    total = db.session.scalar(db.select(func.count()).select_from(statement.subquery()))
    orders = db.session.execute(statement.options(selectinload(Order.items), joinedload(Order.channel))
        .order_by(Order.order_date.desc(), Order.id.desc()).offset((page - 1) * limit).limit(limit)).scalars().all()
    return jsonify({'status': 'success', 'pagination': {'page': page, 'limit': limit, 'total_orders': total,
        'total_pages': (total + limit - 1) // limit}, 'data': [serialize_order(order) for order in orders]})


@sales_bp.get('/summary')
@role_required('OWNER', 'MANAGER')
def get_sales_summary():
    user = get_current_user()
    try:
        statement = filtered_orders(user.restaurant_id)
    except ValueError as error:
        return failure(str(error))
    matched = statement.subquery('matched_orders')
    total = db.session.scalar(db.select(func.count()).select_from(matched))
    # Aggregate line costs once per order, before combining with order-level costs.
    completed = statement.where(Order.status == 'COMPLETED').subquery('completed_orders')
    item_cost = (db.select(OrderItem.order_id.label('order_id'),
        func.sum(OrderItem.quantity * OrderItem.unit_food_cost).label('food_cost'))
        .join(completed, completed.c.id == OrderItem.order_id)
        .group_by(OrderItem.order_id).subquery('item_cost'))
    net = func.coalesce(completed.c.gross_amount, 0) - func.coalesce(completed.c.discount_amount, 0)
    food = func.coalesce(item_cost.c.food_cost, 0)
    profit = net - food - func.coalesce(completed.c.commission_amount, 0) - func.coalesce(completed.c.packaging_cost, 0)
    facts = (db.select(completed.c.id, completed.c.channel_id, completed.c.order_date,
        net.label('sales'), food.label('food_cost'), profit.label('profit'))
        .select_from(completed.outerjoin(item_cost, item_cost.c.order_id == completed.c.id)).subquery('sales_facts'))
    def sums():
        return (func.count(facts.c.id).label('orders'), func.coalesce(func.sum(facts.c.sales), 0).label('sales'),
            func.coalesce(func.sum(facts.c.food_cost), 0).label('food_cost'), func.coalesce(func.sum(facts.c.profit), 0).label('profit'))
    totals = db.session.execute(db.select(*sums()).select_from(facts)).mappings().one()
    channel_rows = db.session.execute(db.select(SalesChannel.code, SalesChannel.name.label('channel'), *sums())
        .select_from(facts.join(SalesChannel, SalesChannel.id == facts.c.channel_id))
        .group_by(SalesChannel.code, SalesChannel.name).order_by(func.sum(facts.c.sales).desc())).mappings().all()
    # PostgreSQL timestamptz is assumed, as in the supplied date filters.
    day = func.date(func.timezone('Asia/Kolkata', facts.c.order_date))
    trend_rows = db.session.execute(db.select(day.label('day'), *sums()).select_from(facts)
        .group_by(day).order_by(day)).mappings().all()
    def metrics(row):
        return {'orders': int(row['orders']), 'sales': str(row['sales']), 'food_cost': str(row['food_cost']), 'profit': str(row['profit'])}
    data = metrics(totals)
    data.update({'matching_orders': total,
        'average_order_value': str(totals['sales'] / totals['orders']) if totals['orders'] else None,
        'contribution_margin': str(totals['profit'] * 100 / totals['sales']) if totals['sales'] > 0 else None,
        'channels': [{'code': row['code'], 'channel': row['channel'], **metrics(row)} for row in channel_rows],
        'trends': [{'day': row['day'].isoformat(), **metrics(row)} for row in trend_rows]})
    return jsonify({'status': 'success', 'data': data})


@sales_bp.get('/orders/<int:order_id>')
@role_required('OWNER', 'MANAGER')
def get_order(order_id):
    user = get_current_user()
    order = db.session.execute(db.select(Order).where(Order.id == order_id, Order.restaurant_id == user.restaurant_id)
        .options(joinedload(Order.channel), selectinload(Order.items).joinedload(OrderItem.menu_item))).scalar_one_or_none()
    if order is None:
        return failure('Order not found', 404)
    return jsonify({'status': 'success', 'data': serialize_order(order, include_items=True)})


@sales_bp.patch('/orders/<int:order_id>')
@role_required('OWNER', 'MANAGER')
def modify_order(order_id):
    user = get_current_user()
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return failure('Valid JSON object required')
    try:
        result = update_order_details(user=user, order_id=order_id, payload=payload)
        return jsonify({'status': 'success', 'message': 'Order updated successfully', 'data': result}), 200
    except LookupError as error:
        return failure(str(error), 404)
    except ValueError as error:
        return failure(str(error))
    except IntegrityError:
        db.session.rollback()
        return failure('Update conflicts with an existing record or database constraint', 409)


@sales_bp.patch('/orders/<int:order_id>/status')
@role_required('OWNER', 'MANAGER')
def modify_order_status(order_id):
    user = get_current_user()
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return failure('Valid JSON object required')
    try:
        result = change_order_status(user=user, order_id=order_id, payload=payload)
        return jsonify({'status': 'success', 'message': 'Order status updated successfully', 'data': result}), 200
    except LookupError as error:
        return failure(str(error), 404)
    except ValueError as error:
        return failure(str(error))
    except IntegrityError:
        db.session.rollback()
        return failure('Order status conflicts with a database constraint', 409)
