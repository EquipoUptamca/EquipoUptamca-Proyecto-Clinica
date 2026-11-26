import smtplib
import logging
import threading
from flask import current_app
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart

def _enviar_correo_bg(destinatario, asunto, cuerpo_html, config):
    """Función interna que se ejecuta en un hilo separado."""
    try:
        smtp_server = config.get('SMTP_SERVER', 'smtp.gmail.com')
        smtp_port = config.get('SMTP_PORT', 587)
        sender_email = config.get('SMTP_USERNAME', '')
        sender_password = config.get('SMTP_PASSWORD', '')
        
        msg = MIMEMultipart()
        msg['From'] = sender_email
        msg['To'] = destinatario
        msg['Subject'] = asunto
        msg.attach(MIMEText(cuerpo_html, 'html', 'utf-8'))
        
        with smtplib.SMTP(smtp_server, smtp_port) as server:
            server.starttls()
            server.login(sender_email, sender_password)
            server.send_message(msg)
        logging.info(f"Correo enviado exitosamente a {destinatario}")
    except Exception as e:
        logging.error(f"Error enviando correo real a {destinatario}: {e}")
        print(f"❌ Error enviando correo real a {destinatario}: {e}")


def enviar_correo(destinatario, asunto, cuerpo_html):
    """
    Punto de entrada unificado.
    - Si ENABLE_EMAILS es False: imprime en consola (Modo Desarrollo).
    - Si ENABLE_EMAILS es True: envía en segundo plano (no alenta la página).
    """
    if not current_app.config.get('ENABLE_EMAILS', False):
        # MODO CONSOLA
        print(f"\n{'='*60}")
        print(f"⚠️  ENVÍO DE CORREO DESACTIVADO (Modo Consola).")
        print(f"Para: {destinatario}")
        print(f"Asunto: {asunto}")
        print(f"{'='*60}")
        print(cuerpo_html)
        print(f"{'='*60}\n")
        return True
        
    # MODO REAL (Segundo plano)
    # Copiamos las variables de configuración necesarias para el hilo
    config_copy = {
        'SMTP_SERVER': current_app.config.get('SMTP_SERVER'),
        'SMTP_PORT': current_app.config.get('SMTP_PORT'),
        'SMTP_USERNAME': current_app.config.get('SMTP_USERNAME'),
        'SMTP_PASSWORD': current_app.config.get('SMTP_PASSWORD'),
    }
    
    thread = threading.Thread(target=_enviar_correo_bg, args=(destinatario, asunto, cuerpo_html, config_copy))
    thread.daemon = True # Para que el hilo muera si se cierra el servidor
    thread.start()
    
    return True
