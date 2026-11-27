from datetime import date, timedelta

from app.blueprints import chatbot


def test_analiza_agenda_y_explica_resumen_desde_datos(monkeypatch):
    captured = {}

    def fake_run_query(sql, params=(), one=False):
        captured['sql'] = sql
        captured['params'] = params
        return [
            {'estado': 'pendiente', 'medico': 'Dra. Ada', 'total': 3},
            {'estado': 'completada', 'medico': 'Dr. Beto', 'total': 1},
            {'estado': 'confirmada', 'medico': 'Dra. Ada', 'total': 2},
        ]

    monkeypatch.setattr(chatbot, 'run_query', fake_run_query)
    response = chatbot.get_role_response('recepcion', 'Analiza la agenda de hoy', {'tipo_usuario': 'recepcion'})

    assert '6</strong> cita(s)' in response['text']
    assert 'Dra. Ada tiene más citas' in response['text']
    assert 'Criterio:' in response['text']
    assert 'c.fecha_cita >= ?' in captured['sql']
    assert 'GROUP BY' in captured['sql']
    assert captured['params'] == [date.today(), date.today() + timedelta(days=1)]


def test_analisis_medico_filtra_solo_sus_citas(monkeypatch):
    captured = {}

    def fake_run_query(sql, params=(), one=False):
        captured['sql'] = sql
        captured['params'] = params
        return [{'estado': 'pendiente', 'medico': 'Dra. Ada', 'total': 2}]

    monkeypatch.setattr(chatbot, 'run_query', fake_run_query)
    response = chatbot.get_role_response('medico', 'Analiza mi agenda de hoy', {
        'tipo_usuario': 'medico', 'id_medico': 12,
    })

    assert '2</strong> cita(s)' in response['text']
    assert 'c.id_medico = ?' in captured['sql']
    assert captured['params'][-1] == 12
    assert 'tus citas' in response['text']


def test_analisis_paciente_filtra_solo_sus_citas(monkeypatch):
    captured = {}

    def fake_run_query(sql, params=(), one=False):
        captured['sql'] = sql
        captured['params'] = params
        if 'FROM Pacientes' in sql:
            return (34,)
        return [{'estado': 'confirmada', 'medico': 'Dr. Beto', 'total': 1}]

    monkeypatch.setattr(chatbot, 'run_query', fake_run_query)
    response = chatbot.get_role_response('paciente', 'Analiza mis citas de hoy', {
        'tipo_usuario': 'paciente', 'id_usuario': 8,
    })

    assert 'c.id_paciente = ?' in captured['sql']
    assert captured['params'][-1] == 34
    assert 'únicamente tus citas' in response['text']


def test_periodo_semana_y_manana():
    today = date.today()
    tomorrow_start, tomorrow_end, _ = chatbot._appointment_period('citas manana')
    week_start, week_end, _ = chatbot._appointment_period('resumen esta semana')

    assert (tomorrow_start, tomorrow_end) == (today + timedelta(days=1), today + timedelta(days=2))
    assert week_start.weekday() == 0
    assert week_end - week_start == timedelta(days=7)