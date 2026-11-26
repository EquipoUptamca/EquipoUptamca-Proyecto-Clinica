"""Catálogo único de estados del dominio.

Centraliza los valores que la BD guarda y las funciones de normalización
para evitar comparaciones frágiles como `estado != 'Cancelada'` (mayúscula)
cuando la BD guarda `'cancelada'`.
"""

# ── Estados de citas (BD guarda en minúsculas por convención) ──
ESTADO_CITA_PENDIENTE = 'pendiente'
ESTADO_CITA_CONFIRMADA = 'confirmada'
ESTADO_CITA_COMPLETADA = 'completada'
ESTADO_CITA_CANCELADA = 'cancelada'

ESTADOS_CITA_VALIDOS = (
    ESTADO_CITA_PENDIENTE,
    ESTADO_CITA_CONFIRMADA,
    ESTADO_CITA_COMPLETADA,
    ESTADO_CITA_CANCELADA,
)
ESTADOS_CITA_ACTIVOS = (ESTADO_CITA_PENDIENTE, ESTADO_CITA_CONFIRMADA)

# Etiquetas capitalizadas que el frontend espera ver.
ESTADO_CITA_LABEL = {
    ESTADO_CITA_PENDIENTE: 'Pendiente',
    ESTADO_CITA_CONFIRMADA: 'Confirmada',
    ESTADO_CITA_COMPLETADA: 'Completada',
    ESTADO_CITA_CANCELADA: 'Cancelada',
}


def normalize_estado_cita(value):
    """Devuelve el estado en minúsculas validado, o 'pendiente' por defecto.

    Acepta 'Completada', 'COMPLETADA', 'completada' indistintamente.
    """
    if not isinstance(value, str):
        return ESTADO_CITA_PENDIENTE
    lowered = value.strip().lower()
    return lowered if lowered in ESTADOS_CITA_VALIDOS else ESTADO_CITA_PENDIENTE


def estado_cita_label(value):
    """Devuelve el estado con la capitalización que usa el frontend."""
    return ESTADO_CITA_LABEL[normalize_estado_cita(value)]


# ── Estados de asistencia (BD guarda capitalizado por CHECK constraint) ──
ESTADO_ASISTENCIA_PRESENTE = 'Presente'
ESTADO_ASISTENCIA_AUSENTE = 'Ausente'
ESTADO_ASISTENCIA_TARDE = 'Tarde'
ESTADO_ASISTENCIA_JUSTIFICADO = 'Justificado'

ESTADOS_ASISTENCIA_VALIDOS = (
    ESTADO_ASISTENCIA_PRESENTE,
    ESTADO_ASISTENCIA_AUSENTE,
    ESTADO_ASISTENCIA_TARDE,
    ESTADO_ASISTENCIA_JUSTIFICADO,
)

# Variantes históricas que llegaron al backend antes de la unificación.
_ASISTENCIA_ALIASES = {
    'Asistio': ESTADO_ASISTENCIA_PRESENTE,
    'Asistió': ESTADO_ASISTENCIA_PRESENTE,
}


def normalize_estado_asistencia(value):
    """Devuelve el estado con la capitalización que exige el CHECK de la BD."""
    if not isinstance(value, str):
        return ESTADO_ASISTENCIA_PRESENTE
    cleaned = value.strip().capitalize()
    cleaned = _ASISTENCIA_ALIASES.get(cleaned, cleaned)
    return cleaned if cleaned in ESTADOS_ASISTENCIA_VALIDOS else ESTADO_ASISTENCIA_PRESENTE
