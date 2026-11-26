import sqlite3
import logging
import os
from app.config import DATABASE_PATH
import datetime as _dt

# ═══════════════════════════════════════════════════════════════
# Converters de SQLite (TIME y DATE → objetos Python nativos)
# ═══════════════════════════════════════════════════════════════

def _time_converter(value):
    if isinstance(value, bytes):
        value = value.decode('utf-8')
    return _dt.time.fromisoformat(value)

def _date_converter(value):
    if isinstance(value, bytes):
        value = value.decode('utf-8')
    return _dt.date.fromisoformat(value)

sqlite3.register_converter("TIME", _time_converter)
sqlite3.register_converter("DATE", _date_converter)

# ═══════════════════════════════════════════════════════════════
# Cursor y Connection con soporte para context manager
# (Python 3.12 no soporta `with conn.cursor() as cursor` nativamente)
# ═══════════════════════════════════════════════════════════════

class CompatCursor:
    """Cursor wrapper que soporta context manager."""
    __slots__ = ('_cursor',)

    def __init__(self, real_cursor):
        self._cursor = real_cursor

    def __getattr__(self, name):
        return getattr(self._cursor, name)

    def __iter__(self):
        return iter(self._cursor)

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc_val, exc_tb):
        # NO cerramos el cursor para permitir usar lastrowid después
        return False

class CompatConnection(sqlite3.Connection):
    """Conexión que devuelve cursores compatibles con el context manager."""
    def cursor(self, *args, **kwargs):
        return CompatCursor(super().cursor(*args, **kwargs))

# ═══════════════════════════════════════════════════════════════
# Conexión a SQLite nativa
# ═══════════════════════════════════════════════════════════════

def get_db_connection():
    """Devuelve una conexión SQLite configurada. None si falla."""
    try:
        conn = sqlite3.connect(
            DATABASE_PATH,
            timeout=10.0,
            detect_types=sqlite3.PARSE_DECLTYPES | sqlite3.PARSE_COLNAMES,
            factory=CompatConnection, # <-- Restaurado
        )
        conn.execute("PRAGMA foreign_keys = ON;")
        conn.execute("PRAGMA journal_mode = WAL;")
        conn.row_factory = sqlite3.Row
        return conn
    except sqlite3.Error as e:
        logging.error(f"Database connection failed: {e}")
        return None

def init_db():
    """Crea la BD y el schema si no existe. Idempotente."""
    from app.schema.init_database import init_database
    init_database()
