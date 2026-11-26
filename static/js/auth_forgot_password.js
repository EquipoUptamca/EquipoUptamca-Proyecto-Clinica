document.addEventListener('DOMContentLoaded', function() {
    const recoveryForm = document.getElementById('recoveryForm');
    const messageContainer = document.getElementById('message');
    const btn = recoveryForm.querySelector('button[type="submit"]');
    
    // Variable declarada afuera para que el bloque finally pueda verla
    const originalBtnHTML = btn.innerHTML; 

    recoveryForm.addEventListener('submit', async function(e) {
        e.preventDefault();
        
        const identificador = document.getElementById('identificador').value.trim();
        
        if (!identificador) {
            showMessage('Ingrese su usuario o email', 'error');
            return;
        }
        
        try {
            btn.disabled = true;
            btn.innerHTML = '<span class="spinner-border spinner-border-sm"></span> Enviando...';
            
            const csrfToken = document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') || '';

            const response = await fetch('/api/password-recovery', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-CSRFToken': csrfToken
                },
                body: JSON.stringify({ identificador: identificador })
            });
            
            const data = await response.json();
            
            if (response.ok) {
                showMessage('Instrucciones enviadas. Revisa tu correo (o la consola del servidor).', 'success');
                // Redirigir a la pantalla de ingresar código
                setTimeout(() => {
                    window.location.href = `/reset_contraseña?identifier=${encodeURIComponent(identificador)}`;
                }, 2000);
            } else {
                showMessage(data.error || 'Error al procesar la solicitud', 'error');
            }
        } catch (error) {
            console.error('Error:', error);
            showMessage('Error de conexión con el servidor', 'error');
        } finally {
            // Pase lo que pase, restauramos el botón (ahora sí funciona)
            btn.disabled = false;
            btn.innerHTML = originalBtnHTML;
        }
    });
    
    function showMessage(message, type) {
        messageContainer.innerHTML = `
            <div class="message ${type}">
                <i class="fas ${type === 'success' ? 'fa-check-circle' : 'fa-exclamation-circle'}"></i>
                ${message}
            </div>
        `;
        messageContainer.classList.add('show');
        
        if (type === 'error') {
            setTimeout(() => {
                messageContainer.classList.remove('show');
                setTimeout(() => { messageContainer.innerHTML = ''; }, 300);
            }, 4000);
        }
    }
});
