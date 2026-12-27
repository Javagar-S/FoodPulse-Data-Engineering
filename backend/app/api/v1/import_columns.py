from flask import jsonify, request
from app.services.auth_service import role_required
from app.services.import_column_service import inspect_upload, MAX_BYTES


@role_required("OWNER", "MANAGER")
def inspect_import_columns():
    """Inspect uploaded headers and sample rows without modifying the database."""
    file = request.files.get("file")
    if file is None or not file.filename:
        return jsonify({"status": "error", "message": "File is required"}), 400
    try:
        result = inspect_upload(file.stream.read(MAX_BYTES + 1), file.filename)
    except ValueError as exc:
        return jsonify({"status": "error", "message": str(exc)}), 400
    return jsonify({"status": "success", "data": result})
