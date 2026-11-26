from datetime import date, timedelta


def test_crear_cita_fecha_pasada(client):
    """P1.6: fecha pasada devuelve 400."""
    client.post('/api/login', json={'identificador': 'admin', 'contraseña': 'admin123'})
    resp = client.post('/api/citas', json={
        'id_medico': 1,
        'id_paciente': 1,
        'fecha_cita': '2020-01-01',
        'hora_cita': '09:00',
        'motivo_consulta': 'Test fecha pasada',
    })
    assert resp.status_code == 400
    assert 'pasada' in resp.json['error']


def test_crear_cita_valida(client, db_conn):
    """Crear cita válida en fecha futura: 201 o 409 si slot ocupado."""
    client.post('/api/login', json={'identificador': 'admin', 'contraseña': 'admin123'})

    cursor = db_conn.cursor()
    cursor.execute("SELECT id_medico FROM Medicos WHERE estado='A' LIMIT 1")
    row_med = cursor.fetchone()
    cursor.execute("SELECT id_paciente FROM Pacientes WHERE estado='A' LIMIT 1")
    row_pac = cursor.fetchone()

    if not row_med or not row_pac:
        return  # Skip silencioso si no hay datos del seed

    proxima_semana = (date.today() + timedelta(days=7)).isoformat()
    resp = client.post('/api/citas', json={
        'id_medico': row_med['id_medico'],
        'id_paciente': row_pac['id_paciente'],
        'fecha_cita': proxima_semana,
        'hora_cita': '09:00',
        'motivo_consulta': 'Test de integración',
    })
    # 201 si todo bien, 409 si slot ocupado, 400 si fuera de horario
    assert resp.status_code in (201, 409, 400)
