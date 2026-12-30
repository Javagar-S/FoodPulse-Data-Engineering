import re
from flask import request, jsonify
from flask_jwt_extended import jwt_required, verify_jwt_in_request, get_jwt
from sqlalchemy.exc import IntegrityError
from app.extensions import db
from app.models.user import User
from app.services.auth_service import get_current_user, session_tag
from app.services.activity_service import record_activity


def guard_sessions():
    if request.method == 'OPTIONS' or request.path.rstrip('/') == '/api/v1/auth/login':
        return
    token = verify_jwt_in_request(optional=True)
    if token is None or not token[1]:
        return
    user = get_current_user()
    if not user or not user.is_active or get_jwt().get('session_tag') != session_tag(user):
        return jsonify(error='Session expired. Sign in again.'), 401


def public(user):
    return {key: getattr(user, key) for key in
            ('id', 'full_name', 'email', 'role', 'is_active')}


@jwt_required()
def team(member_id=None):
    owner = get_current_user()
    if not owner or not owner.is_active or owner.role != 'OWNER' or not owner.restaurant_id:
        return jsonify(error='Owner access required'), 403
    query = db.select(User).filter_by(restaurant_id=owner.restaurant_id, role='MANAGER')
    if request.method == 'GET':
        return jsonify([public(u) for u in db.session.scalars(query.order_by(User.full_name))])
    data = request.get_json(silent=True)
    if not isinstance(data, dict) or not data or data.keys() - {'full_name','email','password','is_active'}:
        return jsonify(error='Invalid fields'), 400
    if member_id is None:
        if set(data) != {'full_name','email','password'}:
            return jsonify(error='Name, email and password required'), 400
        member = User(restaurant_id=owner.restaurant_id, role='MANAGER', is_active=True)
        before = None
        action = 'CREATE_USER'
    else:
        member = db.session.scalar(query.filter_by(id=member_id).with_for_update())
        if not member:
            return jsonify(error='Manager not found'), 404
        before = public(member)
        action = 'UPDATE_USER'
        if 'is_active' in data:
            if type(data['is_active']) is not bool or member.is_active == data['is_active']:
                return jsonify(error='Refresh and check account status'), 409
            if data['is_active']:
                if set(data) != {'is_active','password'}:
                    return jsonify(error='Set a new password to restore access'), 400
                action = 'RESTORE_USER'
            elif len(data) != 1:
                return jsonify(error='Remove access separately'), 400
            else:
                action = 'DISABLE_USER'
            member.is_active = data['is_active']
        elif not member.is_active:
            return jsonify(error='Restore access first'), 409
    for field in ('full_name','email','password'):
        if field in data and not isinstance(data[field], str):
            return jsonify(error='Expected text fields'), 400
    name = data.get('full_name', member.full_name).strip()
    email = data.get('email', member.email).strip().lower()
    if not 1 <= len(name) <= 150 or len(email)>150 or not re.fullmatch(r'[^@\s]+@[^@\s]+\.[^@\s]+', email):
        return jsonify(error='Check name and email'), 400
    if 'password' in data:
        password = data['password']
        if not 12 <= len(password) <= 128 or not password.strip():
            return jsonify(error='Use a password of 12–128 characters'), 400
        member.set_password(password)
    elif email != member.email:
        return jsonify(error='Set a new password when changing email'), 400
    member.full_name, member.email = name, email
    try:
        db.session.add(member)
        db.session.flush()
        after = public(member)
        record_activity(user=owner, action=action, entity_type='USER', entity_id=member.id,
                        reason='Manager access updated' if 'password' not in data else 'Manager password set',
                        old_values=before, new_values=after)
        db.session.commit()
        return jsonify(after), 201 if before is None else 200
    except IntegrityError:
        db.session.rollback()
        return jsonify(error='Could not save. Check whether the email is already registered.'), 409
