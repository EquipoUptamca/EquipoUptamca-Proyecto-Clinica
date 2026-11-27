#!/usr/bin/env python3
"""
seed.py - Fase 8: datos reales para testing end-to-end.

Idempotente: si un usuario/médico/paciente/cita ya existe, lo respeta.
Crea:
  - 3 médicos + horarios L-V (8-12, 14-18)
  - 1 recepcionista
  - 6 pacientes (3 completos + 3 mínimos)
  - 12 citas (8 pendientes, 2 confirmadas, 2 completadas)
  - 2 diagnósticos (para las 2 completadas)
"""
import os, sys
from datetime import date, timedelta
from werkzeug.security import generate_password_hash

if hasattr(sys.stdout, 'reconfigure'):
    sys.stdout.reconfigure(encoding='utf-8', errors='replace')
if hasattr(sys.stderr, 'reconfigure'):
    sys.stderr.reconfigure(encoding='utf-8', errors='replace')

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from app.extensions import get_db_connection
from app.schema.init_database import init_database

PWD_MED = 'medico123'
PWD_PAC = 'paciente123'
PWD_REC = 'recepcion123'

MEDICOS = [
    ('Dra. María González',    'mgonzalez',  'V-10000001', '0414-1000001', 'mgonzalez@uptamca.edu.ve',  'Pediatría',                       'COL-0001', 5),
    ('Dr. Carlos Rodríguez',   'crodriguez', 'V-10000002', '0414-1000002', 'crodriguez@uptamca.edu.ve', 'Cardiología',                     'COL-0002', 10),
    ('Dra. Ana Pérez',         'aperez',     'V-10000003', '0414-1000003', 'aperez@uptamca.edu.ve',     'Medicina Familiar y Comunitaria', 'COL-0003', 3),
]

ADMINS = [
    ('Administrador Principal', 'admin', 'V-00000001', 'admin@medasistencia.com'),
    ('Administrador Secundario', 'admin2', 'V-00000002', 'admin2@medasistencia.com'),
]

RECEPCION = ('Laura Martínez', 'lmartinez', 'V-20000001', '0414-2000001', 'lmartinez@uptamca.edu.ve')

# Usuarios especiales para probar el flujo de verificación y recuperación
TEST_USERS = [
    ('Test User 2', 'testuser2', 'V-99999999', '0424-9999999', 'test2@ejemplo.com')
]

PACIENTES = [
    ('Juan Rivas',     'paciente1', 'V-30000001', '0424-3000001', 'paciente1@example.com', True,  '1985-03-15', 'M', 'O+', 'Penicilina', 'Hipertensión',     'María Rivas',    '0424-9990001'),
    ('Sofía Méndez',   'paciente2', 'V-30000002', '0424-3000002', 'paciente2@example.com', True,  '1992-07-22', 'F', 'A+', 'Ninguna',    'Ninguna',          'Pedro Méndez',   '0424-9990002'),
    ('Diego Fernández','paciente3', 'V-30000003', '0424-3000003', 'paciente3@example.com', True,  '1978-11-05', 'M', 'B+', 'Mariscos',   'Diabetes tipo 2',  'Lucía Fernández','0424-9990003'),
    ('Carla Suárez',   'paciente4', 'V-30000004', '0424-3000004', 'paciente4@example.com', False, None, None, None, None, None, None, None),
    ('Luis Rojas',     'paciente5', 'V-30000005', '0424-3000005', 'paciente5@example.com', False, None, None, None, None, None, None, None),
    ('Andrea Torres',  'paciente6', 'V-30000006', '0424-3000006', 'paciente6@example.com', False, None, None, None, None, None, None, None),
]

# (med_idx, pac_idx, offset_dias, hora, motivo, estado)
CITAS = [
    # Pasado (agrupadas para que el gráfico de barras muestre alturas variadas)
    (0, 0, -25, '09:00', 'Control pediátrico', 'completada'),
    (0, 1, -25, '10:30', 'Vacunación', 'completada'),
    (0, 2, -25, '11:30', 'Revisión general', 'completada'),
    (0, 3, -20, '14:00', 'Consulta inicial', 'cancelada'),
    (1, 0, -20, '15:00', 'Dolor en el pecho', 'completada'),
    (1, 1, -20, '16:00', 'Chequeo cardíaco', 'completada'),
    (1, 4, -15, '10:00', 'Seguimiento', 'completada'),
    (1, 5, -15, '11:00', 'Electrocardiograma', 'cancelada'),
    (2, 2, -10, '08:00', 'Consulta general', 'completada'),
    (2, 3, -10, '09:00', 'Control', 'completada'),
    (2, 4, -10, '10:00', 'Consulta familiar', 'completada'),
    (2, 5, -10, '11:00', 'Revisión', 'completada'),
    
    # Presente (Hoy)
    (0, 4, 0, '09:30', 'Control', 'pendiente'),
    (0, 5, 0, '10:30', 'Vacunación', 'confirmada'),
    (1, 2, 0, '11:30', 'Chequeo', 'pendiente'),

    # Futuro
    (1, 3, 1, '10:30', 'Chequeo', 'pendiente'),
    (1, 4, 1, '11:30', 'Seguimiento', 'confirmada'),
    (2, 0, 3, '14:00', 'Seguimiento', 'confirmada'),
    (2, 1, 3, '15:00', 'Control', 'pendiente'),
    (2, 2, 3, '16:00', 'Revisión', 'pendiente'),
    (0, 3, 5, '09:00', 'Control', 'pendiente'),
    (1, 5, 5, '10:00', 'Chequeo', 'pendiente'),
    (0, 0, 10, '11:00', 'Vacunación', 'pendiente'),
    (1, 1, 10, '12:00', 'Consulta', 'confirmada'),
    (2, 3, 10, '13:00', 'Control', 'pendiente'),
]

DIAGNOSTICOS = {
    4: ('Angina de pecho estable',        'Dolor torácico opresivo con esfuerzo, cede con reposo. Se indica ECG y control en 15 días.'),
    9: ('Infección respiratoria alta',    'Rinorrea, odinofagia, tos seca. Afebril. Tratamiento sintomático y control si persiste.'),
}

HORARIOS = [(d, ini, fin) for d in range(1, 6) for ini, fin in [('08:00','12:00'), ('14:00','18:00')]]


def _user(cursor, nombre, login, pwd_hash, id_rol, cedula, tel, mail, tipo, verified=1):
    cursor.execute("SELECT id_usuario FROM Usuarios WHERE usuario_login = ?", (login,))
    row = cursor.fetchone()
    if row:
        cursor.execute(
            "UPDATE Usuarios SET contraseña = ?, activo = 1, email_verified = ? WHERE id_usuario = ?",
            (pwd_hash, verified, row[0]),
        )
        return row[0], False
    cursor.execute("""
        INSERT INTO Usuarios
            (nombre_completo, usuario_login, contraseña, id_rol, cedula, telefono, gmail, tipo_usuario, activo, email_verified)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
    """, (nombre, login, pwd_hash, id_rol, cedula, tel, mail, tipo, verified))
    return cursor.lastrowid, True


def seed_admins(cursor, rol_admin):
    pwd = generate_password_hash('admin123')
    for nombre, login, ced, mail in ADMINS:
        # El parámetro 'tel' (teléfono) se pasa como None porque ya no se pide en el registro
        uid, created = _user(cursor, nombre, login, pwd, rol_admin, ced, None, mail, 'admin')
        
        # Si el usuario ya existía (creado por init_database.py), nos aseguramos de que esté verificado
        if not created:
            cursor.execute("UPDATE Usuarios SET email_verified = 1 WHERE id_usuario = ?", (uid,))
            
        print(f"  {'+' if created else '='} {login} (usuario id={uid})")


def seed_medicos(cursor, rol_med):
    pwd = generate_password_hash(PWD_MED)
    ids = []
    for nombre, login, ced, tel, mail, esp, col, años in MEDICOS:
        uid, created = _user(cursor, nombre, login, pwd, rol_med, ced, tel, mail, 'medico')
        print(f"  {'+' if created else '='} {login} (usuario id={uid})")
        cursor.execute("SELECT id_medico FROM Medicos WHERE id_usuario = ?", (uid,))
        r = cursor.fetchone()
        if r:
            id_med = r[0]
        else:
            cursor.execute("""
                INSERT INTO Medicos (id_usuario, especialidad, numero_colegiado, años_experiencia, estado)
                VALUES (?, ?, ?, ?, 'A')
            """, (uid, esp, col, años))
            id_med = cursor.lastrowid
            print(f"    + perfil {esp} (id_medico={id_med})")
        cursor.execute("SELECT COUNT(*) FROM Horarios_disponibles WHERE id_medico = ?", (id_med,))
        if cursor.fetchone()[0] == 0:
            for d, ini, fin in HORARIOS:
                cursor.execute("""
                    INSERT INTO Horarios_disponibles (id_medico, dia_semana, hora_inicio, hora_fin)
                    VALUES (?, ?, ?, ?)
                """, (id_med, d, ini, fin))
            print(f"    + 10 horarios L-V")
        ids.append(id_med)
    return ids


def seed_recepcion(cursor, rol_rec):
    nombre, login, ced, tel, mail = RECEPCION
    pwd = generate_password_hash(PWD_REC)
    uid, created = _user(cursor, nombre, login, pwd, rol_rec, ced, tel, mail, 'recepcion')
    print(f"  {'+' if created else '='} {login} (usuario id={uid})")
    return uid


def seed_test_users(cursor, rol_pac):
    pwd = generate_password_hash('password123')
    for nombre, login, ced, tel, mail in TEST_USERS:
        # verified=0 hace que el usuario requiera verificación de correo
        uid, created = _user(cursor, nombre, login, pwd, rol_pac, ced, tel, mail, 'paciente', verified=0)
        print(f"  {'+' if created else '='} {login} (usuario id={uid}) - NO VERIFICADO")
        
        # Crear su perfil de paciente para que pueda iniciar sesión después de verificar
        cursor.execute("SELECT id_paciente FROM Pacientes WHERE id_usuario = ?", (uid,))
        if not cursor.fetchone():
            cursor.execute("INSERT INTO Pacientes (id_usuario, estado) VALUES (?, 'A')", (uid,))
            print(f"    + perfil MÍNIMO (id_paciente={cursor.lastrowid})")


def seed_pacientes(cursor, rol_pac):
    pwd = generate_password_hash(PWD_PAC)
    ids = []
    for row in PACIENTES:
        nombre, login, ced, tel, mail, completo, fn, gen, ts, al, ec, ce, te = row
        uid, created = _user(cursor, nombre, login, pwd, rol_pac, ced, tel, mail, 'paciente')
        print(f"  {'+' if created else '='} {login} (usuario id={uid})")
        cursor.execute("SELECT id_paciente FROM Pacientes WHERE id_usuario = ?", (uid,))
        r = cursor.fetchone()
        if r:
            id_pac = r[0]
        elif completo:
            cursor.execute("""
                INSERT INTO Pacientes
                    (id_usuario, fecha_nacimiento, genero, tipo_sangre, alergias,
                     enfermedades_cronicas, contacto_emergencia, telefono_emergencia, estado)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'A')
            """, (uid, fn, gen, ts, al, ec, ce, te))
            id_pac = cursor.lastrowid
            print(f"    + perfil COMPLETO (id_paciente={id_pac})")
        else:
            cursor.execute("INSERT INTO Pacientes (id_usuario, estado) VALUES (?, 'A')", (uid,))
            id_pac = cursor.lastrowid
            print(f"    + perfil MÍNIMO (id_paciente={id_pac})")
        ids.append(id_pac)
    return ids


def seed_citas(cursor, id_meds, id_pacs):
    hoy = date.today()
    ids = {}
    for idx, (m, p, off, hora, motivo, estado) in enumerate(CITAS):
        fecha = (hoy + timedelta(days=off)).isoformat()
        cursor.execute("""
            SELECT id_cita FROM Citas
            WHERE id_medico = ? AND id_paciente = ? AND fecha_cita = ? AND hora_cita = ?
        """, (id_meds[m], id_pacs[p], fecha, hora))
        r = cursor.fetchone()
        if r:
            ids[idx] = r[0]
            continue
        cursor.execute("""
            INSERT INTO Citas
                (id_medico, id_paciente, fecha_cita, hora_cita, motivo_consulta, estado, fecha_creacion)
            VALUES (?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
        """, (id_meds[m], id_pacs[p], fecha, hora, motivo, estado))
        ids[idx] = cursor.lastrowid
        print(f"  + cita {idx+1:2d}/12  {fecha} {hora}  {estado:12s} (id_cita={ids[idx]})")
    return ids


def seed_diagnosticos(cursor, ids_citas):
    for idx, (causa, sintomas) in DIAGNOSTICOS.items():
        id_cita = ids_citas.get(idx)
        if not id_cita:
            continue
        cursor.execute("SELECT id_diagnostico FROM Diagnostico WHERE id_cita = ?", (id_cita,))
        if cursor.fetchone():
            continue
        cursor.execute("SELECT id_paciente, id_medico FROM Citas WHERE id_cita = ?", (id_cita,))
        id_pac, id_med = cursor.fetchone()
        cursor.execute("""
            INSERT INTO Diagnostico (id_cita, id_paciente, id_medico, enfermedad_causa, descripcion_sintomas)
            VALUES (?, ?, ?, ?, ?)
        """, (id_cita, id_pac, id_med, causa, sintomas))
        print(f"  + diagnóstico cita {idx+1}: {causa}")


def main():
    print("═" * 60)
    print("  FASE 8 — SEED DE DATOS REALES")
    print("═" * 60)
    init_database()
    conn = get_db_connection()
    if not conn:
        print("❌ Sin conexión"); return 1
    try:
        cur = conn.cursor()
        cur.execute("SELECT nombre_rol, id_rol FROM Roles")
        roles = dict(cur.fetchall())
        rol_admin = roles.get('Administrador')
        rol_med = roles.get('Médico')
        rol_pac = roles.get('Paciente')
        rol_rec = roles.get('Recepcionista')
        if not all([rol_admin, rol_med, rol_pac, rol_rec]):
            print("❌ Faltan roles. Ejecuta init_database()"); return 1

        print("\n── Administradores ──");  seed_admins(cur, rol_admin)
        print("\n── Médicos ──");         id_meds = seed_medicos(cur, rol_med)
        print("\n── Recepcionista ──");   seed_recepcion(cur, rol_rec)
        print("\n── Pacientes ──");       id_pacs = seed_pacientes(cur, rol_pac)
        print("\n── Usuarios de Prueba ──"); seed_test_users(cur, rol_pac)
        print("\n── Citas ──");           ids_citas = seed_citas(cur, id_meds, id_pacs)
        print("\n── Diagnósticos ──");    seed_diagnosticos(cur, ids_citas)

        conn.commit()

        print("\n" + "═" * 60)
        print("  ✅ SEED COMPLETADO")
        print("═" * 60)
        for t in ['Usuarios','Medicos','Pacientes','Citas','Diagnostico','Horarios_disponibles']:
            cur.execute(f"SELECT COUNT(*) FROM {t}")
            print(f"  {t:24s} {cur.fetchone()[0]}")
        print(f"\n  🔐 Credenciales:")
        print(f"     admin          / admin123")
        print(f"     admin2         / admin123")
        print(f"     mgonzalez      / {PWD_MED}")
        print(f"     crodriguez     / {PWD_MED}")
        print(f"     aperez         / {PWD_MED}")
        print(f"     lmartinez      / {PWD_REC}")
        print(f"     paciente1..6   / {PWD_PAC}")
        print(f"     testuser2      / password123 (SIN VERIFICAR)")
        return 0
    except Exception as e:
        conn.rollback()
        print(f"\n❌ {e}")
        import traceback; traceback.print_exc()
        return 1
    finally:
        conn.close()

if __name__ == '__main__':
    sys.exit(main())
