from functools import wraps
from flask import Blueprint, render_template, session, redirect, url_for, request
from ibm.backend import is_ibm_quantum_configured
from routes.validation import SCENARIOS, STATUSES, BACKENDS

dashboard_bp = Blueprint("dashboard", __name__)


def login_required(f):
    @wraps(f)
    def decorated_function(*args, **kwargs):
        if "user_id" not in session:
            view = request.endpoint.rsplit(".", 1)[-1]
            return redirect(url_for("dashboard.login_view", next=view, _anchor="sign-in"))
        return f(*args, **kwargs)
    return decorated_function


@dashboard_bp.route("/")
def index_view():
    destination = "dashboard_view" if "user_id" in session else "login_view"
    return redirect(url_for(f"dashboard.{destination}"))


@dashboard_bp.route("/login")
def login_view():
    if "user_id" in session:
        return redirect(url_for("dashboard.dashboard_view"))
    return render_template("login.html", scenarios=SCENARIOS)


@dashboard_bp.route("/dashboard")
@login_required
def dashboard_view():
    return render_template("dashboard.html")


@dashboard_bp.route("/lab")
@dashboard_bp.route("/quantum-lab")
@login_required
def lab_view():
    return render_template("lab.html")


@dashboard_bp.route("/experiment")
@dashboard_bp.route("/threat-detection")
@login_required
def experiment_view():
    return render_template("experiment.html", scenarios=SCENARIOS, backends=BACKENDS,
                           hardware=session.get("user_role") == "lead_researcher" and is_ibm_quantum_configured())


@dashboard_bp.route("/history")
@login_required
def history_view():
    return render_template("history.html", scenarios=SCENARIOS, statuses=STATUSES)


@dashboard_bp.route("/documentation")
def legacy_reference():
    return redirect(url_for("dashboard.index_view"))
