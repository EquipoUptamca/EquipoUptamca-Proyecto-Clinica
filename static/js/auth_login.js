document.addEventListener('DOMContentLoaded', function() {
    // --- DOM Elements ---
    const form = document.getElementById('loginForm');
    const messageContainer = document.getElementById('message');
    const identificadorInput = document.getElementById('identificador');
    const passwordInput = document.getElementById('contraseña');
    const togglePassword = document.getElementById('togglePassword');
    const submitBtn = form.querySelector('button[type="submit"]');
    const btnText = document.getElementById('btn-text');

    // --- Initial Setup ---
    setupEventListeners();

    // --- Functions ---
    function setupEventListeners() {
        if (togglePassword) {
            togglePassword.addEventListener('click', togglePasswordVisibility);
        }

        form.querySelectorAll('input').forEach(input => {
            input.addEventListener('blur', () => validateField(input));
        });

        form.addEventListener('submit', handleFormSubmit);
    }

    function togglePasswordVisibility() {
        const isPassword = passwordInput.type === 'password';
        passwordInput.type = isPassword ? 'text' : 'password';
        togglePassword.classList.toggle('fa-eye-slash', !isPassword);
        togglePassword.classList.toggle('fa-eye', isPassword);
    }

    async function handleFormSubmit(event) {
        event.preventDefault();
        event.stopPropagation();

        if (validateAllFields()) {
            await submitFormData();
        } else {
            showMessage('Por favor, corrija los errores.', 'error');
        }
    }

    function validateAllFields() {
        const isIdentificadorValid = validateField(identificadorInput);
        const isPasswordValid = validateField(passwordInput);
        return isIdentificadorValid && isPasswordValid;
    }

    function validateField(field) {
        clearError(field);
        if (field.required && !field.value.trim()) {
            showError(field, 'Este campo es obligatorio.');
            return false;
        }
        return true;
    }

    async function submitFormData() {
        setLoadingState(true);
        const identificador = identificadorInput.value.trim();
        const contraseña = passwordInput.value;

        try {
            const response = await fetch('/api/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ identificador, contraseña })
            });

            const result = await response.json();

            if (response.ok) {
                // Éxito: fade out del botón + mostrar mensaje centrado
                submitBtn.style.transition = 'opacity 0.25s ease, transform 0.25s ease';
                submitBtn.style.opacity = '0';
                submitBtn.style.transform = 'scale(0.95)';
                setTimeout(() => {
                    submitBtn.style.display = 'none';
                    showMessage('Inicio de sesión exitoso. Redirigiendo...', 'success');
                }, 250);
                setTimeout(() => {
                    window.location.href = result.redirect || '/dashboard';
                }, 1700);
            } else {
                // Error: el botón sigue visible para permitir reintento
                showMessage(result.error || 'Credenciales incorrectas.', 'error');
                setLoadingState(false);
            }
        } catch (error) {
            console.error('Error de red:', error);
            showMessage('Error de conexión con el servidor. Intente más tarde.', 'error');
            setLoadingState(false);
        }
    }

    function setLoadingState(isLoading) {
        submitBtn.disabled = isLoading;
        const icon = submitBtn.querySelector('i');
        if (isLoading) {
            btnText.textContent = 'Ingresando...';
            icon.className = 'fas fa-spinner fa-spin';
        } else {
            btnText.textContent = 'Ingresar';
            icon.className = 'fas fa-sign-in-alt';
        }
    }

    function showError(field, message) {
        const errorElement = document.getElementById(`${field.id}_error`);
        if (errorElement) {
            errorElement.textContent = message;
            field.closest('.form-group').classList.add('error');
        }
    }

    function clearError(field) {
        const errorElement = document.getElementById(`${field.id}_error`);
        if (errorElement) {
            errorElement.textContent = '';
            field.closest('.form-group').classList.remove('error');
        }
    }

    let messageTimeoutId = null;

    function showMessage(message, type) {
        // Cancelar cualquier timeout pendiente (evita que un mensaje viejo
        // desaparezca al nuevo antes de tiempo)
        if (messageTimeoutId) {
            clearTimeout(messageTimeoutId);
            messageTimeoutId = null;
        }

        messageContainer.innerHTML = `
            <div class="message ${type}">
                <i class="fas ${type === 'success' ? 'fa-check-circle' : 'fa-exclamation-circle'}"></i>
                <span>${message}</span>
            </div>
        `;
        messageContainer.classList.add('show');

        // Para errores: auto-ocultar a los 5 segundos
        // Para éxito: no ocultar (porque ya hay redirect en camino)
        if (type === 'error') {
            messageTimeoutId = setTimeout(() => {
                messageContainer.classList.remove('show');
                // Re-habilitar el botón para que el usuario pueda reintentar
                setLoadingState(false);
                messageTimeoutId = null;
            }, 3000);
        } else {
            messageContainer.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
    }
});
