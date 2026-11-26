document.addEventListener('DOMContentLoaded', function() {
    // --- DOM Elements ---
    const form = document.getElementById('registerForm');
    const messageContainer = document.getElementById('message');
    const passwordInput = document.getElementById('contraseña');
    const submitBtn = form.querySelector('button[type="submit"]');
    const btnText = document.getElementById('btn-text');

    // --- Initial Setup ---
    setupEventListeners();

    // --- Functions ---

    function setupEventListeners() {
        // Toggle password visibility
        form.querySelectorAll('.toggle-password').forEach(toggle => {
            toggle.addEventListener('click', togglePasswordVisibility);
        });

        // Real-time validation on input blur
        form.querySelectorAll('input, select').forEach(input => {
            input.addEventListener('blur', () => validateField(input));
            input.addEventListener('input', () => clearError(input));
        });

        // Form submission
        form.addEventListener('submit', handleFormSubmit);

        // Cédula validation (Venezuelan format)
        document.getElementById('cedula').addEventListener('input', function(e) {
            let value = e.target.value.toUpperCase();
            // Remove any existing dashes for processing
            value = value.replace('-', '');
            
            if (value.length > 0) {
                // Add dash after first character if it's V, E, G, or J
                if (/^[VEGJ]/i.test(value) && value.length > 1) {
                    value = value.charAt(0) + '-' + value.substring(1);
                }
                // Limit to 10 characters total (V-12345678)
                value = value.substring(0, 10);
            }
            e.target.value = value;
        });

    }

    function togglePasswordVisibility(event) {
        const icon = event.target;
        const wrapper = icon.closest('.password-wrapper');
        const input = wrapper.querySelector('input');
        
        if (input.type === 'password') {
            input.type = 'text';
            icon.classList.remove('fa-eye-slash');
            icon.classList.add('fa-eye');
        } else {
            input.type = 'password';
            icon.classList.remove('fa-eye');
            icon.classList.add('fa-eye-slash');
        }
    }

    async function handleFormSubmit(event) {
        event.preventDefault();
        const isFormValid = await validateAllFields();
        
        if (isFormValid) {
            await submitFormData();
        } else {
            showMessage('Corrija los errores del formulario', 'error');
            // Scroll to first error
            const firstError = form.querySelector('.error');
            if (firstError) {
                firstError.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
        }
    }

    async function validateAllFields() {
        let isValid = true;
        
        // Validate all required fields
        const fieldsToValidate = [
            'nombre_completo', 'usuario_login', 'cedula', 'gmail', 
            'contraseña', 'confirm_password'
        ];
        
        for (const fieldName of fieldsToValidate) {
            const field = document.querySelector(`[name="${fieldName}"]`);
            if (field && !validateField(field)) {
                isValid = false;
            }
        }
        
        // Additional async validations
        if (isValid) {
            isValid = await performAsyncValidations();
        }
        
        return isValid;
    }

    async function performAsyncValidations() {
        let isValid = true;
        
        // Check username availability
        const username = document.querySelector('[name="usuario_login"]').value;
        if (username && !await checkFieldAvailability('username', username)) {
            isValid = false;
        }
        
        // Check cedula availability
        const cedula = document.querySelector('[name="cedula"]').value;
        if (cedula && !await checkFieldAvailability('cedula', cedula)) {
            isValid = false;
        }
        
        // Check email availability
        const email = document.querySelector('[name="gmail"]').value;
        if (email && !await checkFieldAvailability('email', email)) {
            isValid = false;
        }
        
        return isValid;
    }

    async function checkFieldAvailability(fieldType, value) {
        if (!value) return true;
        
        try {
            const endpoint = `/api/check-${fieldType}?${fieldType}=${encodeURIComponent(value)}`;
            const response = await fetch(endpoint);
            
            if (!response.ok) {
                throw new Error(`Error checking ${fieldType}`);
            }
            
            const result = await response.json();
            
            if (result.exists) {
                const field = document.querySelector(`[name="${fieldType === 'username' ? 'usuario_login' : fieldType}"]`);
                showError(field, `Este ${fieldType === 'username' ? 'nombre de usuario' : fieldType} ya está en uso.`);
                return false;
            }
            
            return true;
        } catch (error) {
            console.error(`Error checking ${fieldType}:`, error);
            return true; // Don't block form submission on network errors
        }
    }

    function validateField(field) {
        clearError(field);
        let isValid = true;
        const value = field.value.trim();

        if (field.required && !value) {
            showError(field, 'Este campo es obligatorio.');
            isValid = false;
        } else if (value) {
            switch (field.name) {
                case 'nombre_completo':
                    if (value.length < 5) {
                        showError(field, 'Debe tener al menos 5 caracteres.');
                        isValid = false;
                    } else if (!/^[a-zA-ZáéíóúÁÉÍÓÚñÑ\s]{5,100}$/.test(value)) {
                        showError(field, 'Solo se permiten letras y espacios.');
                        isValid = false;
                    }
                    break;
                case 'usuario_login':
                    if (value.length < 4) {
                        showError(field, 'Debe tener al menos 4 caracteres.');
                        isValid = false;
                    } else if (!/^[a-zA-Z0-9_]{4,50}$/.test(value)) {
                        showError(field, 'Solo se permiten letras, números y guiones bajos.');
                        isValid = false;
                    }
                    break;
                case 'cedula':
                    if (!/^[VEGJ]-\d{5,9}$/i.test(value)) {
                        showError(field, 'Formato inválido. Use V-12345678');
                        isValid = false;
                    }
                    break;
                case 'gmail':
                    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
                        showError(field, 'Ingrese un correo electrónico válido.');
                        isValid = false;
                    }
                    break;
                case 'contraseña':
                    // Regla simplificada: solo validar longitud
                    if (value.length < 8) {
                        showError(field, 'La contraseña debe tener al menos 8 caracteres.');
                        isValid = false;
                    }
                    break;
                case 'confirm_password':
                    if (value !== passwordInput.value) {
                        showError(field, 'Las contraseñas no coinciden.');
                        isValid = false;
                    }
                    break;
            }
        }
        return isValid;
    }

    async function submitFormData() {
        setLoadingState(true);
        
        // Prepare form data
        const formData = new FormData(form);
        const data = {
            nombre_completo: formData.get('nombre_completo'),
            usuario_login: formData.get('usuario_login'),
            cedula: formData.get('cedula'),
            
            gmail: formData.get('gmail'),
            contraseña: formData.get('contraseña'),
            tipo_usuario: 'paciente'
        };

        try {
            const response = await fetch('/api/register', {
                method: 'POST',
                headers: { 
                    'Content-Type': 'application/json',
                },
                body: JSON.stringify(data)
            });

            const result = await response.json();

            if (response.ok) {
                // Fade out del botón + mensaje centrado en su lugar
                submitBtn.style.transition = 'opacity 0.25s ease, transform 0.25s ease';
                submitBtn.style.opacity = '0';
                submitBtn.style.transform = 'scale(0.95)';
                setTimeout(() => {
                    submitBtn.style.display = 'none';
                    showMessage('Registro exitoso. Redirigiendo...', 'success');
                }, 250);
                setTimeout(() => {
                    window.location.href = result.redirect || '/login';
                }, 1700);
            } else {
                let errorMessage = result.error || 'Ocurrió un error en el registro. Por favor, intente nuevamente.';
                
                if (result.missing_fields && result.missing_fields.length > 0) {
                    errorMessage += ` Campos faltantes: ${result.missing_fields.join(', ')}`;
                }
                
                if (result.field) {
                    const field = document.querySelector(`[name="${result.field === 'usuario_login' ? 'usuario_login' : result.field}"]`);
                    if (field) {
                        showError(field, errorMessage);
                    }
                }
                
                showMessage(errorMessage, 'error');
                setLoadingState(false);
            }
        } catch (error) {
            console.error('Error de red:', error);
            showMessage('Error de conexión. Por favor, verifique su conexión e intente nuevamente.', 'error');
            setLoadingState(false);
        }
    }

    function setLoadingState(isLoading) {
        submitBtn.disabled = isLoading;
        if (isLoading) {
            btnText.textContent = 'Registrando...';
            submitBtn.querySelector('i').className = 'fas fa-spinner fa-spin';
            submitBtn.style.opacity = '0.8';
        } else {
            btnText.textContent = 'Registrarse';
            submitBtn.querySelector('i').className = 'fas fa-arrow-right';
            submitBtn.style.opacity = '1';
        }
    }

    function showError(field, message) {
        const errorElement = document.getElementById(`${field.name || field.id}_error`);
        if (errorElement) {
            errorElement.textContent = message;
            field.closest('.form-group').classList.add('error');
        }
    }

    function clearError(field) {
        const errorElement = document.getElementById(`${field.name || field.id}_error`);
        if (errorElement) {
            errorElement.textContent = '';
            field.closest('.form-group').classList.remove('error');
        }
    }

    function showMessage(message, type) {
        if (window._registerMsgTimeout) {
            clearTimeout(window._registerMsgTimeout);
            window._registerMsgTimeout = null;
        }

        messageContainer.innerHTML = `
            <div class="message ${type}">
                <i class="fas ${type === 'success' ? 'fa-check-circle' : 'fa-exclamation-circle'}"></i>
                <span>${message}</span>
            </div>
        `;
        messageContainer.classList.add('show');

        if (type === 'error') {
            window._registerMsgTimeout = setTimeout(() => {
                messageContainer.classList.remove('show');
                setLoadingState(false);
                window._registerMsgTimeout = null;
            }, 3000);
        } else {
            messageContainer.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
    }

    
    // Auto-capitalize first letter of names
    document.getElementById('nombre_completo').addEventListener('blur', function() {
        if (this.value) {
            this.value = this.value.replace(/\b\w/g, c => c.toUpperCase());
        }
    });

    document.getElementById('gmail').addEventListener('blur', function() {
        if (this.value) {
            this.value = this.value.toLowerCase();
        }
    });
});