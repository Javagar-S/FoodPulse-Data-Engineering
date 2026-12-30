"""PostgreSQL-only, atomic cancellation of verified historical sale imports."""
from datetime import datetime, timezone
from flask import Blueprint, current_app, jsonify, request
from itsdangerous import BadData, URLSafeTimedSerializer
from sqlalchemy import text
from app.extensions import db
from app.models import ImportBatch
from app.models.user import User
from app.services.auth_service import role_required, get_current_user
from app.services.activity_service import record_activity

reverts = Blueprint('import_reverts', __name__, url_prefix='/imports')
DDL = """
CREATE TABLE IF NOT EXISTS fp_import_links (
    order_id integer PRIMARY KEY REFERENCES orders(id) ON DELETE RESTRICT,
    batch_id integer NOT NULL REFERENCES import_batches(id) ON DELETE RESTRICT,
    original jsonb NOT NULL,
    lines jsonb NOT NULL,
    reverted_at timestamptz,
    reverted_by integer REFERENCES users(id),
    reason varchar(250)
)
"""


@reverts.record_once
def cli(state):
    @state.app.cli.command('init-import-revert')
    def initialize():
        if db.engine.dialect.name != 'postgresql':
            raise RuntimeError('Select the operational PostgreSQL database.')
        with db.engine.begin() as conn:
            conn.execute(text(DDL))
            conn.execute(text('CREATE INDEX IF NOT EXISTS fp_import_links_batch ON fp_import_links(batch_id)'))
            conn.execute(text('SELECT order_id,batch_id,original,lines,reverted_by,reverted_at,reason FROM fp_import_links LIMIT 0'))
            conn.execute(text('SELECT id, order_id FROM order_items LIMIT 0'))
        print('Import tracking ready.')


# Snapshot order and child records together. Use UTC to compare timestamptz consistently.
LINES = """(SELECT jsonb_agg(to_jsonb(i) ORDER BY i.id)
            FROM order_items i WHERE i.order_id=o.id)"""


def track_import(batch, ids):
    if len(set(ids)) != batch.imported_orders or len(ids) != batch.imported_orders:
        raise ValueError('Order count mismatch. Import cancelled.')
    if not ids:
        return
    db.session.execute(text("SET LOCAL TIME ZONE 'UTC'"))
    saved = db.session.execute(text(f"""
        INSERT INTO fp_import_links(order_id,batch_id,original,lines)
        SELECT o.id,:batch,to_jsonb(o),{LINES} FROM orders o
        WHERE o.id=ANY(:ids) AND o.restaurant_id=:tenant AND o.status='COMPLETED'
        RETURNING order_id
    """), dict(batch=batch.id,ids=ids,tenant=batch.restaurant_id)).scalars().all()
    if set(saved)!=set(ids):
        raise ValueError('Import tracking failed. No orders saved.')


def signer():
    key=current_app.config.get('JWT_SECRET_KEY') or current_app.secret_key
    return URLSafeTimedSerializer(key, salt='foodpulse-import-reversal-v1')


def reject(message, status=409):
    db.session.rollback()
    return jsonify(error=message), status


@reverts.route('/<int:batch_id>/revert',methods=['GET','POST'])
@role_required('OWNER')
def revert(batch_id):
    user=get_current_user()
    if not user or not user.is_active or user.role!='OWNER' or not user.restaurant_id:
        return reject('Owner access required.',403)
    write=request.method=='POST'
    try:
        if write:
            user=db.session.scalar(db.select(User).filter_by(id=user.id,role='OWNER',is_active=True)
                                   .execution_options(populate_existing=True).with_for_update())
            if not user:
                return reject('Owner access required.',403)
        query=db.select(ImportBatch).filter_by(id=batch_id,restaurant_id=user.restaurant_id)
        batch=db.session.scalar(query.with_for_update() if write else query)
        if not batch:
            return reject('Import not found.',404)
        if batch.status=='REVERTED':
            return reject('This batch was already reverted.')
        if batch.status not in ('COMPLETED','PARTIAL_SUCCESS') or batch.imported_orders<1:
            return reject('This batch has no eligible completed import.')
        args={'batch':batch_id,'tenant':user.restaurant_id}
        db.session.execute(text("SET LOCAL TIME ZONE 'UTC'"))
        if write:
            body=request.get_json(silent=True)
            if not isinstance(body,dict) or body.get('confirmation')!=f'REVERT {batch_id}':
                return reject('Type the displayed confirmation exactly.',400)
            reason=body.get('reason')
            if not isinstance(reason,str) or not 5<=len(reason.strip())<=250:
                return reject('Enter a reason of 5 to 250 characters.',400)
            token=body.get('preview')
            if not isinstance(token,str) or len(token)>2048:
                return reject('Preview this batch first.',400)
            try:
                expected=signer().loads(token,max_age=300)
            except BadData:
                return reject('Preview expired or invalid. Open a fresh preview.')
            # The parent lock also prevents new FK references while validating.
            for statement in (
                'SELECT order_id FROM fp_import_links WHERE batch_id=:batch ORDER BY order_id FOR UPDATE',
                'SELECT o.id FROM orders o JOIN fp_import_links l ON o.id=l.order_id WHERE l.batch_id=:batch ORDER BY o.id FOR UPDATE OF o',
                'SELECT i.id FROM order_items i JOIN fp_import_links l ON i.order_id=l.order_id WHERE l.batch_id=:batch ORDER BY i.id FOR UPDATE OF i'
            ):
                db.session.execute(text(statement),args).all()
        rows=db.session.execute(text(f"""
            SELECT o.id,o.external_order_id,o.gross_amount,
              (l.original=to_jsonb(o) AND l.lines={LINES} AND l.reverted_at IS NULL
               AND o.status='COMPLETED') AS unchanged
            FROM fp_import_links l JOIN orders o ON o.id=l.order_id
            WHERE l.batch_id=:batch AND o.restaurant_id=:tenant ORDER BY o.id
        """),args).all()
        if not rows:
            return reject('No verified order links. Older imports cannot be reverted automatically.')
        if len(rows)!=batch.imported_orders:
            return reject('The linked order count has changed. Nothing was cancelled.')
        if not all(row.unchanged for row in rows):
            return reject('An order or item was changed, cancelled or refunded. The entire batch is blocked.')
        total=str(sum(r.gross_amount for r in rows))
        signature=[user.id,user.restaurant_id,batch.id,batch.filename,batch.source,batch.status,len(rows),total]
        if not write:
            response=jsonify(batch_id=batch.id,filename=batch.filename,source=batch.source,
                orders=len(rows),gross=total,duplicates=batch.duplicate_orders,rejected=batch.rejected_orders,
                sample=[r.external_order_id for r in rows[:8]],preview=signer().dumps(signature))
            response.headers['Cache-Control']='no-store'
            return response
        if signature!=expected:
            return reject('The preview no longer matches. Refresh and review again.')
        reason=reason.strip()
        changed=db.session.execute(text("""
            UPDATE orders o SET status='CANCELLED' FROM fp_import_links l
            WHERE l.order_id=o.id AND l.batch_id=:batch AND o.restaurant_id=:tenant
              AND o.status='COMPLETED' RETURNING o.id
        """),args).scalars().all()
        if set(changed)!={r.id for r in rows}:
            return reject('Order count changed. No changes saved.')
        updated=db.session.execute(text("""
            UPDATE fp_import_links SET reverted_at=CURRENT_TIMESTAMP,reverted_by=:actor,reason=:reason
            WHERE batch_id=:batch AND reverted_at IS NULL
        """),dict(args,actor=user.id,reason=reason))
        if updated.rowcount!=len(rows):
            return reject('Unable to verify all links. No changes saved.')
        record_activity(user=user, action='REVERT_IMPORT',entity_type='IMPORT_BATCH',entity_id=batch_id,
                        reason=reason,old_values={'status':batch.status,'orders':len(rows),'gross':total},
                        new_values={'status':'REVERTED','cancelled':len(rows),'inventory_treatment':'NO_STOCK_CHANGE'})
        batch.status='REVERTED'
        db.session.commit()
        return jsonify(batch_id=batch_id,status='REVERTED',cancelled=len(rows))
    except Exception:
        db.session.rollback()
        raise
