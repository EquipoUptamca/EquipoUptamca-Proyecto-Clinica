import os
import platform

# ═══════════════════════════════════════════════════════════════
# Configuración SQLite (Ubuntu + Windows, sin dependencias externas)
# ═══════════════════════════════════════════════════════════════

# Ruta absoluta al archivo de BD (en la raíz del proyecto)
_PROJECT_ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DATABASE_PATH = os.path.join(_PROJECT_ROOT, "instance", "MedAsistencia.db")

# Switch de seguridad para activar/desactivar envíos reales de correo
ENABLE_EMAILS = os.getenv('ENABLE_EMAILS', 'False').lower() in ('true', '1', 't', 'yes')

# Configuración de email para recuperación de contraseña
EMAIL_CONFIG = {
    'sender_email': os.getenv('EMAIL_SENDER', 'equipo.uptamca.clinica@gmail.com'),
    'smtp_server': os.getenv('SMTP_SERVER', 'smtp.gmail.com'),
    'smtp_port': int(os.getenv('SMTP_PORT', 587)),
    'email_password': os.getenv('EMAIL_PASSWORD', '')
}

# Diccionario de nombres de días
DAY_NAMES = {
    1: 'Lunes',
    2: 'Martes',
    3: 'Miércoles',
    4: 'Jueves',
    5: 'Viernes',
    6: 'Sábado',
    7: 'Domingo'
}
