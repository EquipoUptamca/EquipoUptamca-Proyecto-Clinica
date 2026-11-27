import os

# ═══════════════════════════════════════════════════════════════
# Configuración SQL Server (SSMS / Windows Authentication)
# ═══════════════════════════════════════════════════════════════

DB_CONFIG = {
    'server': os.getenv('DB_SERVER', r'RAFAGAMER2004\SQLEXPRESS'),
    'database': os.getenv('DB_NAME', 'MedAsistencia'),
    'driver': os.getenv('DB_DRIVER', ''),  # Se autodetecta en extensions.py si está vacío
    'trusted_connection': os.getenv('DB_TRUSTED_CONNECTION', 'yes'),
    'trust_server_certificate': os.getenv('DB_TRUST_SERVER_CERT', 'yes'),
    'encrypt': os.getenv('DB_ENCRYPT', 'Optional'),
    'username': os.getenv('DB_USER', ''),
    'password': os.getenv('DB_PASSWORD', ''),
}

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
