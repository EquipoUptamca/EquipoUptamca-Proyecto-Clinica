/**
 * MediBot público (index.html / faq.html). No requiere autenticación.
 *
 * Funciones:
 *  - Historial persistente durante la visita (sessionStorage).
 *  - Indicador de "escribiendo", hora en los mensajes y bloqueo de doble envío.
 *  - Sugerencias contextuales del servidor.
 *  - Arrastrable (ratón y táctil) con la posición recordada; doble clic en la cabecera la restablece.
 *  - Botón para reiniciar la conversación, cierre con Escape y contador de no leídos.
 *  - "Hablar con un humano": abre el soporte en vivo si existe en la página o dirige al inicio de sesión.
 */
class PublicChatbot {
    constructor() {
        this.storageKey = 'medibot:public';
        this.posKey = 'medibot:public:pos';
        this.isOpen = false;
        this.isDragging = false;
        this.isSending = false;
        this.unread = 0;
        this.history = [];

        this.initDOMElements();
        if (!this.elements.fab || !this.elements.widget || !this.elements.messagesContainer) return;

        this.initEventListeners();
        this.restorePosition();
        this.history = this.loadHistory();
        if (this.history.length) this.restoreHistory();
        else this.showWelcomeMessageWithDelay();
    }

    initDOMElements() {
        const widget = document.getElementById('chat-widget');
        this.elements = {
            fab: document.getElementById('chatbot-fab'),
            widget: widget,
            header: widget ? widget.querySelector('.chat-header') : null,
            closeBtn: document.getElementById('chat-close-btn'),
            clearBtn: document.getElementById('chat-clear-btn'),
            messagesContainer: document.getElementById('chat-messages'),
            input: document.getElementById('chat-input-field'),
            sendBtn: document.getElementById('chat-send-btn'),
            suggestionsContainer: document.getElementById('chat-suggestions'),
            unreadBadge: document.getElementById('chatbot-unread'),
        };
    }

    initEventListeners() {
        const el = this.elements;
        el.fab.addEventListener('click', (e) => {
            e.stopPropagation();
            this.toggleWidget();
        });
        if (el.closeBtn) el.closeBtn.addEventListener('click', (e) => { e.stopPropagation(); this.toggleWidget(false); el.fab.focus(); });
        if (el.clearBtn) el.clearBtn.addEventListener('click', (e) => { e.stopPropagation(); this.resetConversation(); });
        el.sendBtn.addEventListener('click', () => this.handleUserInput());
        el.input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                e.preventDefault();
                this.handleUserInput();
            }
        });
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && this.isOpen) this.toggleWidget(false);
        });
        document.addEventListener('click', (e) => {
            if (this.isOpen && !this.isDragging && !el.widget.contains(e.target) && !el.fab.contains(e.target)) {
                this.toggleWidget(false);
            }
        });

        if (el.header) {
            el.header.addEventListener('mousedown', (e) => this.startDrag(e));
            el.header.addEventListener('touchstart', (e) => this.startDrag(e), { passive: false });
            el.header.addEventListener('dblclick', (e) => {
                if (e.target.closest('button')) return;
                this.resetPosition();
            });
        }
        document.addEventListener('mousemove', (e) => this.drag(e));
        document.addEventListener('mouseup', () => this.stopDrag());
        document.addEventListener('touchmove', (e) => this.drag(e), { passive: false });
        document.addEventListener('touchend', () => this.stopDrag());
        window.addEventListener('resize', () => this.clampToViewport());
    }

    toggleWidget(forceOpen = null) {
        const el = this.elements;
        this.isOpen = forceOpen !== null ? forceOpen : !this.isOpen;
        el.widget.classList.toggle('open', this.isOpen);
        el.fab.classList.toggle('open', this.isOpen);
        el.fab.setAttribute('aria-expanded', String(this.isOpen));
        el.widget.setAttribute('aria-hidden', String(!this.isOpen));
        if (this.isOpen) {
            this.unread = 0;
            this.updateUnread();
            this.clampToViewport();
            this.scrollToBottom(false);
            setTimeout(() => el.input.focus(), 150);
        }
    }

    // ─── Arrastre ───────────────────────────────────────────────
    startDrag(e) {
        if (e.target.closest('button')) return;
        if (window.innerWidth <= 600) return; // En móvil el widget ocupa el ancho; no se arrastra.
        e.preventDefault();
        const ev = e.touches ? e.touches[0] : e;
        const rect = this.elements.widget.getBoundingClientRect();
        this.dragOffsetX = ev.clientX - rect.left;
        this.dragOffsetY = ev.clientY - rect.top;
        this.dragMoved = false;
        this.isDragging = true;
        this.elements.widget.classList.add('dragging');
    }

    drag(e) {
        if (!this.isDragging) return;
        e.preventDefault();
        const ev = e.touches ? e.touches[0] : e;
        this.dragMoved = true;
        this.applyPosition(ev.clientX - this.dragOffsetX, ev.clientY - this.dragOffsetY);
    }

    stopDrag() {
        if (!this.isDragging) return;
        this.elements.widget.classList.remove('dragging');
        if (this.dragMoved) {
            try {
                localStorage.setItem(this.posKey, JSON.stringify({
                    left: parseFloat(this.elements.widget.style.left),
                    top: parseFloat(this.elements.widget.style.top)
                }));
            } catch (_) { /* sin almacenamiento */ }
        }
        // Retrasar para que el click posterior al arrastre no cierre el widget.
        setTimeout(() => { this.isDragging = false; }, 0);
    }

    applyPosition(left, top) {
        const w = this.elements.widget;
        const rect = w.getBoundingClientRect();
        const x = Math.max(0, Math.min(left, window.innerWidth - rect.width));
        const y = Math.max(0, Math.min(top, window.innerHeight - rect.height));
        w.style.left = x + 'px';
        w.style.top = y + 'px';
        w.style.right = 'auto';
        w.style.bottom = 'auto';
    }

    restorePosition() {
        if (window.innerWidth <= 600) return;
        try {
            const pos = JSON.parse(localStorage.getItem(this.posKey) || 'null');
            if (pos && Number.isFinite(pos.left) && Number.isFinite(pos.top)) this.applyPosition(pos.left, pos.top);
        } catch (_) { /* ignorar */ }
    }

    resetPosition() {
        const w = this.elements.widget;
        w.style.left = w.style.top = w.style.right = w.style.bottom = '';
        try { localStorage.removeItem(this.posKey); } catch (_) { /* ignorar */ }
    }

    clampToViewport() {
        const w = this.elements.widget;
        if (window.innerWidth <= 600) { this.resetPosition(); return; }
        if (w.style.left) this.applyPosition(parseFloat(w.style.left), parseFloat(w.style.top));
    }

    // ─── Conversación ───────────────────────────────────────────
    async handleUserInput(forcedText) {
        const userText = (forcedText != null ? forcedText : this.elements.input.value).trim();
        if (!userText || this.isSending) return;

        this.addMessage(userText, 'user');
        this.elements.input.value = '';
        this.clearSuggestions();
        await this.ask(userText);
    }

    async ask(text, { welcome = false } = {}) {
        this.setSending(true);
        const loadingId = this.addTypingIndicator();
        try {
            const response = await fetch('/api/public-chatbot/response', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', 'X-CSRFToken': this.getCsrfToken() },
                body: JSON.stringify({ message: text })
            });
            let data = null;
            try { data = await response.json(); } catch (_) { data = null; }
            if (!data || !data.text) throw new Error('HTTP ' + response.status);

            this.removeMessage(loadingId);
            this.addMessage(data.text, 'bot', { silentUnread: welcome });
            if (data.action === 'suggest_human') this.renderHumanSupportButton();
            this.renderSuggestions(data.suggestions || []);
        } catch (error) {
            this.removeMessage(loadingId);
            if (welcome) {
                this.addMessage('¡Hola! 👋 Soy MediBot, tu asistente virtual en MedAsistencia. ¿Qué te gustaría saber?', 'bot', { silentUnread: true });
                this.renderSuggestions(['¿Qué es MedAsistencia?', '¿Cómo me registro?', '¿Es seguro?']);
            } else {
                this.addRetryMessage('Lo siento, tengo problemas para conectarme. Inténtalo de nuevo.', text);
            }
            console.error('Public chatbot fetch error:', error);
        } finally {
            this.setSending(false);
        }
    }

    setSending(value) {
        this.isSending = value;
        this.elements.sendBtn.disabled = value;
    }

    getCsrfToken() {
        return document.querySelector('meta[name="csrf-token"]')?.getAttribute('content') || '';
    }

    renderHumanSupportButton() {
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
                this.toggleWidget(false);
                window.MedLiveChat.open();
            } else {
                window.location.assign('/login?next=support');
            }
        });
        const contents = this.elements.messagesContainer.querySelectorAll('.message.bot .message-content');
        if (contents.length) contents[contents.length - 1].appendChild(button);
    }

    createMessageElement(text, type, time) {
        const messageDiv = document.createElement('div');
        messageDiv.id = `msg-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
        messageDiv.className = `message ${type}`;
        const content = document.createElement('div');
        content.className = 'message-content';
        if (type === 'user') content.textContent = text;
        else content.innerHTML = text; // Las respuestas del bot son textos predefinidos del servidor.
        messageDiv.appendChild(content);
        if (time) {
            const t = document.createElement('span');
            t.className = 'message-time';
            t.textContent = time;
            messageDiv.appendChild(t);
        }
        return messageDiv;
    }

    addMessage(text, type, { persist = true, silentUnread = false } = {}) {
        const time = new Date().toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' });
        const el = this.createMessageElement(text, type, time);
        this.elements.messagesContainer.appendChild(el);
        this.scrollToBottom(true);
        if (persist) {
            this.history.push({ text, type, time });
            this.history = this.history.slice(-50);
            this.saveHistory();
        }
        if (type === 'bot' && !this.isOpen && !silentUnread) {
            this.unread += 1;
            this.updateUnread();
        }
        return el.id;
    }

    addTypingIndicator() {
        const el = document.createElement('div');
        el.id = `typing-${Date.now()}`;
        el.className = 'message bot-loading';
        el.innerHTML = '<div class="typing-indicator"><span></span><span></span><span></span></div>';
        this.elements.messagesContainer.appendChild(el);
        this.scrollToBottom(true);
        return el.id;
    }

    addRetryMessage(text, originalText) {
        const id = this.addMessage(text, 'bot', { persist: false });
        const holder = document.getElementById(id);
        if (!holder) return;
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'chat-inline-btn';
        btn.innerHTML = '<i class="fas fa-rotate-right" aria-hidden="true"></i> Reintentar';
        btn.addEventListener('click', (e) => {
            e.stopPropagation();
            holder.remove();
            this.ask(originalText);
        });
        holder.querySelector('.message-content').appendChild(btn);
    }

    removeMessage(id) {
        const msg = document.getElementById(id);
        if (msg) msg.remove();
    }

    scrollToBottom(smooth) {
        const c = this.elements.messagesContainer;
        requestAnimationFrame(() => c.scrollTo({ top: c.scrollHeight, behavior: smooth ? 'smooth' : 'auto' }));
    }

    updateUnread() {
        const badge = this.elements.unreadBadge;
        if (!badge) return;
        badge.hidden = this.unread === 0;
        badge.textContent = this.unread > 9 ? '9+' : String(this.unread);
    }

    renderSuggestions(suggestions) {
        const container = this.elements.suggestionsContainer;
        container.innerHTML = '';
        if (!suggestions || !suggestions.length) {
            container.style.display = 'none';
            return;
        }
        container.style.display = '';
        suggestions.forEach((suggestionText) => {
            const btn = document.createElement('button');
            btn.type = 'button';
            btn.textContent = suggestionText;
            btn.className = 'suggestion-btn';
            btn.addEventListener('click', (e) => {
                e.stopPropagation();
                this.handleUserInput(suggestionText);
            });
            container.appendChild(btn);
        });
    }

    clearSuggestions() {
        this.elements.suggestionsContainer.innerHTML = '';
        this.elements.suggestionsContainer.style.display = 'none';
    }

    // ─── Historial ──────────────────────────────────────────────
    loadHistory() {
        try {
            const parsed = JSON.parse(sessionStorage.getItem(this.storageKey) || '[]');
            return Array.isArray(parsed) ? parsed : [];
        } catch (_) {
            return [];
        }
    }

    saveHistory() {
        try { sessionStorage.setItem(this.storageKey, JSON.stringify(this.history)); } catch (_) { /* ignorar */ }
    }

    restoreHistory() {
        this.history.forEach((m) => this.elements.messagesContainer.appendChild(this.createMessageElement(m.text, m.type, m.time)));
        this.renderSuggestions(['¿Qué es MedAsistencia?', '¿Cómo me registro?', 'Especialidades', '¿Es seguro?']);
        this.scrollToBottom(false);
    }

    resetConversation() {
        this.history = [];
        this.saveHistory();
        this.elements.messagesContainer.innerHTML = '';
        this.clearSuggestions();
        this.ask('hola', { welcome: true });
    }

    showWelcomeMessageWithDelay() {
        setTimeout(() => this.ask('hola', { welcome: true }), 800);
    }
}

document.addEventListener('DOMContentLoaded', () => {
    window.publicChatbot = new PublicChatbot();
});
