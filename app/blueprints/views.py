from flask import Blueprint, render_template, session, redirect, url_for, flash, request

from app.middleware import login_required, role_required

views_bp = Blueprint('views', __name__)


def protected_page(*allowed_roles):
    """Aplica autenticación y autorización a una página privada."""
    def decorator(view):
        return login_required(role_required(*allowed_roles)(view))
    return decorator


@views_bp.route('/')
def index():
    return render_template('public_index.html')


@views_bp.route('/demo')
def demo():
    flash('La demo interactiva estará disponible próximamente.', 'info')
    return redirect(url_for('views.faq'))


@views_bp.route('/privacy')
def privacy():
    return render_template('public_privacy.html')


@views_bp.route('/terms')
def terms():
    return render_template('public_terms.html')


@views_bp.route('/faq')
def faq():
    return render_template('public_faq.html')


@views_bp.route('/login')
def login_page():
    next_param = request.args.get('next')
    if next_param == 'support':
        flash('Por favor inicie sesión para acceder al chat de soporte', 'info')
    elif next_param == 'protected':
        flash('Por favor inicie sesión para acceder a esta página', 'warning')
    return render_template('auth_login.html')

@views_bp.route('/forgot_contraseña')
def forgot_contraseña():
    return render_template('auth_forgot_password.html')


@views_bp.route('/reset_contraseña')
def reset_contraseña():
    return render_template('auth_reset_password.html')


@views_bp.route('/register')
def register_page():
    return render_template('auth_register.html')


@views_bp.route('/doctor_dashboard')
@protected_page(2)
def doctor_dashboard(current_user):
    return render_template('doctor_dashboard.html', current_user=session)


@views_bp.route('/admin_dashboard')
@protected_page(1)
def admin_dashboard(current_user):
    return render_template('admin_dashboard.html', current_user=session)


@views_bp.route('/reception_dashboard')
@protected_page(3)
def reception_dashboard(current_user):
    return render_template('reception_dashboard.html', current_user=session)


@views_bp.route('/citas')
@protected_page(1, 3)
def citas(current_user):
    return render_template('shared_citas.html')


@views_bp.route('/nueva_cita')
@protected_page(1, 2, 3)
def nueva_cita(current_user):
    return render_template('shared_nueva_cita.html')


@views_bp.route('/pacientes')
@protected_page(1, 3)
def pacientes(current_user):
    return render_template('shared_pacientes.html', current_user=session)


@views_bp.route('/horarios_recep')
@protected_page(3)
def horarios_recep(current_user):
    return render_template('reception_horarios.html')


@views_bp.route('/directorio_medico_recep')
@protected_page(3)
def directorio_medico_recep(current_user):
    return render_template('reception_directorio_medico.html')


@views_bp.route('/medicos')
@protected_page(1)
def medicos(current_user):
    return render_template('admin_medicos.html', current_user=session)


@views_bp.route('/horarios')
@protected_page(1)
def horarios(current_user):
    return render_template('admin_horarios.html', current_user=session)


@views_bp.route('/users')
@protected_page(1)
def users(current_user):
    return render_template('admin_users.html', current_user=session)


@views_bp.route('/asistencias')
@protected_page(1)
def asistencias_page(current_user):
    return render_template('admin_asistencias.html', current_user=session)


@views_bp.route('/consultas_login')
@protected_page(2)
def consultas_login(current_user):
    # Al ingresar al módulo desde el menú lateral, solicitar autorización por cédula
    session.pop('consultas_autorizado', None)
    return render_template('doctor_consultas_login.html', current_user=current_user)


@views_bp.route('/consultas_pacientes')
@protected_page(2)
def consultas_pacientes(current_user):
    if not session.get('consultas_autorizado'):
        return redirect(url_for('views.consultas_login'))
    return render_template('doctor_consultas_pacientes.html', current_user=current_user)


@views_bp.route('/mi-horario')
@protected_page(2)
def Mi_Horario(current_user):
    return render_template('doctor_mi_horario.html')


@views_bp.route('/mis-citas-medico')
@protected_page(2)
def Mi_Citas(current_user):
    return render_template('doctor_mis_citas.html')


@views_bp.route('/paciente_dashboard')
@protected_page(4)
def paciente_dashboard(current_user):
    return render_template('patient_dashboard.html')


@views_bp.route('/mi_perfil')
@protected_page(1, 2, 3, 4)
def mi_perfil(current_user):
    return render_template('shared_mi_perfil.html')


@views_bp.route('/mis_citas_paciente')
@protected_page(4)
def mis_citas_paciente(current_user):
    return render_template('patient_mis_citas.html')


@views_bp.route('/reportes_recepcion')
@protected_page(3)
def reportes_recepcion(current_user):
    return render_template('reception_reportes.html')


@views_bp.route('/perfusiones')
@protected_page(2)
def perfusiones(current_user):
    return render_template('doctor_perfusiones.html', current_user=session)


@views_bp.route('/reportes_medico')
@protected_page(2)
def reportes_medico(current_user):
    flash('El módulo de reportes médicos todavía no está disponible.', 'info')
    return redirect(url_for('views.doctor_dashboard'))


@views_bp.route('/perfil_recepcion')
@protected_page(3)
def perfil_recepcion(current_user):
    return redirect(url_for('views.mi_perfil'))


@views_bp.route('/mis_consultas')
@protected_page(2)
def mis_citas_medico(current_user):
    return redirect(url_for('views.consultas_login'))


@views_bp.route('/admin/soporte')
@protected_page(1)
def admin_soporte(current_user):
    return render_template('admin_soporte.html', current_user=session)


@views_bp.route('/logout')
def logout():
    session.clear()
    return redirect(url_for('views.login_page'))
