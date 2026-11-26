/** Panel administrativo del chat de soporte en vivo. */
(function () {
    'use strict';

    document.addEventListener('DOMContentLoaded', function () {
        const listElement = document.getElementById('admin-chat-list');
        if (!listElement) return;

        const countElement = document.getElementById('admin-chat-open-count');
        const listError = document.getElementById('admin-chat-list-error');
        const emptyElement = document.getElementById('admin-chat-empty');
        const panelElement = document.getElementById('admin-chat-panel');
        const messagesElement = document.getElementById('admin-chat-messages');
        const titleElement = document.getElementById('admin-chat-window-title');
        const subtitleElement = document.getElementById('admin-chat-subtitle');
        const actionsElement = document.getElementById('admin-chat-actions');
                const form = document.getElementById('admin-chat-form');
        const input = document.getElementById('admin-chat-input');
        const sendButton = document.getElementById('admin-chat-send');

        let selectedConversationId = null;
        let conversationsTimer = null;
        let messagesTimer = null;
        let listRequest = false;
        let messagesRequest = false;
        let sessionExpired = false;

        function csrfHeaders(json = false) {
            const token = document.querySelector('meta[name="csrf-token"]')?.content || '';
            const headers = { 'X-CSRFToken': token };
            if (json) headers['Content-Type'] = 'application/json';
            return headers;
        }

        async function parseResponse(response) {
            const payload = await response.json().catch(() => ({}));
            if (!response.ok) {
                const error = new Error(payload.error || 'No se pudo completar la solicitud.');
                error.status = response.status;
                error.redirect = payload.redirect || null;
                throw error;
            }
            return payload;
        }

        function showToast(message, type = 'info') {
            let container = document.getElementById('flash-toast-container');
            if (!container) {
                container = document.createElement('div');
                container.id = 'flash-toast-container';
                container.className = 'flash-toast-container';
                document.body.appendChild(container);
            }

            const toast = document.createElement('div');
            // Mapear tipos a las clases de app.css
            const flashType = ['success', 'danger', 'warning', 'info'].includes(type) ? type : 'info';
            toast.className = `flash-toast flash-${flashType}`;
            
            let iconClass = 'fa-info-circle';
            if (type === 'success') iconClass = 'fa-check-circle';
            else if (type === 'danger') iconClass = 'fa-times-circle';
            else if (type === 'warning') iconClass = 'fa-exclamation-triangle';

            toast.innerHTML = `
                <i class="fas ${iconClass} flash-toast-icon"></i>
                <div class="flash-toast-message">${message}</div>
                <button type="button" class="flash-toast-close"><i class="fas fa-times"></i></button>
            `;

            container.appendChild(toast);
            
            // Animación de entrada
            setTimeout(() => toast.classList.add('show'), 50);

            // Auto-eliminar a los 5 segundos
            const timeout = setTimeout(() => {
                toast.classList.remove('show');
                setTimeout(() => toast.remove(), 300);
            }, 5000);

            // Botón para cerrar manualmente
            toast.querySelector('.flash-toast-close').addEventListener('click', () => {
                clearTimeout(timeout);
                toast.classList.remove('show');
                setTimeout(() => toast.remove(), 300);
            });
        }

        function hideFeedback() { /* Obsoleto: Ahora usamos showToast */ }

        function makeConversationButton(conversation) {
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'btn btn-outline-primary w-100 d-flex align-items-center justify-content-between';
            button.dataset.conversationId = String(conversation.id_conversacion);
            button.setAttribute('aria-pressed', String(Number(conversation.id_conversacion) === Number(selectedConversationId)));

            const details = document.createElement('span');
            details.className = 'd-flex flex-column text-start';
            const name = document.createElement('strong');
            name.textContent = conversation.nombre_usuario || `Usuario #${conversation.id_usuario}`;
            const lastActivity = document.createElement('small');
            lastActivity.className = 'text-muted';
            lastActivity.textContent = conversation.ultima_actividad || '';
            details.append(name, lastActivity);
            button.appendChild(details);

            const unread = Number(conversation.no_leidos || 0);
            if (unread > 0) {
                const badge = document.createElement('span');
                badge.className = 'badge bg-danger badge-circle';
                badge.textContent = String(unread);
                badge.setAttribute('aria-label', `${unread} mensajes no leídos`);
                button.appendChild(badge);
            }
            if (Number(conversation.id_conversacion) === Number(selectedConversationId)) {
                button.classList.remove('btn-outline-primary');
                button.classList.add('btn-primary');
            }
            return button;
        }

        async function loadConversations() {
            if (listRequest) return;
            if (document.visibilityState === 'hidden') return;
            listRequest = true;
            try {
                const response = await fetch('/api/chat/conversaciones', {
                    credentials: 'same-origin',
                    cache: 'no-store'
                });
                const payload = await parseResponse(response);
                const conversations = payload.conversaciones || [];
                const totalUnread = conversations.reduce((sum, c) => sum + Number(c.no_leidos || 0), 0);
                countElement.textContent = String(totalUnread);
                countElement.className = 'badge badge-navy badge-circle';
                // Ocultar el badge si no hay no leídos
                if (totalUnread === 0) {
                    countElement.classList.add('d-none');
                } else {
                    countElement.classList.remove('d-none');
                }
                listElement.replaceChildren();
                listError.classList.add('d-none');

                if (!conversations.length) {
                    const empty = document.createElement('p');
                    empty.className = 'text-muted mb-0';
                    empty.textContent = 'No hay conversaciones abiertas.';
                    listElement.appendChild(empty);
                } else {
                    conversations.forEach((conversation) => {
                        listElement.appendChild(makeConversationButton(conversation));
                    });
                }

                if (selectedConversationId && !conversations.some((c) => Number(c.id_conversacion) === Number(selectedConversationId))) {
                    clearSelection('La conversación dejó de estar abierta.');
                }
            } catch (error) {
                if (error.status === 401) {
                    // Sesión expirada: detener polling y redirigir
                    sessionExpired = true;
                    if (conversationsTimer) window.clearInterval(conversationsTimer);
                    if (messagesTimer) window.clearInterval(messagesTimer);
                    window.location.assign(error.redirect || '/login');
                    return;
                }
                listError.textContent = error.message;
                listError.classList.remove('d-none');
            } finally {
                listRequest = false;
            }
        }

        function renderMessages(messages) {
            const wasNearBottom = messagesElement.scrollHeight - messagesElement.scrollTop - messagesElement.clientHeight < 80;
            messagesElement.replaceChildren();
            if (!messages.length) {
                const empty = document.createElement('p');
                empty.className = 'text-muted mb-0';
                empty.textContent = 'El usuario todavía no ha enviado mensajes.';
                messagesElement.appendChild(empty);
                return;
            }

            messages.forEach((message) => {
                const card = document.createElement('div');
                card.className = 'card p-2';
                const heading = document.createElement('div');
                heading.className = 'd-flex align-items-center justify-content-between gap-2';
                const sender = document.createElement('strong');
                sender.textContent = message.propio ? 'Tú (Admin)' : (message.nombre_remitente || 'Usuario');
                const date = document.createElement('small');
                date.className = 'text-muted';
                date.textContent = message.fecha_envio || '';
                const body = document.createElement('p');
                body.className = 'mb-0';
                body.textContent = message.mensaje;
                heading.append(sender, date);
                card.append(heading, body);
                messagesElement.appendChild(card);
            });
            if (wasNearBottom) messagesElement.scrollTop = messagesElement.scrollHeight;
        }

        async function loadMessages() {
            if (!selectedConversationId) return;
            if (messagesRequest) return;
            if (document.visibilityState === 'hidden') return;
            const requestedConversationId = selectedConversationId;
            messagesRequest = true;
            try {
                const response = await fetch(`/api/chat/mensajes/${requestedConversationId}`, {
                    credentials: 'same-origin',
                    cache: 'no-store'
                });
                const payload = await parseResponse(response);
                // Evita pintar el historial anterior si el Admin cambió de chat
                // mientras la solicitud HTTP seguía en curso.
                if (Number(selectedConversationId) !== Number(requestedConversationId)) return;
                renderMessages(payload.mensajes || []);
                subtitleElement.textContent = `Conversación #${requestedConversationId} · Estado: ${payload.estado}`;
                const isOpen = payload.estado === 'Abierto';
                input.disabled = !isOpen;
                sendButton.disabled = !isOpen;
                actionsElement.classList.toggle('d-none', !isOpen);
            } catch (error) {
                if (error.status === 401) {
                    window.location.assign(error.redirect || '/login');
                    return;
                }
                showToast(error.message, 'danger');
            } finally {
                messagesRequest = false;
                if (selectedConversationId && Number(selectedConversationId) !== Number(requestedConversationId)) {
                    loadMessages();
                }
            }
        }

        function selectConversation(conversationId, name) {
            selectedConversationId = Number(conversationId);
            hideFeedback();
            emptyElement.classList.add('d-none');
            panelElement.classList.remove('d-none');
            actionsElement.classList.remove('d-none');
            titleElement.textContent = name || `Conversación #${selectedConversationId}`;
            subtitleElement.textContent = `Conversación #${selectedConversationId}`;
            input.disabled = false;
            sendButton.disabled = false;
            loadMessages();
            startMessagePolling();
            loadConversations();
        }

        function clearSelection(message) {
            selectedConversationId = null;
            stopMessagePolling();
            panelElement.classList.add('d-none');
            emptyElement.classList.remove('d-none');
            actionsElement.classList.add('d-none');
            titleElement.textContent = 'Conversación';
            subtitleElement.textContent = 'Selecciona una conversación para comenzar.';
            messagesElement.replaceChildren();
            if (message) showToast(message, 'info');
        }

        function startMessagePolling() {
            stopMessagePolling();
            messagesTimer = window.setInterval(() => {
                if (!sessionExpired) loadMessages();
            }, 5000);
        }

        function stopMessagePolling() {
            if (messagesTimer) window.clearInterval(messagesTimer);
            messagesTimer = null;
        }

        async function sendMessage(message) {
            if (!selectedConversationId) return;
            sendButton.disabled = true;
            try {
                const response = await fetch('/api/chat/enviar', {
                    method: 'POST',
                    credentials: 'same-origin',
                    headers: csrfHeaders(true),
                    body: JSON.stringify({ mensaje: message, id_conversacion: selectedConversationId })
                });
                await parseResponse(response);
                input.value = '';
                await loadMessages();
                await loadConversations();
                hideFeedback();
            } catch (error) {
                if (error.status === 401) {
                    window.location.assign(error.redirect || '/login');
                    return;
                }
                showToast(error.message, error.status === 429 ? 'warning' : 'danger');
            } finally {
                sendButton.disabled = false;
                input.focus();
            }
        }

                                // ─── Helper: Modal de confirmación reutilizable ───
        function showConfirmModal(opts) {
            // Mapeo de propiedades antiguas al nuevo modal global
            let type = 'info';
            if (opts.iconColor) {
                if (opts.iconColor.includes('success')) type = 'success';
                else if (opts.iconColor.includes('danger')) type = 'danger';
                else if (opts.iconColor.includes('warning')) type = 'warning';
            }
            
            window.showCustomConfirm({
                title: opts.title,
                icon: opts.icon,
                iconType: type,
                message: opts.message,
                details: opts.details,
                buttonText: opts.buttonText,
                buttonClass: opts.buttonClass,
                onConfirm: opts.onConfirm
            });
        }

        async function archiveConversation(status) {
            if (!selectedConversationId) return;
            const isSpam = status === 'Spam';
            const conversationName = titleElement.textContent || 'esta conversación';

            if (isSpam) {
                showConfirmModal({
                    title: 'Marcar como Spam',
                    icon: 'fa-ban',
                    iconColor: 'var(--color-danger)',
                    message: `¿Marcar la conversación con <strong>${conversationName}</strong> como <strong>spam</strong> y bloquear al usuario?`,
                    details: 'El usuario no podrá iniciar nuevos chats. Puedes desbloquearlo después desde el botón <strong>"Usuarios bloqueados"</strong>.',
                    detailsType: 'danger',
                    buttonText: '<i class="fas fa-ban me-1" aria-hidden="true"></i>Sí, marcar como Spam',
                    buttonClass: 'btn-danger',
                    onConfirm: () => performArchive('Spam')
                });
            } else {
                showConfirmModal({
                    title: 'Marcar como Resuelto',
                    icon: 'fa-check-circle',
                    iconColor: 'var(--color-success)',
                    message: `¿Marcar la conversación con <strong>${conversationName}</strong> como <strong>resuelta</strong>?`,
                    details: '<strong>Atención:</strong> la conversación y todos sus mensajes serán <strong>eliminados permanentemente</strong> de la base de datos. Esta acción no se puede deshacer.',
                    detailsType: 'warning',
                    buttonText: '<i class="fas fa-check me-1" aria-hidden="true"></i>Sí, marcar como Resuelto',
                    buttonClass: 'btn-success',
                    onConfirm: () => performArchive('Resuelto')
                });
            }
        }

        async function performArchive(status) {
            if (!selectedConversationId) return;
            const isSpam = status === 'Spam';

            try {
                const response = await fetch('/api/chat/archivar', {
                    method: 'POST',
                    credentials: 'same-origin',
                    headers: csrfHeaders(true),
                    body: JSON.stringify({ id_conversacion: selectedConversationId, estado: status })
                });
                const payload = await parseResponse(response);

                if (isSpam) {
                    clearSelection('🚫 Usuario bloqueado. Puedes desbloquearlo desde "Usuarios bloqueados".');
                } else {
                    clearSelection('✅ Conversación eliminada permanentemente.');
                }

                await loadConversations();
            } catch (error) {
                if (error.status === 401) {
                    window.location.assign(error.redirect || '/login');
                    return;
                }
                showToast(error.message, 'danger');
            }
        }

        listElement.addEventListener('click', function (event) {
            const button = event.target.closest('[data-conversation-id]');
            if (!button) return;
            const name = button.querySelector('strong')?.textContent || '';
            selectConversation(button.dataset.conversationId, name);
        });

        form?.addEventListener('submit', function (event) {
            event.preventDefault();
            const message = input.value.trim();
            if (message) sendMessage(message);
        });

        document.getElementById('admin-chat-resolve')?.addEventListener('click', () => archiveConversation('Resuelto'));
        document.getElementById('admin-chat-spam')?.addEventListener('click', () => archiveConversation('Spam'));
        document.getElementById('admin-chat-refresh')?.addEventListener('click', async () => {
            await loadConversations();
            await loadMessages();
        });

        loadConversations();
        conversationsTimer = window.setInterval(() => {
            if (!sessionExpired) loadConversations();
        }, 10000);

        // Reanudar polling cuando la pestaña vuelve a estar visible
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'visible' && !sessionExpired) {
                loadConversations();
                if (selectedConversationId) loadMessages();
            }
        });

        // ═══════════════════════════════════════════════════════════════
        // GESTIÓN DE USUARIOS BLOQUEADOS
        // ═══════════════════════════════════════════════════════════════
        const blockedBtn = document.getElementById('admin-blocked-users-btn');
        const blockedModalEl = document.getElementById('blockedUsersModal');
        const blockedListEl = document.getElementById('blocked-users-list');
        let blockedModal = null;

        if (blockedModalEl && window.bootstrap?.Modal) {
            blockedModal = window.bootstrap.Modal.getOrCreateInstance(blockedModalEl);
        }

        async function loadBlockedUsers() {
            if (!blockedListEl) return;
            blockedListEl.innerHTML = '<p class="text-muted text-center">Cargando...</p>';

            try {
                const response = await fetch('/api/chat/blocked_users', {
                    credentials: 'same-origin',
                    cache: 'no-store'
                });
                if (response.status === 401) {
                    window.location.assign('/login');
                    return;
                }
                if (!response.ok) {
                    blockedListEl.innerHTML = '<div class="alert alert-danger">No se pudieron cargar los usuarios bloqueados.</div>';
                    return;
                }
                const data = await response.json();
                const usuarios = data.usuarios || [];

                if (usuarios.length === 0) {
                    blockedListEl.innerHTML = '<p class="text-muted text-center py-4"><i class="fas fa-check-circle fa-2x mb-2 text-success"></i><br>No hay usuarios bloqueados actualmente.</p>';
                    return;
                }

                blockedListEl.innerHTML = '';
                usuarios.forEach(u => {
                    const card = document.createElement('div');
                    card.className = 'card mb-2';
                    card.innerHTML = `
                        <div class="card-body d-flex align-items-center justify-content-between gap-2">
                            <div>
                                <strong>${u.nombre_usuario || 'Usuario'}</strong>
                                <div class="small text-muted">
                                    <span>Cédula: ${u.cedula || 'N/A'}</span>
                                    <span class="ms-3">Bloqueado el: ${u.fecha_bloqueo || 'N/A'}</span>
                                </div>
                            </div>
                            <button class="btn btn-sm btn-success unblock-btn" 
                                    data-user-id="${u.id_usuario}"
                                    data-user-name="${(u.nombre_usuario || 'Usuario').replace(/"/g, '&quot;')}">
                                <i class="fas fa-unlock"></i> Desbloquear
                            </button>
                        </div>
                    `;
                    blockedListEl.appendChild(card);
                });

                blockedListEl.querySelectorAll('.unblock-btn').forEach(btn => {
                    btn.addEventListener('click', () => unblockUser(btn.dataset.userId, btn.dataset.userName || 'este usuario', btn));
                });

            } catch (error) {
                blockedListEl.innerHTML = '<div class="alert alert-danger">Error de conexión al cargar usuarios.</div>';
            }
        }

                async function unblockUser(userId, userName, buttonEl) {
            showConfirmModal({
                title: 'Desbloquear usuario',
                icon: 'fa-unlock',
                iconColor: 'var(--color-info-strong)',
                message: `¿Desbloquear a <strong>${userName}</strong> para que pueda volver a usar el chat de soporte?`,
                details: 'El usuario podrá iniciar una nueva conversación de soporte. El historial anterior de spam será eliminado.',
                detailsType: 'info',
                buttonText: '<i class="fas fa-unlock me-1" aria-hidden="true"></i>Sí, desbloquear',
                buttonClass: 'btn-primary',
                onConfirm: async () => {
                    const originalHtml = buttonEl ? buttonEl.innerHTML : '';
                    if (buttonEl) {
                        buttonEl.disabled = true;
                        buttonEl.innerHTML = '<span class="spinner-border spinner-border-sm"></span>';
                    }

                    try {
                        const response = await fetch('/api/chat/unblock', {
                            method: 'POST',
                            credentials: 'same-origin',
                            headers: csrfHeaders(true),
                            body: JSON.stringify({ id_usuario: parseInt(userId, 10) })
                        });
                        await parseResponse(response);
                        await loadBlockedUsers();
                        await loadConversations();
                        
                        // Mostrar mensaje de éxito en la interfaz
                        showToast('✅ Usuario desbloqueado exitosamente.', 'success');
                    } catch (error) {
                        if (error.status === 401) {
                            window.location.assign('/login');
                            return;
                        }
                        alert(error.message || 'No se pudo desbloquear al usuario.');
                        if (buttonEl) {
                            buttonEl.disabled = false;
                            buttonEl.innerHTML = originalHtml;
                        }
                    }
                }
            });
        }

        if (blockedBtn) {
            blockedBtn.addEventListener('click', () => {
                loadBlockedUsers();
                if (blockedModal) blockedModal.show();
            });
        }
        // ═══════════════════════════════════════════════════════════════

        window.addEventListener('beforeunload', function () {
            if (conversationsTimer) window.clearInterval(conversationsTimer);
            stopMessagePolling();
        });
    });
})();
