from flask import Blueprint, request, jsonify, url_for, session, render_template, flash
import pyodbc
import logging
import secrets
from app.extensions import get_db_connection
from app.middleware import ROLE_SLUG_BY_ID
from app.utils.mailer import enviar_correo
from werkzeug.security import generate_password_hash, check_password_hash
import re

auth_bp = Blueprint('auth', __name__)

# API to get roles
@auth_bp.route('/api/roles', methods=['GET'])
def get_roles():
    conn = get_db_connection()
    if not conn:
        return jsonify({'error': 'Database connection failed'}), 500
        
    cursor = None
    try:
        cursor = conn.cursor()
        cursor.execute("SELECT id_rol, nombre_rol FROM Roles ORDER BY id_rol")
        roles = cursor.fetchall()
        
        # Devolver un objeto en lugar de una lista para un acceso más fácil por ID en el frontend
        roles_dict = {r[0]: r[1] for r in roles}
        
        return jsonify(roles_dict)
    except pyodbc.Error as e:
        logging.error(f"Database error in get_roles: {str(e)}")
        return jsonify({'error': 'Failed to fetch roles'}), 500
    finally:
        if cursor: cursor.close()
        if conn: conn.close()

# API para verificar disponibilidad de username
@auth_bp.route('/api/check-username', methods=['GET'])
def check_username():
    username = request.args.get('username')
    if not username:
        return jsonify({'error': 'Username parameter required'}), 400
        
    conn = get_db_connection()
    if not conn:
        return jsonify({'error': 'Database connection failed'}), 500
        
    try:
        with conn.cursor() as cursor:
            cursor.execute("SELECT 1 FROM Usuarios WHERE usuario_login = ?", (username,))
            exists = cursor.fetchone() is not None
            return jsonify({'exists': exists})
    except pyodbc.Error as e:
        logging.error(f"Database error in check_username: {str(e)}")
        return jsonify({'error': 'Error checking username'}), 500
    finally:
        conn.close()

# API para verificar disponibilidad de cédula
@auth_bp.route('/api/check-cedula', methods=['GET'])
def check_cedula():
    cedula = request.args.get('cedula')
    if not cedula:
        return jsonify({'error': 'Cedula parameter required'}), 400
        
    conn = get_db_connection()
    if not conn:
        return jsonify({'error': 'Database connection failed'}), 500
        
    try:
        with conn.cursor() as cursor:
            cursor.execute("SELECT 1 FROM Usuarios WHERE cedula = ?", (cedula,))
            exists = cursor.fetchone() is not None
            return jsonify({'exists': exists})
    except pyodbc.Error as e:
        logging.error(f"Database error in check_cedula: {str(e)}")
        return jsonify({'error': 'Error checking cedula'}), 500
    finally:
        conn.close()

# API para verificar disponibilidad de email
@auth_bp.route('/api/check-email', methods=['GET'])
def check_email():
    email = request.args.get('email')
    if not email:
        return jsonify({'error': 'Email parameter required'}), 400
        
    conn = get_db_connection()
    if not conn:
        return jsonify({'error': 'Database connection failed'}), 500
        
    try:
        with conn.cursor() as cursor:
            cursor.execute("SELECT 1 FROM Usuarios WHERE gmail = ?", (email,))
            exists = cursor.fetchone() is not None
            return jsonify({'exists': exists})
    except pyodbc.Error as e:
        logging.error(f"Database error in check_email: {str(e)}")
        return jsonify({'error': 'Error checking email'}), 500
    finally:
        conn.close()

# API for registration - VERSIÓN ACTUALIZADA
@auth_bp.route('/api/register', methods=['POST'])
def register():
    """Registra una cuenta pública pendiente; nunca asigna roles privilegiados."""
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        return jsonify({'error': 'Solicitud JSON inválida'}), 400

    required_fields = ['nombre_completo', 'usuario_login', 'contraseña', 'cedula', 'gmail']
    missing_fields = [
        field for field in required_fields
        if not isinstance(data.get(field), str) or not data[field].strip()
    ]
    if missing_fields:
        return jsonify({
            'error': 'Faltan campos requeridos',
            'campos_faltantes': missing_fields,
        }), 400

    nombre = data['nombre_completo'].strip()
    username = data['usuario_login'].strip()
    password = data['contraseña']
    cedula = data['cedula'].strip().upper()
    email = data['gmail'].strip().lower()

    if len(username) < 4 or len(username) > 50:
        return jsonify({'error': 'El nombre de usuario debe tener entre 4 y 50 caracteres'}), 400
    if len(nombre) < 5 or len(nombre) > 100:
        return jsonify({'error': 'El nombre completo debe tener entre 5 y 100 caracteres'}), 400
    if len(password) < 8:
        return jsonify({'error': 'La contraseña debe tener al menos 8 caracteres'}), 400
    if not re.fullmatch(r'[VEGJ]-\d{5,9}', cedula, re.IGNORECASE):
        return jsonify({'error': 'Formato de cédula inválido. Use V-12345678'}), 400
    if not re.fullmatch(r'[^\s@]+@[^\s@]+\.[^\s@]+', email):
        return jsonify({'error': 'Formato de email inválido'}), 400

    # El registro público no acepta tipo_usuario ni códigos de rol enviados
    # por el cliente. Los perfiles de personal se crean desde administración.
    role_id = 4
    role_slug = 'paciente'

    try:
        hashed_password = generate_password_hash(
            password,
            method='pbkdf2:sha256',
            salt_length=16,
        )
    except (TypeError, ValueError) as exc:
        logging.error('Error al generar hash de contraseña: %s', exc)
        return jsonify({'error': 'No se pudo procesar la contraseña'}), 500

    conn = get_db_connection()
    if not conn:
        return jsonify({'error': 'Error de conexión con la base de datos'}), 500

    try:
        with conn.cursor() as cursor:
            cursor.execute(
                """
                SELECT TOP 1 usuario_login, cedula, gmail
                FROM Usuarios
                WHERE usuario_login = ? OR cedula = ? OR gmail = ?
                """,
                (username, cedula, email),
            )
            existing = cursor.fetchone()
            if existing:
                if existing[0] == username:
                    field, label = 'usuario_login', 'nombre de usuario'
                elif existing[1] == cedula:
                    field, label = 'cedula', 'cédula'
                else:
                    field, label = 'gmail', 'correo electrónico'
                return jsonify({
                    'error': f'El {label} ya está registrado en el sistema',
                    'field': field,
                }), 409

            token_verificacion = secrets.token_urlsafe(32)
            
            cursor.execute(
                """
                INSERT INTO Usuarios (
                    nombre_completo, usuario_login, contraseña, id_rol,
                    cedula, gmail, tipo_usuario, activo, email_verified, verification_token
                ) VALUES (?, ?, ?, ?, ?, ?, ?, 1, 0, ?)
                """,
                (nombre, username, hashed_password, role_id, cedula, email, role_slug, token_verificacion),
            )
            user_id = cursor.lastrowid
            
            # Crear automáticamente la ficha en la tabla Pacientes
            # para que pueda iniciar sesión en cuanto verifique el correo.
            cursor.execute("INSERT INTO Pacientes (id_usuario, estado) VALUES (?, 'A')", (user_id,))
            
            conn.commit()

            # Enviar correo de verificación
            enlace = url_for('auth.verificar_correo', token=token_verificacion, _external=True)
            cuerpo = f"""
            <h2>Bienvenido a MedAsistencia</h2>
            <p>Hola {nombre},</p>
            <p>Para activar tu cuenta, haz clic en el siguiente enlace:</p>
            <p><a href="{enlace}" style="padding: 10px 20px; background-color: #1a936f; color: white; text-decoration: none; border-radius: 5px;">Verificar mi cuenta</a></p>
            <p>Si no te registraste, ignora este mensaje.</p>
            """
            enviar_correo(email, "Verifica tu cuenta de MedAsistencia", cuerpo)

        flash('Registro exitoso. Por favor revisa tu correo electrónico para verificar tu cuenta.', 'info')
        
        return jsonify({
            'message': 'Registro exitoso.',
            'user_id': user_id,
            'redirect': url_for('views.login_page'),
        }), 201

    except pyodbc.Error as exc:
        conn.rollback()
        logging.exception('Error de base de datos durante el registro: %s', exc)
        return jsonify({'error': 'Error en el registro. Intente nuevamente.'}), 500
    finally:
        conn.close()


@auth_bp.route('/verify-email/<token>', methods=['GET'])
def verificar_correo(token):
    conn = get_db_connection()
    if not conn:
        return "Error de conexión", 500
    try:
        with conn.cursor() as cursor:
            cursor.execute("SELECT id_usuario FROM Usuarios WHERE verification_token = ?", (token,))
            user = cursor.fetchone()
            if user:
                cursor.execute("UPDATE Usuarios SET email_verified = 1, verification_token = NULL WHERE id_usuario = ?", (user['id_usuario'],))
                conn.commit()
                return render_template('auth_verify_success.html')
            else:
                return "Token inválido o ya utilizado.", 400
    finally:
        conn.close()

# API for login - VERSIÓN CORREGIDA
@auth_bp.route('/api/login', methods=['POST'])
def login():
    data = request.get_json(silent=True) or {}
    if not isinstance(data, dict):
        return jsonify({'error': 'Solicitud JSON inválida'}), 400

    required_fields = ['identificador', 'contraseña']
    if any(not isinstance(data.get(field), str) or not data[field].strip() for field in required_fields):
        return jsonify({'error': 'Debe indicar usuario y contraseña.'}), 400

    conn = get_db_connection()
    if not conn:
        return jsonify({'error': 'Error de conexión con la base de datos'}), 500
        
    cursor = None
    try:
        cursor = conn.cursor()
        cursor.execute("""
            SELECT u.id_usuario, u.nombre_completo, u.id_rol, u.contraseña,
                   u.cedula, u.tipo_usuario, u.activo, u.email_verified,
                   u.verification_token,
                   m.id_medico, m.especialidad, m.numero_colegiado,
                   p.id_paciente
            FROM Usuarios u
            LEFT JOIN Medicos m ON u.id_usuario = m.id_usuario
            LEFT JOIN Pacientes p ON u.id_usuario = p.id_usuario
            WHERE u.usuario_login = ? OR u.cedula = ? OR u.gmail = ?
        """, (data['identificador'], data['identificador'], data['identificador']))
        
        user = cursor.fetchone()
        
        if user:
            # Verificar si la cuenta está activa
            if not user['activo']:  # activo field
                return jsonify({'error': 'Cuenta desactivada. Contacte al administrador.'}), 403

            if not user['email_verified'] and user['verification_token']:
                return jsonify({'error': 'Debes verificar tu correo electrónico antes de iniciar sesión.'}), 403
            
            # El ID del rol de la tabla Roles es la fuente de verdad.
            role_id = int(user['id_rol'])
            role_slug = ROLE_SLUG_BY_ID.get(role_id)
            if role_slug is None:
                return jsonify({'error': 'El rol de esta cuenta no es válido.'}), 403

            # Los perfiles de paciente y médico deben existir antes de permitir acceso.
            # Usamos los nombres de las columnas (user['id_paciente']) en lugar de índices.
            if role_id == 4 and user['id_paciente'] is None:
                return jsonify({'error': 'Su cuenta está pendiente de activación por un administrador.'}), 403
            if role_id == 2 and user['id_medico'] is None:
                return jsonify({'error': 'Su cuenta de médico está pendiente de activación por un administrador.'}), 403
                
            password_is_correct = False
            stored_hash = user['contraseña'] or ''
            plain_pwd = data['contraseña']
            try:
                # user['contraseña'] es el campo de la BD.
                password_is_correct = check_password_hash(stored_hash, plain_pwd)
            except (ValueError, TypeError) as e:
                # Si la BD de SQL Server tenía un hash heredado (ej. '$2b$...' de un script SQL antiguo)
                # que Werkzeug no reconoce ("Invalid hash method ''"), verificamos la contraseña por
                # defecto del rol y migramos el hash automáticamente a pbkdf2:sha256.
                logging.warning(f"Hash heredado detectado para user_id {user['id_usuario']}: {e}")
                default_pwd_by_role = {
                    1: 'admin123',
                    2: 'medico123',
                    3: 'recepcion123',
                    4: 'paciente123',
                }
                if plain_pwd == stored_hash or plain_pwd == default_pwd_by_role.get(role_id):
                    password_is_correct = True
                    new_hash = generate_password_hash(plain_pwd, method='pbkdf2:sha256', salt_length=16)
                    cursor.execute(
                        "UPDATE Usuarios SET contraseña = ? WHERE id_usuario = ?",
                        (new_hash, user['id_usuario']),
                    )
                    conn.commit()

            if password_is_correct:
                # --- MEJORAS DE SEGURIDAD DE SESIÓN ---
                # 1. SessionFixationGuard: Regenerar la sesión para evitar fijación.
                # Flask rota la sesión, pero lo hacemos explícito.
                session.clear()
                session.permanent = True # Activar el uso de PERMANENT_SESSION_LIFETIME
                
                # La cookie firmada de Flask, HttpOnly, SameSite y la expiración
                # configurada en la Factory protegen la sesión sin atarla al User-Agent.

                # 3. Guardar datos del usuario en la sesión.
                session['id_usuario'] = user['id_usuario']
                session['nombre_completo'] = user['nombre_completo']
                session['id_rol'] = user['id_rol']
                session['cedula'] = user['cedula']
                session['tipo_usuario'] = role_slug
                session['id_medico'] = user['id_medico']
                session['id_paciente'] = user['numero_colegiado']

                # Redirigir según el rol validado en la tabla Roles.
                redirect_by_role = {
                    1: 'views.admin_dashboard',
                    2: 'views.doctor_dashboard',
                    3: 'views.reception_dashboard',
                    4: 'views.paciente_dashboard',
                }
                redirect_url = url_for(redirect_by_role[role_id])
                    
                return jsonify({
                    'message': 'Inicio de sesión exitoso',
                    'id_usuario': user['id_usuario'],
                    'nombre_completo': user['nombre_completo'],
                    'id_rol': role_id,
                    'cedula': user['cedula'],
                    'tipo_usuario': role_slug,
                    'id_medico': user['id_medico'],
                    'id_paciente': user['numero_colegiado'],
                    'especialidad': user['id_medico'],
                    'numero_colegiado': user['especialidad'],
                    'redirect': redirect_url
                }), 200
            else:
                return jsonify({'error': 'Credenciales inválidas'}), 401
        else:
            return jsonify({'error': 'Usuario no encontrado'}), 404
            
    except pyodbc.Error as e:
        logging.error(f"Error de base de datos en login: {str(e)}")
        return jsonify({'error': 'Error en el inicio de sesión'}), 500
    finally:
        if cursor: cursor.close()
        if conn: conn.close()