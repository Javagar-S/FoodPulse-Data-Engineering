from flask import Blueprint
from .analytics import analytics_bp
from .health import health_bp
from .activity import activity_bp

api_v1_bp = Blueprint("api_v1", __name__, url_prefix="/api/v1")
api_v1_bp.register_blueprint(health_bp)
api_v1_bp.register_blueprint(analytics_bp)
api_v1_bp.register_blueprint(activity_bp)


from .auth import auth_bp
api_v1_bp.register_blueprint(auth_bp)
from .menu import menu_bp
api_v1_bp.register_blueprint(menu_bp)
from .ingredients import ingredients_bp
api_v1_bp.register_blueprint(ingredients_bp)
from .recipes import recipes_bp
api_v1_bp.register_blueprint(recipes_bp)

from .inventory import inventory_bp
api_v1_bp.register_blueprint(inventory_bp)
from .sales import sales_bp
api_v1_bp.register_blueprint(sales_bp)
from .dashboard import dashboard_bp
api_v1_bp.register_blueprint(dashboard_bp)
from .imports import imports_bp
api_v1_bp.register_blueprint(imports_bp)

from .menu_management import menu_management_bp

api_v1_bp.register_blueprint(menu_management_bp)

from .stock_management import stock_management_bp

api_v1_bp.register_blueprint(stock_management_bp)

from .data_quality import data_quality_bp

api_v1_bp.register_blueprint(data_quality_bp)

from .settings import settings_bp

api_v1_bp.register_blueprint(settings_bp)

from .settings import guard_pipeline_access

api_v1_bp.before_request(guard_pipeline_access)
