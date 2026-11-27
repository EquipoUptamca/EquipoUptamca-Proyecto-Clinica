// chatbot_core.js - MediBot unificado para usuarios autenticados (admin, médico, recepción, paciente)
// Uso: se inicializa solo con window.CHATBOT_ROLE, o manualmente con
//      initChatbot({role: 'admin', suggestions: [...], features: {userSearch: true}});
//
// Funciones:
//  - Historial persistente durante la sesión (sessionStorage) por usuario/rol.
//  - Indicador de "escribiendo", hora en cada mensaje y bloqueo de doble envío.
//  - Sugerencias contextuales enviadas por el servidor tras cada respuesta.
//  - Búsqueda interactiva de usuarios (admin) y pacientes (admin/recepción).
//  - Botón para reiniciar la conversación, cerrar con Escape y contador de no leídos.
//  - Historial de mensajes enviados con flechas ↑/↓.

(function () {
    'use strict';

    const MAX_HISTORY = 60;
    const REQUEST_TIMEOUT_MS = 15000;

    const DEFAULT_SUGGESTIONS = {
        admin: ['Resumen del sistema', 'Citas de hoy', 'Buscar usuario', 'Médicos sin horario', '¿Cómo registro un médico?'],
        recepcion: ['Citas de hoy', 'Médicos de turno hoy', 'Buscar paciente', 'Agendar nueva cita', 'Citas pendientes'],
        medico: ['Mis citas de hoy', 'Mi próxima cita', 'Mi horario', 'Mis estadísticas', 'Mis pacientes'],
        paciente: ['Mis próximas citas', 'Especialidades disponibles', '¿Cómo solicito una cita?', 'Actualizar mi perfil'],
    };

    function escapeHtml(value) {
        return String(value == null ? '' : value)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    function nowLabel() {
        return new Date().toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' });
    }

    function getCsrfToken() {
        const meta = document.querySelector('meta[name="csrf-token"]');
        return meta ? meta.getAttribute('content') || '' : '';
    }

    window.initChatbot = function (config) {
        if (window.__chatbotInitialized) return;

        config = config || {};
        const role = String(config.role || window.CHATBOT_ROLE || 'admin').toLowerCase();
        let baseSuggestions = (config.suggestions && config.suggestions.length)
            ? config.suggestions
            : (DEFAULT_SUGGESTIONS[role] || DEFAULT_SUGGESTIONS.admin);
        const features = config.features || {};
        const enableUserSearch = features.userSearch === true || (features.userSearch !== false && role === 'admin');
        const enablePatientSearch = role === 'admin' || role === 'recepcion';
        const customWelcome = config.customWelcome || null;
        const storageKey = 'medibot:' + role + ':' + (window.CHATBOT_USER_ID || 'anon');

        const fab = document.getElementById('chatbot-fab');
        const widget = document.getElementById('chat-widget');
        const closeBtn = document.getElementById('chat-close-btn');
        const clearBtn = document.getElementById('chat-clear-btn');
        const messagesContainer = document.getElementById('chat-messages');
        const input = document.getElementById('chat-input-field');
        const sendBtn = document.getElementById('chat-send-btn');
        const suggestionsContainer = document.getElementById('chat-suggestions');
        const unreadBadge = document.getElementById('chatbot-unread');

        if (!fab || !widget || !messagesContainer || !input || !sendBtn || !suggestionsContainer) {
            console.warn('[chatbot_core] Faltan elementos del DOM; MediBot no se inicializó.');
            return;
        }
        window.__chatbotInitialized = true;

        let history = loadHistory();
        let isSending = false;
        let unread = 0;
        let currentSuggestions = baseSuggestions.slice();
        const sentHistory = [];
        let sentIndex = -1;

        // ═══════════════════════════════════════════════════════════
        // Apertura / cierre
        // ═══════════════════════════════════════════════════════════

        function isOpen() { return widget.classList.contains('open'); }

        function setOpen(open) {
            widget.classList.toggle('open', open);
            fab.classList.toggle('open', open);
            fab.setAttribute('aria-expanded', String(open));
            widget.setAttribute('aria-hidden', String(!open));
            if (open) {
                unread = 0;
                updateUnread();
                renderSuggestions(currentSuggestions);
                scrollToBottom(false);
                setTimeout(() => input.focus(), 150);
            } else {
                clearSuggestions();
            }
        }

        fab.addEventListener('click', (e) => {
            e.stopPropagation();
            setOpen(!isOpen());
        });
        if (closeBtn) closeBtn.addEventListener('click', () => { setOpen(false); fab.focus(); });
        if (clearBtn) clearBtn.addEventListener('click', resetConversation);

        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && isOpen()) {
                setOpen(false);
                fab.focus();
            }
        });

        // ═══════════════════════════════════════════════════════════
        // Entrada del usuario
        // ═══════════════════════════════════════════════════════════

        sendBtn.addEventListener('click', () => handleUserInput());
        input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                handleUserInput();
            } else if (e.key === 'ArrowUp' && sentHistory.length && (input.value === '' || sentIndex >= 0)) {
                e.preventDefault();
                sentIndex = Math.min(sentIndex + 1, sentHistory.length - 1);
                input.value = sentHistory[sentHistory.length - 1 - sentIndex];
            } else if (e.key === 'ArrowDown' && sentIndex >= 0) {
                e.preventDefault();
                sentIndex -= 1;
                input.value = sentIndex >= 0 ? sentHistory[sentHistory.length - 1 - sentIndex] : '';
            }
        });

        input.addEventListener('input', () => {
            const text = input.value.trim().toLowerCase();
            const pool = Array.from(new Set(currentSuggestions.concat(baseSuggestions)));
            renderSuggestions(text ? pool.filter(s => s.toLowerCase().includes(text)) : currentSuggestions);
        });

        async function handleUserInput(forcedText) {
            const userText = (forcedText != null ? forcedText : input.value).trim();
            if (!userText || isSending) return;

            addMessage(userText, 'user');
            sentHistory.push(userText);
            if (sentHistory.length > 30) sentHistory.shift();
            sentIndex = -1;
            input.value = '';
            clearSuggestions();
            await askBot(userText);
        }

        async function askBot(text, options) {
            options = options || {};
            setSending(true);
            const loadingId = addTypingIndicator();
            const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
            const timer = controller ? setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS) : null;

            try {
                const response = await fetch('/api/chatbot/response', {
                    method: 'POST',
                    credentials: 'same-origin',
                    headers: {
                        'Content-Type': 'application/json',
                        'X-Requested-With': 'XMLHttpRequest',
                        'X-CSRFToken': getCsrfToken()
                    },
                    body: JSON.stringify({ message: text, type: role }),
                    signal: controller ? controller.signal : undefined
                });

                let data = null;
                try { data = await response.json(); } catch (_) { data = null; }
                removeMessage(loadingId);

                if (response.status === 401) {
                    addMessage('🔒 Tu sesión expiró. <a href="' + escapeHtml((data && data.redirect) || '/login') +
                        '">Inicia sesión de nuevo</a> para seguir usando MediBot.', 'bot', { persist: false });
                    return;
                }
                if (!response.ok && !(data && data.text)) {
                    throw new Error('HTTP ' + response.status);
                }
                if (!data || !data.text) throw new Error('Respuesta inválida del servidor');

                if (!(options.silent && !data.text)) addMessage(data.text, 'bot');
                handleAction(data);

                currentSuggestions = (data.suggestions && data.suggestions.length) ? data.suggestions : baseSuggestions;
                if (isOpen()) renderSuggestions(currentSuggestions);
            } catch (error) {
                removeMessage(loadingId);
                let msg = 'Lo siento, tengo problemas para conectarme. Inténtalo de nuevo.';
                if (error.name === 'AbortError') msg = '⏱️ El servidor tardó demasiado en responder. Inténtalo de nuevo.';
                else if (error instanceof TypeError) msg = '📡 Error de conexión. Verifica tu red e inténtalo de nuevo.';
                else if (/HTTP 5\d\d/.test(error.message)) msg = '⚠️ Error interno del servidor. Intenta más tarde.';
                addRetryMessage(msg, text);
                console.error('[chatbot] Error:', error);
            } finally {
                if (timer) clearTimeout(timer);
                setSending(false);
            }
        }

        function setSending(value) {
            isSending = value;
            sendBtn.disabled = value;
            sendBtn.classList.toggle('is-loading', value);
        }

        function handleAction(data) {
            if (data.action === 'render_user_search' && enableUserSearch) renderSearchForm('usuario');
            if (data.action === 'render_search' && data.search_kind === 'paciente' && enablePatientSearch) renderSearchForm('paciente');
            if (data.action === 'suggest_human') renderHumanSupportButton();
        }

        // ═══════════════════════════════════════════════════════════
        // Render de mensajes
        // ═══════════════════════════════════════════════════════════

        function scrollToBottom(smooth) {
            requestAnimationFrame(() => {
                messagesContainer.scrollTo({ top: messagesContainer.scrollHeight, behavior: smooth ? 'smooth' : 'auto' });
            });
        }

        function createMessageElement(html, type, time) {
            const messageDiv = document.createElement('div');
            messageDiv.id = 'msg-' + Date.now() + '-' + Math.random().toString(36).slice(2, 7);
            messageDiv.className = 'message ' + type;

            const contentDiv = document.createElement('div');
            contentDiv.className = 'message-content';
            if (type === 'user') contentDiv.textContent = html;
            else contentDiv.innerHTML = html; // HTML generado por el servidor (valores de BD escapados).
            messageDiv.appendChild(contentDiv);

            if (time) {
                const timeEl = document.createElement('span');
                timeEl.className = 'message-time';
                timeEl.textContent = time;
                messageDiv.appendChild(timeEl);
            }
            return messageDiv;
        }

        function addMessage(text, type, opts) {
            opts = opts || {};
            const time = opts.time || nowLabel();
            const el = createMessageElement(text, type, time);
            messagesContainer.appendChild(el);
            scrollToBottom(true);

            if (opts.persist !== false && (type === 'user' || type === 'bot')) {
                history.push({ text: text, type: type, time: time });
                if (history.length > MAX_HISTORY) history = history.slice(-MAX_HISTORY);
                saveHistory();
            }
            if (type === 'bot' && !isOpen() && !opts.restoring) {
                unread += 1;
                updateUnread();
            }
            return el.id;
        }

        function addTypingIndicator() {
            const el = document.createElement('div');
            el.id = 'typing-' + Date.now();
            el.className = 'message bot-loading';
            el.setAttribute('aria-label', 'MediBot está escribiendo');
            el.innerHTML = '<div class="typing-indicator"><span></span><span></span><span></span></div>';
            messagesContainer.appendChild(el);
            scrollToBottom(true);
            return el.id;
        }

        function addRetryMessage(text, originalText) {
            const id = addMessage(escapeHtml(text), 'bot', { persist: false });
            const holder = document.getElementById(id);
            if (!holder) return;
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.className = 'chat-inline-btn';
            btn.innerHTML = '<i class="fas fa-rotate-right" aria-hidden="true"></i> Reintentar';
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                holder.remove();
                askBot(originalText);
            });
            holder.querySelector('.message-content').appendChild(btn);
        }

        function removeMessage(messageId) {
            const el = document.getElementById(messageId);
            if (el) el.remove();
        }

        function updateUnread() {
            if (!unreadBadge) return;
            unreadBadge.hidden = unread === 0;
            unreadBadge.textContent = unread > 9 ? '9+' : String(unread);
        }

        function renderHumanSupportButton() {
            const existing = document.getElementById('btn-talk-human');
            if (existing) existing.remove();
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'chat-inline-btn chat-inline-btn--primary';
            button.id = 'btn-talk-human';
            button.innerHTML = '<i class="fas fa-headset" aria-hidden="true"></i> Hablar con un humano';
            button.addEventListener('click', (e) => {
                e.stopPropagation();
                if (window.MedLiveChat && typeof window.MedLiveChat.open === 'function') {
                    setOpen(false);
                    window.MedLiveChat.open();
                } else {
                    addMessage('El soporte en vivo no está disponible en esta página. Intenta desde tu panel principal.', 'bot', { persist: false });
                }
            });
            const botMessages = messagesContainer.querySelectorAll('.message.bot .message-content');
            if (botMessages.length) botMessages[botMessages.length - 1].appendChild(button);
        }

        // ═══════════════════════════════════════════════════════════
        // Sugerencias
        // ═══════════════════════════════════════════════════════════

        function renderSuggestions(list) {
            suggestionsContainer.innerHTML = '';
            if (!list || list.length === 0) {
                suggestionsContainer.style.display = 'none';
                return;
            }
            suggestionsContainer.style.display = '';
            list.forEach(text => {
                const btn = document.createElement('button');
                btn.type = 'button';
                btn.className = 'suggestion-item';
                btn.textContent = text;
                btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    handleUserInput(text);
                });
                suggestionsContainer.appendChild(btn);
            });
        }

        function clearSuggestions() {
            suggestionsContainer.innerHTML = '';
            suggestionsContainer.style.display = 'none';
        }

        // ═══════════════════════════════════════════════════════════
        // Búsqueda interactiva (usuarios / pacientes)
        // ═══════════════════════════════════════════════════════════

        function renderSearchForm(kind) {
            const label = kind === 'paciente' ? 'paciente' : 'usuario';
            const wrapper = document.createElement('div');
            wrapper.className = 'message bot';
            const content = document.createElement('div');
            content.className = 'message-content';
            content.innerHTML =
                '<form class="chat-interactive-form" autocomplete="off">' +
                '<input type="text" class="form-control" maxlength="80" placeholder="Nombre o cédula del ' + label + '..." aria-label="Buscar ' + label + '">' +
                '<button type="submit" class="btn" aria-label="Buscar"><i class="fas fa-search" aria-hidden="true"></i></button>' +
                '</form>';
            wrapper.appendChild(content);
            messagesContainer.appendChild(wrapper);
            scrollToBottom(true);

            const form = content.querySelector('form');
            const field = content.querySelector('input');
            setTimeout(() => field.focus(), 50);
            form.addEventListener('submit', (e) => {
                e.preventDefault();
                e.stopPropagation();
                const term = field.value.trim();
                if (term.length < 2) { field.focus(); return; }
                wrapper.remove();
                handleUserInput('buscar ' + label + ' ' + term);
            });
        }

        // ═══════════════════════════════════════════════════════════
        // Historial y bienvenida
        // ═══════════════════════════════════════════════════════════

        function loadHistory() {
            try {
                const raw = sessionStorage.getItem(storageKey);
                const parsed = raw ? JSON.parse(raw) : [];
                return Array.isArray(parsed) ? parsed : [];
            } catch (_) {
                return [];
            }
        }

        function saveHistory() {
            try { sessionStorage.setItem(storageKey, JSON.stringify(history)); } catch (_) { /* almacenamiento lleno o bloqueado */ }
        }

        function restoreHistory() {
            history.forEach(m => {
                messagesContainer.appendChild(createMessageElement(m.text, m.type, m.time));
            });
            scrollToBottom(false);
        }

        function resetConversation() {
            history = [];
            saveHistory();
            messagesContainer.innerHTML = '';
            currentSuggestions = baseSuggestions.slice();
            showWelcomeMessage();
            renderSuggestions(currentSuggestions);
            input.focus();
        }

        async function showWelcomeMessage() {
            if (customWelcome) {
                addMessage(customWelcome, 'bot', { restoring: true });
                return;
            }
            const loadingId = addTypingIndicator();
            try {
                const response = await fetch('/api/chatbot/response', {
                    method: 'POST',
                    credentials: 'same-origin',
                    headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'XMLHttpRequest', 'X-CSRFToken': getCsrfToken() },
                    body: JSON.stringify({ message: 'hola', type: role })
                });
                const data = response.ok ? await response.json() : null;
                removeMessage(loadingId);
                addMessage((data && data.text) || '¡Hola! Soy MediBot. ¿En qué puedo ayudarte?', 'bot', { restoring: true });
                if (data && data.suggestions && data.suggestions.length) {
                    currentSuggestions = data.suggestions;
                    if (isOpen()) renderSuggestions(currentSuggestions);
                }
            } catch (_) {
                removeMessage(loadingId);
                addMessage('¡Hola! Soy MediBot, tu asistente virtual. ¿En qué puedo ayudarte?', 'bot', { restoring: true });
            }
        }

        if (history.length) restoreHistory();
        else setTimeout(showWelcomeMessage, 400);

        // API pública mínima para otros scripts de la página.
        window.MediBot = {
            open: () => setOpen(true),
            close: () => setOpen(false),
            ask: (text) => { setOpen(true); handleUserInput(text); },
            reset: resetConversation,
            setSuggestions: (list) => { baseSuggestions = list || baseSuggestions; currentSuggestions = baseSuggestions.slice(); }
        };
    };

    document.addEventListener('DOMContentLoaded', function () {
        if (window.__chatbotInitialized) return;
        window.initChatbot({ role: (window.CHATBOT_ROLE || 'admin').toLowerCase() });
    });
})();
