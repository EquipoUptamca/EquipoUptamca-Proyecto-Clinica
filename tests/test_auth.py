def test_login_failure(client):
    """Login con credenciales inválidas devuelve 401/404."""
    resp = client.post('/api/login', json={
        'identificador': 'no_existe',
        'contraseña': 'wrong',
    })
    assert resp.status_code in (401, 404)
    assert 'error' in resp.json


def test_login_success(client):
    """Login con admin/admin123 devuelve 200 y rol 1."""
    resp = client.post('/api/login', json={
        'identificador': 'admin',
        'contraseña': 'admin123',
    })
    assert resp.status_code == 200
    assert resp.json['id_rol'] == 1
    assert 'redirect' in resp.json


def test_dashboard_protected(client):
    """Sin sesión, una ruta privada redirige a /login."""
    resp = client.get('/admin_dashboard')
    assert resp.status_code == 302
    assert '/login' in resp.headers['Location']
