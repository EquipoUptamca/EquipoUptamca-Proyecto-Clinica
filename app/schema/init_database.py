import logging
import pyodbc
from app.extensions import ensure_database_exists, get_db_connection


def _table_exists(cursor, table_name):
    cursor.execute(
        "SELECT 1 FROM INFORMATION_SCHEMA.TABLES WHERE TABLE_SCHEMA = 'dbo' AND TABLE_NAME = ?",
        (table_name,),
    )
    return cursor.fetchone() is not None


def _column_exists(cursor, table_name, column_name):
    cursor.execute(
        "SELECT 1 FROM INFORMATION_SCHEMA.COLUMNS WHERE TABLE_NAME = ? AND COLUMN_NAME = ?",
        (table_name, column_name),
    )
    return cursor.fetchone() is not None


def _index_exists(cursor, table_name, index_name):
    cursor.execute(
        "SELECT 1 FROM sys.indexes WHERE name = ? AND object_id = OBJECT_ID(?)",
        (index_name, f"dbo.{table_name}"),
    )
    return cursor.fetchone() is not None


def _safe_create_index(cursor, table_name, index_name, create_sql):
    if _index_exists(cursor, table_name, index_name):
        return
    try:
        cursor.execute(create_sql)
    except pyodbc.Error as exc:
        logging.warning(f"No se pudo crear el índice {index_name} en {table_name}: {exc}")


def init_database():
    """Inicializa la base de datos SQL Server con todas las tablas necesarias."""
    ensure_database_exists()
    conn = get_db_connection()
    if not conn:
        logging.error("No se pudo conectar a la base de datos SQL Server")
        return False

    try:
        cursor = conn.cursor()
        logging.info("Verificando/creando tablas en SQL Server...")

        # 1. Roles
        if not _table_exists(cursor, 'Roles'):
            cursor.execute("""
                CREATE TABLE dbo.Roles(
                    id_rol INT IDENTITY(1,1) PRIMARY KEY,
                    nombre_rol NVARCHAR(100) NOT NULL UNIQUE,
                    descripcion NVARCHAR(500) NULL,
                    permisos NVARCHAR(MAX) NULL
                )
            """)

        # 2. Usuarios
        if not _table_exists(cursor, 'Usuarios'):
            cursor.execute("""
                CREATE TABLE dbo.Usuarios(
                    id_usuario INT IDENTITY(1,1) PRIMARY KEY,
                    nombre_completo NVARCHAR(200) NOT NULL,
                    usuario_login NVARCHAR(100) NOT NULL UNIQUE,
                    contraseña NVARCHAR(500) NOT NULL,
                    id_rol INT NOT NULL,
                    cedula NVARCHAR(50) NULL,
                    telefono NVARCHAR(50) NULL,
                    gmail NVARCHAR(150) NULL,
                    tipo_usuario NVARCHAR(50) NULL CHECK (tipo_usuario IN ('admin', 'medico', 'recepcion', 'paciente')),
                    email_verified INT DEFAULT 0,
                    verification_token NVARCHAR(255) NULL,
                    activo INT DEFAULT 1,
                    fecha_creacion DATETIME DEFAULT GETDATE(),
                    fecha_actualizacion DATETIME NULL,
                    foto_perfil NVARCHAR(MAX) NULL,
                    FOREIGN KEY (id_rol) REFERENCES dbo.Roles(id_rol)
                )
            """)

        _safe_create_index(
            cursor,
            'Usuarios',
            'idx_usuarios_cedula_notnull',
            "CREATE UNIQUE INDEX idx_usuarios_cedula_notnull ON dbo.Usuarios(cedula) WHERE cedula IS NOT NULL",
        )
        _safe_create_index(
            cursor,
            'Usuarios',
            'idx_usuarios_gmail_notnull',
            "CREATE UNIQUE INDEX idx_usuarios_gmail_notnull ON dbo.Usuarios(gmail) WHERE gmail IS NOT NULL",
        )

        # 3. Especialidades
        if not _table_exists(cursor, 'Especialidades'):
            cursor.execute("""
                CREATE TABLE dbo.Especialidades(
                    id_especialidad INT IDENTITY(1,1) PRIMARY KEY,
                    nombre_especialidad NVARCHAR(200) NOT NULL UNIQUE,
                    tipo_especialidad NVARCHAR(200) NULL
                )
            """)

        # 4. Médicos
        if not _table_exists(cursor, 'Medicos'):
            cursor.execute("""
                CREATE TABLE dbo.Medicos(
                    id_medico INT IDENTITY(1,1) PRIMARY KEY,
                    id_usuario INT NOT NULL UNIQUE,
                    especialidad NVARCHAR(200) NULL,
                    numero_colegiado NVARCHAR(100) NULL,
                    años_experiencia INT NULL,
                    estado NVARCHAR(10) DEFAULT 'A' CHECK (estado IN ('I', 'A')),
                    fecha_creacion DATETIME DEFAULT GETDATE(),
                    fecha_actualizacion DATETIME NULL,
                    FOREIGN KEY (id_usuario) REFERENCES dbo.Usuarios(id_usuario)
                )
            """)

        _safe_create_index(
            cursor,
            'Medicos',
            'idx_medicos_colegiado_notnull',
            "CREATE UNIQUE INDEX idx_medicos_colegiado_notnull ON dbo.Medicos(numero_colegiado) WHERE numero_colegiado IS NOT NULL",
        )

        # 5. Pacientes
        if not _table_exists(cursor, 'Pacientes'):
            cursor.execute("""
                CREATE TABLE dbo.Pacientes(
                    id_paciente INT IDENTITY(1,1) PRIMARY KEY,
                    id_usuario INT NOT NULL UNIQUE,
                    fecha_nacimiento DATE NULL,
                    genero NVARCHAR(50) NULL,
                    tipo_sangre NVARCHAR(20) NULL,
                    alergias NVARCHAR(MAX) NULL,
                    enfermedades_cronicas NVARCHAR(MAX) NULL,
                    contacto_emergencia NVARCHAR(200) NULL,
                    telefono_emergencia NVARCHAR(50) NULL,
                    estado NVARCHAR(10) DEFAULT 'A' CHECK (estado IN ('I', 'A')),
                    fecha_creacion DATETIME DEFAULT GETDATE(),
                    fecha_actualizacion DATETIME NULL,
                    FOREIGN KEY (id_usuario) REFERENCES dbo.Usuarios(id_usuario)
                )
            """)

        # 6. Citas
        if not _table_exists(cursor, 'Citas'):
            cursor.execute("""
                CREATE TABLE dbo.Citas(
                    id_cita INT IDENTITY(1,1) PRIMARY KEY,
                    id_medico INT NOT NULL,
                    id_paciente INT NOT NULL,
                    fecha_cita DATE NOT NULL,
                    hora_cita TIME(0) NOT NULL,
                    motivo_consulta NVARCHAR(MAX) NULL,
                    fecha_creacion DATETIME DEFAULT GETDATE(),
                    fecha_actualizacion DATETIME NULL,
                    estado NVARCHAR(50) DEFAULT 'pendiente',
                    notas NVARCHAR(MAX) NULL,
                    FOREIGN KEY (id_medico) REFERENCES dbo.Medicos(id_medico),
                    FOREIGN KEY (id_paciente) REFERENCES dbo.Pacientes(id_paciente)
                )
            """)

        # 7. Perfusiones
        if not _table_exists(cursor, 'Perfusiones'):
            cursor.execute("""
                CREATE TABLE dbo.Perfusiones(
                    id_perfusion INT IDENTITY(1,1) PRIMARY KEY,
                    nombre_farmaco NVARCHAR(200) NOT NULL,
                    dosis_recomendada NVARCHAR(200) NOT NULL,
                    descripcion NVARCHAR(MAX) NOT NULL,
                    categoria NVARCHAR(150) NULL,
                    fecha_creacion DATETIME DEFAULT GETDATE()
                )
            """)

        # 8. PacientesPerfusiones
        if not _table_exists(cursor, 'PacientesPerfusiones'):
            cursor.execute("""
                CREATE TABLE dbo.PacientesPerfusiones(
                    id_asignacion INT IDENTITY(1,1) PRIMARY KEY,
                    id_paciente INT NOT NULL,
                    id_medico INT NOT NULL,
                    id_perfusion INT NOT NULL,
                    dosis_especifica NVARCHAR(200) NULL,
                    frecuencia NVARCHAR(200) NULL,
                    fecha_asignacion DATETIME DEFAULT GETDATE(),
                    indicaciones NVARCHAR(MAX) NULL,
                    activo INT DEFAULT 1
                )
            """)

        # 9. Diagnostico
        if not _table_exists(cursor, 'Diagnostico'):
            cursor.execute("""
                CREATE TABLE dbo.Diagnostico(
                    id_diagnostico INT IDENTITY(1,1) PRIMARY KEY,
                    id_cita INT NULL,
                    id_paciente INT NOT NULL,
                    id_medico INT NOT NULL,
                    enfermedad_causa NVARCHAR(500) NULL,
                    descripcion_sintomas NVARCHAR(MAX) NULL,
                    fecha_diagnostico DATETIME DEFAULT GETDATE()
                )
            """)

        # 10. Horarios_disponibles
        if not _table_exists(cursor, 'Horarios_disponibles'):
            cursor.execute("""
                CREATE TABLE dbo.Horarios_disponibles(
                    id_horario INT IDENTITY(1,1) PRIMARY KEY,
                    id_medico INT NOT NULL,
                    dia_semana NVARCHAR(50) NOT NULL,
                    hora_inicio TIME(0) NOT NULL,
                    hora_fin TIME(0) NOT NULL,
                    FOREIGN KEY (id_medico) REFERENCES dbo.Medicos(id_medico)
                )
            """)

        # 11. Password_reset_tokens
        if not _table_exists(cursor, 'Password_reset_tokens'):
            cursor.execute("""
                CREATE TABLE dbo.Password_reset_tokens(
                    id INT IDENTITY(1,1) PRIMARY KEY,
                    id_usuario INT NOT NULL,
                    token NVARCHAR(255) NOT NULL,
                    expiration DATETIME NOT NULL,
                    used INT DEFAULT 0,
                    created_at DATETIME DEFAULT GETDATE(),
                    FOREIGN KEY (id_usuario) REFERENCES dbo.Usuarios(id_usuario)
                )
            """)

        # 12. Turnos
        if not _table_exists(cursor, 'Turnos'):
            cursor.execute("""
                CREATE TABLE dbo.Turnos(
                    id_turno INT IDENTITY(1,1) PRIMARY KEY,
                    id_medico INT NOT NULL,
                    tipo_turno NVARCHAR(100) NOT NULL,
                    fecha DATE NOT NULL,
                    hora_inicio TIME(0) NOT NULL,
                    hora_fin TIME(0) NOT NULL,
                    FOREIGN KEY (id_medico) REFERENCES dbo.Medicos(id_medico)
                )
            """)

        # 13. Asistencias
        if not _table_exists(cursor, 'Asistencias'):
            cursor.execute("""
                CREATE TABLE dbo.Asistencias(
                    id_asistencia INT IDENTITY(1,1) PRIMARY KEY,
                    id_medico INT NOT NULL,
                    fecha DATE NOT NULL,
                    hora_entrada TIME(0) NULL,
                    hora_salida TIME(0) NULL,
                    estado_asistencia NVARCHAR(50) DEFAULT 'Presente'
                        CHECK (estado_asistencia IN ('Presente', 'Ausente', 'Tarde', 'Justificado')),
                    FOREIGN KEY (id_medico) REFERENCES dbo.Medicos(id_medico)
                )
            """)

        # 14. Conversaciones del chat de soporte en vivo
        if not _table_exists(cursor, 'Chat_Conversaciones'):
            cursor.execute("""
                CREATE TABLE dbo.Chat_Conversaciones(
                    id_conversacion INT IDENTITY(1,1) PRIMARY KEY,
                    id_usuario INT NOT NULL,
                    id_admin_asignado INT NULL,
                    estado NVARCHAR(50) NOT NULL DEFAULT 'Abierto'
                        CHECK (estado IN ('Abierto', 'Resuelto', 'Spam')),
                    fecha_creacion DATETIME NOT NULL DEFAULT GETDATE(),
                    FOREIGN KEY (id_usuario) REFERENCES dbo.Usuarios(id_usuario),
                    FOREIGN KEY (id_admin_asignado) REFERENCES dbo.Usuarios(id_usuario)
                )
            """)

        # 15. Mensajes del chat de soporte en vivo
        if not _table_exists(cursor, 'Chat_Mensajes'):
            cursor.execute("""
                CREATE TABLE dbo.Chat_Mensajes(
                    id_mensaje INT IDENTITY(1,1) PRIMARY KEY,
                    id_conversacion INT NOT NULL,
                    id_remitente INT NOT NULL,
                    mensaje NVARCHAR(MAX) NOT NULL,
                    leido INT NOT NULL DEFAULT 0 CHECK (leido IN (0, 1)),
                    fecha_envio DATETIME NOT NULL DEFAULT GETDATE(),
                    FOREIGN KEY (id_conversacion) REFERENCES dbo.Chat_Conversaciones(id_conversacion),
                    FOREIGN KEY (id_remitente) REFERENCES dbo.Usuarios(id_usuario)
                )
            """)

        # ═══════════════════════════════════════════════════════════════
        # Migraciones de columnas (idempotentes — solo si faltan)
        # ═══════════════════════════════════════════════════════════════

        if not _column_exists(cursor, 'Perfusiones', 'categoria'):
            cursor.execute("ALTER TABLE dbo.Perfusiones ADD categoria NVARCHAR(150) NULL")

        if not _column_exists(cursor, 'Diagnostico', 'id_cita'):
            cursor.execute("ALTER TABLE dbo.Diagnostico ADD id_cita INT NULL")

        # Asegurar longitud suficiente para hashes de Werkzeug en tablas preexistentes
        try:
            cursor.execute("ALTER TABLE dbo.Usuarios ALTER COLUMN contraseña NVARCHAR(500) NOT NULL")
        except pyodbc.Error:
            pass

        if not _column_exists(cursor, 'Usuarios', 'email_verified'):
            cursor.execute("ALTER TABLE dbo.Usuarios ADD email_verified INT DEFAULT 1 WITH VALUES")

        if not _column_exists(cursor, 'Usuarios', 'verification_token'):
            cursor.execute("ALTER TABLE dbo.Usuarios ADD verification_token NVARCHAR(255) NULL")

        # Usuarios preexistentes en SQL Server sin token pendiente quedan verificados
        cursor.execute("""
            UPDATE dbo.Usuarios
            SET email_verified = 1
            WHERE email_verified IS NULL OR verification_token IS NULL
        """)

        if not _column_exists(cursor, 'Usuarios', 'foto_perfil'):
            cursor.execute("ALTER TABLE dbo.Usuarios ADD foto_perfil NVARCHAR(MAX) NULL")

        # ═══════════════════════════════════════════════════════════════
        # Índices y restricciones de unicidad
        # ═══════════════════════════════════════════════════════════════

        _safe_create_index(
            cursor,
            'Chat_Conversaciones',
            'idx_chat_conversaciones_estado_actividad',
            "CREATE INDEX idx_chat_conversaciones_estado_actividad ON dbo.Chat_Conversaciones(estado, fecha_creacion DESC)",
        )
        _safe_create_index(
            cursor,
            'Chat_Mensajes',
            'idx_chat_mensajes_conversacion_fecha',
            "CREATE INDEX idx_chat_mensajes_conversacion_fecha ON dbo.Chat_Mensajes(id_conversacion, fecha_envio)",
        )
        _safe_create_index(
            cursor,
            'Chat_Mensajes',
            'idx_chat_mensajes_remitente_fecha',
            "CREATE INDEX idx_chat_mensajes_remitente_fecha ON dbo.Chat_Mensajes(id_remitente, fecha_envio)",
        )

        # Normalizar estados históricos en Citas antes de crear el índice único
        cursor.execute("""
            UPDATE dbo.Citas
            SET estado = LOWER(CAST(estado AS NVARCHAR(50)))
            WHERE estado IS NOT NULL
        """)
        cursor.execute("""
            UPDATE dbo.Citas SET estado = 'pendiente' WHERE estado IS NULL
        """)
        cursor.execute("""
            UPDATE dbo.Citas
            SET estado = 'cancelada'
            WHERE estado != 'cancelada'
              AND id_cita NOT IN (
                  SELECT MIN(id_cita)
                  FROM dbo.Citas
                  WHERE estado != 'cancelada'
                  GROUP BY id_medico, fecha_cita, hora_cita
              )
        """)
        _safe_create_index(
            cursor,
            'Citas',
            'idx_citas_unica_activa',
            "CREATE UNIQUE INDEX idx_citas_unica_activa ON dbo.Citas(id_medico, fecha_cita, hora_cita) WHERE estado != 'cancelada'",
        )

        # Dedup Asistencias y crear índice único
        cursor.execute("""
            DELETE FROM dbo.Asistencias
            WHERE id_asistencia NOT IN (
                SELECT MIN(id_asistencia)
                FROM dbo.Asistencias
                GROUP BY id_medico, fecha
            )
        """)
        _safe_create_index(
            cursor,
            'Asistencias',
            'idx_asistencias_unica',
            "CREATE UNIQUE INDEX idx_asistencias_unica ON dbo.Asistencias(id_medico, fecha)",
        )

        # ═══════════════════════════════════════════════════════════════
        # Datos base: Roles
        # ═══════════════════════════════════════════════════════════════

        logging.info("Verificando/insertando roles básicos...")
        roles = [
            (1, 'Administrador', 'Acceso completo al sistema'),
            (2, 'Médico', 'Personal médico'),
            (3, 'Recepcionista', 'Personal de recepción'),
            (4, 'Paciente', 'Paciente del sistema'),
        ]
        cursor.execute("SELECT COLUMNPROPERTY(OBJECT_ID('dbo.Roles'), 'id_rol', 'IsIdentity')")
        is_identity_row = cursor.fetchone()
        is_roles_identity = bool(is_identity_row and is_identity_row[0] == 1)

        for id_rol, nombre, descripcion in roles:
            cursor.execute(
                "SELECT 1 FROM dbo.Roles WHERE id_rol = ? OR nombre_rol = ?",
                (id_rol, nombre),
            )
            if not cursor.fetchone():
                if is_roles_identity:
                    cursor.execute("SET IDENTITY_INSERT dbo.Roles ON")
                try:
                    cursor.execute(
                        "INSERT INTO dbo.Roles (id_rol, nombre_rol, descripcion) VALUES (?, ?, ?)",
                        (id_rol, nombre, descripcion),
                    )
                finally:
                    if is_roles_identity:
                        cursor.execute("SET IDENTITY_INSERT dbo.Roles OFF")

        # Migración segura del antiguo rol Soporte (id 5)
        cursor.execute("""
            UPDATE dbo.Usuarios
            SET id_rol = 4, tipo_usuario = 'paciente', activo = 0
            WHERE id_rol = 5
               OR id_rol IN (SELECT id_rol FROM dbo.Roles WHERE LOWER(nombre_rol) = 'soporte')
        """)
        cursor.execute("DELETE FROM dbo.Roles WHERE id_rol = 5 OR LOWER(nombre_rol) = 'soporte'")

        # Evitar múltiples conversaciones abiertas por usuario
        cursor.execute("""
            UPDATE dbo.Chat_Conversaciones
            SET estado = 'Resuelto'
            WHERE estado = 'Abierto'
              AND id_conversacion NOT IN (
                  SELECT MAX(id_conversacion)
                  FROM dbo.Chat_Conversaciones
                  WHERE estado = 'Abierto'
                  GROUP BY id_usuario
              )
        """)
        _safe_create_index(
            cursor,
            'Chat_Conversaciones',
            'idx_chat_una_conversacion_abierta_usuario',
            "CREATE UNIQUE INDEX idx_chat_una_conversacion_abierta_usuario ON dbo.Chat_Conversaciones(id_usuario) WHERE estado = 'Abierto'",
        )

        # ═══════════════════════════════════════════════════════════════
        # Usuario admin por defecto
        # ═══════════════════════════════════════════════════════════════

        cursor.execute("SELECT id_rol FROM dbo.Roles WHERE nombre_rol = 'Administrador'")
        row = cursor.fetchone()
        if row:
            admin_rol_id = row[0]
            from werkzeug.security import generate_password_hash
            admin_password_hash = generate_password_hash('admin123', method='pbkdf2:sha256', salt_length=16)
            cursor.execute("SELECT id_usuario FROM dbo.Usuarios WHERE usuario_login = 'admin'")
            if not cursor.fetchone():
                cursor.execute("""
                    INSERT INTO dbo.Usuarios
                        (nombre_completo, usuario_login, contraseña, id_rol, tipo_usuario, activo, email_verified)
                    VALUES (?, ?, ?, ?, ?, 1, 1)
                """, ('Administrador Principal', 'admin', admin_password_hash, admin_rol_id, 'admin'))
            else:
                cursor.execute("""
                    UPDATE dbo.Usuarios
                    SET contraseña = ?, id_rol = ?, tipo_usuario = 'admin', activo = 1, email_verified = 1
                    WHERE usuario_login = 'admin'
                """, (admin_password_hash, admin_rol_id))

            # Reparar hashes heredados (por ejemplo '$2b$...' de scripts SQL antiguos)
            # que provocan "Invalid hash method ''" en Werkzeug check_password_hash.
            default_passwords_by_role = {
                1: generate_password_hash('admin123', method='pbkdf2:sha256', salt_length=16),
                2: generate_password_hash('medico123', method='pbkdf2:sha256', salt_length=16),
                3: generate_password_hash('recepcion123', method='pbkdf2:sha256', salt_length=16),
                4: generate_password_hash('paciente123', method='pbkdf2:sha256', salt_length=16),
            }
            for r_id, default_hash in default_passwords_by_role.items():
                cursor.execute("""
                    UPDATE dbo.Usuarios
                    SET contraseña = ?
                    WHERE id_rol = ?
                      AND (contraseña LIKE '$%' OR (contraseña NOT LIKE 'scrypt:%' AND contraseña NOT LIKE 'pbkdf2:%'))
                """, (default_hash, r_id))

        # ═══════════════════════════════════════════════════════════════
        # Especialidades médicas
        # ═══════════════════════════════════════════════════════════════

        logging.info("Insertando especialidades médicas si no existen...")
        specialties = [
            ("Medicina Familiar y Comunitaria", "Especialidades Clínicas"),
            ("Medicina Interna", "Especialidades Clínicas"),
            ("Pediatría", "Especialidades Clínicas"),
            ("Ginecología y Obstetricia", "Especialidades Clínicas"),
            ("Psiquiatría", "Especialidades Clínicas"),
            ("Dermatología", "Especialidades Clínicas"),
            ("Cirugía General y del Aparato Digestivo", "Especialidades Quirúrgicas"),
            ("Cirugía Ortopédica y Traumatología", "Especialidades Quirúrgicas"),
            ("Neurocirugía", "Especialidades Quirúrgicas"),
            ("Cirugía Plástica, Estética y Reparadora", "Especialidades Quirúrgicas"),
            ("Cirugía Torácica", "Especialidades Quirúrgicas"),
            ("Cirugía Cardiovascular", "Especialidades Quirúrgicas"),
            ("Cirugía Pediátrica", "Especialidades Quirúrgicas"),
            ("Cirugía Maxilofacial", "Especialidades Quirúrgicas"),
            ("Cardiología", "Especialidades por Sistemas y Órganos"),
            ("Neumología", "Especialidades por Sistemas y Órganos"),
            ("Gastroenterología", "Especialidades por Sistemas y Órganos"),
            ("Nefrología", "Especialidades por Sistemas y Órganos"),
            ("Neurología", "Especialidades por Sistemas y Órganos"),
            ("Endocrinología y Nutrición", "Especialidades por Sistemas y Órganos"),
            ("Urología", "Especialidades por Sistemas y Órganos"),
            ("Oftalmología", "Especialidades por Sistemas y Órganos"),
            ("Otorrinolaringología (ORL)", "Especialidades por Sistemas y Órganos"),
            ("Anatomía Patológica", "Especialidades Diagnósticas y de Apoyo"),
            ("Radiología y Medicina Física", "Especialidades Diagnósticas y de Apoyo"),
            ("Medicina Nuclear", "Especialidades Diagnósticas y de Apoyo"),
            ("Análisis Clínicos / Bioquímica Clínica", "Especialidades Diagnósticas y de Apoyo"),
            ("Farmacología Clínica", "Especialidades Diagnósticas y de Apoyo"),
            ("Inmunología", "Especialidades Diagnósticas y de Apoyo"),
            ("Oncología Médica", "Otras Especialidades Importantes"),
            ("Oncología Radioterápica", "Otras Especialidades Importantes"),
            ("Medicina Intensiva", "Otras Especialidades Importantes"),
            ("Medicina Preventiva y Salud Pública", "Otras Especialidades Importantes"),
            ("Medicina del Trabajo", "Otras Especialidades Importantes"),
            ("Medicina de Urgencias", "Otras Especialidades Importantes"),
            ("Medicina Física y Rehabilitación (Fisiatría)", "Otras Especialidades Importantes"),
            ("Alergología", "Otras Especialidades Importantes"),
            ("Genética Médica", "Otras Especialidades Importantes"),
            ("Medicina del Deporte", "Otras Especialidades Importantes"),
            ("Paliativos", "Otras Especialidades Importantes"),
            ("Hepatología", "Subespecialidades"),
            ("Cardiología Intervencionista", "Subespecialidades"),
            ("Electrofisiología", "Subespecialidades"),
            ("Reumatología", "Subespecialidades"),
            ("Infectología", "Subespecialidades"),
            ("Hemato-Oncología", "Subespecialidades"),
            ("Neonatología", "Subespecialidades"),
            ("Cirugía de Mano", "Subespecialidades"),
        ]
        cursor.execute("SELECT nombre_especialidad FROM dbo.Especialidades")
        existing_specialties = {r[0] for r in cursor.fetchall()}

        for name, specialty_type in specialties:
            if name not in existing_specialties:
                cursor.execute(
                    "INSERT INTO dbo.Especialidades (nombre_especialidad, tipo_especialidad) VALUES (?, ?)",
                    (name, specialty_type),
                )

        conn.commit()
        logging.info("Base de datos SQL Server inicializada y/o verificada correctamente.")
        return True

    except pyodbc.Error as e:
        conn.rollback()
        logging.error(f"Error inicializando base de datos SQL Server: {str(e)}")
        return False
    finally:
        conn.close()


if __name__ == "__main__":
    init_database()
