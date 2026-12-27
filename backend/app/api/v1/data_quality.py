
import json

from flask import Blueprint, jsonify, request

from app.services.auth_service import get_current_user, role_required

from app.services.data_cleaning_service import (
    create_quality_report
)


data_quality_bp = Blueprint(
    "data_quality",
    __name__,
    url_prefix="/data-quality"
)


@data_quality_bp.post("/validate")
@role_required("OWNER", "MANAGER")
def validate_dataset():

    user = get_current_user()

    if not user:
        return jsonify({"error": "Unauthorized"}), 401

    file = request.files.get("file")

    if not file or not file.filename:
        return jsonify({
            "error": "Select a sales report"
        }), 400

    source = request.form.get("source", "").strip().upper()

    date_format = request.form.get(
        "date_format", "DMY"
    )

    try:

        mapping = json.loads(
            request.form.get("mapping", "{}")
        )

        report = create_quality_report(
            file=file,
            mapping=mapping,
            source=source,
            restaurant_id=user.restaurant_id,
            date_format=date_format
        )

        return jsonify(report)

    except (ValueError, TypeError, UnicodeError) as error:

        return jsonify({
            "error": str(error)
        }), 400

