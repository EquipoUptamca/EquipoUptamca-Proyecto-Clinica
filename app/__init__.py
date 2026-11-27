# app/__init__.py — Flask factory, CSRF, CORS, error handlers
from flask import Flask, render_template
import logging
import os
from flask_cors import CORS
from flask_wtf.csrf import CSRFProtect
from datetime import timedelta

# Import blueprints
from app.blueprints.views import views_bp
from app.blueprints.auth import auth_bp
from app.blueprints.dashboard import dashboard_bp
from app.blueprints.users import users_bp
from app.blueprints.doctors import doctors_bp
from app.blueprints.patients import patients_bp
from app.blueprints.appointments import appointments_bp
from app.blueprints.schedules import schedules_bp
from app.blueprints.consultas import consultas_bp
from app.blueprints.chatbot import chatbot_bp
from app.blueprints.reports import reports_bp
from app.blueprints.asistencia import asistencias_bp
from app.blueprints.user_profile import profile_bp
from app.blueprints.live_chat import live_chat_bp
from app.config import EMAIL_CONFIG

def create_app():
    _BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    app = Flask(
        __name__,
        template_folder=os.path.join(_BASE_DIR, 'templates'),
        static_folder=os.path.join(_BASE_DIR, 'static')
    )
    
    # --- CONFIGURACIÓN DE SEGURIDAD ---
    
    # 1. Clave secreta (SECRET_KEY).
    # En producción (FLASK_ENV=production), es OBLIGATORIA y debe ser persistente.
    # En desarrollo, si no se define, se genera una aleatoria (las sesiones se perderán al reiniciar).
    secret_key = os.environ.get('SECRET_KEY')
    is_prod = os.environ.get('FLASK_ENV', '').lower() == 'production'
    
    if not secret_key:
        if is_prod:
            raise RuntimeError(
                "CRÍTICO: La variable de entorno 'SECRET_KEY' es obligatoria en producción. "
                "No inicies el servidor con FLASK_ENV=production sin definirla."
            )
        # En desarrollo, usamos una clave estable para no invalidar sesiones al recargar
        secret_key = 'medasistencia-dev-secret-key-local'
        app.logger.warning("SECRET_KEY no definida. Usando clave de desarrollo local.")
        
    app.config['SECRET_KEY'] = secret_key
    
    # 2. Configuración de Cookies Seguras (CookieSecurityManager)
    # HttpOnly: previene acceso a la cookie desde JS (mitiga XSS).
    # Secure: la cookie solo se envía sobre HTTPS en producción.
    # SameSite: previene que la cookie se envíe en peticiones cross-site (mitiga CSRF).
    app.config['SESSION_COOKIE_HTTPONLY'] = True
    app.config['SESSION_COOKIE_SECURE'] = True if os.environ.get('FLASK_ENV') == 'production' else False
    app.config['SESSION_COOKIE_SAMESITE'] = 'Lax'
    
    # 3. Configuración de Expiración de Sesión y Recarga de Plantillas
    app.config['PERMANENT_SESSION_LIFETIME'] = timedelta(hours=8)
    app.config['SESSION_REFRESH_EACH_REQUEST'] = True
    app.config['TEMPLATES_AUTO_RELOAD'] = True
    app.jinja_env.auto_reload = True
    
    # 4. Habilitar CORS para endpoints de API
    CORS(app, resources={r"/api/*": {"origins": ["http://127.0.0.1:5000", "http://localhost:5000"]}})
    
    # Configure logging
    log_dir = os.path.join(_BASE_DIR, 'logs')
    os.makedirs(log_dir, exist_ok=True)
    log_file_path = os.path.join(log_dir, 'app.log')
    logging.basicConfig(
        level=logging.INFO,
        format='%(asctime)s - %(name)s - %(levelname)s - %(message)s',
        handlers=[
            # Use an absolute path for the log file to avoid permission errors
            logging.FileHandler(log_file_path, encoding='utf-8'),
            logging.StreamHandler()
        ]
    )
    
    # SMTP desde EMAIL_CONFIG (evita placeholder hardcoded en users.py)
    app.config['SMTP_SERVER'] = EMAIL_CONFIG['smtp_server']
    app.config['SMTP_PORT'] = EMAIL_CONFIG['smtp_port']
    app.config['SMTP_USERNAME'] = EMAIL_CONFIG['sender_email']
    app.config['SMTP_PASSWORD'] = EMAIL_CONFIG['email_password']

    # Register blueprints
    app.register_blueprint(views_bp)
    app.register_blueprint(auth_bp)
    app.register_blueprint(dashboard_bp)
    app.register_blueprint(users_bp)
    app.register_blueprint(doctors_bp)
    app.register_blueprint(patients_bp)
    app.register_blueprint(appointments_bp)
    app.register_blueprint(schedules_bp)
    app.register_blueprint(consultas_bp)
    app.register_blueprint(chatbot_bp)
    app.register_blueprint(reports_bp)
    app.register_blueprint(asistencias_bp) # No change needed here, blueprint name is the same
    app.register_blueprint(profile_bp)
    app.register_blueprint(live_chat_bp)
    
    # 5. Proteger formularios y APIs mutables frente a CSRF
    csrf = CSRFProtect()
    csrf.init_app(app)
    
    # Eximir auth_bp para permitir login/registro sin token CSRF (necesario para JS)
    csrf.exempt(auth_bp)
    # NOTA: Ya NO eximimos los Blueprints de las APIs. 
    # Flask-WTF ahora requiere el token en todas las peticiones POST/PUT/DELETE.
    # Nuestro interceptor en utils.js se encarga de añadirlo automáticamente.

    # Error handlers personalizados
    @app.errorhandler(404)
    def not_found_error(error):
        return render_template('error_404.html'), 404

    @app.errorhandler(500)
    def internal_error(error):
        return render_template('error_500.html'), 500

    return app