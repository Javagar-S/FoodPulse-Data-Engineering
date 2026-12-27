
import json

from datetime import datetime, timezone, timedelta
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP

from sqlalchemy import select

from app.extensions import db
from app.models import (
    Ingredient,
    Inventory,
    StockMovement,
    RecipeItem,
    MenuItem
)

from app.services.activity_service import record_activity


TIMEZONE = timezone(timedelta(hours=5, minutes=30))

MOVEMENT_TYPES = {
    "PURCHASE",
    "WASTAGE",
    "ADJUSTMENT_IN",
    "ADJUSTMENT_OUT"
}

WASTAGE_REASONS = {
    "Expired",
    "Spoiled",
    "Overproduction",
    "Preparation waste",
    "Storage issue",
    "Spillage",
    "Other"
}


def numeric(value, positive=False):

    try:
        result = Decimal(str(value))

        if not result.is_finite() or result < 0:
            raise ValueError("Invalid numeric value")

        result = result.quantize(Decimal("0.0001"), rounding=ROUND_HALF_UP)

    except (InvalidOperation, TypeError, ValueError):
        raise ValueError("Invalid numeric value")

    if result < 0 or (positive and result <= 0):
        raise ValueError("Invalid quantity or cost")

    if result > Decimal("99999999.9999"):
        raise ValueError("Value exceeds supported limit")

    return result


def quantity_for(ingredient, value):
    quantity = numeric(value, positive=True)
    if ingredient.unit == "piece" and quantity != quantity.to_integral_value():
        raise ValueError("Piece quantities must be whole numbers")
    return quantity


def bounded_text(value, limit, label):
    value = str(value or "").strip()
    if len(value) > limit:
        raise ValueError(f"{label} exceeds {limit} characters")
    return value


def encode_metadata(metadata):
    encoded = json.dumps(metadata, ensure_ascii=False)
    limit = getattr(StockMovement.__table__.c.notes.type, "length", None)
    if limit is not None and len(encoded) > limit:
        raise ValueError(f"Combined movement notes exceed {limit} characters; shorten supplier or notes")
    return encoded


def locked_stock(ingredient_id):

    ingredient = db.session.execute(
        select(Ingredient)
        .where(Ingredient.id == ingredient_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    ).scalar_one_or_none()

    if ingredient is None:
        raise LookupError("Ingredient not found")

    stock = db.session.execute(
        select(Inventory)
        .where(Inventory.ingredient_id == ingredient_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    ).scalar_one_or_none()

    if stock is None:
        raise LookupError("Inventory record not found")

    return ingredient, stock


def ingredient_snapshot(ingredient, stock):

    return {
        "id": ingredient.id,
        "name": ingredient.name,
        "unit": ingredient.unit,
        "cost_per_unit": float(
            ingredient.cost_per_unit
        ),
        "is_active": ingredient.is_active,
        "current_stock": float(stock.current_stock),
        "reorder_level": float(stock.reorder_level),
        "stock_value": float(
            stock.current_stock *
            ingredient.cost_per_unit
        ),
        "stock_status": (
            "OUT_OF_STOCK"
            if stock.current_stock == 0
            else "LOW_STOCK"
            if stock.current_stock <= stock.reorder_level
            else "IN_STOCK"
        )
    }


def get_inventory_catalog():

    records = db.session.execute(
        select(Ingredient, Inventory)
        .join(
            Inventory,
            Inventory.ingredient_id == Ingredient.id
        )
        .order_by(Ingredient.name)
    ).all()

    return [
        ingredient_snapshot(ingredient, stock)
        for ingredient, stock in records
    ]


def save_ingredient(user, payload, ingredient_id=None):

    try:

        name = str(payload.get("name") or "").strip()

        if not name or len(name) > 100:
            raise ValueError("Enter a valid ingredient name")

        unit = payload.get("unit")

        if unit not in {"kg", "litre", "piece"}:
            raise ValueError("Select a valid ingredient unit")

        cost = numeric(payload.get("cost_per_unit"))
        reorder = numeric(payload.get("reorder_level"))

        active = payload.get("is_active", True)

        if not isinstance(active, bool):
            raise ValueError("Invalid availability status")

        if ingredient_id is None:

            ingredient = Ingredient(
                name=name,
                unit=unit,
                cost_per_unit=cost,
                is_active=active
            )

            db.session.add(ingredient)
            db.session.flush()

            stock = Inventory(
                ingredient_id=ingredient.id,
                current_stock=Decimal("0"),
                reorder_level=reorder
            )

            db.session.add(stock)

            old_values = None

        else:

            ingredient, stock = locked_stock(
                ingredient_id
            )

            old_values = ingredient_snapshot(
                ingredient, stock
            )

            if ingredient.unit != unit:
                raise ValueError(
                    "Existing ingredient units cannot be changed"
                )

            if not active:

                if stock.current_stock != 0:
                    raise ValueError(
                        "Resolve remaining stock before archival"
                    )

                used_by_active_dish = db.session.execute(
                    select(RecipeItem.ingredient_id)
                    .join(
                        MenuItem,
                        MenuItem.id == RecipeItem.menu_item_id
                    )
                    .where(
                        RecipeItem.ingredient_id == ingredient.id,
                        MenuItem.is_active.is_(True)
                    )
                    .limit(1)
                ).scalar_one_or_none()

                if used_by_active_dish is not None:
                    raise ValueError(
                        "Ingredient is used by an active recipe"
                    )

            ingredient.name = name
            ingredient.cost_per_unit = cost
            ingredient.is_active = active
            stock.reorder_level = reorder

        stock.updated_at = datetime.now(timezone.utc)

        db.session.flush()

        result = ingredient_snapshot(
            ingredient, stock
        )

        record_activity(
            user=user,
            action=(
                "CREATE_INGREDIENT"
                if ingredient_id is None
                else "UPDATE_INGREDIENT"
            ),
            entity_type="INGREDIENT",
            entity_id=ingredient.id,
            reason="Ingredient maintenance",
            old_values=old_values,
            new_values=result
        )

        db.session.commit()

        return result

    except Exception:

        db.session.rollback()
        raise


def movement_snapshot(movement):

    try:
        metadata = json.loads(movement.notes or "{}")

        if not isinstance(metadata, dict):
            metadata = {}

    except (ValueError, TypeError):
        metadata = {"notes": movement.notes}

    return {
        "id": movement.id,
        "ingredient_id": movement.ingredient_id,
        "movement_type": movement.movement_type,
        "quantity": float(movement.quantity),
        "unit_cost": float(movement.unit_cost) if movement.unit_cost is not None else None,
        "movement_cost": float(
            movement.quantity * movement.unit_cost
        ) if movement.unit_cost is not None else None,
        "reference": movement.reference,
        "reason": metadata.get("reason", ""),
        "supplier": metadata.get("supplier", ""),
        "notes": metadata.get("notes", ""),
        "created_at": movement.created_at.isoformat()
    }


def movement_sign(movement_type):

    return (
        1
        if movement_type in {
            "PURCHASE", "ADJUSTMENT_IN"
        }
        else -1
    )


def record_movement(user, payload):

    try:

        ingredient, stock = locked_stock(
            int(payload["ingredient_id"])
        )

        if not ingredient.is_active:
            raise ValueError("Ingredient is archived")

        movement_type = payload.get("movement_type")

        if movement_type not in MOVEMENT_TYPES:
            raise ValueError("Invalid movement type")

        quantity = quantity_for(ingredient, payload.get("quantity"))

        # Non-purchase movements use the current
        # standard ingredient cost.
        unit_cost = (
            numeric(payload.get("unit_cost"))
            if movement_type == "PURCHASE"
            else ingredient.cost_per_unit
        )

        reason = str(
            payload.get("reason") or ""
        ).strip()

        if (
            movement_type == "WASTAGE"
            and reason not in WASTAGE_REASONS
        ):
            raise ValueError("Select a wastage reason")

        if movement_type.startswith("ADJUSTMENT") and not reason:
            raise ValueError("Select an adjustment reason")

        previous_stock = stock.current_stock

        new_stock = previous_stock + (
            movement_sign(movement_type) * quantity
        )

        if new_stock < 0:
            raise ValueError("Insufficient ingredient stock")

        new_stock = numeric(new_stock)

        metadata = {
            "reason": bounded_text(reason, 100, "Reason"),
            "supplier": bounded_text(payload.get("supplier"), 100, "Supplier"),
            "notes": bounded_text(payload.get("notes"), 200, "Notes")
        }

        movement = StockMovement(
            ingredient_id=ingredient.id,
            movement_type=movement_type,
            quantity=quantity,
            unit_cost=unit_cost,
            reference=bounded_text(payload.get("reference"), min(50, getattr(StockMovement.__table__.c.reference.type, "length", None) or 50), "Reference") or None,
            notes=encode_metadata(metadata),
            created_at=datetime.now(timezone.utc)
        )

        stock.current_stock = new_stock
        stock.updated_at = datetime.now(timezone.utc)

        db.session.add(movement)
        db.session.flush()

        result = movement_snapshot(movement)

        record_activity(
            user=user,
            action="CREATE_STOCK_MOVEMENT",
            entity_type="STOCK_MOVEMENT",
            entity_id=movement.id,
            reason=reason or movement_type,
            old_values={
                "stock": str(previous_stock)
            },
            new_values={
                **result,
                "stock": str(new_stock)
            }
        )

        db.session.commit()

        return result

    except Exception:

        db.session.rollback()
        raise


def correct_movement(user, movement_id, payload):

    try:

        reason = str(
            payload.get("correction_reason") or ""
        ).strip()

        if not reason or len(reason) > 500:
            raise ValueError(
                "Provide a reason for the correction"
            )

        movement = db.session.execute(
            select(StockMovement)
            .where(StockMovement.id == movement_id)
            .with_for_update()
        .execution_options(populate_existing=True)
        ).scalar_one_or_none()

        if movement is None:
            raise LookupError("Stock movement not found")

        if movement.movement_type not in {
            "PURCHASE", "WASTAGE"
        }:
            raise ValueError(
                "Only purchases and wastage can be "
                "corrected through this form"
            )

        ingredient, stock = locked_stock(
            movement.ingredient_id
        )

        if not ingredient.is_active:
            raise ValueError("Ingredient is archived")

        old_values = movement_snapshot(movement)

        old_quantity = movement.quantity
        if "expected_quantity" in payload and numeric(payload["expected_quantity"]) != old_quantity:
            raise ValueError("Movement changed since opening; refresh and try again")
        if "expected_unit_cost" in payload and movement.unit_cost is not None and numeric(payload["expected_unit_cost"]) != movement.unit_cost:
            raise ValueError("Movement cost changed since opening; refresh and try again")

        quantity = quantity_for(ingredient, payload["quantity"])

        # Reconcile only the difference between
        # the old and corrected quantity.
        difference = (
            quantity - old_quantity
        ) * movement_sign(movement.movement_type)

        new_stock = stock.current_stock + difference

        if new_stock < 0:
            raise ValueError(
                "Correction would create negative stock"
            )

        old_values["stock"] = str(stock.current_stock)

        movement.quantity = quantity

        if movement.movement_type == "PURCHASE":
            movement.unit_cost = numeric(
                payload["unit_cost"]
            )

        elif "reason" in payload:

            if payload["reason"] not in WASTAGE_REASONS:
                raise ValueError("Invalid wastage reason")

            old_metadata = {
                "supplier": old_values["supplier"],
                "notes": old_values["notes"],
                "reason": payload["reason"]
            }

            movement.notes = encode_metadata(old_metadata)

        stock.current_stock = numeric(new_stock)
        stock.updated_at = datetime.now(timezone.utc)

        result = movement_snapshot(movement)

        record_activity(
            user=user,
            action="CORRECT_STOCK_MOVEMENT",
            entity_type="STOCK_MOVEMENT",
            entity_id=movement.id,
            reason=reason,
            old_values=old_values,
            new_values={
                **result,
                "stock": str(new_stock)
            }
        )

        db.session.commit()

        return result

    except Exception:

        db.session.rollback()
        raise


def get_movements(days=30):

    today = datetime.now(TIMEZONE).date()
    start = today - timedelta(days=days - 1)

    start_time = datetime.combine(
        start,
        datetime.min.time(),
        tzinfo=TIMEZONE
    )

    end_time = datetime.combine(
        today + timedelta(days=1),
        datetime.min.time(),
        tzinfo=TIMEZONE
    )

    records = db.session.execute(
        select(StockMovement, Ingredient)
        .join(
            Ingredient,
            Ingredient.id == StockMovement.ingredient_id
        )
        .where(
            StockMovement.created_at >= start_time,
            StockMovement.created_at < end_time
        )
        .order_by(
            StockMovement.created_at.desc(),
            StockMovement.id.desc()
        )
    ).all()

    return [
        {
            **movement_snapshot(movement),
            "ingredient_name": ingredient.name,
            "unit": ingredient.unit
        }
        for movement, ingredient in records
    ]

