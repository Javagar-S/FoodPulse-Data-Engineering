from decimal import Decimal, InvalidOperation, ROUND_HALF_UP
from sqlalchemy import select, delete

from app.extensions import db

from app.models import (
    MenuItem,
    Category,
    Ingredient,
    RecipeItem,
    Inventory
)

from app.services.activity_service import record_activity


def decimal_value(value, precision="0.0001"):

    try:
        result = Decimal(str(value))

        if not result.is_finite():
            raise ValueError("Invalid numeric value")

        result = result.quantize(Decimal(precision), rounding=ROUND_HALF_UP)

    except (InvalidOperation, ValueError, TypeError):
        raise ValueError("Invalid numeric value")

    if result < 0:
        raise ValueError("Value cannot be negative")

    return result


def positive_id(value):
    if type(value) is not int or value <= 0:
        raise ValueError("Invalid ID")
    return value


def scoped(model, user):
    statement = select(model)
    if hasattr(model, "restaurant_id"):
        statement = statement.where(model.restaurant_id == user.restaurant_id)
    return statement


def belongs_to_restaurant(row, user):
    return row is not None and (
        not hasattr(row, "restaurant_id")
        or row.restaurant_id == user.restaurant_id
    )


def get_catalog(user):

    categories = db.session.execute(
        scoped(Category, user).order_by(Category.name)
    ).scalars().all()

    ingredients = db.session.execute(
        scoped(Ingredient, user).order_by(Ingredient.name)
    ).scalars().all()

    inventory = db.session.execute(
        scoped(Inventory, user)
    ).scalars().all()

    stock = {
        row.ingredient_id: row.current_stock
        for row in inventory
    }

    ingredient_map = {
        row.id: row
        for row in ingredients
    }

    category_map = {
        row.id: row.name
        for row in categories
    }

    dishes = db.session.execute(
        select(MenuItem)
        .where(
            MenuItem.restaurant_id == user.restaurant_id
        )
        .order_by(MenuItem.name)
    ).scalars().all()

    dish_ids = [dish.id for dish in dishes]

    recipes = db.session.execute(
        select(RecipeItem).where(
            RecipeItem.menu_item_id.in_(dish_ids)
        )
    ).scalars().all()

    recipe_map = {}

    for recipe in recipes:
        recipe_map.setdefault(
            recipe.menu_item_id, []
        ).append(recipe)

    result = []

    for dish in dishes:

        recipe_rows = []
        food_cost = Decimal("0")
        capacities = []
        valid_recipe = True

        for recipe in recipe_map.get(dish.id, []):

            ingredient = ingredient_map.get(
                recipe.ingredient_id
            )

            if not ingredient:
                valid_recipe = False
                continue

            quantity = recipe.quantity

            cost = quantity * ingredient.cost_per_unit

            available = stock.get(
                ingredient.id,
                Decimal("0")
            )

            if quantity > 0 and ingredient.is_active:
                capacities.append(
                    max(0, int(available // quantity))
                )
            else:
                capacities.append(0)

            food_cost += cost

            recipe_rows.append({
                "ingredient_id": ingredient.id,
                "ingredient_name": ingredient.name,
                "unit": ingredient.unit,
                "quantity": float(quantity),
                "cost_per_unit": float(
                    ingredient.cost_per_unit
                ),
                "line_cost": float(cost),
                "current_stock": float(available)
            })

        has_recipe = bool(recipe_rows) and valid_recipe

        price = dish.selling_price

        result.append({
            "id": dish.id,
            "name": dish.name,
            "sku": dish.sku,
            "description": dish.description,
            "category_id": dish.category_id,
            "category_name": category_map.get(
                dish.category_id
            ),
            "selling_price": float(price),
            "is_active": dish.is_active,
            "food_cost": (
                float(food_cost)
                if has_recipe else None
            ),
            "food_cost_percentage": (
                float(food_cost * 100 / price)
                if price > 0 and has_recipe else None
            ),
            "price_less_food_cost": (
                float(price - food_cost)
                if has_recipe else None
            ),
            "estimated_available_servings": (
                min(capacities)
                if capacities and has_recipe else None
            ),
            "recipe": recipe_rows
        })

    return {
        "items": result,

        "categories": [
            {
                "id": row.id,
                "name": row.name,
                "is_active": row.is_active
            }
            for row in categories
        ],

        "ingredients": [
            {
                "id": row.id,
                "name": row.name,
                "unit": row.unit,
                "cost_per_unit": float(
                    row.cost_per_unit
                ),
                "current_stock": float(
                    stock.get(row.id, 0)
                ),
                "is_active": row.is_active
            }
            for row in ingredients
        ]
    }


def dish_snapshot(dish):

    return {
        "id": dish.id,
        "name": dish.name,
        "sku": dish.sku,
        "description": dish.description,
        "category_id": dish.category_id,
        "selling_price": str(dish.selling_price),
        "is_active": dish.is_active
    }


def save_dish(user, payload, dish_id=None):

    try:

        if dish_id is not None:

            dish = db.session.execute(
                select(MenuItem)
                .where(
                    MenuItem.id == dish_id,
                    MenuItem.restaurant_id ==
                        user.restaurant_id
                )
                .with_for_update()
            ).scalar_one_or_none()

            if not dish:
                raise LookupError("Dish not found")

            old_values = dish_snapshot(dish)

        else:

            dish = MenuItem(
                restaurant_id=user.restaurant_id
            )

            old_values = None

            db.session.add(dish)

        if not isinstance(payload.get("name"), str) or not isinstance(payload.get("sku"), str):
            raise ValueError("Name and SKU must be text")
        name = payload["name"].strip()
        sku = str(payload.get("sku") or "").strip().upper()

        if not name or not sku:
            raise ValueError("Name and SKU are required")

        if len(name) > 100 or len(sku) > 50:
            raise ValueError("Name or SKU is too long")

        price = decimal_value(
            payload.get("selling_price"),
            "0.01"
        )

        if price <= 0 or price > Decimal("9999999999.99"):
            raise ValueError("Invalid selling price")

        category = db.session.get(
            Category,
            positive_id(payload.get("category_id"))
        )

        if not belongs_to_restaurant(category, user) or not category.is_active:
            raise ValueError("Select an active category")

        active = payload.get("is_active", True)

        if not isinstance(active, bool):
            raise ValueError("Invalid availability value")

        dish.name = name
        dish.sku = sku
        dish.description = str(
            payload.get("description") or ""
        ).strip()

        dish.category_id = category.id
        dish.selling_price = price
        dish.is_active = active

        # Obtain the ID before writing the activity record.
        db.session.flush()

        record_activity(
            user=user,
            action=(
                "UPDATE_MENU_ITEM"
                if dish_id is not None
                else "CREATE_MENU_ITEM"
            ),
            entity_type="MENU_ITEM",
            entity_id=dish.id,
            reason=str(
                payload.get("reason") or "Menu maintenance"
            )[:500],
            old_values=old_values,
            new_values=dish_snapshot(dish)
        )

        result = dish_snapshot(dish)

        db.session.commit()

        return result

    except Exception:

        db.session.rollback()
        raise


def replace_recipe(user, dish_id, payload):

    try:

        dish = db.session.execute(
            select(MenuItem)
            .where(
                MenuItem.id == dish_id,
                MenuItem.restaurant_id ==
                    user.restaurant_id
            )
            .with_for_update()
        ).scalar_one_or_none()

        if not dish:
            raise LookupError("Dish not found")

        items = payload.get("ingredients")

        if not isinstance(items, list) or not items:
            raise ValueError(
                "Select at least one recipe ingredient"
            )

        if len(items) > 100:
            raise ValueError("Too many recipe ingredients")

        old_recipe = db.session.execute(
            select(RecipeItem).where(
                RecipeItem.menu_item_id == dish.id
            )
        ).scalars().all()

        old_values = [
            {
                "ingredient_id": row.ingredient_id,
                "quantity": str(row.quantity)
            }
            for row in old_recipe
        ]

        new_values = []
        seen = set()

        for item in items:

            if not isinstance(item, dict):
                raise ValueError("Invalid recipe item")

            ingredient_id = positive_id(item.get("ingredient_id"))

            if ingredient_id in seen:
                raise ValueError("Duplicate ingredient")

            seen.add(ingredient_id)

            ingredient = db.session.get(
                Ingredient,
                ingredient_id
            )

            if not belongs_to_restaurant(ingredient, user) or not ingredient.is_active:
                raise ValueError("Ingredient unavailable")

            quantity = decimal_value(
                item["quantity"]
            )

            if quantity <= 0:
                raise ValueError(
                    "Recipe quantity must be positive"
                )

            if quantity > Decimal("99999999.9999"):
                raise ValueError("Recipe quantity too large")

            new_values.append({
                "ingredient_id": ingredient_id,
                "quantity": str(quantity)
            })

        db.session.execute(
            delete(RecipeItem).where(
                RecipeItem.menu_item_id == dish.id
            )
        )

        for item in new_values:

            db.session.add(
                RecipeItem(
                    menu_item_id=dish.id,
                    ingredient_id=item["ingredient_id"],
                    quantity=Decimal(item["quantity"])
                )
            )

        record_activity(
            user=user,
            action="UPDATE_RECIPE",
            entity_type="MENU_ITEM",
            entity_id=dish.id,
            reason=str(
                payload.get("reason") or "Recipe maintenance"
            )[:500],
            old_values={"ingredients": old_values},
            new_values={"ingredients": new_values}
        )

        db.session.commit()

        return {"message": "Recipe updated successfully"}

    except Exception:

        db.session.rollback()
        raise
