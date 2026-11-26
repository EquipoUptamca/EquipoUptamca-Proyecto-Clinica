document.addEventListener('DOMContentLoaded', () => {
    const codeForm = document.getElementById('codeForm');
    const passwordForm = document.getElementById('passwordForm');
    const codeMessage = document.getElementById('code-message');
    const passwordMessage = document.getElementById('password-message');
    const verifyBtn = document.getElementById('verify-code-btn');
    const resetBtn = document.getElementById('reset-pass-btn');
    const originalCodeBtnHTML = verifyBtn.innerHTML;
    const originalResetBtnHTML = resetBtn.innerHTML;

    const urlParams = new URLSearchParams(window.location.search);
    const identifier = urlParams.get('identifier');

    if (!identifier) {
        codeMessage.innerHTML = '<div class="message error"><i class="fas fa-exclamation-circle"></i> Identificador no encontrado.</div>';
        codeMessage.classList.add('show');
        verifyBtn.disabled = true;
        return;
    }

    // --- Funcionalidad del ojo para mostrar/ocultar contraseña ---
    document.querySelectorAll('.toggle-password').forEach(toggle => {
        toggle.addEventListener('click', function() {
            const input = this.closest('.password-wrapper').querySelector('input');
            if (input.type === 'password') {
                input.type = 'text';
                this.classList.remove('fa-eye-slash');
                this.classList.add('fa-eye');
            } else {
                input.type = 'password';
                this.classList.remove('fa-eye');
                this.classList.add('fa-eye-slash');
            }
        });
    });

    // --- Paso 1: Verificar Código ---
    codeForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const codeInput = document.getElementById('code').value.trim();
        
        if (!codeInput) {
            showMessage(codeMessage, 'Ingresa el código de verificación.', 'error');
            return;
        }

        verifyBtn.disabled = true;
        verifyBtn.innerHTML = '<span class="spinner-border spinner-border-sm"></span> Verificando...';

        try {
            const csrfToken = document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') || '';
            const response = await fetch('/api/verify-reset-code', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'X-CSRFToken': csrfToken },
                body: JSON.stringify({ code: codeInput, identificador: identifier })
            });
            const data = await response.json();

            if (response.ok) {
                // Delay de 0.5 segundos para que la transición sea suave
                setTimeout(() => {
                    codeForm.classList.add('d-none');
                    passwordForm.classList.remove('d-none');
                }, 500);
            } else {
                showMessage(codeMessage, data.error || 'Error al verificar el código', 'error');
                verifyBtn.disabled = false;
                verifyBtn.innerHTML = originalCodeBtnHTML;
            }
        } catch (error) {
            showMessage(codeMessage, 'Error de conexión con el servidor', 'error');
            verifyBtn.disabled = false;
            verifyBtn.innerHTML = originalCodeBtnHTML;
        }
    });

    // --- Paso 2: Restablecer Contraseña ---
    passwordForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const newPass = document.getElementById('new_password').value;
        const confirmPass = document.getElementById('confirm_password').value;
        const codeInput = document.getElementById('code').value.trim();

        if (newPass !== confirmPass) {
            showMessage(passwordMessage, 'Las contraseñas no coinciden.', 'error');
            return;
        }
        if (newPass.length < 8) {
            showMessage(passwordMessage, 'La contraseña debe tener al menos 8 caracteres.', 'error');
            return;
        }

        resetBtn.disabled = true;
        resetBtn.innerHTML = '<span class="spinner-border spinner-border-sm"></span> Guardando...';

        try {
            const csrfToken = document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') || '';
            const response = await fetch('/api/reset-password', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'X-CSRFToken': csrfToken },
                body: JSON.stringify({
                    identificador: identifier,
                    code: codeInput,
                    nueva_contraseña: newPass
                })
            });
            const data = await response.json();

            if (response.ok) {
                window.location.href = '/login';
            } else {
                showMessage(passwordMessage, data.error || 'Error al restablecer la contraseña', 'error');
                resetBtn.disabled = false;
                resetBtn.innerHTML = originalResetBtnHTML;
            }
        } catch (error) {
            showMessage(passwordMessage, 'Error de conexión con el servidor', 'error');
            resetBtn.disabled = false;
            resetBtn.innerHTML = originalResetBtnHTML;
        }
    });

    // Función unificada para mostrar errores igual que en el Login
    function showMessage(container, message, type) {
        // Limpiar cualquier temporizador previo para evitar parpadeos si se envían varios errores seguidos
        if (container.dataset.timeoutId) {
            clearTimeout(container.dataset.timeoutId);
        }

        container.innerHTML = `
            <div class="message ${type}">
                <i class="fas fa-exclamation-circle"></i>
                ${message}
            </div>
        `;
        container.classList.add('show');

        // Temporizador de 5 segundos para ocultar el mensaje
        const timeoutId = setTimeout(() => {
            container.classList.remove('show');
            // Esperar a que termine la animación CSS para limpiar el HTML
            setTimeout(() => { container.innerHTML = ''; }, 300);
            delete container.dataset.timeoutId;
        }, 5000);

        container.dataset.timeoutId = timeoutId;
    }
});
