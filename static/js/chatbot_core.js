// chatbot_core.js - MediBot unificado (admin, doctor, reception)
// Uso: <script src="chatbot_core.js"></script>
//      <script>initChatbot({role: 'admin', suggestions: [...], features: {userSearch: true}});</script>

(function() {
    'use strict';

    window.initChatbot = function(config) {
        if (window.__chatbotInitialized) {
            return;
        }
        window.__chatbotInitialized = true;
        
        config = config || {};
        const role = config.role || 'admin';
        const suggestions = config.suggestions || [];
        const enableUserSearch = (config.features || {}).userSearch === true;
        const customWelcome = config.customWelcome || null;

        // Elementos del DOM
        const fab = document.getElementById('chatbot-fab');
        const widget = document.getElementById('chat-widget');
        const closeBtn = document.getElementById('chat-close-btn');
        const messagesContainer = document.getElementById('chat-messages');
        const input = document.getElementById('chat-input-field');
        const sendBtn = document.getElementById('chat-send-btn');
        const suggestionsContainer = document.getElementById('chat-suggestions');

        if (!fab || !widget || !messagesContainer) {
            console.warn('[chatbot_core] Faltan elementos del DOM');
            return;
        }

        // ═══════════════════════════════════════════════════════════
        // Listeners comunes
        // ═══════════════════════════════════════════════════════════

        fab.addEventListener('click', () => {
            widget.classList.toggle('open');
            if (widget.classList.contains('open')) {
                input.focus();
                renderSuggestions(suggestions); // Forzar la carga de sugerencias
            } else {
                clearSuggestions(); // Limpiar al cerrar
            }
        });

        if (closeBtn) {
            closeBtn.addEventListener('click', () => {
                widget.classList.remove('open');
                clearSuggestions();
            });
        }

        sendBtn.addEventListener('click', handleUserInput);
        input.addEventListener('keypress', (e) => {
            if (e.key === 'Enter') handleUserInput();
        });

        input.addEventListener('focus', () => {
            if (input.value.length === 0) renderSuggestions(suggestions);
        });

        input.addEventListener('input', () => {
            const text = input.value.toLowerCase();
            if (text.length > 0) {
                renderSuggestions(suggestions.filter(s => s.toLowerCase().includes(text)));
            } else {
                renderSuggestions(suggestions);
            }
        });

        document.addEventListener('click', (e) => {
            // No limpiar si el click fue dentro del widget o del fab
            if (widget.contains(e.target) || fab.contains(e.target)) {
                return;
            }
            clearSuggestions();
        });

        messagesContainer.addEventListener('scroll', clearSuggestions);

        // ═══════════════════════════════════════════════════════════
        // Funciones del chat
        // ═══════════════════════════════════════════════════════════

        async function handleUserInput() {
            const userText = input.value.trim();
            if (userText === '') return;

            addMessage(userText, 'user');
            clearSuggestions();
            input.value = '';

            const loadingId = addMessage(
                '<div class="spinner-border spinner-border-sm" role="status"></div>',
                'bot-loading'
            );

            try {
                const response = await fetch('/api/chatbot/response', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'X-Requested-With': 'XMLHttpRequest'
                    },
                    body: JSON.stringify({ message: userText, type: role })
                });

                if (!response.ok) {
                    throw new Error(`Error HTTP: ${response.status}`);
                }

                const data = await response.json();
                removeMessage(loadingId);

                if (data && data.text) {
                    const botText = data.action === 'suggest_human'
                        ? 'Lo siento, no tengo esa información. ¿Te gustaría hablar con un humano?'
                        : data.text;
                    addMessage(botText, 'bot');
                } else {
                    throw new Error('Respuesta inválida del servidor');
                }

                if (data.action === 'render_user_search' && enableUserSearch) {
                    renderUserSearchComponent();
                }
                if (data.action === 'suggest_human') {
                    renderHumanSupportButton();
                }
            } catch (error) {
                removeMessage(loadingId);
                if (error.name === 'TypeError' && error.message.includes('fetch')) {
                    addMessage('Error de conexión. Verifica tu red.', 'bot');
                } else if (error.message.includes('401') || error.message.includes('403')) {
                    addMessage('Error de autenticación. Recarga la página.', 'bot');
                } else if (error.message.includes('500')) {
                    addMessage('Error interno del servidor. Intenta más tarde.', 'bot');
                } else {
                    addMessage('Lo siento, tengo problemas para conectarme. Inténtalo de nuevo.', 'bot');
                }
                console.error('[chatbot] Error:', error);
            }
        }

        function renderHumanSupportButton() {
            const existing = document.getElementById('btn-talk-human');
            if (existing) existing.remove();
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'btn btn-sm btn-success';
            button.id = 'btn-talk-human';
            button.textContent = 'Hablar con un humano';
            button.addEventListener('click', (e) => {
                e.stopPropagation();
                if (window.MedLiveChat && typeof window.MedLiveChat.open === 'function') {
                    window.MedLiveChat.open();
                }
            });
            const botMessages = messagesContainer.querySelectorAll('.message.bot');
            if (botMessages.length) botMessages[botMessages.length - 1].appendChild(button);
        }

        function addMessage(text, type) {
            const messageDiv = document.createElement('div');
            const messageId = 'msg-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6);
            messageDiv.id = messageId;
            messageDiv.className = `message ${type}`;

            const contentDiv = document.createElement('div');
            contentDiv.className = 'message-content';
            if (type === 'user') contentDiv.textContent = text;
            else contentDiv.innerHTML = text; // El HTML del bot procede de respuestas estáticas del backend.

            messageDiv.appendChild(contentDiv);
            messagesContainer.appendChild(messageDiv);
            messagesContainer.scrollTop = messagesContainer.scrollHeight;

            return messageId;
        }

        function removeMessage(messageId) {
            const el = document.getElementById(messageId);
            if (el) el.remove();
        }

        function renderSuggestions(filtered) {
            suggestionsContainer.innerHTML = '';
            if (filtered.length === 0) {
                suggestionsContainer.style.display = 'none';
                return;
            }
            // Quitar el display inline para que el CSS (display:flex; gap:10px) tome el control
            suggestionsContainer.style.display = '';
            filtered.forEach(text => {
                const btn = document.createElement('button');
                btn.className = 'suggestion-item';
                btn.textContent = text;
                btn.onclick = () => {
                    input.value = text;
                    clearSuggestions();
                    handleUserInput();
                };
                suggestionsContainer.appendChild(btn);
            });
        }

        function clearSuggestions() {
            suggestionsContainer.innerHTML = '';
            suggestionsContainer.style.display = 'none';
        }

        // ═══════════════════════════════════════════════════════════
        // Búsqueda de usuarios (solo admin)
        // ═══════════════════════════════════════════════════════════

        function renderUserSearchComponent() {
            if (!enableUserSearch) return;
            const html = `
                <div class="chat-interactive-form" id="user-search-form">
                    <input type="text" id="user-search-input" class="form-control" placeholder="Nombre o cédula del usuario...">
                    <button id="user-search-btn" class="btn btn-success"><i class="fas fa-search"></i></button>
                </div>
            `;
            addMessage(html, 'bot');
            setTimeout(() => {
                const btn = document.getElementById('user-search-btn');
                const inp = document.getElementById('user-search-input');
                if (btn) btn.addEventListener('click', executeUserSearch);
                if (inp) inp.addEventListener('keypress', (e) => {
                    if (e.key === 'Enter') executeUserSearch();
                });
            }, 100);
        }

        async function executeUserSearch() {
            const searchInput = document.getElementById('user-search-input');
            if (!searchInput) return;
            const term = searchInput.value.trim();
            if (!term) return;

            addMessage(`Buscando: "${term}"`, 'user');

            try {
                const response = await fetch(`/api/users?search=${encodeURIComponent(term)}&per_page=5`);
                if (!response.ok) throw new Error('Error en la búsqueda');
                const data = await response.json();

                if (data.users && data.users.length > 0) {
                    let html = 'He encontrado los siguientes usuarios:<ul class="chat-results-list">';
                    data.users.forEach(u => {
                        html += `<li><strong>${u.nombre_completo}</strong><br>
                                 <small>Cédula: ${u.cedula || 'N/A'} | Rol: ${u.tipo_usuario}</small></li>`;
                    });
                    html += '</ul>Ver más en la <a href="/users">página de usuarios</a>.';
                    addMessage(html, 'bot');
                } else {
                    addMessage('No se encontraron usuarios.', 'bot');
                }
            } catch (error) {
                addMessage('Hubo un problema al buscar. Intenta de nuevo.', 'bot');
                console.error('[chatbot] Error búsqueda:', error);
            }
        }

        // ═══════════════════════════════════════════════════════════
        // Bienvenida
        // ═══════════════════════════════════════════════════════════

        async function showWelcomeMessage() {
            if (customWelcome) {
                addMessage(customWelcome, 'bot');
                return;
            }
            try {
                const response = await fetch('/api/chatbot/response', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ message: 'hola', type: role })
                });
                const data = await response.json();
                addMessage(data.text || '¡Hola! ¿En qué puedo ayudarte?', 'bot');
            } catch (error) {
                addMessage('¡Hola! Soy MediBot, tu asistente virtual.', 'bot');
            }
        }

        setTimeout(showWelcomeMessage, 400);
    };

    document.addEventListener('DOMContentLoaded', function() {
        if (window.__chatbotInitialized) return;
        
        const role = (window.CHATBOT_ROLE || 'admin').toLowerCase();
        const defaultSuggestions = {
            admin: ['¿Cómo creo un nuevo usuario?','Gestionar perfiles de médicos','Ver la lista de pacientes','¿Dónde gestiono los horarios?'],
            recepcion: ['¿Cómo creo una nueva cita?','Ver la agenda del día','¿Cómo registro un paciente?','Consultar horarios de médicos'],
            medico: ['Ver mis citas de hoy','¿Cómo registro mi asistencia?','Ver mi horario semanal','Mis pacientes'],
            paciente: ['Ver mis próximas citas','Actualizar mi perfil','¿Cómo solicito una cita?'],
        };
        
        window.initChatbot({
            role: role,
            suggestions: defaultSuggestions[role] || defaultSuggestions.admin
        });
    });
})();
