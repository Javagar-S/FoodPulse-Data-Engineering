"""FoodPulse account endpoints, registered under /api/v1."""
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone, timedelta
from email.message import EmailMessage
from functools import wraps
import hashlib
import hmac
import os
import secrets
import smtplib
import ssl
from urllib.parse import urlsplit

from flask import Blueprint, current_app, jsonify, request
from flask_jwt_extended import jwt_required, get_jwt
from sqlalchemy import text
from app.extensions import db
from app.models.user import User
from app.services.auth_service import get_current_user, session_tag

account = Blueprint('account', __name__, url_prefix='/auth')
mailer = ThreadPoolExecutor(max_workers=2)


def now():
    return datetime.now(timezone.utc)


class Event(db.Model):
    __tablename__ = 'fp_auth_events'
    id = db.Column(db.Integer, primary_key=True)
    uid = db.Column(db.Integer, index=True)
    kind = db.Column(db.String(32), nullable=False)
    at = db.Column(db.DateTime(timezone=True), default=now, index=True)
    identifier = db.Column(db.String(64), index=True)
    source = db.Column(db.String(64), index=True)


class Reset(db.Model):
    __tablename__ = 'fp_password_resets'
    digest = db.Column(db.String(64), primary_key=True)
    uid = db.Column(db.Integer, nullable=False, index=True)
    binding = db.Column(db.String(64), nullable=False)
    expires = db.Column(db.DateTime(timezone=True), nullable=False)


@account.record_once
def register(state):
    @state.app.cli.command('init-accounts')
    def init_accounts():
        with db.engine.begin() as connection:
            for table in (Event.__table__, Reset.__table__):
                table.create(connection, checkfirst=True)
        print('FoodPulse account tables ready.')


def payload():
    data = request.get_json(silent=True)
    return data if isinstance(data, dict) else {}


def digest(value):
    return hashlib.sha256(value.encode()).hexdigest()


def label(value):
    key = current_app.config.get('JWT_SECRET_KEY') or current_app.secret_key
    return hmac.new(key.encode() if isinstance(key, str) else key,
                    ('fp-history:'+value).encode(), hashlib.sha256).hexdigest()


def reserve(kind, identity, limit):
    # Serialize the rate check and event insert across PostgreSQL workers.
    identifier = label(identity)
    source = label(request.remote_addr or 'local')
    if db.engine.dialect.name == 'postgresql':
        for key in sorted({identifier, source}):
            db.session.execute(text('SELECT pg_advisory_xact_lock(:key)'),
                               {'key': int(key[:15], 16)})
    recent = Event.query.filter(Event.kind == kind,
                                Event.at > now()-timedelta(minutes=15))
    if (recent.filter_by(identifier=identifier).count() >= limit or
            recent.filter_by(source=source).count() >= 50):
        db.session.rollback()
        return None
    return Event(kind=kind, identifier=identifier, source=source)


def email_input():
    email = payload().get('email')
    return email.strip().lower() if isinstance(email, str) and len(email)<=150 else ''


def too_many():
    return jsonify(error='Too many attempts. Try again in 15 minutes.'), 429, {'Retry-After':'900'}


def track_login(view):
    @wraps(view)
    def wrapped():
        email = email_input()
        event = reserve('Sign-in failed', email, 5)
        if event is None:
            return too_many()
        u = User.query.filter_by(email=email).first() if email else None
        event.uid = u.id if u else None
        response = current_app.make_response(view())
        if response.status_code == 200:
            event.kind = 'Signed in'
        db.session.add(event)
        db.session.commit()
        return response
    return wrapped


def mail_config():
    host = os.getenv('FP_SMTP_HOST','').strip()
    origin = os.getenv('FP_WEB_URL','http://127.0.0.1:5173').rstrip('/')
    url = urlsplit(origin)
    if not host or not url.hostname or url.username or url.path or url.query or url.fragment:
        return None
    local = url.hostname in ('127.0.0.1','localhost')
    if url.scheme != 'https' and not (local and url.scheme=='http'):
        return None
    mode = os.getenv('FP_SMTP_MODE','starttls')
    login = os.getenv('FP_SMTP_USER','')
    password = os.getenv('FP_SMTP_PASSWORD','')
    sender = os.getenv('FP_SMTP_FROM','')
    if mode == 'local':
        if host != '127.0.0.1' or not local or login or password:
            return None
    elif mode not in ('ssl','starttls') or not login or not password:
        return None
    port = os.getenv('FP_SMTP_PORT','')
    if not port.isdigit() or not 1<=int(port)<=65535 or '@' not in sender:
        return None
    return host, int(port), mode, login, password, sender, origin


def send(config, email, token, logger):
    host, port, mode, login, password, sender, origin = config
    try:
        msg = EmailMessage()
        msg['From'], msg['To'] = sender, email
        msg['Subject'] = 'Reset your FoodPulse password'
        msg.set_content('Open this link within 15 minutes to choose a new password.\n\n'
                        + origin + '/reset-password#reset=' + token +
                        '\n\nIf you did not request this, ignore this email.')
        ctx = ssl.create_default_context()
        with (smtplib.SMTP_SSL(host, port, timeout=12, context=ctx) if mode=='ssl'
              else smtplib.SMTP(host, port, timeout=12)) as smtp:
            if mode=='starttls':
                smtp.starttls(context=ctx)
            if login:
                smtp.login(login, password)
            smtp.send_message(msg)
    except Exception as exc:
        logger.error('FoodPulse recovery email failed (%s)', type(exc).__name__)


@account.post('/forgot-password')
def forgot():
    config = mail_config()
    if not config:
        return jsonify(error='Email recovery is unavailable.'), 503
    email = email_input()
    event = reserve('Recovery requested', email, 3)
    if event is None:
        return too_many()
    u = User.query.filter_by(email=email, is_active=True).with_for_update().first()
    Reset.query.filter(Reset.expires <= now()).delete(synchronize_session=False)
    if u:
        event.uid = u.id
        token = secrets.token_urlsafe(32)
        db.session.add(Reset(digest=digest(token), uid=u.id, binding=session_tag(u),
                             expires=now()+timedelta(minutes=15)))
    db.session.add(event)
    db.session.commit()
    if u:
        mailer.submit(send, config, email, token, current_app.logger)
    return jsonify(message='If this account is active, a link will arrive shortly.')


def update(u, kind):
    password = payload().get('new_password')
    if not isinstance(password,str) or not 12<=len(password)<=128 or not password.strip():
        return jsonify(error='Use 12–128 characters.'), 400
    if u.check_password(password):
        return jsonify(error='Choose a different password.'), 400
    u.set_password(password)
    Reset.query.filter_by(uid=u.id).delete(synchronize_session=False)
    db.session.add(Event(uid=u.id, kind=kind))
    db.session.commit()
    return jsonify(message='Password updated. Sign in again.')


@account.post('/reset-password')
def reset():
    token = payload().get('token')
    if isinstance(token,str) and len(token)==43:
        row = db.session.get(Reset, digest(token))
        if row:
            u = User.query.filter_by(id=row.uid).populate_existing().with_for_update().first()
            valid = Reset.query.filter(Reset.digest==row.digest, Reset.expires>now()).first()
            if valid and u and u.is_active and hmac.compare_digest(row.binding,session_tag(u)):
                return update(u,'Password reset')
    return jsonify(error='This link is invalid or expired. Request another one.'), 400


@account.post('/change-password')
@jwt_required()
def change():
    current = get_current_user()
    if not current:
        return jsonify(error='Sign in again.'), 401
    event = reserve('Password check failed',str(current.id),5)
    if event is None:
        return too_many()
    u = User.query.filter_by(id=current.id).populate_existing().with_for_update().first()
    if not u or not u.is_active or get_jwt().get('session_tag') != session_tag(u):
        return jsonify(error='Sign in again.'), 401
    old = payload().get('current_password')
    if not isinstance(old,str) or len(old)>1024 or not u.check_password(old):
        event.uid = u.id
        db.session.add(event)
        db.session.commit()
        return jsonify(error='Current password is incorrect.'), 400
    return update(u,'Password changed')


@account.get('/history')
@jwt_required()
def history():
    u = get_current_user()
    if not u or not u.is_active:
        return jsonify(error='Sign in again.'), 401
    rows = Event.query.filter_by(uid=u.id).order_by(Event.id.desc()).limit(12)
    return jsonify([dict(kind=r.kind, at=r.at.isoformat()) for r in rows])
