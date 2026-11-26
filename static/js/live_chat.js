/** Cliente común del chat en vivo usado por FAQ, MediBot y páginas privadas. */
(function () {
    'use strict';

    document.addEventListener('DOMContentLoaded', function () {
        const modalElement = document.getElementById('live-chat-modal');
        if (!modalElement) return;

        const authenticated = modalElement.dataset.authenticated === '1';
        const loginUrl = modalElement.dataset.loginUrl;
        const modal = window.bootstrap?.Modal
            ? window.bootstrap.Modal.getOrCreateInstance(modalElement)
            : null;
        const messagesElement = document.getElementById('live-chat-messages');
        const alertElement = document.getElementById('live-chat-alert');
        const form = document.getElementById('live-chat-form');
        const input = document.getElementById('live-chat-input');
        const sendButton = document.getElementById('live-chat-send');

        let conversationId = null;
        let pollingTimer = null;
        let requestInProgress = false;
        let conversationOpen = false;
        let sessionExpired = false;
        let userBlocked = false;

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

        function showAlert(message, type = 'info') {
            alertElement.className = `alert alert-${type} mx-3 mt-3 mb-0`;
            alertElement.textContent = message;
            alertElement.classList.remove('d-none');
        }

        function hideAlert() {
            alertElement.classList.add('d-none');
            alertElement.textContent = '';
        }

        function renderMessages(messages) {
            const wasNearBottom = messagesElement.scrollHeight - messagesElement.scrollTop - messagesElement.clientHeight < 80;
            messagesElement.replaceChildren();

            if (!messages.length) {
                const empty = document.createElement('p');
                empty.className = 'text-muted mb-0';
                empty.textContent = 'La conversación está lista. Escribe tu primer mensaje.';
                messagesElement.appendChild(empty);
                return;
            }

            messages.forEach((message) => {
                const card = document.createElement('div');
                card.className = 'card p-2';
                const heading = document.createElement('div');
                heading.className = 'd-flex justify-content-between gap-2';
                const sender = document.createElement('strong');
                sender.textContent = message.propio ? 'Tú' : (message.nombre_remitente || 'Soporte');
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
            if (!conversationId || requestInProgress) return;
            requestInProgress = true;
            try {
                const response = await fetch(`/api/chat/mensajes/${conversationId}`, {
                    method: 'GET',
                    credentials: 'same-origin',
                    headers: { 'X-Requested-With': 'XMLHttpRequest' },
                    cache: 'no-store'
                });
                const payload = await parseResponse(response);
                renderMessages(payload.mensajes || []);
                const isOpen = payload.estado === 'Abierto';
                conversationOpen = isOpen;
                // Ocultar la alerta de "Conectando..." una vez cargados los mensajes
                if (isOpen && alertElement.textContent.includes('Conectando')) {
                    hideAlert();
                }
                if (!isOpen) {
                    showAlert('Esta conversación ya fue cerrada. Puedes consultar el historial, pero no enviar más mensajes.', 'warning');
                    input.disabled = true;
                    sendButton.disabled = true;
                    stopPolling();
                }
                return isOpen;
            } catch (error) {
                if (error.status === 401) {
                    window.location.assign(loginUrl);
                    return false;
                }
                showAlert(error.message, error.status === 403 ? 'danger' : 'warning');
                return null;
            } finally {
                requestInProgress = false;
            }
        }

        async function startConversation() {
            const response = await fetch('/api/chat/solicitar', {
                method: 'POST',
                credentials: 'same-origin',
                headers: csrfHeaders(true),
                body: JSON.stringify({})
            });
            const payload = await parseResponse(response);
            conversationId = payload.id_conversacion;
            input.disabled = false;
            sendButton.disabled = false;
            showAlert('Estás conectado con el chat de soporte. Un administrador responderá aquí.', 'success');
            return await loadMessages();
        }

                async function openChat() {
            if (!authenticated) {
                window.location.assign(loginUrl);
                return;
            }
            if (!modal) {
                showAlert('No se pudo abrir la ventana de chat.', 'danger');
                return;
            }

            // Verificar si el usuario está bloqueado antes de abrir
            if (userBlocked) {
                document.body.classList.add('modal-open');
                modal.show();
                messagesElement.replaceChildren();
                hideAlert();
                showAlert('🚫 Tu acceso al chat de soporte está bloqueado. Contacta con un administrador o con el centro médico para que te desbloquee.', 'danger');
                input.disabled = true;
                sendButton.disabled = true;
                return;
            }

            document.body.classList.add('modal-open');
            modal.show();
            if (conversationId) {
                const isOpen = await loadMessages();
                if (isOpen === true) {
                    startPolling();
                    return;
                }
                if (isOpen === null) return;
                conversationId = null;
                conversationOpen = false;
                messagesElement.replaceChildren();
            }
            showAlert('Conectando con soporte…', 'info');
            try {
                const isOpen = await startConversation();
                if (isOpen) startPolling();
            } catch (error) {
                if (error.status === 401) {
                    window.location.assign(loginUrl);
                    return;
                }
                if (error.status === 403) {
                    userBlocked = true;
                    showAlert('🚫 Tu acceso al chat de soporte está bloqueado. Contacta con un administrador para que te desbloquee.', 'danger');
                    input.disabled = true;
                    sendButton.disabled = true;
                    return;
                }
                showAlert(error.message, 'warning');
                input.disabled = true;
                sendButton.disabled = true;
            }
        }

        function startPolling() {
            stopPolling();
            pollingTimer = window.setInterval(loadMessages, 5000);
        }

        function stopPolling() {
            if (pollingTimer) window.clearInterval(pollingTimer);
            pollingTimer = null;
        }

        form?.addEventListener('submit', async function (event) {
            event.preventDefault();
            const message = input.value.trim();
            if (!message || !conversationId || sendButton.disabled) return;
            sendButton.disabled = true;
            try {
                const response = await fetch('/api/chat/enviar', {
                    method: 'POST',
                    credentials: 'same-origin',
                    headers: csrfHeaders(true),
                    body: JSON.stringify({ mensaje: message, id_conversacion: conversationId })
                });
                await parseResponse(response);
                input.value = '';
                await loadMessages();
                showAlert('Mensaje enviado.', 'success');
                // Auto-ocultar después de 3 segundos
                setTimeout(() => hideAlert(), 3000);
            } catch (error) {
                if (error.status === 401) {
                    window.location.assign(loginUrl);
                    return;
                }
                if (error.status === 429) {
                    showAlert(error.message || 'Debes esperar 15 minutos antes de enviar otro mensaje.', 'warning');
                } else {
                    showAlert(error.message, 'danger');
                }
            } finally {
                sendButton.disabled = !conversationOpen;
                input.disabled = !conversationOpen;
                input.focus();
            }
        });

        modalElement.addEventListener('hidden.bs.modal', function() {
            stopPolling();
            document.body.classList.remove('modal-open');
        });

        document.addEventListener('click', function (event) {
            const trigger = event.target.closest('#btn-talk-human, #btn-contact-support');
            if (trigger) {
                event.preventDefault();
                openChat();
            }
        });

        window.MedLiveChat = { open: openChat };
        
        // --- LÓGICA DINÁMICA DEL SIDEBAR ---
        const sidebarChatLi = document.getElementById('sidebar-chat-li');
        const sidebarChatLink = document.getElementById('sidebar-chat-link');
        const sidebarChatBadge = document.getElementById('sidebar-chat-badge');
        let unreadTimer = null;

        let unreadCheckInFlight = false;
                async function checkUnreadStatus() {
            if (!authenticated || sessionExpired) return;
            if (document.visibilityState === 'hidden') return;
            if (unreadCheckInFlight) return;
            unreadCheckInFlight = true;
            try {
                const response = await fetch('/api/chat/unread_status', {
                    credentials: 'same-origin',
                    cache: 'no-store'
                });
                if (response.status === 401) {
                    sessionExpired = true;
                    if (unreadTimer) {
                        window.clearInterval(unreadTimer);
                        unreadTimer = null;
                    }
                    const badge = document.getElementById('sidebar-chat-badge');
                    if (badge) badge.parentElement.parentElement.classList.add('d-none');
                    const adminBadge = document.getElementById('admin-sidebar-chat-badge');
                    if (adminBadge) adminBadge.classList.add('d-none');
                    return;
                }
                if (!response.ok) return;
                const data = await response.json();

                userBlocked = Boolean(data.blocked);

                const sidebarChatLi = document.getElementById('sidebar-chat-li');
                const sidebarChatBadge = document.getElementById('sidebar-chat-badge');
                const sidebarChatLink = document.getElementById('sidebar-chat-link');

                if (userBlocked) {
                    if (sidebarChatLi) sidebarChatLi.classList.remove('d-none');
                    if (sidebarChatLink) {
                        const icon = sidebarChatLink.querySelector('i');
                        const text = sidebarChatLink.querySelector('.nav-link-text');
                        if (icon) icon.className = 'fas fa-ban text-warning';
                        if (text) text.textContent = 'Soporte (Bloqueado)';
                    }
                    if (sidebarChatBadge) sidebarChatBadge.classList.add('d-none');
                    return;
                }

                // Restaurar si dejó de estar bloqueado
                if (sidebarChatLink) {
                    const icon = sidebarChatLink.querySelector('i');
                    const text = sidebarChatLink.querySelector('.nav-link-text');
                    if (icon && icon.classList.contains('fa-ban')) {
                        icon.className = 'fas fa-comments';
                        if (text) text.textContent = 'Soporte';
                    }
                }

                if (sidebarChatLi && sidebarChatBadge) {
                    if (data.has_unread && data.id_conversacion) {
                        sidebarChatBadge.textContent = data.count;
                        sidebarChatBadge.classList.remove('d-none');
                    } else if (!userBlocked) {
                        sidebarChatBadge.classList.add('d-none');
                    }
                }

                const adminSidebarBadge = document.getElementById('admin-sidebar-chat-badge');
                if (adminSidebarBadge) {
                    const count = parseInt(data.count, 10) || 0;
                    if (data.has_unread && !data.id_conversacion && count > 0) {
                        adminSidebarBadge.classList.remove('d-none');
                        adminSidebarBadge.textContent = count;
                    } else {
                        adminSidebarBadge.classList.add('d-none');
                    }
                }
            } catch (error) {
                // Silenciar errores de red en polling
            } finally {
                unreadCheckInFlight = false;
            }
        }

        if (sidebarChatLink) {
            sidebarChatLink.addEventListener('click', (e) => {
                e.preventDefault();
                openChat();
            });
        }

        // Iniciar polling para actualizar el sidebar cada 10 segundos
        if (authenticated) {
            checkUnreadStatus();
            unreadTimer = window.setInterval(() => {
                if (!sessionExpired) checkUnreadStatus();
            }, 15000);

            // Reanudar polling cuando la pestaña vuelve a estar visible
            document.addEventListener('visibilitychange', () => {
                if (document.visibilityState === 'visible' && !sessionExpired) {
                    checkUnreadStatus();
                }
            });
        }

        // --- AUTO-ABRIR CHAT SI VIENE DE 'CONTACTAR SOPORTE' ---
        const currentUrlParams = new URLSearchParams(window.location.search);
        if (currentUrlParams.get('open_chat') === '1' && authenticated) {
            // Limpiar el parámetro de la URL para que no se abra en cada recarga
            currentUrlParams.delete('open_chat');
            const newUrl = window.location.pathname + (currentUrlParams.toString() ? '?' + currentUrlParams.toString() : '');
            window.history.replaceState({}, '', newUrl);
            
            // Abrir el chat automáticamente
            setTimeout(() => openChat(), 500);
        }
    });
})();
