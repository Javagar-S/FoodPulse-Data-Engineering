from decimal import (
    Decimal,
    InvalidOperation,
    ROUND_HALF_UP
)

from sqlalchemy import select

from app.extensions import db
from app.models import Order, SalesChannel

from app.services.activity_service import (
    record_activity
)


VALID_ORDER_TYPES = {
    "DINE_IN",
    "TAKEAWAY",
    "DELIVERY"
}

EDITABLE_STATUSES = {
    "PENDING",
    "COMPLETED"
}

CLOSED_STATUSES = {
    "CANCELLED",
    "REFUNDED"
}


def parse_money(value):

    try:

        amount = Decimal(str(value))

        if not amount.is_finite():
            raise ValueError("Invalid financial amount")

        if amount < 0:
            raise ValueError(
                "Amount cannot be negative"
            )

        amount = amount.quantize(
            Decimal("0.01"),
            rounding=ROUND_HALF_UP
        )

    except (
        InvalidOperation,
        TypeError,
        ValueError
    ):

        raise ValueError(
            "Invalid financial amount"
        )

    if amount > Decimal("9999999999.99"):

        raise ValueError(
            "Amount exceeds supported limit"
        )

    return amount


def validate_payload(payload):

    if not isinstance(payload, dict):

        raise ValueError(
            "Valid JSON object required"
        )


def validate_reason(payload):

    reason = payload.get("reason")

    if not isinstance(reason, str):

        raise ValueError(
            "Modification reason is required"
        )

    reason = reason.strip()

    if not reason or len(reason) > 500:

        raise ValueError(
            "Provide a valid reason of 1 to 500 characters"
        )

    return reason


def get_order_for_update(user, order_id):

    statement = (

        select(Order)

        .where(
            Order.id == order_id,
            Order.restaurant_id == user.restaurant_id
        )

        .with_for_update()

        .execution_options(
            populate_existing=True
        )

    )

    order = db.session.execute(
        statement
    ).scalar_one_or_none()

    if order is None:

        raise LookupError(
            "Order not found"
        )

    return order


def order_snapshot(order):

    return {

        "id": order.id,

        "channel_id": order.channel_id,

        "order_type": order.order_type,

        "status": order.status,

        "gross_amount": str(
            order.gross_amount
        ),

        "discount_amount": str(
            order.discount_amount
        ),

        "commission_amount": str(
            order.commission_amount
        ),

        "packaging_cost": str(
            order.packaging_cost
        ),

        "tax_amount": str(
            order.tax_amount
        )

    }


def update_order_details(
    user,
    order_id,
    payload
):

    try:

        validate_payload(payload)

        reason = validate_reason(payload)

        allowed_fields = {
            "reason",
            "channel_id",
            "order_type",
            "discount_amount",
            "commission_amount",
            "packaging_cost",
            "tax_amount"
        }

        if set(payload) - allowed_fields:

            raise ValueError(
                "Unsupported order modification"
            )

        order = get_order_for_update(
            user,
            order_id
        )

        if order.status not in EDITABLE_STATUSES:

            raise ValueError(
                "Closed orders cannot be edited"
            )

        old_values = order_snapshot(order)

        # Sales channel correction

        if "channel_id" in payload:

            channel_id = payload["channel_id"]

            if (
                type(channel_id) is not int
                or channel_id <= 0
            ):

                raise ValueError(
                    "Invalid sales channel ID"
                )

            channel = db.session.get(
                SalesChannel,
                channel_id
            )

            if (
                channel is None
                or not channel.is_active
            ):

                raise ValueError(
                    "Sales channel is unavailable"
                )

            if (
                channel_id != order.channel_id

                and "commission_amount"
                not in payload
            ):

                raise ValueError(
                    "Confirm the actual commission "
                    "when changing the sales channel"
                )

            order.channel_id = channel_id

        # Order type correction

        if "order_type" in payload:

            order_type = payload["order_type"]

            if (
                not isinstance(order_type, str)
                or order_type not in VALID_ORDER_TYPES
            ):

                raise ValueError(
                    "Invalid order type"
                )

            order.order_type = order_type

        # Financial corrections

        financial_fields = [

            "discount_amount",

            "commission_amount",

            "packaging_cost",

            "tax_amount"

        ]

        for field in financial_fields:

            if field in payload:

                setattr(

                    order,

                    field,

                    parse_money(
                        payload[field]
                    )

                )

        # Prevent invalid discounts

        if order.discount_amount > order.gross_amount:

            raise ValueError(
                "Discount cannot exceed gross sales"
            )

        new_values = order_snapshot(order)

        # Audit only actual modifications

        if old_values != new_values:

            record_activity(

                user=user,

                action="UPDATE_ORDER",

                entity_type="ORDER",

                entity_id=order.id,

                reason=reason,

                old_values=old_values,

                new_values=new_values

            )

        # Save both order and activity together

        db.session.commit()

        return new_values

    except Exception:

        db.session.rollback()

        raise


def change_order_status(
    user,
    order_id,
    payload
):

    try:

        validate_payload(payload)

        reason = validate_reason(payload)

        allowed_fields = {

            "reason",

            "status",

            "inventory_treatment"

        }

        if set(payload) - allowed_fields:

            raise ValueError(
                "Unsupported status modification"
            )

        target_status = payload.get(
            "status"
        )

        if (
            not isinstance(target_status, str)

            or target_status not in CLOSED_STATUSES
        ):

            raise ValueError(
                "Unsupported status change"
            )

        order = get_order_for_update(
            user,
            order_id
        )

        # Prevent duplicate cancellation or refund

        if order.status == target_status:

            result = order_snapshot(order)

            result["inventory_treatment"] = (
                "NO_STOCK_CHANGE"
            )

            db.session.commit()

            return result

        if order.status not in EDITABLE_STATUSES:

            raise ValueError(
                "Order cannot be cancelled or refunded"
            )

        # Only completed sales can be refunded

        if (
            target_status == "REFUNDED"

            and order.status != "COMPLETED"
        ):

            raise ValueError(
                "Only completed orders can be refunded"
            )

        # Require explicit inventory decision

        treatment = payload.get(
            "inventory_treatment"
        )

        if treatment != "NO_STOCK_CHANGE":

            raise ValueError(

                "Automatic stock restoration is "
                "not supported. Confirm that inventory "
                "must remain unchanged."

            )

        old_values = order_snapshot(order)

        # Preserve original record

        order.status = target_status

        new_values = order_snapshot(order)

        new_values["inventory_treatment"] = (
            "NO_STOCK_CHANGE"
        )

        # Save activity history

        record_activity(

            user=user,

            action=(

                "REFUND_ORDER"

                if target_status == "REFUNDED"

                else "CANCEL_ORDER"

            ),

            entity_type="ORDER",

            entity_id=order.id,

            reason=reason,

            old_values=old_values,

            new_values=new_values

        )

        db.session.commit()

        return new_values

    except Exception:

        db.session.rollback()

        raise