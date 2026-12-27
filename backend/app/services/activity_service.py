from app.extensions import db

from app.models.activity_log import ActivityLog


def record_activity(
    user,
    action,
    entity_type,
    entity_id,
    reason,
    old_values=None,
    new_values=None
):

    activity = ActivityLog(
        restaurant_id=user.restaurant_id,
        user_id=user.id,
        action=action,
        entity_type=entity_type,
        entity_id=entity_id,
        reason=reason,
        old_values=old_values,
        new_values=new_values
    )

    db.session.add(activity)

    return activity