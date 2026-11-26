"""Helpers de fechas usados por los módulos de agenda y citas."""

import unicodedata

DAY_NAMES = {
    1: 'Lunes',
    2: 'Martes',
    3: 'Miércoles',
    4: 'Jueves',
    5: 'Viernes',
    6: 'Sábado',
    7: 'Domingo',
}


def normalize_day_number(value):
    """Convierte un número o nombre de día español a ISO (lunes=1…domingo=7)."""
    if value is None:
        return None

    try:
        day_number = int(value)
    except (TypeError, ValueError):
        day_number = None

    if day_number is not None:
        return day_number if 1 <= day_number <= 7 else None

    def normalize(value):
        decomposed = unicodedata.normalize('NFKD', str(value).strip().casefold())
        return ''.join(char for char in decomposed if not unicodedata.combining(char))

    candidate = normalize(value)
    for day_number, day_name in DAY_NAMES.items():
        if candidate == normalize(day_name):
            return day_number

    return None
