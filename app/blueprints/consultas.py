from flask import Blueprint, request, jsonify, render_template, session, redirect, url_for
from app.middleware import login_required, role_required
import sqlite3 as pyodbc
import logging
from app.extensions import get_db_connection

consultas_bp = Blueprint('consultas', __name__)

# La consulta médica utiliza la sesión principal autenticada del médico.
@consultas_bp.route('/consultas/login', methods=['GET'])
@login_required
@role_required(2)
def consultas_login_page(current_user):
    return redirect(url_for('consultas.consultas_pacientes_page'))


@consultas_bp.route('/consultas/login', methods=['POST'])
def consultas_login():
    # Se conserva la ruta para responder claramente a clientes antiguos,
    # pero no se concede acceso clínico usando únicamente una cédula.
    return jsonify({
        'error': 'El acceso a consultas requiere iniciar sesión con la cuenta del médico.',
        'redirect': url_for('views.login_page'),
    }), 410


# Página de pacientes asignados
@consultas_bp.route('/consultas/pacientes', methods=['GET'])
@login_required
@role_required(2)
def consultas_pacientes_page(current_user):
    return render_template('doctor_consultas_pacientes.html')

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
                    p.tipo_sangre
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
                    'tipo_sangre': row['tipo_sangre']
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
                "SELECT 1 FROM Citas WHERE id_medico = ? AND id_paciente = ? LIMIT 1",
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
                    (SELECT d.enfermedad_causa FROM Diagnostico d WHERE d.id_cita = c.id_cita ORDER BY d.id_diagnostico DESC LIMIT 1) AS enfermedad_causa,
                    (SELECT d.descripcion_sintomas FROM Diagnostico d WHERE d.id_cita = c.id_cita ORDER BY d.id_diagnostico DESC LIMIT 1) AS descripcion_sintomas,
                    (SELECT strftime('%Y-%m-%d', d.fecha_diagnostico) FROM Diagnostico d WHERE d.id_cita = c.id_cita ORDER BY d.id_diagnostico DESC LIMIT 1) AS fecha_diagnostico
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

# Cerrar sesión
@consultas_bp.route('/consultas/logout', methods=['POST'])
def consultas_logout():
    session.clear()
    return jsonify({'message': 'Sesión cerrada exitosamente', 'redirect': url_for('views.login_page')})
