import datetime as _dt
import logging
import re
import sqlite3
import pyodbc
from app.config import DB_CONFIG

# ═══════════════════════════════════════════════════════════════
# Excepciones compatibles con pyodbc y sqlite3
# ═══════════════════════════════════════════════════════════════

class CompatDatabaseError(pyodbc.Error, sqlite3.Error):
    """Error de base de datos atrapable tanto por pyodbc.Error como sqlite3.Error."""


class CompatIntegrityError(pyodbc.IntegrityError, sqlite3.IntegrityError, CompatDatabaseError):
    """Error de integridad atrapable por pyodbc.IntegrityError y sqlite3.IntegrityError."""


# Columnas de tipo fecha/hora conocidas para normalizar si algún driver ODBC devuelve str
_DATE_COLS = {'fecha_cita', 'fecha_nacimiento', 'fecha'}
_TIME_COLS = {'hora_cita', 'hora_inicio', 'hora_fin', 'hora_entrada', 'hora_salida'}
_DATETIME_COLS = {
    'fecha_creacion', 'fecha_actualizacion', 'fecha_asignacion',
    'fecha_envio', 'expiration', 'created_at'
}


def _normalize_cell(col_name, value):
    if value is None or not isinstance(value, str):
        return value
    col_lower = (col_name or '').lower()
    try:
        if col_lower in _DATE_COLS and len(value) >= 10:
            return _dt.date.fromisoformat(value[:10])
        if col_lower in _TIME_COLS and ':' in value:
            # Soportar 'HH:MM', 'HH:MM:SS' y 'HH:MM:SS.fffffff'
            parts = value.split('.')[0]
            return _dt.time.fromisoformat(parts)
        if col_lower in _DATETIME_COLS and len(value) >= 19:
            return _dt.datetime.fromisoformat(value[:19].replace(' ', 'T'))
    except ValueError:
        pass
    return value


class CompatRow:
    """
    Fila compatible simultáneamente con pyodbc.Row y sqlite3.Row:
    - Acceso por índice numérico o slice: row[0], row[1:3]
    - Acceso por nombre de columna (case-insensitive): row['id_cita']
    - Acceso por atributo: row.id_cita
    - Desempaquetado e iteración: a, b = row; dict(cursor.fetchall())
    """
    __slots__ = ('_values', '_col_map')

    def __init__(self, columns, raw_row):
        values = []
        col_map = {}
        for idx, col_name in enumerate(columns):
            val = _normalize_cell(col_name, raw_row[idx])
            values.append(val)
            if col_name:
                col_map[col_name] = val
                col_map[col_name.lower()] = val
        self._values = tuple(values)
        self._col_map = col_map

    def __getitem__(self, key):
        if isinstance(key, (int, slice)):
            return self._values[key]
        if isinstance(key, str):
            if key in self._col_map:
                return self._col_map[key]
            low = key.lower()
            if low in self._col_map:
                return self._col_map[low]
            raise KeyError(key)
        raise TypeError(f"Índice de fila no soportado: {type(key)!r}")

    def __getattr__(self, name):
        if name in self._col_map:
            return self._col_map[name]
        low = name.lower()
        if low in self._col_map:
            return self._col_map[low]
        raise AttributeError(f"La fila no tiene la columna '{name}'")

    def __len__(self):
        return len(self._values)

    def __iter__(self):
        return iter(self._values)

    def __repr__(self):
        return repr(self._values)


def _translate_sqlite_to_tsql(sql):
    """
    Traduce expresiones residuales de SQLite a T-SQL (SQL Server) para mantener
    compatibilidad total en todas las consultas del sistema.
    """
    trimmed = sql.strip()
    upper = trimmed.upper()

    if upper in ('BEGIN IMMEDIATE', 'BEGIN', 'BEGIN TRANSACTION') or upper.startswith('PRAGMA '):
        return None

    # Reemplazar funciones de fecha/hora de SQLite si aparecen
    out = sql
    out = re.sub(
        r"date\(\s*'now'\s*,\s*'localtime'\s*\)",
        "CAST(GETDATE() AS DATE)",
        out,
        flags=re.IGNORECASE,
    )
    out = re.sub(
        r"date\(\s*'now'\s*,\s*'-7 days'\s*\)",
        "DATEADD(day, -7, CAST(GETDATE() AS DATE))",
        out,
        flags=re.IGNORECASE,
    )
    out = re.sub(
        r"date\(\s*'now'\s*,\s*'start of month'\s*\)",
        "DATEFROMPARTS(YEAR(GETDATE()), MONTH(GETDATE()), 1)",
        out,
        flags=re.IGNORECASE,
    )
    out = re.sub(
        r"date\(\s*'now'\s*\)",
        "CAST(GETDATE() AS DATE)",
        out,
        flags=re.IGNORECASE,
    )
    out = re.sub(
        r"datetime\(\s*'now'\s*,\s*'-15 minutes'\s*\)",
        "DATEADD(minute, -15, GETDATE())",
        out,
        flags=re.IGNORECASE,
    )
    out = re.sub(
        r"strftime\(\s*'%Y-%m-%d'\s*,\s*([^)]+)\)",
        r"CONVERT(VARCHAR(10), \1, 23)",
        out,
        flags=re.IGNORECASE,
    )
    out = re.sub(
        r"strftime\(\s*'%Y-%m-%d %H:%M:%S'\s*,\s*([^)]+)\)",
        r"CONVERT(VARCHAR(19), \1, 120)",
        out,
        flags=re.IGNORECASE,
    )
    out = re.sub(
        r"strftime\(\s*'%H:%M:%S'\s*,\s*([^)]+)\)",
        r"CONVERT(VARCHAR(8), \1, 108)",
        out,
        flags=re.IGNORECASE,
    )
    out = re.sub(
        r"\bdate\(\s*(\?|[a-zA-Z_][a-zA-Z0-9_.]*)\s*\)",
        r"CAST(\1 AS DATE)",
        out,
        flags=re.IGNORECASE,
    )
    out = re.sub(
        r"\btime\(\s*(\?|[a-zA-Z_][a-zA-Z0-9_.]*)\s*\)",
        r"CAST(\1 AS TIME(0))",
        out,
        flags=re.IGNORECASE,
    )

    # Traducir LIMIT N final (cuando no es LIMIT ? OFFSET ?) a SELECT TOP N
    limit_match = re.search(r"\bLIMIT\s+(\d+)\s*;?\s*$", out, flags=re.IGNORECASE)
    if limit_match and "OFFSET" not in out.upper():
        n = limit_match.group(1)
        out = out[:limit_match.start()]
        out = re.sub(
            r"^(\s*SELECT\s+(?:DISTINCT\s+)?)",
            rf"\1TOP {n} ",
            out,
            count=1,
            flags=re.IGNORECASE,
        )

    return out


class CompatCursor:
    """Cursor wrapper sobre pyodbc.Cursor con soporte para context manager, lastrowid y CompatRow."""
    __slots__ = ('_cursor', '_lastrowid', '_rowcount', '_columns')

    def __init__(self, real_cursor):
        self._cursor = real_cursor
        self._lastrowid = None
        self._rowcount = -1
        self._columns = ()

    @property
    def lastrowid(self):
        return self._lastrowid

    @property
    def rowcount(self):
        return self._rowcount

    @property
    def description(self):
        return self._cursor.description

    def _update_columns(self):
        desc = self._cursor.description
        if desc:
            self._columns = tuple(col[0] for col in desc)
        else:
            self._columns = ()

    def _wrap_row(self, row):
        if row is None:
            return None
        return CompatRow(self._columns, row)

    def execute(self, sql, *params):
        translated = _translate_sqlite_to_tsql(sql)
        if translated is None:
            self._rowcount = 0
            return self

        # pyodbc acepta una secuencia o argumentos posicionales
        try:
            if len(params) == 1 and isinstance(params[0], (list, tuple)):
                self._cursor.execute(translated, tuple(params[0]))
            elif params:
                self._cursor.execute(translated, *params)
            else:
                self._cursor.execute(translated)

            self._rowcount = self._cursor.rowcount
            self._update_columns()

            # Si fue un INSERT, recuperar el ID autogenerado (IDENTITY) para cursor.lastrowid
            if translated.lstrip().upper().startswith('INSERT'):
                try:
                    id_row = self._cursor.execute("SELECT CAST(@@IDENTITY AS INT)").fetchone()
                    self._lastrowid = int(id_row[0]) if id_row and id_row[0] is not None else None
                except pyodbc.Error:
                    self._lastrowid = None

            return self
        except pyodbc.IntegrityError as exc:
            raise CompatIntegrityError(*exc.args) from exc
        except pyodbc.Error as exc:
            raise CompatDatabaseError(*exc.args) from exc

    def fetchone(self):
        try:
            return self._wrap_row(self._cursor.fetchone())
        except pyodbc.Error as exc:
            raise CompatDatabaseError(*exc.args) from exc

    def fetchall(self):
        try:
            rows = self._cursor.fetchall()
            return [CompatRow(self._columns, r) for r in rows]
        except pyodbc.Error as exc:
            raise CompatDatabaseError(*exc.args) from exc

    def fetchmany(self, size=None):
        try:
            rows = self._cursor.fetchmany(size) if size is not None else self._cursor.fetchmany()
            return [CompatRow(self._columns, r) for r in rows]
        except pyodbc.Error as exc:
            raise CompatDatabaseError(*exc.args) from exc

    def close(self):
        try:
            self._cursor.close()
        except pyodbc.Error:
            pass

    def __iter__(self):
        return iter(self.fetchall())

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc_val, exc_tb):
        return False


class CompatConnection:
    """Wrapper sobre pyodbc.Connection que entrega cursores CompatCursor."""
    __slots__ = ('_conn',)

    def __init__(self, real_conn):
        self._conn = real_conn

    def cursor(self, *args, **kwargs):
        return CompatCursor(self._conn.cursor(*args, **kwargs))

    def execute(self, sql, *params):
        cur = self.cursor()
        return cur.execute(sql, *params)

    def commit(self):
        try:
            self._conn.commit()
        except pyodbc.Error as exc:
            raise CompatDatabaseError(*exc.args) from exc

    def rollback(self):
        try:
            self._conn.rollback()
        except pyodbc.Error:
            pass

    def close(self):
        try:
            self._conn.close()
        except pyodbc.Error:
            pass

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc_val, exc_tb):
        if exc_type:
            self.rollback()
        else:
            self.commit()
        return False


# ═══════════════════════════════════════════════════════════════
# Conexión a SQL Server con autodetección de Driver ODBC
# ═══════════════════════════════════════════════════════════════

def _detect_odbc_driver():
    configured = (DB_CONFIG.get('driver') or '').strip()
    if configured:
        return configured if configured.startswith('{') else f'{{{configured}}}'

    installed = pyodbc.drivers()
    preferred = [
        'ODBC Driver 18 for SQL Server',
        'ODBC Driver 17 for SQL Server',
        'ODBC Driver 13 for SQL Server',
        'SQL Server Native Client 11.0',
        'SQL Server',
    ]
    for drv in preferred:
        if drv in installed:
            return f'{{{drv}}}'
    # Fallback si pyodbc.drivers() está vacío o tiene otro nombre
    for drv in installed:
        if 'SQL Server' in drv:
            return f'{{{drv}}}'
    return '{ODBC Driver 18 for SQL Server}'


def _build_connection_string(database=None):
    driver = _detect_odbc_driver()
    server = DB_CONFIG['server']
    db_name = database or DB_CONFIG['database']
    trusted = str(DB_CONFIG.get('trusted_connection', 'yes')).lower() in ('yes', 'true', '1', 'sspi')
    trust_cert = str(DB_CONFIG.get('trust_server_certificate', 'yes')).lower() in ('yes', 'true', '1')

    parts = [
        f"DRIVER={driver}",
        f"SERVER={server}",
        f"DATABASE={db_name}",
    ]

    if trusted:
        parts.append("Trusted_Connection=yes")
    else:
        parts.append(f"UID={DB_CONFIG.get('username', '')}")
        parts.append(f"PWD={DB_CONFIG.get('password', '')}")

    if 'Driver 18' in driver:
        encrypt = DB_CONFIG.get('encrypt', 'Optional') or 'Optional'
        parts.append(f"Encrypt={encrypt}")
        if trust_cert:
            parts.append("TrustServerCertificate=yes")
    elif 'Driver 17' in driver:
        if trust_cert:
            parts.append("TrustServerCertificate=yes")

    return ";".join(parts) + ";"


def ensure_database_exists():
    """Crea la base de datos en SQL Server (conectando a master) si aún no existe."""
    db_name = DB_CONFIG['database']
    conn_str_master = _build_connection_string(database='master')
    try:
        conn = pyodbc.connect(conn_str_master, autocommit=True, timeout=10)
        try:
            cursor = conn.cursor()
            safe_db = db_name.replace("]", "]]")
            cursor.execute(
                f"IF DB_ID(N'{safe_db}') IS NULL CREATE DATABASE [{safe_db}];"
            )
        finally:
            conn.close()
        return True
    except pyodbc.Error as exc:
        logging.error(f"No se pudo verificar/crear la base de datos '{db_name}' en master: {exc}")
        return False


def get_db_connection():
    """Devuelve una conexión a SQL Server configurada. None si falla."""
    conn_str = _build_connection_string()
    try:
        raw_conn = pyodbc.connect(conn_str, timeout=10)
        return CompatConnection(raw_conn)
    except pyodbc.Error as exc:
        # Si la base de datos MedAsistencia aún no existe en el servidor,
        # intentamos crearla en master y reconectar automáticamente.
        if ensure_database_exists():
            try:
                raw_conn = pyodbc.connect(conn_str, timeout=10)
                return CompatConnection(raw_conn)
            except pyodbc.Error as retry_exc:
                logging.error(f"Database connection failed after creating DB: {retry_exc}")
                return None
        logging.error(f"Database connection failed: {exc}")
        return None


def init_db():
    """Crea la BD y el schema en SQL Server si no existe. Idempotente."""
    from app.schema.init_database import init_database
    init_database()
