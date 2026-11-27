"""Punto único de entrada de MedAsistencia."""
import os
import secrets
import sys
from pathlib import Path

# Evitar UnicodeEncodeError en consolas de Windows (cp1252)
if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')
if hasattr(sys.stderr, 'reconfigure'):
    sys.stderr.reconfigure(encoding='utf-8', errors='replace')

from app import create_app
from app.schema.init_database import init_database

# 1. Asegurar que la carpeta 'instance' exista (para SQLite)
BASE_DIR = Path(__file__).resolve().parent
INSTANCE_DIR = BASE_DIR / 'instance'
INSTANCE_DIR.mkdir(exist_ok=True)

app = create_app()

if __name__ == '__main__':
    # Evita inicializar dos veces la BD cuando Werkzeug activa el reloader.
    if os.environ.get('WERKZEUG_RUN_MAIN') != 'true':
        init_database()

    host = os.getenv('FLASK_HOST', '127.0.0.1')
    port = int(os.getenv('PORT', '5000'))
    
    # 2. DEBUG desactivado por defecto por seguridad.
    # Para activarlo en desarrollo: FLASK_DEBUG=1 python run.py
    debug = os.getenv('FLASK_DEBUG', '0').strip().lower() in {'1', 'true', 'yes'}

    # 3. Advertir sobre la SECRET_KEY
    if not os.environ.get('SECRET_KEY'):
        if not debug:
            print("\n" + "="*60)
            print("⚠️  ADVERTENCIA DE SEGURIDAD: No has definido SECRET_KEY.")
            print("   Flask usará una clave temporal. Las sesiones se cerrarán")
            print("   cada vez que reinicies el servidor.")
            print("   En producción, define SECRET_KEY en tus variables de entorno.")
            print("="*60 + "\n")
    
    app.logger.info('Iniciando MedAsistencia en %s:%s (debug=%s)...', host, port, debug)
    app.run(debug=debug, host=host, port=port)
