import sqlite3 as pyodbc
import logging
from app.extensions import get_db_connection


def init_database():
    """Inicializa la base de datos SQLite con todas las tablas necesarias."""
    conn = get_db_connection()
    if not conn:
        logging.error("No se pudo conectar a la base de datos")
        return False

    try:
        cursor = conn.cursor()
        logging.info("Creando tablas si no existen...")

        # ═══════════════════════════════════════════════════════════════
        # TABLAS (con FKs inline — SQLite no soporta ALTER TABLE ADD CONSTRAINT)
        # ═══════════════════════════════════════════════════════════════

        # 1. Roles
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS Roles(
                id_rol INTEGER PRIMARY KEY AUTOINCREMENT,
                nombre_rol TEXT NOT NULL UNIQUE,
                descripcion TEXT NULL,
                permisos TEXT NULL
            )
        """)

        # 2. Usuarios
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS Usuarios(
                id_usuario INTEGER PRIMARY KEY AUTOINCREMENT,
                nombre_completo TEXT NOT NULL,
                usuario_login TEXT NOT NULL UNIQUE,
                contraseña TEXT NOT NULL,
                id_rol INTEGER NOT NULL,
                cedula TEXT NULL UNIQUE,
                telefono TEXT NULL,
                gmail TEXT NULL UNIQUE,
                tipo_usuario TEXT NULL CHECK (tipo_usuario IN ('admin', 'medico', 'recepcion', 'paciente')),
                email_verified INTEGER DEFAULT 0,
                verification_token TEXT NULL,
                activo INTEGER DEFAULT 1,
                fecha_creacion TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                fecha_actualizacion TIMESTAMP NULL,
                foto_perfil TEXT NULL,
                FOREIGN KEY (id_rol) REFERENCES Roles(id_rol)
            )
        """)

        # 3. Especialidades
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS Especialidades(
                id_especialidad INTEGER PRIMARY KEY AUTOINCREMENT,
                nombre_especialidad TEXT NOT NULL UNIQUE,
                tipo_especialidad TEXT NULL
            )
        """)

        # 4. Médicos
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS Medicos(
                id_medico INTEGER PRIMARY KEY AUTOINCREMENT,
                id_usuario INTEGER NOT NULL UNIQUE,
                especialidad TEXT NULL,
                numero_colegiado TEXT NULL UNIQUE,
                años_experiencia INTEGER NULL,
                estado TEXT DEFAULT 'A' CHECK (estado IN ('I', 'A')),
                fecha_creacion TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                fecha_actualizacion TIMESTAMP NULL,
                FOREIGN KEY (id_usuario) REFERENCES Usuarios(id_usuario)
            )
        """)

        # 5. Pacientes
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS Pacientes(
                id_paciente INTEGER PRIMARY KEY AUTOINCREMENT,
                id_usuario INTEGER NOT NULL UNIQUE,
                fecha_nacimiento DATE NULL,
                genero TEXT NULL,
                tipo_sangre TEXT NULL,
                alergias TEXT NULL,
                enfermedades_cronicas TEXT NULL,
                contacto_emergencia TEXT NULL,
                telefono_emergencia TEXT NULL,
                estado TEXT DEFAULT 'A' CHECK (estado IN ('I', 'A')),
                fecha_creacion TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                fecha_actualizacion TIMESTAMP NULL,
                FOREIGN KEY (id_usuario) REFERENCES Usuarios(id_usuario)
            )
        """)

        # 6. Citas
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS Citas(
                id_cita INTEGER PRIMARY KEY AUTOINCREMENT,
                id_medico INTEGER NOT NULL,
                id_paciente INTEGER NOT NULL,
                fecha_cita DATE NOT NULL,
                hora_cita TIME NOT NULL,
                motivo_consulta TEXT NULL,
                fecha_creacion TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                fecha_actualizacion TIMESTAMP NULL,
                estado TEXT DEFAULT 'pendiente',
                notas TEXT NULL,
                FOREIGN KEY (id_medico) REFERENCES Medicos(id_medico),
                FOREIGN KEY (id_paciente) REFERENCES Pacientes(id_paciente)
            )
        """)

        # 7. Perfusiones
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS Perfusiones(
                id_perfusion INTEGER PRIMARY KEY AUTOINCREMENT,
                nombre_farmaco TEXT NOT NULL,
                dosis_recomendada TEXT NOT NULL,
                descripcion TEXT NOT NULL,
                categoria TEXT NULL,
                fecha_creacion TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)

        # 8. PacientesPerfusiones
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS PacientesPerfusiones(
                id_asignacion INTEGER PRIMARY KEY AUTOINCREMENT,
                id_paciente INTEGER NOT NULL,
                id_medico INTEGER NOT NULL,
                id_perfusion INTEGER NOT NULL,
                dosis_especifica TEXT NULL,
                frecuencia TEXT NULL,
                fecha_asignacion TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                indicaciones TEXT NULL,
                activo INTEGER DEFAULT 1
            )
        """)

        # 9. Diagnostico
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS Diagnostico(
                id_diagnostico INTEGER PRIMARY KEY AUTOINCREMENT,
                id_cita INTEGER NOT NULL,
                id_paciente INTEGER NOT NULL,
                id_medico INTEGER NOT NULL,
                enfermedad_causa TEXT NULL,
                descripcion_sintomas TEXT NULL,
                fecha_diagnostico TIMESTAMP DEFAULT CURRENT_TIMESTAMP
            )
        """)

        # 10. Horarios_disponibles
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS Horarios_disponibles(
                id_horario INTEGER PRIMARY KEY AUTOINCREMENT,
                id_medico INTEGER NOT NULL,
                dia_semana TEXT NOT NULL,
                hora_inicio TIME NOT NULL,
                hora_fin TIME NOT NULL,
                FOREIGN KEY (id_medico) REFERENCES Medicos(id_medico)
            )
        """)

        # 11. Password_reset_tokens
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS Password_reset_tokens(
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                id_usuario INTEGER NOT NULL,
                token TEXT NOT NULL,
                expiration TIMESTAMP NOT NULL,
                used INTEGER DEFAULT 0,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (id_usuario) REFERENCES Usuarios(id_usuario)
            )
        """)

        # 13. Turnos (usada por dashboard de médico)
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS Turnos(
                id_turno INTEGER PRIMARY KEY AUTOINCREMENT,
                id_medico INTEGER NOT NULL,
                tipo_turno TEXT NOT NULL,
                fecha DATE NOT NULL,
                hora_inicio TIME NOT NULL,
                hora_fin TIME NOT NULL,
                FOREIGN KEY (id_medico) REFERENCES Medicos(id_medico)
            )
        """)

        # 14. Asistencias
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS Asistencias(
                id_asistencia INTEGER PRIMARY KEY AUTOINCREMENT,
                id_medico INTEGER NOT NULL,
                fecha DATE NOT NULL,
                hora_entrada TIME NULL,
                hora_salida TIME NULL,
                estado_asistencia TEXT DEFAULT 'Presente'
                    CHECK (estado_asistencia IN ('Presente', 'Ausente', 'Tarde', 'Justificado')),
                FOREIGN KEY (id_medico) REFERENCES Medicos(id_medico)
            )
        """)

        # 15. Conversaciones del chat de soporte en vivo
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS Chat_Conversaciones(
                id_conversacion INTEGER PRIMARY KEY AUTOINCREMENT,
                id_usuario INTEGER NOT NULL,
                id_admin_asignado INTEGER NULL,
                estado TEXT NOT NULL DEFAULT 'Abierto'
                    CHECK (estado IN ('Abierto', 'Resuelto', 'Spam')),
                fecha_creacion DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (id_usuario) REFERENCES Usuarios(id_usuario),
                FOREIGN KEY (id_admin_asignado) REFERENCES Usuarios(id_usuario)
            )
        """)

        # 16. Mensajes del chat de soporte en vivo
        cursor.execute("""
            CREATE TABLE IF NOT EXISTS Chat_Mensajes(
                id_mensaje INTEGER PRIMARY KEY AUTOINCREMENT,
                id_conversacion INTEGER NOT NULL,
                id_remitente INTEGER NOT NULL,
                mensaje TEXT NOT NULL,
                leido INTEGER NOT NULL DEFAULT 0 CHECK (leido IN (0, 1)),
                fecha_envio DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (id_conversacion) REFERENCES Chat_Conversaciones(id_conversacion),
                FOREIGN KEY (id_remitente) REFERENCES Usuarios(id_usuario)
            )
        """)

        cursor.execute("""
            CREATE INDEX IF NOT EXISTS idx_chat_conversaciones_estado_actividad
            ON Chat_Conversaciones(estado, fecha_creacion DESC)
        """)
        cursor.execute("""
            CREATE INDEX IF NOT EXISTS idx_chat_mensajes_conversacion_fecha
            ON Chat_Mensajes(id_conversacion, fecha_envio)
        """)
        cursor.execute("""
            CREATE INDEX IF NOT EXISTS idx_chat_mensajes_remitente_fecha
            ON Chat_Mensajes(id_remitente, fecha_envio)
        """)

        # ═══════════════════════════════════════════════════════════════
        # Migraciones de columnas (idempotentes — solo si faltan)
        # ═══════════════════════════════════════════════════════════════

        def column_exists(table, column):
            cursor.execute(f"PRAGMA table_info({table})")
            return any(row[1] == column for row in cursor.fetchall())

        if not column_exists('Perfusiones', 'categoria'):
            cursor.execute("ALTER TABLE Perfusiones ADD COLUMN categoria TEXT NULL")

        if not column_exists('Diagnostico', 'id_cita'):
            cursor.execute("ALTER TABLE Diagnostico ADD COLUMN id_cita INTEGER NULL")

        # ═══════════════════════════════════════════════════════════════
        # P1.8/P1.9 — UNIQUE INDEX para cerrar ventana de concurrencia
        # ═══════════════════════════════════════════════════════════════
        # La app valida con SELECT antes de INSERT, pero dos requests
        # simultáneos pueden pasar el SELECT y duplicar el registro.
        # El índice garantiza unicidad a nivel de BD. Es idempotente:
        # en arranques posteriores solo verifica que exista.

        # ── P1.8 — Citas: solo bloquea duplicados ACTIVOS ──
        # Normalizar estados históricos antes del índice.
        cursor.execute("""
            UPDATE Citas
            SET estado = lower(estado)
            WHERE estado IS NOT NULL AND estado != lower(estado)
        """)
        cursor.execute("""
            UPDATE Citas SET estado = 'pendiente' WHERE estado IS NULL
        """)
        # Cancelar duplicados históricos (conserva el id_cita más bajo).
        # Se marca 'cancelada' en lugar de DELETE para preservar trazabilidad
        # clínica y no romper posibles referencias externas.
        cursor.execute("""
            UPDATE Citas
            SET estado = 'cancelada'
            WHERE estado != 'cancelada'
              AND id_cita NOT IN (
                  SELECT MIN(id_cita)
                  FROM Citas
                  WHERE estado != 'cancelada'
                  GROUP BY id_medico, fecha_cita, hora_cita
              )
        """)
        # Índice parcial: las canceladas no cuentan, así una cita cancelada
        # libera el slot para una nueva en la misma fecha/hora.
        cursor.execute("""
            CREATE UNIQUE INDEX IF NOT EXISTS idx_citas_unica_activa
            ON Citas(id_medico, fecha_cita, hora_cita)
            WHERE estado != 'cancelada'
        """)
        logging.info("UNIQUE INDEX idx_citas_unica_activa listo")

        # ── P1.9 — Asistencias: un registro por médico y fecha ──
        # Dedup: conserva el id_asistencia más bajo de cada grupo.
        cursor.execute("""
            DELETE FROM Asistencias
            WHERE id_asistencia NOT IN (
                SELECT MIN(id_asistencia)
                FROM Asistencias
                GROUP BY id_medico, fecha
            )
        """)
        cursor.execute("""
            CREATE UNIQUE INDEX IF NOT EXISTS idx_asistencias_unica
            ON Asistencias(id_medico, fecha)
        """)
        logging.info("UNIQUE INDEX idx_asistencias_unica listo")


        # ═══════════════════════════════════════════════════════════════
        # Datos base: Roles
        # ═══════════════════════════════════════════════════════════════

        logging.info("Insertando roles básicos...")
        roles = [
            (1, 'Administrador', 'Acceso completo al sistema'),
            (2, 'Médico', 'Personal médico'),
            (3, 'Recepcionista', 'Personal de recepción'),
            (4, 'Paciente', 'Paciente del sistema'),
        ]
        for id_rol, nombre, descripcion in roles:
            cursor.execute(
                "INSERT OR IGNORE INTO Roles (id_rol, nombre_rol, descripcion) VALUES (?, ?, ?)",
                (id_rol, nombre, descripcion)
            )

        # Migración segura del antiguo rol Soporte (id 5): se desactivan esas
        # cuentas y se reasignan al rol Paciente para no conceder privilegios.
        # Los registros de usuarios se conservan para no romper referencias históricas.
        cursor.execute("""
            UPDATE Usuarios
            SET id_rol = 4, tipo_usuario = 'paciente', activo = 0
            WHERE id_rol = 5
               OR id_rol IN (SELECT id_rol FROM Roles WHERE lower(nombre_rol) = lower('Soporte'))
        """)
        cursor.execute("DELETE FROM Roles WHERE id_rol = 5 OR lower(nombre_rol) = lower('Soporte')")

        # Evitar múltiples conversaciones abiertas por usuario antes de crear
        # el índice único parcial (por ejemplo, si se vuelve a migrar una BD).
        cursor.execute("""
            UPDATE Chat_Conversaciones
            SET estado = 'Resuelto'
            WHERE estado = 'Abierto'
              AND id_conversacion NOT IN (
                  SELECT MAX(id_conversacion)
                  FROM Chat_Conversaciones
                  WHERE estado = 'Abierto'
                  GROUP BY id_usuario
              )
        """)
        cursor.execute("""
            CREATE UNIQUE INDEX IF NOT EXISTS idx_chat_una_conversacion_abierta_usuario
            ON Chat_Conversaciones(id_usuario)
            WHERE estado = 'Abierto'
        """)

        # ═══════════════════════════════════════════════════════════════
        # Usuario admin por defecto
        # ═══════════════════════════════════════════════════════════════

        cursor.execute("SELECT id_rol FROM Roles WHERE nombre_rol = 'Administrador'")
        row = cursor.fetchone()
        if row:
            admin_rol_id = row[0]
            # Hash de Werkzeug generado en runtime (Werkzeug 3.x → scrypt)
            # Contraseña por defecto: "admin123" — CAMBIAR AL PRIMER LOGIN
            from werkzeug.security import generate_password_hash
            admin_password_hash = generate_password_hash('admin123')
            cursor.execute("""
                INSERT OR IGNORE INTO Usuarios
                    (nombre_completo, usuario_login, contraseña, id_rol, tipo_usuario, activo, email_verified)
                VALUES (?, ?, ?, ?, ?, 1, 1)
            """, ('Administrador Principal', 'admin', admin_password_hash, admin_rol_id, 'admin'))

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
        for name, specialty_type in specialties:
            cursor.execute(
                "INSERT OR IGNORE INTO Especialidades (nombre_especialidad, tipo_especialidad) VALUES (?, ?)",
                (name, specialty_type)
            )

        conn.commit()
        logging.info("Base de datos inicializada y/o verificada correctamente.")
        return True

    except pyodbc.Error as e:
        conn.rollback()
        logging.error(f"Error inicializando base de datos: {str(e)}")
        return False
    finally:
        conn.close()


if __name__ == "__main__":
    init_database()
