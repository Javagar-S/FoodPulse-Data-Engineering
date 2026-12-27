from flask import Blueprint, jsonify, request
from flask_jwt_extended import jwt_required, verify_jwt_in_request
import re

from sqlalchemy import select

from app.extensions import db
from app.models import Restaurant
from app.services.auth_service import get_current_user
from app.services.activity_service import record_activity


settings_bp = Blueprint(
    "settings",
    __name__,
    url_prefix="/settings"
)


def restaurant_snapshot(restaurant):

    return {
        "id": restaurant.id,
        "name": restaurant.name,
        "address": restaurant.address,
        "phone": restaurant.phone,
        "email": restaurant.email,
        "currency": restaurant.currency
    }


@settings_bp.get("")
@jwt_required()
def get_settings():

    user = get_current_user()

    if not user or not user.is_active:
        return jsonify({"error": "Unauthorized"}), 401
    if user.role not in {"OWNER", "MANAGER"}:
        return jsonify({"error": "Forbidden"}), 403

    restaurant = db.session.get(
        Restaurant,
        user.restaurant_id
    )

    if not restaurant:
        return jsonify({
            "error": "Restaurant not found"
        }), 404

    return jsonify({
        "restaurant": restaurant_snapshot(restaurant),
        "account": {
            "id": user.id,
            "full_name": user.full_name,
            "email": user.email,
            "role": user.role
        },
        "configuration": {
            "timezone": "Asia/Kolkata",
            "warehouse": "PostgreSQL",
            "pipeline": "Apache Airflow",
            "storage": "AWS S3",
            "extraction": "Full snapshot"
        }
    })


@settings_bp.patch("/restaurant")
@jwt_required()
def update_restaurant():

    user = get_current_user()

    if not user or not user.is_active:
        return jsonify({"error": "Unauthorized"}), 401

    if user.role != "OWNER":
        return jsonify({"error": "Forbidden"}), 403

    payload = request.get_json(silent=True)

    if not isinstance(payload, dict):
        return jsonify({"error": "Invalid input"}), 400

    fields = {
        "name": 100,
        "address": 250,
        "phone": 20,
        "email": 120
    }

    if not payload or set(payload) - set(fields):
        return jsonify({
            "error": "Unsupported settings field"
        }), 400

    try:

        restaurant = db.session.execute(
            select(Restaurant)
            .where(Restaurant.id == user.restaurant_id)
            .with_for_update()
        ).scalar_one_or_none()

        if restaurant is None:
            db.session.rollback()
            return jsonify({
                "error": "Restaurant not found"
            }), 404

        before = restaurant_snapshot(restaurant)

        for field, limit in fields.items():

            if field not in payload:
                continue

            if not isinstance(payload[field], str):
                raise ValueError("Invalid field value")

            value = payload[field].strip()

            if len(value) > limit:
                raise ValueError(f"{field} is too long")

            if field == "name" and not value:
                raise ValueError(
                    "Restaurant name is required"
                )

            if field == "email" and value:
                if not re.fullmatch(r"[^\s@]+@[^\s@]+\.[^\s@]+", value):
                    raise ValueError(
                        "Enter a valid email address"
                    )

            setattr(restaurant, field, value)

        after = restaurant_snapshot(restaurant)

        if before != after:

            record_activity(
                user=user,
                action="UPDATE_RESTAURANT",
                entity_type="RESTAURANT",
                entity_id=restaurant.id,
                reason="Restaurant profile updated",
                old_values=before,
                new_values=after
            )

        db.session.commit()

        return jsonify(after)

    except ValueError as error:

        db.session.rollback()

        return jsonify({
            "error": str(error)
        }), 400

    except Exception:

        db.session.rollback()
        raise


def guard_pipeline_access():
    # Registered on the existing API blueprint so direct calls are guarded too.
    if request.method == "OPTIONS":
        return None
    if request.path.rstrip("/") not in {
        "/api/v1/analytics/pipeline", "/api/v1/analytics/freshness"
    }:
        return None
    verify_jwt_in_request()
    user = get_current_user()
    if not user or not user.is_active:
        return jsonify({"error": "Unauthorized"}), 401
    if user.role != "OWNER":
        return jsonify({"error": "Forbidden"}), 403
    restaurants = db.session.execute(select(Restaurant.id).limit(2)).scalars().all()
    if restaurants != [user.restaurant_id]:
        return jsonify({"error": "Pipeline audit requires a single matching restaurant"}), 409
    return None


# Phase 9 compatibility: restaurant-wide activity history.
@settings_bp.get("/activity-history")
@jwt_required()
def admin_activity_history():

    user = get_current_user()

    if not user or not user.is_active:
        return jsonify({
            "error": "Unauthorized"
        }), 401

    if user.role not in {"OWNER", "MANAGER"}:
        return jsonify({
            "error": "Forbidden"
        }), 403

    from app.models.activity_log import ActivityLog

    statement = select(ActivityLog).where(
        ActivityLog.restaurant_id == user.restaurant_id
    )

    entity_type = request.args.get("entity_type")

    entity_id = request.args.get(
        "entity_id",
        type=int
    )

    if entity_type:
        statement = statement.where(
            ActivityLog.entity_type == entity_type
        )

    if entity_id is not None:
        statement = statement.where(
            ActivityLog.entity_id == entity_id
        )

    statement = (
        statement
        .order_by(
            ActivityLog.created_at.desc(),
            ActivityLog.id.desc()
        )
        .limit(100)
    )

    records = db.session.execute(
        statement
    ).scalars().all()

    return jsonify([
        {
            "id": row.id,
            "user_id": row.user_id,
            "action": row.action,
            "entity_type": row.entity_type,
            "entity_id": row.entity_id,
            "reason": row.reason,
            "old_values": row.old_values,
            "new_values": row.new_values,
            "created_at": row.created_at.isoformat()
        }
        for row in records
    ])
