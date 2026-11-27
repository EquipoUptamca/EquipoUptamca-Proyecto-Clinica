"""MediBot: chatbot por rol (admin, médico, recepción, paciente) y chatbot público.

Mejoras principales:
- El rol se toma de la sesión validada (no del cliente), evitando respuestas
  equivocadas (antes médicos y pacientes recibían las respuestas de recepción).
- Coincidencia insensible a acentos, mayúsculas y signos de puntuación.
- Selección de la intención más específica (palabras clave multi-término).
- Respuestas con datos en vivo (citas de hoy, próximas citas, médicos de
  turno, búsqueda de pacientes/usuarios, estadísticas) y sugerencias
  contextuales para continuar la conversación.
"""
import html
import logging
import re
import unicodedata
from collections import defaultdict
from datetime import date, datetime

from flask import Blueprint, request, jsonify

from app.extensions import get_db_connection
from app.middleware import login_required
from app.utils.dates import normalize_day_number

chatbot_bp = Blueprint('chatbot', __name__)

MAX_MESSAGE_LENGTH = 500
DAY_NAMES = {1: 'Lunes', 2: 'Martes', 3: 'Miércoles', 4: 'Jueves',
             5: 'Viernes', 6: 'Sábado', 7: 'Domingo'}
MONTH_NAMES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio',
               'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre']
ESTADOS_ACTIVOS = ('pendiente', 'confirmada')


# ═══════════════════════════════════════════════════════════════
# Utilidades
# ═══════════════════════════════════════════════════════════════

def normalize_text(text):
    """Minúsculas, sin acentos ni signos de puntuación y espacios colapsados."""
    text = unicodedata.normalize('NFD', str(text or '').lower())
    text = ''.join(ch for ch in text if unicodedata.category(ch) != 'Mn')
    text = re.sub(r'[^a-z0-9ñ@.\- ]+', ' ', text)
    return re.sub(r'\s+', ' ', text).strip()


def _keyword_score(text, keyword):
    """Devuelve la especificidad del keyword si coincide, o 0.

    Un keyword con '+' exige que todos sus términos aparezcan (en cualquier
    orden). Cada término debe coincidir al inicio de una palabra, así 'cita'
    coincide con 'citas' pero 'ok' no coincide con 'token'.
    """
    parts = [normalize_text(p) for p in keyword.split('+')]
    for part in parts:
        if not part or not re.search(r'(?:^|\s)' + re.escape(part), text):
            return 0
    return sum(len(p) for p in parts) + (len(parts) - 1) * 5


def match_intent(text, intents):
    """Elige la intención cuyo keyword coincidente sea el más específico."""
    best, best_score = None, 0
    for intent in intents:
        for kw in intent['keywords']:
            score = _keyword_score(text, kw)
            if score > best_score:
                best, best_score = intent, score
    return best


def esc(value):
    return html.escape(str(value if value is not None else ''))


def dr_name(name):
    """'Dr/a. Nombre' sin duplicar el prefijo si el nombre ya incluye 'Dr.'/'Dra.'."""
    name = str(name or '').strip()
    if re.match(r'(?i)^dr[a]?\.?\s', name):
        return esc(name)
    return 'Dr/a. ' + esc(name)


def _filter_people(rows, term, fields, limit=5):
    """Filtra filas por coincidencia insensible a acentos y mayúsculas en varios campos."""
    needle = normalize_text(term)
    tokens = needle.split()
    matches = []
    for r in rows:
        haystack = ' '.join(normalize_text(r[f]) for f in fields if r[f])
        if tokens and all(t in haystack for t in tokens):
            matches.append(r)
            if len(matches) >= limit:
                break
    return matches


def fmt_time(value):
    if value is None:
        return '--:--'
    if hasattr(value, 'strftime'):
        return value.strftime('%I:%M %p').lstrip('0')
    text = str(value)
    try:
        return datetime.strptime(text[:5], '%H:%M').strftime('%I:%M %p').lstrip('0')
    except ValueError:
        return text[:5]


def fmt_date(value):
    if value is None:
        return ''
    if isinstance(value, str):
        try:
            value = date.fromisoformat(value[:10])
        except ValueError:
            return value
    if isinstance(value, datetime):
        value = value.date()
    if value == date.today():
        return 'Hoy'
    return f"{DAY_NAMES[value.isoweekday()]} {value.day} de {MONTH_NAMES[value.month - 1]}"


def link(url, label):
    return f'<a href="{url}">{label}</a>'


def reply(text, suggestions=None, action=None, **extra):
    data = {'text': text}
    if suggestions:
        data['suggestions'] = suggestions
    if action:
        data['action'] = action
    data.update(extra)
    return data


def run_query(sql, params=(), one=False):
    """Ejecuta una consulta de solo lectura y cierra la conexión siempre."""
    conn = get_db_connection()
    if not conn:
        raise RuntimeError('Sin conexión a la base de datos')
    try:
        with conn.cursor() as cursor:
            cursor.execute(sql, params)
            return cursor.fetchone() if one else cursor.fetchall()
    finally:
        conn.close()


def scalar(sql, params=()):
    row = run_query(sql, params, one=True)
    return (row[0] or 0) if row else 0


FILLER_WORDS = {'con', 'de', 'por', 'la', 'el', 'cedula', 'nombre', 'llamado', 'llamada', 'a', 'al'}


def extract_search_term(original, triggers):
    """Obtiene el texto (con acentos originales) que sigue a una frase disparadora."""
    raw_words = str(original or '').split()
    for trig in triggers:
        for i in range(1, len(raw_words) + 1):
            if normalize_text(' '.join(raw_words[:i])).endswith(trig):
                rest = raw_words[i:]
                while rest and normalize_text(rest[0]) in FILLER_WORDS:
                    rest = rest[1:]
                term = ' '.join(rest).strip(' :.-¿?¡!"\'')
                if len(term) >= 2:
                    return term
                break
    return None


def safe_handler(fallback_text, suggestions=None):
    """Decorador: si el handler falla (BD caída, etc.) devuelve un texto útil."""
    def decorator(fn):
        def wrapper(*args, **kwargs):
            try:
                return fn(*args, **kwargs)
            except Exception as exc:  # noqa: BLE001 - el chat nunca debe romperse
                logging.error('Chatbot handler %s falló: %s', fn.__name__, exc)
                return reply(fallback_text, suggestions)
        wrapper.__name__ = fn.__name__
        return wrapper
    return decorator


# ═══════════════════════════════════════════════════════════════
# Consultas compartidas
# ═══════════════════════════════════════════════════════════════

def _appointments_list_html(rows, show_doctor=True, show_patient=True):
    items = []
    for r in rows:
        parts = [f"<strong>{fmt_time(r['hora_cita'])}</strong>"]
        if show_patient:
            parts.append(esc(r['paciente']))
        if show_doctor:
            parts.append(f"<small>con {dr_name(r['medico'])}</small>")
        estado = esc(r['estado'] or 'pendiente').capitalize()
        items.append(f"<li>{' '.join(parts)} <span class=\"chat-badge\">{estado}</span></li>")
    return '<ul class="chat-results-list">' + ''.join(items) + '</ul>'


@safe_handler('No pude consultar la agenda en este momento. Revisa la ' + link('/citas', 'Agenda de Citas') + '.')
def today_appointments_all(_user, _text, _raw):
    rows = run_query("""
        SELECT c.hora_cita, c.estado, up.nombre_completo AS paciente, um.nombre_completo AS medico
        FROM Citas c
        JOIN Pacientes p ON p.id_paciente = c.id_paciente
        JOIN Usuarios up ON up.id_usuario = p.id_usuario
        JOIN Medicos m ON m.id_medico = c.id_medico
        JOIN Usuarios um ON um.id_usuario = m.id_usuario
        WHERE c.fecha_cita = ?
        ORDER BY c.hora_cita
    """, (date.today(),))
    if not rows:
        return reply('✅ No hay citas registradas para hoy.',
                     ['Agendar nueva cita', 'Médicos de turno hoy'])
    shown = rows[:8]
    text = f"📋 <strong>Citas de hoy ({len(rows)}):</strong>" + _appointments_list_html(shown)
    if len(rows) > len(shown):
        text += f"…y {len(rows) - len(shown)} más. "
    text += 'Ver todo en la ' + link('/citas', 'Agenda de Citas') + '.'
    return reply(text, ['Médicos de turno hoy', 'Agendar nueva cita', 'Citas pendientes'])


@safe_handler('No pude consultar las citas pendientes ahora mismo.')
def pending_appointments_all(_user, _text, _raw):
    total = scalar("SELECT COUNT(*) FROM Citas WHERE fecha_cita >= ? AND estado IN (?, ?)",
                   (date.today(), *ESTADOS_ACTIVOS))
    hoy = scalar("SELECT COUNT(*) FROM Citas WHERE fecha_cita = ? AND estado IN (?, ?)",
                 (date.today(), *ESTADOS_ACTIVOS))
    return reply(f"📅 Hay <strong>{total}</strong> citas pendientes/confirmadas desde hoy "
                 f"(<strong>{hoy}</strong> para hoy). Gestiónalas en la " + link('/citas', 'Agenda de Citas') + '.',
                 ['Citas de hoy', 'Agendar nueva cita'])


@safe_handler('No pude consultar los horarios. Revisa la sección de horarios médicos.')
def doctors_on_duty_today(_user, _text, _raw):
    today_num = date.today().isoweekday()
    rows = run_query("""
        SELECT u.nombre_completo, m.especialidad, h.dia_semana, h.hora_inicio, h.hora_fin
        FROM Horarios_disponibles h
        JOIN Medicos m ON m.id_medico = h.id_medico
        JOIN Usuarios u ON u.id_usuario = m.id_usuario
        WHERE m.estado = 'A'
    """)
    on_duty = [r for r in rows if normalize_day_number(r['dia_semana']) == today_num]
    on_duty.sort(key=lambda r: str(r['hora_inicio']))
    if not on_duty:
        return reply(f"🩺 No hay médicos con horario asignado para hoy ({DAY_NAMES[today_num]}).",
                     ['Citas de hoy', 'Directorio médico'])
    items = ''.join(
        f"<li><strong>{dr_name(r['nombre_completo'])}</strong> "
        f"<small>({esc(r['especialidad'] or 'General')})</small><br>"
        f"<small>{fmt_time(r['hora_inicio'])} – {fmt_time(r['hora_fin'])}</small></li>"
        for r in on_duty[:10]
    )
    return reply(f"🩺 <strong>Médicos de turno hoy ({DAY_NAMES[today_num]}):</strong>"
                 f"<ul class=\"chat-results-list\">{items}</ul>",
                 ['Citas de hoy', 'Agendar nueva cita'])


@safe_handler('No pude realizar la búsqueda de pacientes ahora mismo.')
def search_patients(_user, _text, raw):
    term = extract_search_term(raw, ['buscar paciente', 'busca paciente', 'buscar al paciente',
                                     'paciente con cedula', 'paciente'])
    if not term or term in ('s', 'es'):
        return reply('🔎 Escribe <strong>"buscar paciente"</strong> seguido del nombre o la cédula. '
                     'Ej.: <em>buscar paciente 12345678</em>.', ['Ver lista de pacientes'],
                     action='render_search', search_kind='paciente')
    rows = run_query("""
        SELECT u.nombre_completo, u.cedula, u.telefono, u.gmail
        FROM Pacientes p
        JOIN Usuarios u ON u.id_usuario = p.id_usuario
        ORDER BY u.nombre_completo
    """)
    rows = _filter_people(rows, term, ('nombre_completo', 'cedula'))
    if not rows:
        return reply(f'No encontré pacientes que coincidan con "<strong>{esc(term)}</strong>".',
                     ['Registrar nuevo paciente', 'Ver lista de pacientes'])
    items = ''.join(
        f"<li><strong>{esc(r['nombre_completo'])}</strong><br>"
        f"<small>Cédula: {esc(r['cedula'] or 'N/A')} | Tel: {esc(r['telefono'] or 'N/A')}</small></li>"
        for r in rows
    )
    return reply(f"Encontré {len(rows)} paciente(s):<ul class=\"chat-results-list\">{items}</ul>"
                 'Más detalles en ' + link('/pacientes', 'Gestión de Pacientes') + '.',
                 ['Agendar nueva cita', 'Citas de hoy'])


@safe_handler('No pude realizar la búsqueda de usuarios ahora mismo.')
def search_users(_user, _text, raw):
    term = extract_search_term(raw, ['buscar usuario', 'busca usuario', 'buscar al usuario'])
    if not term:
        return reply('Claro, puedes buscar un usuario por nombre o cédula a continuación.',
                     action='render_user_search')
    rows = run_query("""
        SELECT u.nombre_completo, u.cedula, r.nombre_rol, u.activo, u.usuario_login
        FROM Usuarios u JOIN Roles r ON r.id_rol = u.id_rol
        ORDER BY u.nombre_completo
    """)
    rows = _filter_people(rows, term, ('nombre_completo', 'cedula', 'usuario_login'))
    if not rows:
        return reply(f'No encontré usuarios que coincidan con "<strong>{esc(term)}</strong>".',
                     ['Buscar usuario', 'Crear nuevo usuario'])
    inactive = ' <span class="chat-badge">Inactivo</span>'
    items = ''.join(
        f"<li><strong>{esc(r['nombre_completo'])}</strong>{'' if r['activo'] else inactive}<br>"
        f"<small>Cédula: {esc(r['cedula'] or 'N/A')} | Rol: {esc(r['nombre_rol'])}</small></li>"
        for r in rows
    )
    return reply(f"He encontrado:<ul class=\"chat-results-list\">{items}</ul>"
                 'Ver más en ' + link('/users', 'Gestión de Usuarios') + '.')


# ═══════════════════════════════════════════════════════════════
# Intenciones comunes a todos los roles autenticados
# ═══════════════════════════════════════════════════════════════

ROLE_LABELS = {'admin': 'Administrador/a', 'medico': 'Dr/a.', 'recepcion': '', 'paciente': ''}


def common_greeting(user, _text, _raw):
    first = (user.get('nombre_completo') or '').split()
    first = esc(first[0]) if first else ''
    hour = datetime.now().hour
    saludo = 'Buenos días' if hour < 12 else ('Buenas tardes' if hour < 19 else 'Buenas noches')
    label = ROLE_LABELS.get(user['tipo_usuario'], '')
    nombre = f"{label} {first}".strip()
    return reply(f"¡{saludo}, {nombre}! 👋 Soy <strong>MediBot</strong>, tu asistente virtual. "
                 "¿En qué puedo ayudarte? Escribe <em>ayuda</em> para ver todo lo que puedo hacer.",
                 ROLE_SUGGESTIONS.get(user['tipo_usuario']))


def common_datetime(_user, _text, _raw):
    now = datetime.now()
    return reply(f"🕒 Hoy es <strong>{DAY_NAMES[now.isoweekday()]} {now.day} de "
                 f"{MONTH_NAMES[now.month - 1]} de {now.year}</strong> y son las "
                 f"<strong>{now.strftime('%I:%M %p').lstrip('0')}</strong>.")


def common_thanks(user, _text, _raw):
    return reply('¡De nada! 😊 Si necesitas algo más, aquí estoy.', ROLE_SUGGESTIONS.get(user['tipo_usuario']))


def common_bye(_user, _text, _raw):
    return reply('¡Hasta luego! 👋 Que tengas un excelente día.')


def common_human(_user, _text, _raw):
    return reply('Te puedo comunicar con un miembro del equipo de soporte en vivo. '
                 'Pulsa el botón de abajo para iniciar la conversación.', action='suggest_human')


def common_profile(_user, _text, _raw):
    return reply('👤 Puedes actualizar tus datos personales, teléfono, correo, foto y contraseña en '
                 + link('/mi_perfil', 'Mi Perfil') + '.')


def common_password(_user, _text, _raw):
    return reply('🔐 Para cambiar tu contraseña ve a ' + link('/mi_perfil', 'Mi Perfil') +
                 ' y usa la sección de seguridad. Si la olvidaste, cierra sesión y usa '
                 '"¿Olvidaste tu contraseña?" en la pantalla de inicio de sesión.')


def common_export(_user, _text, _raw):
    return reply('📤 En las tablas (pacientes, médicos, reportes) usa el botón <strong>Exportar</strong> '
                 'para descargar en <strong>Excel</strong> o <strong>PDF</strong>. Los horarios de un '
                 'médico se exportan a PDF tras seleccionarlo.')


COMMON_INTENTS = [
    {'keywords': ['hola', 'buenos dias', 'buenas tardes', 'buenas noches', 'hey', 'saludos', 'buenas'],
     'handler': common_greeting},
    {'keywords': ['gracias', 'muchas gracias', 'te agradezco', 'genial', 'excelente', 'perfecto'],
     'handler': common_thanks},
    {'keywords': ['adios', 'chao', 'hasta luego', 'nos vemos'], 'handler': common_bye},
    {'keywords': ['que hora', 'hora es', 'que dia', 'fecha de hoy', 'que fecha'], 'handler': common_datetime},
    {'keywords': ['humano', 'agente', 'soporte', 'persona real', 'hablar con alguien', 'contactar'],
     'handler': common_human},
    {'keywords': ['mi perfil', 'perfil', 'mis datos', 'actualizar datos', 'foto de perfil'],
     'handler': common_profile},
    {'keywords': ['contrasena', 'clave', 'password'], 'handler': common_password},
    {'keywords': ['exportar', 'excel', 'pdf', 'descargar'], 'handler': common_export},
]


# ═══════════════════════════════════════════════════════════════
# Administrador
# ═══════════════════════════════════════════════════════════════

@safe_handler('Las estadísticas están disponibles en el ' + link('/admin_dashboard', 'Dashboard') + '.')
def admin_stats(_user, _text, _raw):
    usuarios = scalar("SELECT COUNT(*) FROM Usuarios WHERE activo = 1")
    medicos = scalar("SELECT COUNT(*) FROM Medicos WHERE estado = 'A'")
    pacientes = scalar("SELECT COUNT(*) FROM Pacientes")
    hoy = scalar("SELECT COUNT(*) FROM Citas WHERE fecha_cita = ?", (date.today(),))
    pendientes = scalar("SELECT COUNT(*) FROM Citas WHERE fecha_cita >= ? AND estado IN (?, ?)",
                        (date.today(), *ESTADOS_ACTIVOS))
    return reply("📊 <strong>Resumen del sistema:</strong><ul class=\"chat-results-list\">"
                 f"<li>👥 Usuarios activos: <strong>{usuarios}</strong></li>"
                 f"<li>🩺 Médicos activos: <strong>{medicos}</strong></li>"
                 f"<li>🧑‍🤝‍🧑 Pacientes: <strong>{pacientes}</strong></li>"
                 f"<li>📋 Citas hoy: <strong>{hoy}</strong></li>"
                 f"<li>📅 Citas pendientes: <strong>{pendientes}</strong></li></ul>"
                 'Gráficos detallados en el ' + link('/admin_dashboard', 'Dashboard') + '.',
                 ['Citas de hoy', 'Médicos sin horario', 'Buscar usuario'])


@safe_handler('No pude revisar los horarios. Consulta ' + link('/horarios', 'Gestión de Horarios') + '.')
def admin_doctors_without_schedule(_user, _text, _raw):
    rows = run_query("""
        SELECT u.nombre_completo, m.especialidad
        FROM Medicos m JOIN Usuarios u ON u.id_usuario = m.id_usuario
        WHERE m.estado = 'A'
          AND NOT EXISTS (SELECT 1 FROM Horarios_disponibles h WHERE h.id_medico = m.id_medico)
        ORDER BY u.nombre_completo
    """)
    if not rows:
        return reply('✅ Todos los médicos activos tienen horario asignado.', ['Resumen del sistema'])
    items = ''.join(f"<li>{dr_name(r['nombre_completo'])} <small>({esc(r['especialidad'] or 'Sin especialidad')})</small></li>"
                    for r in rows[:10])
    return reply(f"⚠️ <strong>{len(rows)} médico(s) sin horario:</strong><ul class=\"chat-results-list\">{items}</ul>"
                 'Asígnales uno en ' + link('/horarios', 'Gestión de Horarios') + '.')


@safe_handler('Gestiona los médicos en ' + link('/medicos', 'Gestión de Médicos') + '.')
def admin_doctors(_user, _text, _raw):
    total = scalar("SELECT COUNT(*) FROM Medicos WHERE estado = 'A'")
    return reply(f"🩺 Hay <strong>{total}</strong> médicos activos. Administra sus perfiles, especialidades y "
                 'datos en ' + link('/medicos', 'Gestión de Médicos') + '.',
                 ['¿Cómo registro un médico?', 'Médicos sin horario', 'Médicos de turno hoy'])


@safe_handler('Consulta los pacientes en ' + link('/pacientes', 'Gestión de Pacientes') + '.')
def admin_patients(_user, _text, _raw):
    total = scalar("SELECT COUNT(*) FROM Pacientes")
    return reply(f"🧑‍🤝‍🧑 Hay <strong>{total}</strong> pacientes registrados. Consulta y gestiona sus perfiles en "
                 + link('/pacientes', 'Gestión de Pacientes') + '.', ['Buscar paciente', 'Resumen del sistema'])


ADMIN_INTENTS = [
    {'keywords': ['analiza+agenda', 'analizar+agenda', 'analisis+agenda', 'resumen+agenda',
                  'analiza+citas', 'resumen+citas',
                  'cuantas+citas', 'citas+esta+semana', 'citas+manana'],
        'handler': lambda u, t, r: analyze_appointments(u, t, r)},
    {'keywords': ['estadistica', 'resumen', 'dashboard', 'reporte', 'metricas', 'resumen del sistema'],
     'handler': admin_stats},
    {'keywords': ['buscar usuario', 'busca usuario', 'buscar al usuario', 'encontrar usuario'],
     'handler': search_users},
    {'keywords': ['crear usuario', 'nuevo usuario', 'registrar usuario', 'agregar usuario', 'creo+usuario'],
     'handler': lambda u, t, r: reply('➕ Ve a ' + link('/users', 'Gestión de Usuarios') + ' y pulsa '
                                      '<strong>"Nuevo Usuario"</strong>. Completa nombre, cédula, rol, teléfono y correo.',
                                      ['¿Cómo registro un médico?', 'Buscar usuario'])},
    {'keywords': ['usuario', 'usuarios'],
     'handler': lambda u, t, r: reply('👥 Gestiona cuentas, roles y estados en ' + link('/users', 'Gestión de Usuarios') +
                                      '. También puedo buscar un usuario por ti.', ['Buscar usuario', 'Crear nuevo usuario'],
                                      action='render_user_search')},
    {'keywords': ['registro+medico', 'registrar+medico', 'nuevo medico', 'promover', 'crear+medico'],
     'handler': lambda u, t, r: reply('🩺 <strong>Pasos para registrar un médico:</strong><ol>'
                                      '<li>Crea el usuario con rol <em>Médico</em> en ' + link('/users', 'Usuarios') + '.</li>'
                                      '<li>Ve a ' + link('/medicos', 'Médicos') + ' y pulsa <em>"Nuevo Médico"</em>.</li>'
                                      '<li>Selecciónalo en "Usuario a promover": su teléfono y correo se cargan solos.</li>'
                                      '<li>Indica especialidad y número de colegiado, y guarda.</li></ol>',
                                      ['Médicos sin horario'])},
    {'keywords': ['sin horario', 'medicos sin horario'], 'handler': admin_doctors_without_schedule},
    {'keywords': ['de turno', 'turno hoy', 'disponibles hoy', 'medicos hoy'], 'handler': doctors_on_duty_today},
    {'keywords': ['medico', 'doctor', 'doctores', 'especialista'], 'handler': admin_doctors},
    {'keywords': ['buscar paciente', 'busca paciente'], 'handler': search_patients},
    {'keywords': ['paciente'], 'handler': admin_patients},
    {'keywords': ['horario'],
     'handler': lambda u, t, r: reply('🗓️ Asigna y modifica los horarios de cada médico en ' +
                                      link('/horarios', 'Gestión de Horarios') + '.', ['Médicos sin horario', 'Médicos de turno hoy'])},
    {'keywords': ['citas hoy', 'cita+hoy', 'agenda de hoy', 'agenda+hoy'], 'handler': today_appointments_all},
    {'keywords': ['pendiente', 'citas pendientes'], 'handler': pending_appointments_all},
    {'keywords': ['cita', 'agenda'],
     'handler': lambda u, t, r: reply('📅 Revisa todas las citas en la ' + link('/citas', 'Agenda de Citas') +
                                      ' o crea una en ' + link('/nueva_cita', 'Nueva Cita') + '.', ['Citas de hoy', 'Citas pendientes'])},
    {'keywords': ['asistencia'],
     'handler': lambda u, t, r: reply('🕘 El control de entradas y salidas del personal está en ' +
                                      link('/asistencias', 'Asistencias') + '.')},
    {'keywords': ['ayuda', 'que puedes hacer', 'opciones', 'funciones', 'menu'],
     'handler': lambda u, t, r: reply('🆘 <strong>Puedo ayudarte con:</strong><ul class="chat-results-list">'
                                      '<li>📊 <em>Resumen del sistema</em> con datos en vivo</li>'
                                      '<li>🔎 <em>Buscar usuario Juan</em> / <em>buscar paciente 1234</em></li>'
                                      '<li>📋 <em>Citas de hoy</em> y <em>citas pendientes</em></li>'
                                      '<li>🩺 <em>Médicos de turno hoy</em> / <em>médicos sin horario</em></li>'
                                      '<li>➕ Cómo crear usuarios y registrar médicos</li>'
                                      '<li>📤 Exportar a Excel/PDF</li></ul>', ROLE_SUGGESTIONS['admin'])},
]


# ═══════════════════════════════════════════════════════════════
# Recepción
# ═══════════════════════════════════════════════════════════════

RECEPTION_INTENTS = [
    {'keywords': ['analiza+agenda', 'analizar+agenda', 'analisis+agenda', 'resumen+agenda',
                  'analiza+citas', 'resumen+citas',
                  'cuantas+citas', 'citas+esta+semana', 'citas+manana'],
        'handler': lambda u, t, r: analyze_appointments(u, t, r)},
    {'keywords': ['buscar paciente', 'busca paciente', 'buscar al paciente', 'paciente con cedula'],
     'handler': search_patients},
    {'keywords': ['nuevo paciente', 'crear paciente', 'registrar paciente', 'registro+paciente', 'registro un paciente'],
     'handler': lambda u, t, r: reply('➕ Ve a ' + link('/pacientes', 'Pacientes') + ' y pulsa <strong>"Nuevo Paciente"</strong>. '
                                      'Necesitarás nombre, cédula, fecha de nacimiento y un teléfono de contacto.',
                                      ['Agendar nueva cita', 'Buscar paciente'])},
    {'keywords': ['paciente'],
     'handler': lambda u, t, r: reply('🧑‍🤝‍🧑 Busca, consulta y gestiona pacientes en ' + link('/pacientes', 'Gestión de Pacientes') +
                                      '. También puedo buscar uno: escribe <em>buscar paciente</em> + nombre o cédula.',
                                      ['Buscar paciente', 'Registrar nuevo paciente'], action='render_search', search_kind='paciente')},
    {'keywords': ['nueva cita', 'crear cita', 'agendar', 'programar cita', 'creo+cita', 'reservar'],
     'handler': lambda u, t, r: reply('📝 Agenda una cita desde ' + link('/nueva_cita', 'Nueva Cita') +
                                      ': elige paciente, médico, fecha y hora disponible.', ['Médicos de turno hoy', 'Citas de hoy'])},
    {'keywords': ['cancelar', 'reprogramar', 'cambiar cita', 'mover cita'],
     'handler': lambda u, t, r: reply('🔁 Para cancelar o reprogramar, abre la ' + link('/citas', 'Agenda de Citas') +
                                      ', pulsa sobre la cita en el calendario y usa las opciones de edición o cambio de estado.')},
    {'keywords': ['citas hoy', 'cita+hoy', 'agenda de hoy', 'agenda+hoy', 'agenda del dia'], 'handler': today_appointments_all},
    {'keywords': ['pendiente', 'citas pendientes'], 'handler': pending_appointments_all},
    {'keywords': ['cita', 'agenda', 'calendario'],
     'handler': lambda u, t, r: reply('📅 Puedo mostrarte las <em>citas de hoy</em>, las <em>pendientes</em> o ayudarte a '
                                      '<em>agendar</em>. La agenda completa está en ' + link('/citas', 'Agenda de Citas') + '.',
                                      ['Citas de hoy', 'Citas pendientes', 'Agendar nueva cita'])},
    {'keywords': ['de turno', 'turno', 'disponible', 'medicos hoy', 'quien atiende'], 'handler': doctors_on_duty_today},
    {'keywords': ['horario'],
     'handler': lambda u, t, r: reply('🗓️ Consulta los horarios en ' + link('/horarios_recep', 'Horarios Médicos') +
                                      ' (selecciona un médico; puedes exportarlo a PDF).', ['Médicos de turno hoy'])},
    {'keywords': ['doctor', 'medico', 'directorio', 'especialista', 'telefono', 'correo'],
     'handler': lambda u, t, r: reply('📇 Teléfonos y correos de los médicos, por especialidad, en el ' +
                                      link('/directorio_medico_recep', 'Directorio Médico') + '.', ['Médicos de turno hoy'])},
    {'keywords': ['reporte', 'estadistica'],
     'handler': lambda u, t, r: reply('📈 Genera y exporta reportes en ' + link('/reportes_recepcion', 'Reportes') + '.')},
    {'keywords': ['ayuda', 'que puedes hacer', 'opciones', 'funciones', 'menu'],
     'handler': lambda u, t, r: reply('🆘 <strong>Puedo ayudarte con:</strong><ul class="chat-results-list">'
                                      '<li>📋 <em>Citas de hoy</em> y <em>citas pendientes</em> (datos en vivo)</li>'
                                      '<li>🩺 <em>Médicos de turno hoy</em></li>'
                                      '<li>🔎 <em>Buscar paciente 12345678</em></li>'
                                      '<li>📝 Agendar, cancelar o reprogramar citas</li>'
                                      '<li>➕ Registrar pacientes</li>'
                                      '<li>📇 Directorio médico y reportes</li></ul>', ROLE_SUGGESTIONS['recepcion'])},
]


# ═══════════════════════════════════════════════════════════════
# Médico
# ═══════════════════════════════════════════════════════════════

def _doctor_id(user):
    if user.get('id_medico'):
        return user['id_medico']
    row = run_query("SELECT id_medico FROM Medicos WHERE id_usuario = ?", (user['id_usuario'],), one=True)
    return row[0] if row else None


NO_DOCTOR_PROFILE = reply('❌ No se encontró tu perfil médico. Contacta con administración.', action='suggest_human')


@safe_handler('📅 Puedes ver tu horario en ' + link('/mi-horario', 'Mi Horario') + '.')
def doctor_schedule(user, _text, _raw):
    id_medico = _doctor_id(user)
    if not id_medico:
        return NO_DOCTOR_PROFILE
    rows = run_query("SELECT dia_semana, hora_inicio, hora_fin FROM Horarios_disponibles WHERE id_medico = ?",
                     (id_medico,))
    if not rows:
        return reply('📅 Aún no tienes horario configurado. Consúltalo en ' + link('/mi-horario', 'Mi Horario') +
                     ' o pide a administración que te lo asigne.')
    rows = sorted(rows, key=lambda r: (normalize_day_number(r[0]) or 99, str(r[1])))
    today_num = date.today().isoweekday()
    items = ''
    for r in rows:
        num = normalize_day_number(r[0])
        dia = DAY_NAMES.get(num, esc(r[0]))
        marca = ' <span class="chat-badge">Hoy</span>' if num == today_num else ''
        items += f"<li><strong>{dia}</strong>: {fmt_time(r[1])} – {fmt_time(r[2])}{marca}</li>"
    return reply(f"📅 <strong>Tu horario semanal:</strong><ul class=\"chat-results-list\">{items}</ul>"
                 'Detalle en ' + link('/mi-horario', 'Mi Horario') + '.', ['Mis citas de hoy', 'Mi próxima cita'])


@safe_handler('❌ No pude obtener tus citas. Revisa ' + link('/mis-citas-medico', 'Mis Citas') + '.')
def doctor_today(user, _text, _raw):
    id_medico = _doctor_id(user)
    if not id_medico:
        return NO_DOCTOR_PROFILE
    rows = run_query("""
        SELECT c.hora_cita, c.estado, u.nombre_completo AS paciente, c.motivo_consulta
        FROM Citas c
        JOIN Pacientes p ON p.id_paciente = c.id_paciente
        JOIN Usuarios u ON u.id_usuario = p.id_usuario
        WHERE c.id_medico = ? AND c.fecha_cita = ? AND c.estado <> 'cancelada'
        ORDER BY c.hora_cita
    """, (id_medico, date.today()))
    if not rows:
        return reply('✅ No tienes citas programadas para hoy. ¡Disfruta del día!', ['Mi próxima cita', 'Mi horario'])
    items = ''.join(
        f"<li><strong>{fmt_time(r['hora_cita'])}</strong> {esc(r['paciente'])}"
        f" <span class=\"chat-badge\">{esc(r['estado'] or 'pendiente').capitalize()}</span>"
        + (f"<br><small>{esc(r['motivo_consulta'])[:80]}</small>" if r['motivo_consulta'] else '') + '</li>'
        for r in rows[:10]
    )
    return reply(f"📋 <strong>Tienes {len(rows)} cita(s) hoy:</strong><ul class=\"chat-results-list\">{items}</ul>"
                 'Gestiónalas en ' + link('/mis-citas-medico', 'Mis Citas') + '.', ['Mi próxima cita', 'Mis estadísticas'])


@safe_handler('❌ No pude obtener tu próxima cita.')
def doctor_next(user, _text, _raw):
    id_medico = _doctor_id(user)
    if not id_medico:
        return NO_DOCTOR_PROFILE
    now = datetime.now()
    rows = run_query("""
        SELECT c.fecha_cita, c.hora_cita, u.nombre_completo AS paciente, c.motivo_consulta
        FROM Citas c
        JOIN Pacientes p ON p.id_paciente = c.id_paciente
        JOIN Usuarios u ON u.id_usuario = p.id_usuario
        WHERE c.id_medico = ? AND c.fecha_cita >= ? AND c.estado IN (?, ?)
        ORDER BY c.fecha_cita, c.hora_cita
        LIMIT 20
    """, (id_medico, now.date(), *ESTADOS_ACTIVOS))
    nxt = next((r for r in rows if fmt_date(r['fecha_cita']) != 'Hoy' or str(r['hora_cita'])[:5] >= now.strftime('%H:%M')), None)
    if not nxt:
        return reply('✅ No tienes próximas citas pendientes.', ['Mi horario'])
    motivo = f"<br>Motivo: {esc(nxt['motivo_consulta'])}" if nxt['motivo_consulta'] else ''
    return reply(f"⏭️ <strong>Próxima cita:</strong> {fmt_date(nxt['fecha_cita'])} a las "
                 f"<strong>{fmt_time(nxt['hora_cita'])}</strong> con {esc(nxt['paciente'])}.{motivo}",
                 ['Mis citas de hoy', 'Citas pendientes'])


@safe_handler('❌ No pude obtener tus citas pendientes.')
def doctor_pending(user, _text, _raw):
    id_medico = _doctor_id(user)
    if not id_medico:
        return NO_DOCTOR_PROFILE
    total = scalar("SELECT COUNT(*) FROM Citas WHERE id_medico = ? AND fecha_cita >= ? AND estado IN (?, ?)",
                   (id_medico, date.today(), *ESTADOS_ACTIVOS))
    if not total:
        return reply('✅ No tienes citas pendientes en este momento.')
    return reply(f"📅 <strong>Tienes {total} cita(s) pendientes.</strong> Revisa tu agenda en "
                 + link('/mis-citas-medico', 'Mis Citas') + '.', ['Mi próxima cita', 'Mis citas de hoy'])


@safe_handler('👥 Consulta tus pacientes desde ' + link('/consultas_login', 'Consultas') + '.')
def doctor_patients(user, _text, _raw):
    id_medico = _doctor_id(user)
    if not id_medico:
        return NO_DOCTOR_PROFILE
    total = scalar("SELECT COUNT(DISTINCT id_paciente) FROM Citas WHERE id_medico = ?", (id_medico,))
    return reply(f"👥 Has atendido o tienes agendados a <strong>{total}</strong> paciente(s). "
                 'Consulta sus historiales en ' + link('/consultas_login', 'Consultas de Pacientes') + '.')


@safe_handler('📊 Puedes ver tus estadísticas en tu ' + link('/doctor_dashboard', 'Dashboard') + '.')
def doctor_stats(user, _text, _raw):
    id_medico = _doctor_id(user)
    if not id_medico:
        return NO_DOCTOR_PROFILE
    today = date.today()
    inicio_mes = date(today.year, today.month, 1)
    completadas = scalar("SELECT COUNT(*) FROM Citas WHERE id_medico = ? AND fecha_cita >= ? AND estado = 'completada'",
                         (id_medico, inicio_mes))
    canceladas = scalar("SELECT COUNT(*) FROM Citas WHERE id_medico = ? AND fecha_cita >= ? AND estado = 'cancelada'",
                        (id_medico, inicio_mes))
    pendientes = scalar("SELECT COUNT(*) FROM Citas WHERE id_medico = ? AND fecha_cita >= ? AND estado IN (?, ?)",
                        (id_medico, today, *ESTADOS_ACTIVOS))
    return reply(f"📊 <strong>Tus estadísticas de {MONTH_NAMES[today.month - 1]}:</strong><ul class=\"chat-results-list\">"
                 f"<li>✅ Completadas: <strong>{completadas}</strong></li>"
                 f"<li>❌ Canceladas: <strong>{canceladas}</strong></li>"
                 f"<li>📅 Pendientes: <strong>{pendientes}</strong></li></ul>", ['Mis citas de hoy', 'Mi próxima cita'])


def _appointment_period(text):
    """Interpreta un intervalo acotado para las preguntas de análisis de agenda."""
    today = date.today()
    if 'manana' in text:
        start = today.fromordinal(today.toordinal() + 1)
        return start, start.fromordinal(start.toordinal() + 1), 'mañana'
    if 'semana' in text:
        start = today.fromordinal(today.toordinal() - today.weekday())
        return start, start.fromordinal(start.toordinal() + 7), 'esta semana'
    if 'mes' in text:
        start = today.replace(day=1)
        end = start.replace(year=start.year + 1, month=1) if start.month == 12 else start.replace(month=start.month + 1)
        return start, end, 'este mes'
    return today, today.fromordinal(today.toordinal() + 1), 'hoy'


@safe_handler('No pude analizar la agenda en este momento. Inténtalo de nuevo más tarde.')
def analyze_appointments(user, text, _raw):
    """Resume citas reales y explica el criterio; nunca genera SQL desde el mensaje."""
    role = user.get('tipo_usuario')
    start, end, period_label = _appointment_period(text)
    where = ['c.fecha_cita >= ?', 'c.fecha_cita < ?']
    params = [start, end]

    if role == 'medico':
        doctor_id = _doctor_id(user)
        if not doctor_id:
            return NO_DOCTOR_PROFILE
        where.append('c.id_medico = ?')
        params.append(doctor_id)
    elif role == 'paciente':
        patient_id = _patient_id(user)
        if not patient_id:
            return reply('❌ No se encontró tu perfil de paciente. Contacta con recepción.', action='suggest_human')
        where.append('c.id_paciente = ?')
        params.append(patient_id)

    rows = run_query("""
        SELECT COALESCE(c.estado, 'pendiente') AS estado,
               u.nombre_completo AS medico, COUNT(*) AS total
        FROM Citas c
        JOIN Medicos m ON m.id_medico = c.id_medico
        JOIN Usuarios u ON u.id_usuario = m.id_usuario
        WHERE """ + ' AND '.join(where) + """
        GROUP BY COALESCE(c.estado, 'pendiente'), u.nombre_completo
    """, params)

    total = sum(int(row['total'] or 0) for row in rows)
    end_label = end.fromordinal(end.toordinal() - 1).strftime('%d/%m/%Y')
    if not total:
        return reply(f'🔎 Revisé las citas de <strong>{period_label}</strong> y no encontré registros '
                     f'entre {start.strftime("%d/%m/%Y")} y {end_label}.',
                     ['Citas de hoy', 'Mi próxima cita'] if role in ('medico', 'paciente') else ['Citas de hoy'])

    by_status = defaultdict(int)
    by_doctor = defaultdict(int)
    for row in rows:
        count = int(row['total'] or 0)
        by_status[str(row['estado'] or 'pendiente')] += count
        by_doctor[str(row['medico'] or 'Médico sin nombre')] += count

    status_items = ''.join(
        f'<li>{esc(status.capitalize())}: <strong>{count}</strong></li>'
        for status, count in sorted(by_status.items(), key=lambda item: (-item[1], item[0].lower()))
    )
    result = (f'🧠 <strong>Análisis de agenda — {period_label}</strong>'
              f'<p>Encontré <strong>{total}</strong> cita(s) entre '
              f'{start.strftime("%d/%m/%Y")} y {end_label}.</p>'
              f'<ul class="chat-results-list">{status_items}</ul>')

    if role in ('admin', 'recepcion'):
        busiest_doctor, busiest_count = sorted(by_doctor.items(), key=lambda item: (-item[1], item[0].lower()))[0]
        result += (f'<p><strong>Conclusión:</strong> {esc(busiest_doctor)} tiene más citas '
                   f'en el intervalo ({busiest_count}).</p>')
    else:
        result += '<p><small>El resumen incluye únicamente tus citas, según tu perfil.</small></p>'

    result += '<small>Criterio: conteo de registros de Citas agrupados por estado; '
    result += 'por médico para la comparación.' if role in ('admin', 'recepcion') else 'filtrado por tu perfil.'
    result += '</small>'
    return reply(result, ['Citas de hoy', 'Citas pendientes'] if role in ('admin', 'recepcion')
                 else ['Mis citas de hoy', 'Mi próxima cita'])


DOCTOR_INTENTS = [
    {'keywords': ['analiza+agenda', 'analizar+agenda', 'analisis+agenda', 'resumen+agenda',
                  'analiza+citas', 'resumen+citas',
                  'cuantas+citas', 'citas+esta+semana', 'citas+manana'],
        'handler': lambda u, t, r: analyze_appointments(u, t, r)},
    {'keywords': ['horario', 'mi horario', 'turno', 'cuando trabajo'], 'handler': doctor_schedule},
    {'keywords': ['citas hoy', 'cita+hoy', 'agenda de hoy', 'agenda+hoy', 'hoy'], 'handler': doctor_today},
    {'keywords': ['proxima cita', 'siguiente cita', 'proximo paciente', 'siguiente paciente'], 'handler': doctor_next},
    {'keywords': ['citas pendientes', 'pendiente', 'mis citas', 'cita', 'agenda'], 'handler': doctor_pending},
    {'keywords': ['paciente', 'historial', 'consulta'], 'handler': doctor_patients},
    {'keywords': ['estadistica', 'rendimiento', 'resumen', 'estado'], 'handler': doctor_stats},
    {'keywords': ['asistencia', 'entrada', 'salida', 'marcar'],
     'handler': lambda u, t, r: reply('🕘 Registra tu entrada/salida desde tu ' + link('/doctor_dashboard', 'Dashboard') +
                                      '. Administración revisa el control de asistencias.')},
    {'keywords': ['perfusion', 'farmaco', 'medicamento', 'dosis'],
     'handler': lambda u, t, r: reply('💉 Consulta el catálogo de fármacos y dosis en ' + link('/perfusiones', 'Perfusiones') + '.')},
    {'keywords': ['ayuda', 'que puedes hacer', 'opciones', 'funciones', 'menu'],
     'handler': lambda u, t, r: reply('🆘 <strong>Puedo ayudarte con:</strong><ul class="chat-results-list">'
                                      '<li>📋 <em>Mis citas de hoy</em> (con hora y paciente)</li>'
                                      '<li>⏭️ <em>Mi próxima cita</em></li>'
                                      '<li>📅 <em>Mi horario</em> semanal</li>'
                                      '<li>📊 <em>Mis estadísticas</em> del mes</li>'
                                      '<li>👥 <em>Mis pacientes</em> y 💉 <em>perfusiones</em></li></ul>', ROLE_SUGGESTIONS['medico'])},
]


# ═══════════════════════════════════════════════════════════════
# Paciente
# ═══════════════════════════════════════════════════════════════

def _patient_id(user):
    if user.get('id_paciente'):
        return user['id_paciente']
    row = run_query("SELECT id_paciente FROM Pacientes WHERE id_usuario = ?", (user['id_usuario'],), one=True)
    return row[0] if row else None


@safe_handler('❌ No pude obtener tus citas. Revisa ' + link('/mis_citas_paciente', 'Mis Citas') + '.')
def patient_upcoming(user, _text, _raw):
    id_paciente = _patient_id(user)
    if not id_paciente:
        return reply('❌ No se encontró tu perfil de paciente. Contacta con recepción.', action='suggest_human')
    rows = run_query("""
        SELECT c.fecha_cita, c.hora_cita, c.estado, um.nombre_completo AS medico, m.especialidad
        FROM Citas c
        JOIN Medicos m ON m.id_medico = c.id_medico
        JOIN Usuarios um ON um.id_usuario = m.id_usuario
        WHERE c.id_paciente = ? AND c.fecha_cita >= ? AND c.estado IN (?, ?)
        ORDER BY c.fecha_cita, c.hora_cita
        LIMIT 5
    """, (id_paciente, date.today(), *ESTADOS_ACTIVOS))
    if not rows:
        return reply('📭 No tienes citas próximas. Comunícate con recepción para solicitar una.',
                     ['¿Cómo solicito una cita?', 'Especialidades disponibles'])
    items = ''.join(
        f"<li><strong>{fmt_date(r['fecha_cita'])}</strong> · {fmt_time(r['hora_cita'])}<br>"
        f"<small>{dr_name(r['medico'])} ({esc(r['especialidad'] or 'General')})</small>"
        f" <span class=\"chat-badge\">{esc(r['estado']).capitalize()}</span></li>"
        for r in rows
    )
    return reply(f"📅 <strong>Tus próximas citas:</strong><ul class=\"chat-results-list\">{items}</ul>"
                 'Detalle en ' + link('/mis_citas_paciente', 'Mis Citas') + '.', ['¿Cómo cancelo una cita?'])


@safe_handler('No pude cargar las especialidades en este momento.')
def specialties(_user, _text, _raw):
    rows = run_query("""
        SELECT m.especialidad, COUNT(*) AS total FROM Medicos m
        WHERE m.estado = 'A' AND m.especialidad IS NOT NULL
        GROUP BY m.especialidad ORDER BY m.especialidad
    """)
    if not rows:
        return reply('Por ahora no hay especialidades registradas.')
    items = ''.join(f"<li>{esc(r[0])} <small>({r[1]} médico{'s' if r[1] != 1 else ''})</small></li>" for r in rows)
    return reply(f"🏥 <strong>Especialidades disponibles:</strong><ul class=\"chat-results-list\">{items}</ul>",
                 ['¿Cómo solicito una cita?'])


PATIENT_INTENTS = [
    {'keywords': ['analiza+agenda', 'analizar+agenda', 'analisis+agenda', 'resumen+agenda',
                  'analiza+citas', 'resumen+citas',
                  'cuantas+citas', 'citas+esta+semana', 'citas+manana'],
        'handler': lambda u, t, r: analyze_appointments(u, t, r)},
    {'keywords': ['proxima cita', 'mis citas', 'cita', 'agenda', 'consulta'], 'handler': patient_upcoming},
    {'keywords': ['solicitar', 'pedir cita', 'nueva cita', 'agendar', 'reservar', 'solicito'],
     'handler': lambda u, t, r: reply('📝 Para solicitar una cita comunícate con la recepción del centro médico o usa el '
                                      'soporte en vivo; te asignarán médico, fecha y hora.', ['Especialidades disponibles'],
                                      action='suggest_human')},
    {'keywords': ['cancelar', 'cancelo', 'reprogramar', 'cambiar cita'],
     'handler': lambda u, t, r: reply('🔁 Para cancelar o reprogramar una cita, contacta con recepción con al menos 24 h de '
                                      'anticipación. Puedes escribirles por el soporte en vivo.', action='suggest_human')},
    {'keywords': ['especialidad', 'medico', 'doctor', 'especialista'], 'handler': specialties},
    {'keywords': ['ayuda', 'que puedes hacer', 'opciones', 'funciones', 'menu'],
     'handler': lambda u, t, r: reply('🆘 <strong>Puedo ayudarte con:</strong><ul class="chat-results-list">'
                                      '<li>📅 <em>Mis próximas citas</em></li>'
                                      '<li>🏥 <em>Especialidades disponibles</em></li>'
                                      '<li>📝 Solicitar, cancelar o reprogramar citas</li>'
                                      '<li>👤 Actualizar tu perfil</li></ul>', ROLE_SUGGESTIONS['paciente'])},
]


ROLE_SUGGESTIONS = {
    'admin': ['Resumen del sistema', 'Analiza agenda de hoy', 'Citas de hoy', 'Buscar usuario'],
    'recepcion': ['Analiza agenda de hoy', 'Citas de hoy', 'Médicos de turno hoy', 'Buscar paciente'],
    'medico': ['Analiza mi agenda de hoy', 'Mis citas de hoy', 'Mi próxima cita', 'Mi horario'],
    'paciente': ['Analiza mis citas de hoy', 'Mis próximas citas', 'Especialidades disponibles', 'Actualizar mi perfil'],
}

ROLE_INTENTS = {
    'admin': ADMIN_INTENTS,
    'recepcion': RECEPTION_INTENTS,
    'medico': DOCTOR_INTENTS,
    'paciente': PATIENT_INTENTS,
}


def get_role_response(role, raw_message, current_user):
    text = normalize_text(raw_message)
    # Las intenciones del rol tienen prioridad sobre las comunes ante empates.
    intent = match_intent(text, ROLE_INTENTS.get(role, []) + COMMON_INTENTS)
    if intent:
        return intent['handler'](current_user, text, raw_message)
    return reply('🤔 No estoy seguro de entender tu pregunta. Prueba con una de las sugerencias, escribe '
                 '<em>ayuda</em> o habla con una persona del equipo de soporte.',
                 ROLE_SUGGESTIONS.get(role), action='suggest_human')


# Compatibilidad con código/tests que importaban las funciones anteriores.
def get_admin_response(lc_input, current_user=None):
    return get_role_response('admin', lc_input, current_user or {'tipo_usuario': 'admin'})


def get_reception_response(lc_input, current_user=None):
    return get_role_response('recepcion', lc_input, current_user or {'tipo_usuario': 'recepcion'})


def get_doctor_response(lc_input, current_user):
    return get_role_response('medico', lc_input, current_user)


# ═══════════════════════════════════════════════════════════════
# Chatbot público (página principal / FAQ)
# ═══════════════════════════════════════════════════════════════

PUBLIC_INTENTS = [
    {'keywords': ['hola', 'buenos dias', 'buenas tardes', 'buenas noches', 'hey', 'saludos', 'buenas'],
     'response': reply('¡Hola! 👋 Soy MediBot, tu asistente virtual en MedAsistencia. ¿Qué te gustaría saber?',
                       ['¿Qué es MedAsistencia?', '¿Cómo me registro?', 'Especialidades', '¿Es seguro?'])},
    {'keywords': ['que es', 'plataforma', 'funcionalidad', 'para que sirve', 'medasistencia'],
     'response': reply('MedAsistencia es una plataforma integral para la gestión de centros médicos: pacientes, citas, '
                       'horarios, historiales clínicos y más. Mira la ' + link('/demo', 'demo interactiva') + '.',
                       ['¿Cómo me registro?', '¿Para quién es?', 'Ver precios'])},
    {'keywords': ['para quien', 'roles', 'tipos de usuario', 'quien puede usar'],
     'response': reply('Está diseñada para <strong>Administradores</strong>, <strong>Médicos</strong>, '
                       '<strong>Recepción</strong> y <strong>Pacientes</strong>, cada uno con su propio panel.',
                       ['¿Cómo me registro?', '¿Qué puede hacer un paciente?'])},
    {'keywords': ['puede hacer un paciente', 'paciente'],
     'response': reply('Como paciente puedes consultar tus próximas citas, ver a tus médicos, actualizar tu perfil y '
                       'hablar con soporte desde tu panel personal.', ['¿Cómo me registro?'])},
    {'keywords': ['registrar', 'registro', 'crear cuenta', 'registro+medico', 'inscribir'],
     'response': reply('Haz clic en ' + link('/register', 'Registrarse') + ' y sigue los pasos. Si eres personal médico '
                       'necesitarás un código de seguridad.', ['¿Qué es un código de seguridad?', '¿Es gratis?'])},
    {'keywords': ['codigo de seguridad', 'clave de seguridad', 'obtengo un codigo', 'codigo'],
     'response': reply('El código de seguridad es una clave interna que el centro médico entrega al personal autorizado '
                       '(médicos, recepción, administración). Los pacientes no lo necesitan. Solicítalo a tu administrador.',
                       ['¿Cómo me registro?'])},
    {'keywords': ['iniciar sesion', 'login', 'entrar', 'acceder', 'ingresar'],
     'response': reply('Puedes entrar desde ' + link('/login', 'Iniciar Sesión') + ' con tu usuario y contraseña.',
                       ['Olvidé mi contraseña'])},
    {'keywords': ['olvide', 'contrasena', 'recuperar', 'clave'],
     'response': reply('En ' + link('/login', 'Iniciar Sesión') + ' pulsa <em>"¿Olvidaste tu contraseña?"</em> y te '
                       'enviaremos un enlace de recuperación a tu correo.')},
    {'keywords': ['seguro', 'seguridad', 'privacidad', 'datos personales'],
     'response': reply('La seguridad es prioridad: control de acceso por roles y contraseñas cifradas. Lee nuestra '
                       + link('/privacy', 'Política de Privacidad') + '.', ['¿Qué es MedAsistencia?'])},
    {'keywords': ['precio', 'costo', 'gratis', 'plan', 'cuanto cuesta'],
     'response': reply('El registro para pacientes es gratuito. Para centros médicos ofrecemos planes personalizados; '
                       '¿quieres hablar con nuestro equipo?', ['Ver funcionalidades', 'Hablar con soporte'])},
    {'keywords': ['horario de atencion', 'atienden', 'abierto', 'hora de atencion'],
     'response': reply('Nuestro equipo de soporte atiende de lunes a viernes de 8:00 a.m. a 5:00 p.m. El horario de cada '
                       'médico se gestiona dentro de la plataforma.', ['Hablar con soporte'])},
    {'keywords': ['demo', 'demostracion', 'como funciona', 'probar'],
     'response': reply('Explora la ' + link('/demo', 'demo interactiva') + ' con las funciones de cada rol.',
                       ['¿Cómo me registro?'])},
    {'keywords': ['pregunta frecuente', 'faq', 'dudas'],
     'response': reply('Revisa nuestras ' + link('/faq', 'Preguntas Frecuentes') + '.')},
    {'keywords': ['terminos', 'condiciones'],
     'response': reply('Consulta los ' + link('/terms', 'Términos y Condiciones') + '.')},
    {'keywords': ['soporte', 'contacto', 'humano', 'agente', 'problema', 'hablar con'],
     'response': reply('Puedo comunicarte con una persona del equipo de soporte. Pulsa el botón de abajo.',
                       action='suggest_human')},
    {'keywords': ['gracias', 'genial', 'perfecto', 'entiendo', 'vale'],
     'response': reply('¡De nada! Si tienes otra pregunta, aquí estoy.', ['Ver funcionalidades', 'Ver precios', '¿Es seguro?'])},
    {'keywords': ['adios', 'chao', 'hasta luego'],
     'response': reply('¡Hasta pronto! 👋')},
]


@safe_handler('Tenemos especialistas en diversas áreas. Regístrate para ver el directorio completo.')
def public_specialties():
    rows = run_query("""
        SELECT DISTINCT especialidad FROM Medicos
        WHERE estado = 'A' AND especialidad IS NOT NULL ORDER BY especialidad
    """)
    if not rows:
        return reply('Pronto publicaremos nuestras especialidades disponibles.')
    items = ''.join(f"<li>{esc(r[0])}</li>" for r in rows)
    return reply(f"🏥 <strong>Especialidades disponibles:</strong><ul class=\"chat-results-list\">{items}</ul>",
                 ['¿Cómo me registro?'])


def get_public_response(raw_message):
    text = normalize_text(raw_message)
    if _keyword_score(text, 'especialidad') or _keyword_score(text, 'especialista'):
        return public_specialties()
    intent = match_intent(text, PUBLIC_INTENTS)
    if intent:
        return intent['response']
    return reply("No he entendido tu pregunta. Prueba con alguna sugerencia o habla con una persona.",
                 ['¿Qué es MedAsistencia?', '¿Cómo me registro?', '¿Es seguro?'], action='suggest_human')


# ═══════════════════════════════════════════════════════════════
# Endpoints
# ═══════════════════════════════════════════════════════════════

def _read_message():
    data = request.get_json(silent=True) or {}
    message = str(data.get('message', '')).strip()[:MAX_MESSAGE_LENGTH]
    return message


@chatbot_bp.route('/api/chatbot/response', methods=['POST'])
@login_required
def chatbot_response(current_user):
    """Respuesta del chatbot según el rol real del usuario autenticado."""
    try:
        message = _read_message()
        if not message:
            return jsonify({'text': '📝 Por favor, escribe un mensaje.'}), 400
        role = current_user.get('tipo_usuario') or 'recepcion'
        return jsonify(get_role_response(role, message, current_user))
    except Exception as exc:  # noqa: BLE001
        logging.exception('Error en endpoint chatbot: %s', exc)
        return jsonify({'text': '❌ Error interno del servidor. Por favor, inténtalo de nuevo.'}), 500


@chatbot_bp.route('/api/chatbot/suggestions', methods=['GET'])
@login_required
def chatbot_suggestions(current_user):
    """Sugerencias iniciales para el rol del usuario."""
    return jsonify({'suggestions': ROLE_SUGGESTIONS.get(current_user.get('tipo_usuario'), [])})


@chatbot_bp.route('/api/public-chatbot/response', methods=['POST'])
def public_chatbot_response():
    """Endpoint público para el chatbot de la página principal."""
    try:
        message = _read_message()
        if not message:
            return jsonify({'text': 'Por favor, escribe un mensaje.'}), 400
        return jsonify(get_public_response(message))
    except Exception as exc:  # noqa: BLE001
        logging.exception('Error en endpoint de chatbot público: %s', exc)
        return jsonify({'text': 'Lo siento, estoy teniendo problemas. Inténtalo de nuevo más tarde.'}), 500
