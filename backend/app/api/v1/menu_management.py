from flask import Blueprint, jsonify, request
from sqlalchemy.exc import IntegrityError

from app.services.auth_service import get_current_user, role_required

from app.services.menu_management_service import (
    get_catalog,
    save_dish,
    replace_recipe
)


menu_management_bp = Blueprint(
    "menu_management",
    __name__,
    url_prefix="/menu-management"
)


@menu_management_bp.errorhandler(ValueError)
@menu_management_bp.errorhandler(TypeError)
@menu_management_bp.errorhandler(KeyError)
def invalid_request(error):

    return jsonify({
        "error": "Invalid input: " + str(error)
    }), 400


@menu_management_bp.errorhandler(LookupError)
def not_found(error):

    return jsonify({
        "error": str(error)
    }), 404


@menu_management_bp.errorhandler(IntegrityError)
def conflict(error):

    return jsonify({
        "error": "Record conflicts with existing data. Check the SKU."
    }), 409


def get_payload():

    payload = request.get_json(silent=True)

    if not isinstance(payload, dict):
        raise ValueError("Invalid request body")

    return payload


@menu_management_bp.get("/catalog")
@role_required("OWNER", "MANAGER")
def catalog():

    return jsonify(
        get_catalog(get_current_user())
    )


@menu_management_bp.post("/items")
@role_required("OWNER", "MANAGER")
def create_item():

    return jsonify(
        save_dish(
            get_current_user(),
            get_payload()
        )
    ), 201


@menu_management_bp.put("/items/<int:dish_id>")
@role_required("OWNER", "MANAGER")
def update_item(dish_id):

    return jsonify(
        save_dish(
            get_current_user(),
            get_payload(),
            dish_id
        )
    )


@menu_management_bp.put("/items/<int:dish_id>/recipe")
@role_required("OWNER", "MANAGER")
def update_recipe(dish_id):

    return jsonify(
        replace_recipe(
            get_current_user(),
            dish_id,
            get_payload()
        )
    )
