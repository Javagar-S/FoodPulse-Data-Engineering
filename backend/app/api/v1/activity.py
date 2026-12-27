from flask import Blueprint, jsonify, request

from app.extensions import db

from app.models.activity_log import ActivityLog

from app.services.auth_service import (
    role_required,
    get_current_user
)


activity_bp = Blueprint(
    "activity",
    __name__,
    url_prefix="/activity"
)


@activity_bp.route("", methods=["GET"])
@role_required("OWNER", "MANAGER")
def get_activity_history():

    user = get_current_user()

    entity_type = request.args.get(
        "entity_type",
        "ORDER"
    ).strip().upper()

    entity_id = request.args.get(
        "entity_id",
        type=int
    )

    if entity_type != "ORDER":

        return jsonify({
            "status": "error",
            "message": "Unsupported entity type"
        }), 400

    if entity_id is None or entity_id <= 0:

        return jsonify({
            "status": "error",
            "message": "Valid order ID required"
        }), 400

    statement = (

        db.select(ActivityLog)

        .where(
            ActivityLog.restaurant_id
            == user.restaurant_id,

            ActivityLog.entity_type
            == entity_type,

            ActivityLog.entity_id
            == entity_id
        )

        .order_by(
            ActivityLog.created_at.desc(),
            ActivityLog.id.desc()
        )

        .limit(101)

    )

    records = db.session.execute(
        statement
    ).scalars().all()

    has_more = len(records) > 100

    records = records[:100]

    return jsonify({

        "status": "success",

        "count": len(records),

        "has_more": has_more,

        "data": [

            {

                "id": row.id,

                "user_id": row.user_id,

                "action": row.action,

                "entity_type": row.entity_type,

                "entity_id": row.entity_id,

                "reason": row.reason,

                "old_values": row.old_values,

                "new_values": row.new_values,

                "created_at":
                    row.created_at.isoformat()

            }

            for row in records

        ]

    })