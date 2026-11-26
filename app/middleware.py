from functools import wraps
import logging
import sqlite3 as pyodbc

from flask import session, redirect, url_for, flash, request, jsonify, g

from app.extensions import get_db_connection

# El ID del rol en la base de datos es la fuente de verdad para permisos y navegación.
ROLE_SLUG_BY_ID = {
    1: 'admin',
    2: 'medico',
    3: 'recepcion',
    4: 'paciente',
}

DASHBOARD_BY_ROLE = {
    1: 'views.admin_dashboard',
    2: 'views.doctor_dashboard',
    3: 'views.reception_dashboard',
    4: 'views.paciente_dashboard',
}


def _is_api_request():
    """Indica si la petición pertenece a una ruta API."""
    return request.path.startswith('/api/')


def _unauthenticated_response(message='Sesión expirada o no iniciada'):
    session.clear()
    is_support = request.path.startswith('/api/chat/')
    next_param = 'support' if is_support else 'protected'
    redirect_url = url_for('views.login_page', next=next_param)

    if _is_api_request():
        return jsonify({
            'error': message,
            'redirect': redirect_url,
        }), 401

    return redirect(redirect_url)

def login_required(view):
    """Valida la sesión contra SQLite y sincroniza el rol actual del usuario."""
    @wraps(view)
    def decorated_function(*args, **kwargs):
        user_id = session.get('id_usuario')
        if not user_id:
            return _unauthenticated_response()

        if 'current_user' not in g:
            conn = get_db_connection()
            if conn is None:
                logging.error('No se pudo abrir la base de datos al validar la sesión.')
                if _is_api_request():
                    return jsonify({'error': 'Error de conexión a la base de datos'}), 500
                flash('No se pudo validar la sesión. Inténtelo nuevamente.', 'danger')
                return redirect(url_for('views.login_page'))

            try:
                with conn.cursor() as cursor:
                    cursor.execute(
                        """
                        SELECT u.id_usuario, u.nombre_completo, u.id_rol,
                               r.nombre_rol, m.id_medico, p.id_paciente, u.activo
                        FROM Usuarios u
                        JOIN Roles r ON r.id_rol = u.id_rol
                        LEFT JOIN Medicos m ON m.id_usuario = u.id_usuario
                        LEFT JOIN Pacientes p ON p.id_usuario = u.id_usuario
                        WHERE u.id_usuario = ?
                        """,
                        (user_id,),
                    )
                    row = cursor.fetchone()

                if not row or not row[6]:
                    return _unauthenticated_response('La cuenta no existe o está desactivada.')

                role_id = int(row[2])
                role_slug = ROLE_SLUG_BY_ID.get(role_id)
                if role_slug is None:
                    return _unauthenticated_response('El rol de la cuenta no es válido.')

                g.current_user = {
                    'id_usuario': row[0],
                    'nombre_completo': row[1],
                    'id_rol': role_id,
                    'nombre_rol': row[3],
                    'tipo_usuario': role_slug,
                    'id_medico': row[4],
                    'id_paciente': row[5],
                }

                # Mantener los datos usados por Jinja2 sincronizados con la BD.
                session['id_rol'] = role_id
                session['tipo_usuario'] = role_slug
                session['nombre_completo'] = row[1]
                session['id_medico'] = row[4]
                session['id_paciente'] = row[5]

            except pyodbc.Error as exc:
                logging.exception('Error al validar la sesión del usuario: %s', exc)
                if _is_api_request():
                    return jsonify({'error': 'Error al validar la sesión'}), 500
                flash('No se pudo validar la sesión. Inténtelo nuevamente.', 'danger')
                return redirect(url_for('views.login_page'))
            finally:
                conn.close()

        return view(g.current_user, *args, **kwargs)

    return decorated_function


def role_required(*allowed_roles):
    """Restringe una vista o API a uno o más IDs de rol."""
    allowed = {int(role) for role in allowed_roles}

    def decorator(view):
        @wraps(view)
        def decorated_function(current_user, *args, **kwargs):
            role_id = current_user.get('id_rol')
            if role_id not in allowed:
                if _is_api_request():
                    return jsonify({
                        'error': 'Acceso denegado. No tiene los permisos necesarios.',
                        'required_roles': sorted(allowed),
                        'current_role': role_id,
                    }), 403

                target = DASHBOARD_BY_ROLE.get(role_id, 'views.index')
                flash('No tiene permisos para acceder a esta página.', 'danger')
                return redirect(url_for(target))

            return view(current_user, *args, **kwargs)

        return decorated_function

    return decorator
