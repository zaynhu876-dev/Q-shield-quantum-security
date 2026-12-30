from flask import Blueprint, current_app, g, jsonify, request, session, url_for

from database.database import db
from database.models import User

auth_bp = Blueprint("auth", __name__)
DEMO_EMAIL = "admin@qshield.security"


def seed_demo_user():
    """Preserve the documented demo account for local evaluation."""
    if current_app.config["ENABLE_DEMO"] and not User.query.filter_by(email=DEMO_EMAIL).first():
        user = User(email=DEMO_EMAIL, role="demo")
        user.set_password("QShield@2026")
        db.session.add(user)
        db.session.commit()


def effective_role(user):
    # Older databases seeded the public demo as a lead researcher.
    return "demo" if user.email == DEMO_EMAIL else user.role


@auth_bp.before_app_request
def load_user():
    if request.endpoint == "static":
        return
    g.user = None
    if "user_id" in session:
        user = db.session.get(User, session["user_id"])
        if not user or (user.email == DEMO_EMAIL and not current_app.config["ENABLE_DEMO"]):
            session.clear()
            return
        g.user = user
        session["user_role"] = effective_role(user)


def start_session(user, destination):
    if destination not in ("history_view", "experiment_view", "lab_view"):
        destination = "dashboard_view"
    session.clear()
    session["user_id"] = user.id
    session["user_email"] = user.email
    session["user_role"] = effective_role(user)
    session.permanent = True
    return jsonify(success=True, message="Authentication successful",
                   redirect=url_for(f"dashboard.{destination}"),
                   user={**user.to_dict(), "role": effective_role(user)})


@auth_bp.post("/api/demo")
def demo_api():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify(success=False, error="Send a JSON object."), 400
    if not current_app.config["ENABLE_DEMO"]:
        return jsonify(success=False, error="The demo is disabled."), 403
    user = User.query.filter_by(email=DEMO_EMAIL).first()
    if not user:
        return jsonify(success=False, error="The demo account is unavailable."), 503
    return start_session(user, data.get("next"))


@auth_bp.post("/api/login")
def login_api():
    data = request.get_json(silent=True)
    if not isinstance(data, dict) or not all(isinstance(data.get(k), str) for k in ("email", "password")):
        return jsonify(success=False, error="Enter your email and password."), 400
    email = data["email"].strip().lower()
    password = data["password"]
    if not email or not password or len(email) > 120 or len(password) > 1024:
        return jsonify(success=False, error="Enter your email and password."), 400
    user = User.query.filter_by(email=email).first()
    demo_disabled = email == DEMO_EMAIL and not current_app.config["ENABLE_DEMO"]
    if not user or demo_disabled or not user.check_password(password):
        return jsonify(success=False, error="Invalid email or password."), 401
    return start_session(user, data.get("next"))


@auth_bp.post("/api/logout")
def logout_api():
    session.clear()
    return jsonify(success=True, redirect=url_for("dashboard.login_view"))


@auth_bp.get("/api/me")
def get_current_user():
    if not g.user:
        return jsonify(authenticated=False), 401
    return jsonify(authenticated=True, user={**g.user.to_dict(), "role": effective_role(g.user)})
