"""API del chat de soporte en vivo entre usuarios autenticados y administración."""

import logging
import sqlite3

from flask import Blueprint, jsonify, request

from app.extensions import get_db_connection
from app.middleware import login_required, role_required

live_chat_bp = Blueprint('live_chat', __name__)
logger = logging.getLogger(__name__)

MAX_MESSAGE_LENGTH = 2000
USER_COOLDOWN_MINUTES = 15


def _get_json_payload():
    payload = request.get_json(silent=True)
    return payload if isinstance(payload, dict) else {}


def _db_error_response():
    return jsonify({'error': 'No se pudo conectar con la base de datos.'}), 500


def _serialize_message(row, current_user_id):
    return {
        'id_mensaje': row[0],
        'id_conversacion': row[1],
        'id_remitente': row[2],
        'nombre_remitente': row[3],
        'mensaje': row[4],
        'leido': bool(row[5]),
        'fecha_envio': str(row[6]),
        'propio': int(row[2]) == int(current_user_id),
    }


@live_chat_bp.route('/api/chat/solicitar', methods=['POST'])
@login_required
def solicitar_conversacion(current_user):
    """Devuelve el chat abierto del usuario o crea uno nuevo de forma atómica."""
    conn = get_db_connection()
    if conn is None:
        return _db_error_response()

    user_id = int(current_user['id_usuario'])
    try:
        cursor = conn.cursor()
        cursor.execute('BEGIN IMMEDIATE')

        cursor.execute(
            "SELECT id_conversacion FROM Chat_Conversaciones "
            "WHERE id_usuario = ? AND estado = 'Spam' LIMIT 1",
            (user_id,),
        )
        if cursor.fetchone():
            conn.rollback()
            return jsonify({
                'error': 'Tu acceso al chat de soporte está bloqueado. Contacta con administración por otro canal.'
            }), 403

        cursor.execute(
            "SELECT id_conversacion FROM Chat_Conversaciones "
            "WHERE id_usuario = ? AND estado = 'Abierto' LIMIT 1",
            (user_id,),
        )
        existing = cursor.fetchone()
        if existing:
            conn.commit()
            return jsonify({
                'id_conversacion': existing[0],
                'created': False,
                'estado': 'Abierto',
            }), 200

        cursor.execute(
            "INSERT INTO Chat_Conversaciones (id_usuario, estado) VALUES (?, 'Abierto')",
            (user_id,),
        )
        conversation_id = cursor.lastrowid
        conn.commit()
        return jsonify({
            'id_conversacion': conversation_id,
            'created': True,
            'estado': 'Abierto',
        }), 201

    except sqlite3.Error as exc:
        conn.rollback()
        logger.exception('Error al solicitar conversación de chat: %s', exc)
        return jsonify({'error': 'No se pudo iniciar la conversación.'}), 500
    finally:
        conn.close()


@live_chat_bp.route('/api/chat/enviar', methods=['POST'])
@login_required
def enviar_mensaje(current_user):
    """Envía un mensaje a una conversación abierta y aplica límite anti-spam."""
    payload = _get_json_payload()
    message = payload.get('mensaje')
    conversation_id = payload.get('id_conversacion')

    if not isinstance(message, str) or not message.strip():
        return jsonify({'error': 'El mensaje no puede estar vacío.'}), 400
    message = message.strip()
    if len(message) > MAX_MESSAGE_LENGTH:
        return jsonify({'error': f'El mensaje no puede superar {MAX_MESSAGE_LENGTH} caracteres.'}), 400
    try:
        conversation_id = int(conversation_id)
        if conversation_id <= 0:
            raise ValueError
    except (TypeError, ValueError):
        return jsonify({'error': 'La conversación indicada no es válida.'}), 400

    user_id = int(current_user['id_usuario'])
    is_admin = int(current_user['id_rol']) == 1
    conn = get_db_connection()
    if conn is None:
        return _db_error_response()

    try:
        cursor = conn.cursor()
        cursor.execute('BEGIN IMMEDIATE')
        cursor.execute(
            "SELECT id_usuario, estado FROM Chat_Conversaciones WHERE id_conversacion = ?",
            (conversation_id,),
        )
        conversation = cursor.fetchone()
        if not conversation:
            conn.rollback()
            return jsonify({'error': 'La conversación no existe.'}), 404

        owner_id, status = int(conversation[0]), conversation[1]
        if not is_admin and owner_id != user_id:
            conn.rollback()
            return jsonify({'error': 'No tienes permiso para enviar mensajes en esta conversación.'}), 403
        if status != 'Abierto':
            conn.rollback()
            return jsonify({'error': 'Esta conversación ya no está abierta.'}), 409

        # El límite se aplica a mensajes enviados por usuarios no administradores.
        # BEGIN IMMEDIATE evita que peticiones concurrentes evadan el contador.
        if not is_admin:
            cursor.execute(
                """
                SELECT COUNT(*)
                FROM Chat_Mensajes
                WHERE id_remitente = ?
                  AND fecha_envio >= datetime('now', '-15 minutes')
                """,
                (user_id,),
            )
            recent_count = int(cursor.fetchone()[0])
            if recent_count > 0:
                conn.rollback()
                response = jsonify({
                    'error': 'Para evitar spam, debes esperar 15 minutos entre cada mensaje.',
                    'limit': 1,
                    'window_seconds': 900,
                })
                response.headers['Retry-After'] = '900'
                return response, 429

        cursor.execute(
            """
            INSERT INTO Chat_Mensajes (id_conversacion, id_remitente, mensaje, leido)
            VALUES (?, ?, ?, 0)
            """,
            (conversation_id, user_id, message),
        )
        message_id = cursor.lastrowid

        if is_admin:
            cursor.execute(
                """
                UPDATE Chat_Conversaciones
                SET id_admin_asignado = COALESCE(id_admin_asignado, ?)
                WHERE id_conversacion = ?
                """,
                (user_id, conversation_id),
            )

        conn.commit()
        return jsonify({
            'message': 'Mensaje enviado correctamente.',
            'id_mensaje': message_id,
        }), 201

    except sqlite3.Error as exc:
        conn.rollback()
        logger.exception('Error al enviar mensaje de chat: %s', exc)
        return jsonify({'error': 'No se pudo enviar el mensaje.'}), 500
    finally:
        conn.close()


@live_chat_bp.route('/api/chat/mensajes/<int:id_conversacion>', methods=['GET'])
@login_required
def obtener_mensajes(current_user, id_conversacion):
    """Devuelve historial solo al propietario de la conversación o a un Admin."""
    user_id = int(current_user['id_usuario'])
    is_admin = int(current_user['id_rol']) == 1
    conn = get_db_connection()
    if conn is None:
        return _db_error_response()

    try:
        cursor = conn.cursor()
        cursor.execute(
            "SELECT id_usuario, estado FROM Chat_Conversaciones WHERE id_conversacion = ?",
            (id_conversacion,),
        )
        conversation = cursor.fetchone()
        if not conversation:
            return jsonify({'error': 'La conversación no existe.'}), 404
        if not is_admin and int(conversation[0]) != user_id:
            return jsonify({'error': 'No tienes permiso para consultar esta conversación.'}), 403

        # Marcar como leídos los mensajes recibidos por quien consulta.
        cursor.execute(
            """
            UPDATE Chat_Mensajes
            SET leido = 1
            WHERE id_conversacion = ? AND id_remitente <> ? AND leido = 0
            """,
            (id_conversacion, user_id),
        )
        conn.commit()

        cursor.execute(
            """
            SELECT m.id_mensaje, m.id_conversacion, m.id_remitente,
                   u.nombre_completo, m.mensaje, m.leido, m.fecha_envio
            FROM Chat_Mensajes m
            JOIN Usuarios u ON u.id_usuario = m.id_remitente
            WHERE m.id_conversacion = ?
            ORDER BY m.id_mensaje ASC
            """,
            (id_conversacion,),
        )
        messages = [_serialize_message(row, user_id) for row in cursor.fetchall()]
        return jsonify({
            'id_conversacion': id_conversacion,
            'estado': conversation[1],
            'mensajes': messages,
        }), 200

    except sqlite3.Error as exc:
        conn.rollback()
        logger.exception('Error al recuperar mensajes de chat: %s', exc)
        return jsonify({'error': 'No se pudo recuperar el historial.'}), 500
    finally:
        conn.close()


@live_chat_bp.route('/api/chat/conversaciones', methods=['GET'])
@login_required
@role_required(1)
def listar_conversaciones(current_user):
    """Lista los chats abiertos y los mensajes no leídos de cada usuario."""
    conn = get_db_connection()
    if conn is None:
        return _db_error_response()

    try:
        cursor = conn.cursor()
        cursor.execute(
            """
            SELECT c.id_conversacion, c.id_usuario, u.nombre_completo,
                   c.id_admin_asignado, c.fecha_creacion,
                   COALESCE(MAX(m.fecha_envio), c.fecha_creacion) AS ultima_actividad,
                   SUM(CASE
                       WHEN m.id_mensaje IS NOT NULL
                        AND m.leido = 0
                        AND m.id_remitente = c.id_usuario
                       THEN 1 ELSE 0 END) AS no_leidos
            FROM Chat_Conversaciones c
            JOIN Usuarios u ON u.id_usuario = c.id_usuario
            LEFT JOIN Chat_Mensajes m ON m.id_conversacion = c.id_conversacion
            WHERE c.estado = 'Abierto'
            GROUP BY c.id_conversacion, c.id_usuario, u.nombre_completo,
                     c.id_admin_asignado, c.fecha_creacion
            ORDER BY ultima_actividad DESC, c.id_conversacion DESC
            """
        )
        conversations = [{
            'id_conversacion': row[0],
            'id_usuario': row[1],
            'nombre_usuario': row[2],
            'id_admin_asignado': row[3],
            'fecha_creacion': str(row[4]),
            'ultima_actividad': str(row[5]),
            'no_leidos': int(row[6] or 0),
        } for row in cursor.fetchall()]
        return jsonify({'conversaciones': conversations}), 200

    except sqlite3.Error as exc:
        logger.exception('Error al listar conversaciones de chat: %s', exc)
        return jsonify({'error': 'No se pudieron obtener las conversaciones.'}), 500
    finally:
        conn.close()


@live_chat_bp.route('/api/chat/archivar', methods=['POST'])
@login_required
@role_required(1)
def archivar_conversacion(current_user):
    """
    Archiva una conversación:
    - 'Resuelto': elimina permanentemente la conversación y sus mensajes.
    - 'Spam': marca al usuario como bloqueado (el admin puede desbloquearlo después).
    """
    payload = _get_json_payload()
    try:
        conversation_id = int(payload.get('id_conversacion'))
        if conversation_id <= 0:
            raise ValueError
    except (TypeError, ValueError, OverflowError):
        return jsonify({'error': 'La conversación indicada no es válida.'}), 400

    new_status = payload.get('estado')
    if new_status not in ('Resuelto', 'Spam'):
        return jsonify({'error': 'El estado debe ser Resuelto o Spam.'}), 400

    conn = get_db_connection()
    if conn is None:
        return _db_error_response()

    try:
        cursor = conn.cursor()
        cursor.execute('BEGIN IMMEDIATE')

        cursor.execute(
            "SELECT estado, id_usuario FROM Chat_Conversaciones WHERE id_conversacion = ?",
            (conversation_id,),
        )
        row = cursor.fetchone()
        if not row:
            conn.rollback()
            return jsonify({'error': 'La conversación no existe o ya fue eliminada.'}), 404

        current_state, owner_id = row[0], row[1]
        if current_state != 'Abierto':
            conn.rollback()
            return jsonify({'error': 'La conversación ya fue archivada.'}), 409

        if new_status == 'Resuelto':
            cursor.execute("DELETE FROM Chat_Mensajes WHERE id_conversacion = ?", (conversation_id,))
            cursor.execute("DELETE FROM Chat_Conversaciones WHERE id_conversacion = ?", (conversation_id,))
            conn.commit()
            logger.info(f"Conversación {conversation_id} eliminada permanentemente (Resuelto).")
            return jsonify({
                'message': 'Conversación eliminada permanentemente.',
                'id_conversacion': conversation_id,
                'estado': 'Resuelto',
                'eliminada': True,
                'usuario_bloqueado': False,
            }), 200

        # Spam: marcar como Spam (bloqueo temporal hasta que el admin desbloquee)
        cursor.execute(
            """
            UPDATE Chat_Conversaciones
            SET estado = 'Spam',
                id_admin_asignado = COALESCE(id_admin_asignado, ?)
            WHERE id_conversacion = ?
            """,
            (int(current_user['id_usuario']), conversation_id),
        )
        conn.commit()
        logger.info(f"Usuario {owner_id} marcado como SPAM (bloqueado temporalmente).")
        return jsonify({
            'message': 'Usuario marcado como spam y bloqueado. Puedes desbloquearlo desde "Usuarios bloqueados".',
            'id_conversacion': conversation_id,
            'estado': 'Spam',
            'eliminada': False,
            'usuario_bloqueado': True,
        }), 200

    except sqlite3.Error as exc:
        conn.rollback()
        logger.exception('Error al archivar conversación de chat: %s', exc)
        return jsonify({'error': 'No se pudo archivar la conversación.'}), 500
    finally:
        conn.close()


@live_chat_bp.route('/api/chat/unread_status', methods=['GET'])
@login_required
def unread_status(current_user):
    """Devuelve el conteo de mensajes no leídos y si el usuario está bloqueado."""
    user_id = int(current_user['id_usuario'])
    is_admin = int(current_user['id_rol']) == 1
    conn = get_db_connection()
    if not conn:
        return jsonify({'error': 'Error de conexión'}), 500

    try:
        cursor = conn.cursor()

        if is_admin:
            cursor.execute("""
                SELECT COUNT(*) FROM Chat_Mensajes m
                JOIN Chat_Conversaciones c ON m.id_conversacion = c.id_conversacion
                WHERE c.estado = 'Abierto' AND m.id_remitente != ? AND m.leido = 0
            """, (user_id,))
            unread_count = cursor.fetchone()[0]
            return jsonify({
                'has_unread': unread_count > 0,
                'count': unread_count,
                'id_conversacion': None,
                'blocked': False
            })

        # Verificar si está bloqueado (tiene alguna conversación en 'Spam')
        cursor.execute(
            "SELECT 1 FROM Chat_Conversaciones WHERE id_usuario = ? AND estado = 'Spam' LIMIT 1",
            (user_id,),
        )
        if cursor.fetchone():
            return jsonify({
                'has_unread': False,
                'count': 0,
                'id_conversacion': None,
                'blocked': True
            })

        cursor.execute(
            "SELECT id_conversacion FROM Chat_Conversaciones WHERE id_usuario = ? AND estado = 'Abierto'",
            (user_id,)
        )
        conv = cursor.fetchone()

        if not conv:
            return jsonify({'has_unread': False, 'count': 0, 'id_conversacion': None, 'blocked': False})

        conv_id = conv[0]

        cursor.execute("""
            SELECT COUNT(*) FROM Chat_Mensajes
            WHERE id_conversacion = ? AND id_remitente != ? AND leido = 0
        """, (conv_id, user_id))
        unread_count = cursor.fetchone()[0]

        return jsonify({
            'has_unread': unread_count > 0,
            'count': unread_count,
            'id_conversacion': conv_id,
            'blocked': False
        })
    except Exception as e:
        logger.error(f"Error en unread_status: {e}")
        return jsonify({'error': 'Error interno'}), 500
    finally:
        conn.close()





@live_chat_bp.route('/api/chat/blocked_users', methods=['GET'])
@login_required
@role_required(1)
def listar_usuarios_bloqueados(current_user):
    """Lista los usuarios bloqueados del chat de soporte (estado 'Spam')."""
    conn = get_db_connection()
    if conn is None:
        return _db_error_response()

    try:
        cursor = conn.cursor()
        cursor.execute("""
            SELECT c.id_conversacion, u.id_usuario, u.nombre_completo, u.cedula,
                   c.fecha_creacion
            FROM Chat_Conversaciones c
            JOIN Usuarios u ON c.id_usuario = u.id_usuario
            WHERE c.estado = 'Spam'
            ORDER BY c.fecha_creacion DESC
        """)
        blocked = [{
            'id_conversacion': row[0],
            'id_usuario': row[1],
            'nombre_usuario': row[2],
            'cedula': row[3] or '',
            'fecha_bloqueo': str(row[4])
        } for row in cursor.fetchall()]
        return jsonify({'usuarios': blocked}), 200
    except sqlite3.Error as exc:
        logger.exception('Error al listar usuarios bloqueados: %s', exc)
        return jsonify({'error': 'No se pudieron obtener los usuarios bloqueados.'}), 500
    finally:
        conn.close()


@live_chat_bp.route('/api/chat/unblock', methods=['POST'])
@login_required
@role_required(1)
def desbloquear_usuario(current_user):
    """Desbloquea a un usuario eliminando sus conversaciones en estado 'Spam'."""
    payload = _get_json_payload()
    try:
        id_usuario = int(payload.get('id_usuario'))
        if id_usuario <= 0:
            raise ValueError
    except (TypeError, ValueError, OverflowError):
        return jsonify({'error': 'ID de usuario inválido.'}), 400

    conn = get_db_connection()
    if conn is None:
        return _db_error_response()

    try:
        cursor = conn.cursor()
        cursor.execute('BEGIN IMMEDIATE')

        cursor.execute(
            "SELECT id_conversacion FROM Chat_Conversaciones WHERE id_usuario = ? AND estado = 'Spam'",
            (id_usuario,)
        )
        conv_ids = [r[0] for r in cursor.fetchall()]

        if not conv_ids:
            conn.rollback()
            return jsonify({'error': 'El usuario no está bloqueado actualmente.'}), 404

        placeholders = ','.join('?' * len(conv_ids))
        cursor.execute(f"DELETE FROM Chat_Mensajes WHERE id_conversacion IN ({placeholders})", conv_ids)
        cursor.execute(f"DELETE FROM Chat_Conversaciones WHERE id_conversacion IN ({placeholders})", conv_ids)

        conn.commit()
        logger.info(f"Admin {current_user['id_usuario']} desbloqueó al usuario {id_usuario}.")
        return jsonify({
            'message': 'Usuario desbloqueado exitosamente. Puede volver a usar el chat de soporte.',
            'id_usuario': id_usuario,
            'conversaciones_eliminadas': len(conv_ids)
        }), 200

    except sqlite3.Error as exc:
        conn.rollback()
        logger.exception('Error al desbloquear usuario: %s', exc)
        return jsonify({'error': 'No se pudo desbloquear al usuario.'}), 500
    finally:
        conn.close()

