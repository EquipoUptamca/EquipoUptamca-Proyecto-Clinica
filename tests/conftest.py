import pytest
from app import create_app
from app.extensions import get_db_connection
from app.schema.init_database import init_database


@pytest.fixture
def app():
    """App Flask en modo TESTING (CSRF desactivado)."""
    app = create_app()
    app.config['TESTING'] = True
    app.config['WTF_CSRF_ENABLED'] = False

    with app.app_context():
        init_database()
    yield app


@pytest.fixture
def client(app):
    """Cliente HTTP de tests."""
    return app.test_client()


@pytest.fixture
def db_conn(app):
    """Conexión a la BD de test."""
    with app.app_context():
        conn = get_db_connection()
        yield conn
        conn.close()
