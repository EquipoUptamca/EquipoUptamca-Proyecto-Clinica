// static/js/utils.js - Funciones Globales de MedAsistencia
window.MedUtils = {
    getStatusBadgeColor: function(status) {
        switch (status) {
            case 'confirmada': return 'primary';
            case 'completada': return 'success';
            case 'pendiente': return 'warning';
            case 'cancelada': return 'danger';
            case 'programada': return 'warning';
            default: return 'secondary';
        }
    },
    
    getStatusText: function(status) {
        if (!status) return 'Desconocido';
        return status.charAt(0).toUpperCase() + status.slice(1);
    },
    
    timeAgo: function(dateString) {
        if (!dateString) return 'Fecha desconocida';
        try {
            var date = new Date(dateString.replace(' ', 'T') + 'Z');
            var now = new Date();
            var seconds = Math.floor((now - date) / 1000);
            var interval = seconds / 31536000;
            if (interval > 1) return 'hace ' + Math.floor(interval) + ' años';
            interval = seconds / 2592000;
            if (interval > 1) return 'hace ' + Math.floor(interval) + ' meses';
            interval = seconds / 86400;
            if (interval > 1) return 'hace ' + Math.floor(interval) + ' días';
            interval = seconds / 3600;
            if (interval > 1) return 'hace ' + Math.floor(interval) + ' horas';
            interval = seconds / 60;
            if (interval > 1) return 'hace ' + Math.floor(interval) + ' minutos';
            return 'hace unos segundos';
        } catch (e) {
            return 'Fecha inválida';
        }
    }
};

// ═══════════════════════════════════════════════════════════════
// INTERCEPTOR GLOBAL DE FETCH PARA CSRF
// Añade automáticamente el token CSRF a las peticiones mutables.
// ═══════════════════════════════════════════════════════════════
(function() {
    const originalFetch = window.fetch;
    window.fetch = function(url, options) {
        options = options || {};
        
        // Obtener el token CSRF de la meta etiqueta
        const metaTag = document.querySelector('meta[name="csrf-token"]');
        const csrfToken = metaTag ? metaTag.getAttribute('content') : null;

        // Solo aplicar a métodos que modifican estado
        const method = (options.method || 'GET').toUpperCase();
        const isMutable = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(method);

        if (csrfToken && isMutable) {
            // Asegurarnos de que headers exista
            options.headers = options.headers || {};
            
            // Si los headers son un objeto plano (no un Headers object)
            if (options.headers instanceof Headers) {
                options.headers.append('X-CSRFToken', csrfToken);
            } else if (Array.isArray(options.headers)) {
                options.headers.push(['X-CSRFToken', csrfToken]);
            } else {
                options.headers['X-CSRFToken'] = csrfToken;
            }
        }

        return originalFetch(url, options);
    };
})();

// ═══════════════════════════════════════════════════════════════
// MODAL DE CONFIRMACIÓN GLOBAL (Reemplaza a confirm() nativo)
// ═══════════════════════════════════════════════════════════════
window.showCustomConfirm = function({ title, message, details, icon, iconType, buttonText, buttonClass, onConfirm }) {
    let modalEl = document.getElementById('global-confirm-modal');
    if (!modalEl) {
        modalEl = document.createElement('div');
        modalEl.id = 'global-confirm-modal';
        modalEl.className = 'modal fade';
        modalEl.tabIndex = -1;
        modalEl.innerHTML = `
            <div class="modal-dialog modal-dialog-centered">
                <div class="modal-content">
                    <div class="modal-header">
                        <h5 class="modal-title" id="global-confirm-title"></h5>
                        <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
                    </div>
                    <div class="modal-body text-center py-4">
                        <div id="global-confirm-icon" class="modal-confirm-icon-wrapper mx-auto"></div>
                        <p id="global-confirm-message" class="mb-3"></p>
                        <div id="global-confirm-details" class="alert text-start small d-none"></div>
                    </div>
                    <div class="modal-footer">
                        <button type="button" class="btn btn-secondary" data-bs-dismiss="modal">
                            <i class="fas fa-times me-1"></i>Cancelar
                        </button>
                        <button type="button" class="btn" id="global-confirm-btn"></button>
                    </div>
                </div>
            </div>
        `;
        document.body.appendChild(modalEl);
    }

    // Configurar contenido
    modalEl.querySelector('#global-confirm-title').innerHTML = title;
    
    const iconEl = modalEl.querySelector('#global-confirm-icon');
    iconEl.className = `modal-confirm-icon-wrapper ${iconType || 'info'} mx-auto`;
    iconEl.innerHTML = `<i class="fas ${icon || 'fa-question-circle'}"></i>`;

    modalEl.querySelector('#global-confirm-message').innerHTML = message;

    const detailsEl = modalEl.querySelector('#global-confirm-details');
    if (details) {
        detailsEl.classList.remove('d-none');
        // Añadimos 'd-flex align-items-start' para que el ícono y el texto se alineen bien arriba
        detailsEl.className = `alert alert-${iconType === 'danger' ? 'danger' : 'warning'} text-start small d-flex align-items-start`;
        // Envolvemos el texto en un <div> para que fluya correctamente y no se rompa palabra por palabra
        detailsEl.innerHTML = `<i class="fas fa-exclamation-triangle me-2 mt-1"></i> <div>${details}</div>`;
    } else {
        detailsEl.classList.add('d-none');
    }

    const btn = modalEl.querySelector('#global-confirm-btn');
    btn.className = `btn ${buttonClass || 'btn-primary'}`;
    btn.innerHTML = buttonText || 'Confirmar';

    const bsModal = bootstrap.Modal.getOrCreateInstance(modalEl);
    
    // Clonar botón para limpiar listeners viejos
    const newBtn = btn.cloneNode(true);
    btn.parentNode.replaceChild(newBtn, btn);

    newBtn.addEventListener('click', () => {
        bsModal.hide();
        if (onConfirm) onConfirm();
    });

    bsModal.show();
};
