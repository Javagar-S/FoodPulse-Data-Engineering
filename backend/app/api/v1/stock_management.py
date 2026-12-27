
from flask import Blueprint, jsonify, request

from sqlalchemy.exc import IntegrityError

from app.extensions import db

from app.models import Restaurant

from app.services.auth_service import get_current_user, role_required

from app.services.stock_management_service import (
    get_inventory_catalog,
    save_ingredient,
    record_movement,
    correct_movement,
    get_movements
)


stock_management_bp = Blueprint(
    "stock_management",
    __name__,
    url_prefix="/stock-management"
)


class StockScopeError(Exception):
    pass


def stock_user():
    user = get_current_user()
    restaurants = Restaurant.query.limit(2).all()
    if len(restaurants) != 1 or not user or user.restaurant_id != restaurants[0].id:
        raise StockScopeError("Inventory requires a single restaurant matching the authenticated user")
    return user


@stock_management_bp.errorhandler(StockScopeError)
def scope_error(error):
    db.session.rollback()
    return jsonify({"error": str(error)}), 409


@stock_management_bp.errorhandler(ValueError)
@stock_management_bp.errorhandler(TypeError)
@stock_management_bp.errorhandler(KeyError)
def invalid_input(error):

    db.session.rollback()

    return jsonify({
        "error": str(error)
    }), 400


@stock_management_bp.errorhandler(LookupError)
def missing_record(error):

    db.session.rollback()

    return jsonify({
        "error": str(error)
    }), 404


@stock_management_bp.errorhandler(IntegrityError)
def conflict(error):

    db.session.rollback()

    return jsonify({
        "error": "Record conflicts with existing data"
    }), 409


def get_payload():

    payload = request.get_json(silent=True)

    if not isinstance(payload, dict):
        raise ValueError("Invalid request body")

    return payload


@stock_management_bp.get("/catalog")
@role_required("OWNER", "MANAGER")
def catalog():
    stock_user()

    return jsonify(get_inventory_catalog())


@stock_management_bp.post("/ingredients")
@role_required("OWNER", "MANAGER")
def add_ingredient():

    return jsonify(
        save_ingredient(
            stock_user(),
            get_payload()
        )
    ), 201


@stock_management_bp.put("/ingredients/<int:ingredient_id>")
@role_required("OWNER", "MANAGER")
def edit_ingredient(ingredient_id):

    return jsonify(
        save_ingredient(
            stock_user(),
            get_payload(),
            ingredient_id
        )
    )


@stock_management_bp.post("/movements")
@role_required("OWNER", "MANAGER")
def add_movement():

    return jsonify(
        record_movement(
            stock_user(),
            get_payload()
        )
    ), 201


@stock_management_bp.patch("/movements/<int:movement_id>")
@role_required("OWNER", "MANAGER")
def edit_movement(movement_id):

    return jsonify(
        correct_movement(
            stock_user(),
            movement_id,
            get_payload()
        )
    )


@stock_management_bp.get("/movements")
@role_required("OWNER", "MANAGER")
def movements():
    stock_user()

    days = int(request.args.get("days", 30))

    if not 1 <= days <= 365:
        raise ValueError("Days must be between 1 and 365")

    return jsonify(get_movements(days))

