import os
from pathlib import Path
from flask import Flask, jsonify, render_template, request
from config import Config
from database.database import db
from routes.auth import auth_bp, seed_demo_user
from routes.dashboard import dashboard_bp
from routes.api import api_bp

def create_app(config_class=Config):
    """Application factory for Q-SHIELD."""
    app = Flask(__name__, template_folder="templates", static_folder="static")
    app.config.from_object(config_class)
    
    # Ensure SQLite instance directory exists
    instance_path = Path(app.config.get("DB_PATH", Path(app.root_path) / "instance" / "qshield.db")).parent
    instance_path.mkdir(parents=True, exist_ok=True)
    
    # Initialize extensions
    db.init_app(app)
    
    # Register blueprints
    app.register_blueprint(auth_bp)
    app.register_blueprint(dashboard_bp)
    app.register_blueprint(api_bp)
    
    @app.before_request
    def protect_writes():
        # Browser clients post same-origin JSON. Permit non-browser JSON clients.
        if request.method == "POST" and request.path.startswith("/api/"):
            if request.headers.get("Sec-Fetch-Site") in ("cross-site", "same-site"):
                return jsonify(success=False, error="Use the Q-SHIELD site to submit requests."), 403
            if not request.is_json and request.endpoint != "auth.logout_api":
                return jsonify(success=False, error="Send a JSON object."), 400

    @app.after_request
    def response_headers(response):
        response.headers["Content-Security-Policy"] = (
            "default-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; "
            "frame-ancestors 'self'; script-src 'self'; style-src 'self'"
        )
        response.headers["X-Content-Type-Options"] = "nosniff"
        response.headers["Referrer-Policy"] = "same-origin"
        response.headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()"
        if request.endpoint != "static":
            response.headers["Cache-Control"] = "no-store"
        return response

    @app.errorhandler(413)
    def request_too_large(error):
        return jsonify(success=False, error="Request too large."), 413

    @app.errorhandler(404)
    def handle_not_found(e):
        if request.path.startswith("/api/"):
            return jsonify({"success": False, "error": "Endpoint not found"}), 404
        return render_template("error.html", error="The requested page was not found."), 404
        
    @app.errorhandler(500)
    def handle_server_error(e):
        app.logger.error(f"Internal server error: {str(e)}")
        if request.path.startswith("/api/"):
            return jsonify({"success": False, "error": "An internal error occurred. Please try again."}), 500
        return render_template("error.html", error="An internal server error occurred."), 500
        
    # Initialize database tables and seed demo user
    with app.app_context():
        db.create_all()
        seed_demo_user()
        
    return app

app = create_app()

if __name__ == "__main__":
    port = int(os.environ.get("PORT", 5000))
    app.run(host="0.0.0.0", port=port, debug=False)

