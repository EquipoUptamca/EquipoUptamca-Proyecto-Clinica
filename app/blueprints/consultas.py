from flask import Blueprint, request, jsonify, render_template, session, redirect, url_for
from app.middleware import login_required, role_required
import pyodbc
import logging
import re
from app.extensions import get_db_connection

consultas_bp = Blueprint('consultas', __name__)


def _normalize_cedula_full(value):
    return re.sub(r'[\s.\-]', '', str(value or '')).upper()


def _normalize_cedula_digits(value):
    return re.sub(r'\D', '', str(value or ''))


# Pantalla de autorización por cédula del médico para acceder a Historial Clínico
@consultas_bp.route('/consultas/login', methods=['GET'])
@login_required
@role_required(2)
def consultas_login_page(current_user):
    session.pop('consultas_autorizado', None)
    return render_template('doctor_consultas_login.html', current_user=current_user)


@consultas_bp.route('/consultas/login', methods=['POST'])
@login_required
@role_required(2)
def consultas_login(current_user):
    data = request.get_json(silent=True) or {}
    cedula_ingresada = (data.get('cedula') or '').strip()
    if not cedula_ingresada:
        return jsonify({'error': 'Por favor, ingrese su número de cédula para autorizar el acceso.'}), 400

    conn = get_db_connection()
    if not conn:
        return jsonify({'error': 'Error de conexión a la base de datos.'}), 500

    try:
        with conn.cursor() as cursor:
            cursor.execute(
                "SELECT cedula, nombre_completo FROM Usuarios WHERE id_usuario = ? AND activo = 1",
                (current_user.get('id_usuario'),),
            )
            row = cursor.fetchone()
            if not row:
                return jsonify({'error': 'No se encontró el perfil del médico autenticado.'}), 404

            cedula_registrada = (row[0] or '').strip()
            if not cedula_registrada:
                return jsonify({'error': 'Su perfil de usuario no tiene una cédula registrada. Actualícela en Mi Perfil.'}), 400

            input_full = _normalize_cedula_full(cedula_ingresada)
            stored_full = _normalize_cedula_full(cedula_registrada)
            input_digits = _normalize_cedula_digits(cedula_ingresada)
            stored_digits = _normalize_cedula_digits(cedula_registrada)

            matches = (input_full and input_full == stored_full) or (
                input_digits and stored_digits and input_digits == stored_digits
            )

            if not matches:
                return jsonify({
                    'error': 'La cédula ingresada no coincide con la cédula registrada de su cuenta médica.'
                }), 401

            session['consultas_autorizado'] = True
            session['consultas_medico_id'] = current_user.get('id_medico')

            return jsonify({
                'message': f'Autorización verificada. Bienvenido(a), {row[1]}.',
                'redirect': url_for('consultas.consultas_pacientes_page'),
            }), 200
    except pyodbc.Error as exc:
        logging.error(f"Error al verificar cédula en consultas_login: {exc}")
        return jsonify({'error': 'Error al verificar la autorización.'}), 500
    finally:
        conn.close()


# Página de pacientes asignados e historial médico (requiere autorización por cédula)
@consultas_bp.route('/consultas/pacientes', methods=['GET'])
@login_required
@role_required(2)
def consultas_pacientes_page(current_user):
    if not session.get('consultas_autorizado'):
        return redirect(url_for('views.consultas_login'))
    return render_template('doctor_consultas_pacientes.html', current_user=current_user)

# API para obtener pacientes asignados al usuario (por ahora todos los pacientes)
@consultas_bp.route('/api/consultas/pacientes', methods=['GET'])
@login_required
@role_required(2)
def get_pacientes_asignados(current_user):
    id_medico = current_user.get('id_medico')
    if not id_medico:
        return jsonify({'error': 'El usuario no tiene un perfil médico asociado.'}), 403

    conn = get_db_connection()
    if not conn:
        return jsonify({'error': 'Error de conexión a la base de datos'}), 500

    try:
        with conn.cursor() as cursor:
            # Obtener solo los pacientes que tienen o han tenido una cita con el médico logueado
            cursor.execute("""
                SELECT
                    DISTINCT p.id_paciente,
                    u.nombre_completo,
                    p.fecha_nacimiento,
                    u.telefono,
                    u.gmail,
                    u.cedula,
                    p.genero,
                    p.tipo_sangre,
                    p.alergias,
                    p.enfermedades_cronicas,
                    p.contacto_emergencia,
                    p.telefono_emergencia
                FROM Pacientes p
                JOIN Usuarios u ON p.id_usuario = u.id_usuario
                JOIN Citas c ON p.id_paciente = c.id_paciente
                WHERE c.id_medico = ? AND p.estado = 'A'
                ORDER BY u.nombre_completo
            """, (id_medico,))

            pacientes = []
            for row in cursor.fetchall():
                # Calcular edad si hay fecha de nacimiento
                edad = None
                if row['fecha_nacimiento']:
                    from datetime import datetime
                    today = datetime.today()
                    birth_date = row['fecha_nacimiento']
                    edad = today.year - birth_date.year - ((today.month, today.day) < (birth_date.month, birth_date.day))

                paciente = {
                    'id_paciente': row['id_paciente'],
                    'nombre_completo': row['nombre_completo'],
                    'edad': edad,
                    'telefono': row['telefono'],
                    'correo': row['gmail'],
                    'cedula': row['cedula'],
                    'genero': row['genero'],
                    'tipo_sangre': row['tipo_sangre'],
                    'alergias': row['alergias'],
                    'enfermedades_cronicas': row['enfermedades_cronicas'],
                    'contacto_emergencia': row['contacto_emergencia'],
                    'telefono_emergencia': row['telefono_emergencia'],
                }
                pacientes.append(paciente)

            return jsonify(pacientes)
    except pyodbc.Error as e:
        logging.error(f"Error en base de datos: {str(e)}")
        return jsonify({'error': 'Error al obtener pacientes'}), 500
    finally:
        conn.close()

# API para obtener historial médico de un paciente
@consultas_bp.route('/api/consultas/pacientes/<int:id_paciente>/historial', methods=['GET'])
@login_required
@role_required(2)
def get_historial_paciente(current_user, id_paciente):
    id_medico = current_user.get('id_medico')
    if not id_medico:
        return jsonify({'error': 'El usuario no tiene un perfil médico asociado.'}), 403

    # El médico solo puede consultar pacientes con una relación asistencial previa.
    conn = get_db_connection()
    if not conn:
        return jsonify({'error': 'Error de conexión a la base de datos'}), 500

    try:
        with conn.cursor() as cursor:
            cursor.execute(
                "SELECT TOP 1 1 FROM Citas WHERE id_medico = ? AND id_paciente = ?",
                (id_medico, id_paciente),
            )
            if not cursor.fetchone():
                return jsonify({'error': 'No está autorizado para consultar el historial de este paciente.'}), 403

            # Obtener la evolución clínica del paciente asignado, incluyendo diagnósticos.
            cursor.execute("""
                SELECT
                    c.id_cita,
                    c.fecha_cita,
                    c.hora_cita,
                    c.motivo_consulta,
                    c.estado,
                    med_user.nombre_completo as nombre_medico,
                    (SELECT TOP 1 d.enfermedad_causa FROM Diagnostico d WHERE d.id_cita = c.id_cita ORDER BY d.id_diagnostico DESC) AS enfermedad_causa,
                    (SELECT TOP 1 d.descripcion_sintomas FROM Diagnostico d WHERE d.id_cita = c.id_cita ORDER BY d.id_diagnostico DESC) AS descripcion_sintomas,
                    (SELECT TOP 1 CONVERT(VARCHAR(10), d.fecha_diagnostico, 23) FROM Diagnostico d WHERE d.id_cita = c.id_cita ORDER BY d.id_diagnostico DESC) AS fecha_diagnostico
                FROM Citas c
                JOIN Medicos med ON c.id_medico = med.id_medico
                JOIN Usuarios med_user ON med.id_usuario = med_user.id_usuario
                WHERE c.id_paciente = ?
                ORDER BY c.fecha_cita DESC, c.hora_cita DESC
            """, (id_paciente,))

            historial = []
            for row in cursor.fetchall():
                cita = {
                    'id_cita': row[0],
                    'fecha_cita': row[1].strftime('%Y-%m-%d') if row[1] else None,
                    'hora_cita': str(row[2]) if row[2] else None,
                    'motivo_consulta': row[3],
                    'estado': row[4],
                    'nombre_medico': row[5] or 'Sin asignar',
                    'enfermedad_causa': row[6],
                    'descripcion_sintomas': row[7],
                    'fecha_diagnostico': row[8]
                }
                historial.append(cita)

            # Obtener las perfusiones/prescripciones del paciente
            cursor.execute("""
                SELECT
                    pf.id_asignacion,
                    pf.id_perfusion,
                    p.nombre_farmaco,
                    p.dosis_recomendada,
                    pf.dosis_especifica,
                    pf.frecuencia,
                    pf.indicaciones,
                    pf.fecha_asignacion,
                    pf.activo,
                    med_user.nombre_completo as nombre_medico
                FROM PacientesPerfusiones pf
                JOIN Perfusiones p ON pf.id_perfusion = p.id_perfusion
                LEFT JOIN Medicos med ON pf.id_medico = med.id_medico
                LEFT JOIN Usuarios med_user ON med.id_usuario = med_user.id_usuario
                WHERE pf.id_paciente = ?
                ORDER BY pf.fecha_asignacion DESC
            """, (id_paciente,))

            perfusiones = []
            for row in cursor.fetchall():
                perfusion = {
                    'id_asignacion': row[0],
                    'id_perfusion': row[1],
                    'nombre_farmaco': row[2],
                    'dosis_recomendada': row[3],
                    'dosis_especifica': row[4],
                    'frecuencia': row[5],
                    'indicaciones': row[6],
                    'fecha_asignacion': row[7].strftime('%Y-%m-%d %H:%M') if row[7] else None,
                    'activo': bool(row[8]) if row[8] is not None else None,
                    'nombre_medico': row[9] or 'Sin asignar'
                }
                perfusiones.append(perfusion)

            return jsonify({'historial': historial, 'perfusiones': perfusiones})
    except pyodbc.Error as e:
        logging.error(f"Error en base de datos: {str(e)}")
        return jsonify({'error': 'Error al obtener historial médico'}), 500
    finally:
        conn.close()

# API para obtener información del usuario actual
@consultas_bp.route('/api/consultas/user-info', methods=['GET'])
@login_required
@role_required(2)
def get_user_info(current_user):
    conn = get_db_connection()
    if not conn:
        return jsonify({'error': 'Error de conexión a la base de datos'}), 500

    try:
        with conn.cursor() as cursor:
            cursor.execute(
                "SELECT cedula FROM Usuarios WHERE id_usuario = ? AND activo = 1",
                (current_user['id_usuario'],),
            )
            row = cursor.fetchone()
            if not row:
                return jsonify({'error': 'Usuario no encontrado'}), 404

        return jsonify({
            'id_usuario': current_user['id_usuario'],
            'nombre_completo': current_user['nombre_completo'],
            'rol': current_user['id_rol'],
            'cedula': row[0],
        })
    except pyodbc.Error as exc:
        logging.exception('Error al obtener información del médico: %s', exc)
        return jsonify({'error': 'Error al obtener información del usuario'}), 500
    finally:
        conn.close()

# Bloquear / salir del módulo de consultas sin cerrar la sesión principal del médico
@consultas_bp.route('/consultas/logout', methods=['POST'])
def consultas_logout():
    session.pop('consultas_autorizado', None)
    return jsonify({'message': 'Acceso a historial clínico bloqueado correctamente.', 'redirect': url_for('views.consultas_login')})
