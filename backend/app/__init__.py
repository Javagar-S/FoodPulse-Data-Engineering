from flask_cors import CORS
from flask import Flask

from app.extensions import db, migrate, jwt
from config import Config
from app.api.v1 import api_v1_bp


def create_app():

    app = Flask(__name__)
    app.config.from_object(Config)

    # Root endpoint
    @app.get("/")
    def index():
        return {
            "application": "FoodPulse API",
            "status": "running",
            "frontend": "http://localhost:5173",
            "health": "/api/v1/health"
        }

    # Enable CORS for React frontend
    CORS(
        app,
        resources={
            r"/api/*": {
                "origins": [
                    "http://localhost:5173",
                    "http://127.0.0.1:5173"
                ]
            }
        },
        allow_headers=[
            "Content-Type",
            "Authorization"
        ],
        methods=[
            "GET",
            "POST",
            "PUT",
            "PATCH",
            "DELETE",
            "OPTIONS"
        ],
        supports_credentials=True
    )

    # Initialize database
    db.init_app(app)

    # Import models
    from app import models

    # Initialize migrations
    migrate.init_app(app, db)

    # Initialize JWT
    jwt.init_app(app)

    # Register API blueprint
    app.register_blueprint(api_v1_bp)

    return app