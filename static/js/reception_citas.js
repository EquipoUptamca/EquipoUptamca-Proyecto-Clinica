document.addEventListener('DOMContentLoaded', function() {
    let calendar;
    const citaModal = new bootstrap.Modal(document.getElementById('citaModal'));
    const citaForm = document.getElementById('citaForm');
    const viewCitaModalEl = document.getElementById('viewCitaModal');
    const viewCitaModal = viewCitaModalEl ? new bootstrap.Modal(viewCitaModalEl) : null;
    const submitBtn = document.getElementById('submitBtn');

    // --- Token CSRF ---
    function getCsrfToken() {
        const meta = document.querySelector('meta[name="csrf-token"]');
        return meta ? meta.getAttribute('content') : '';
    }

    // --- Modal de citas del día (se activa con el badge de la vista mensual) ---
    function openDayModal(dateStr) {
        const modalEl = document.getElementById('citasDiaModal');
        if (!modalEl) {
            console.error('[openDayModal] No existe #citasDiaModal en el DOM');
            return;
        }
        const modalInstance = bootstrap.Modal.getInstance(modalEl) || new bootstrap.Modal(modalEl);

        // Título con fecha formateada en español
        const fecha = new Date(dateStr + 'T00:00:00');
        const fechaStr = fecha.toLocaleDateString('es-ES', {
            weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
        });
        const titleEl = document.getElementById('citasDiaModalTitle');
        if (titleEl) {
            titleEl.innerHTML = `<i class="fas fa-calendar-day me-2 text-primary"></i>Citas del ${fechaStr}`;
        }

        // Obtener eventos actuales del calendario para esa fecha
        const allEvents = calendar ? calendar.getEvents() : [];
        const dayEvents = allEvents.filter(function(e) {
            let start = '';
            if (e.startStr) {
                start = e.startStr.split('T')[0];
            } else if (e.start) {
                const d = new Date(e.start);
                const y = d.getFullYear();
                const m = String(d.getMonth() + 1).padStart(2, '0');
                const day = String(d.getDate()).padStart(2, '0');
                start = `${y}-${m}-${day}`;
            }
            return start === dateStr;
        });

        const bodyEl = document.getElementById('citasDiaModalBody');
        if (!bodyEl) return;

        if (dayEvents.length === 0) {
            bodyEl.innerHTML = `
                <div class="text-center py-5 text-muted">
                    <i class="fas fa-calendar-times fa-3x mb-3 text-secondary opacity-50"></i>
                    <p class="fs-5 mb-0">No hay citas registradas para este día.</p>
                </div>
            `;
            modalInstance.show();
            return;
        }

        const sorted = dayEvents.slice().sort(function(a, b) {
            const da = a.start || a.startDate || a._instance?.range?.start;
            const db = b.start || b.startDate || b._instance?.range?.start;
            return new Date(da) - new Date(db);
        });

        const html = sorted.map(function(ev) {
            const start = ev.start || (ev._instance && ev._instance.range && ev._instance.range.start) || new Date();
            const date = new Date(start);
            const hora = date.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' });
            let titulo = ev.title || 'Sin nombre';
            titulo = titulo.replace(/^\d{1,2}:\d{2}\s+/, '');
            const color = ev.backgroundColor || 'var(--color-primary, #1a936f)';
            const citaId = ev.id || '';

            return `
                <div class="cita-dia-item d-flex align-items-center justify-content-between p-3 mb-2 rounded bg-light border-start border-4 shadow-sm" data-cita-id="${citaId}" style="border-left-color: ${color} !important; cursor: pointer;">
                    <div class="d-flex align-items-center gap-3">
                        <span class="badge bg-secondary fs-6"><i class="fas fa-clock me-1"></i>${hora}</span>
                        <div>
                            <div class="fw-bold text-dark fs-6">${titulo}</div>
                            <small class="text-muted"><i class="fas fa-calendar-check me-1"></i>Haga clic para ver detalles</small>
                        </div>
                    </div>
                    <button type="button" class="btn btn-sm btn-outline-primary"><i class="fas fa-eye me-1"></i>Ver</button>
                </div>
            `;
        }).join('');

        bodyEl.innerHTML = html;

        bodyEl.querySelectorAll('.cita-dia-item').forEach(function(item) {
            item.addEventListener('click', function(e) {
                e.preventDefault();
                e.stopPropagation();
                const citaId = item.getAttribute('data-cita-id');
                if (!citaId) return;
                modalInstance.hide();
                setTimeout(function() {
                    openViewModal(citaId);
                }, 300);
            });
        });

        modalInstance.show();
    }

    // --- Funciones de Utilidad ---
    const showAlert = (message, type = 'info') => {
        const alertContainer = document.getElementById('alertContainer');
        if (!alertContainer) return;
        const icon = type === 'success' ? 'fa-check-circle' : 'fa-exclamation-triangle';
        const alert = document.createElement('div');
        alert.className = `alert alert-${type} alert-dismissible fade show shadow`;
        alert.role = 'alert';
        alert.innerHTML = `<i class="fas ${icon} me-2"></i>${message}<button type="button" class="btn-close" data-bs-dismiss="alert" aria-label="Close"></button>`;
        alertContainer.prepend(alert);
        setTimeout(() => bootstrap.Alert.getOrCreateInstance(alert).close(), 5000);
    };

    const updateCounters = () => {
        fetch('/api/citas/stats')
            .then(res => res.ok ? res.json() : Promise.reject('Error'))
            .then(data => {
                const pendingEl = document.getElementById('countPending');
                const todayEl = document.getElementById('countToday');
                const completedEl = document.getElementById('countCompleted');
                if (pendingEl) pendingEl.textContent = data.pending ?? data.pendientes ?? 0;
                if (todayEl) todayEl.textContent = data.today ?? data.hoy ?? 0;
                if (completedEl) completedEl.textContent = data.completed ?? data.completadas ?? 0;
            })
            .catch(err => console.error('Error al actualizar contadores de citas:', err));
    };

    // --- Inicialización y Event Listeners ---
    const initialize = () => {
        initializeCalendar();
        initializeForm();
        initializeFilters();
        initializeEventListeners();
        fetchUserData();
        updateCounters();
    };

    const initializeCalendar = () => {
        const calendarEl = document.getElementById('calendar');
        calendar = new FullCalendar.Calendar(calendarEl, {
            headerToolbar: {
                left: 'prev,next today',
                center: 'title',
                right: 'dayGridMonth,timeGridWeek,timeGridDay,listWeek'
            },
            height: 'auto',
            initialView: 'dayGridMonth',
            locale: 'es',
            slotLabelFormat: {
                hour: '2-digit',
                minute: '2-digit',
                hour12: true
            },
            eventTimeFormat: {
                hour: '2-digit',
                minute: '2-digit',
                hour12: true
            },
            navLinks: true,
            editable: true,
            selectable: true,
            selectMirror: true,
            dayMaxEvents: true,
            events: (fetchInfo, successCallback, failureCallback) => {
                const medicoId = $('#filterMedico').val();
                const pacienteId = $('#filterPaciente').val();
                const params = new URLSearchParams();
                if (medicoId) params.append('id_medico', medicoId);
                if (pacienteId) params.append('id_paciente', pacienteId);

                fetch(`/api/citas/calendar?${params.toString()}`)
                    .then(response => response.ok ? response.json() : Promise.reject('Error al cargar citas'))
                    .then(data => {
                        successCallback(data);
                        updateCounters();
                    })
                    .catch(error => {
                        failureCallback(error);
                        showAlert('Error al cargar las citas en el calendario.', 'danger');
                    });
            },
            eventDidMount: function(info) {
                // En vista mensual: ocultar evento individual y colocar badge "Ver X citas"
                if (info.view.type !== 'dayGridMonth') return;

                const dayEl = info.el.closest('.fc-daygrid-day');
                if (!dayEl) {
                    info.el.style.display = 'none';
                    return;
                }

                info.el.style.display = 'none';

                const dateStr = dayEl.getAttribute('data-date');
                if (!dateStr) return;

                // Si ya tiene badge en este render, salir
                if (dayEl.querySelector('.day-citas-badge')) return;

                // Contar eventos del día
                const allEvents = calendar ? calendar.getEvents() : [];
                const dayEvents = allEvents.filter(function(e) {
                    let start = '';
                    if (e.startStr) {
                        start = e.startStr.split('T')[0];
                    } else if (e.start) {
                        const d = new Date(e.start);
                        const y = d.getFullYear();
                        const m = String(d.getMonth() + 1).padStart(2, '0');
                        const day = String(d.getDate()).padStart(2, '0');
                        start = `${y}-${m}-${day}`;
                    }
                    return start === dateStr;
                });

                if (dayEvents.length === 0) return;

                // Crear badge interactivo
                const badge = document.createElement('button');
                badge.type = 'button';
                badge.className = 'day-citas-badge';
                badge.textContent = `Ver ${dayEvents.length} cita${dayEvents.length !== 1 ? 's' : ''}`;

                (function(dateSnapshot) {
                    ['pointerdown', 'mousedown', 'touchstart'].forEach(function(evtName) {
                        badge.addEventListener(evtName, function(ev) {
                            ev.stopPropagation();
                            ev.stopImmediatePropagation();
                        }, true);
                    });
                    badge.addEventListener('click', function(ev) {
                        ev.stopPropagation();
                        ev.stopImmediatePropagation();
                        ev.preventDefault();
                        openDayModal(dateSnapshot);
                    }, true);
                })(dateStr);

                // Insertar en la cabecera del día
                const frame = dayEl.querySelector('.fc-daygrid-day-frame');
                if (frame) {
                    const top = frame.querySelector('.fc-daygrid-day-top');
                    if (top && top.nextSibling) {
                        frame.insertBefore(badge, top.nextSibling);
                    } else {
                        frame.appendChild(badge);
                    }
                }
            },
            eventClick: info => openViewModal(info.event.id),
            select: info => {
                if (info.jsEvent && info.jsEvent.target && info.jsEvent.target.closest && info.jsEvent.target.closest('.day-citas-badge')) {
                    return;
                }
                resetForm();
                const selectedDate = info.startStr.split('T')[0];
                document.getElementById('fecha_cita').value = selectedDate;
                if (window.flatpickrInstance) {
                    window.flatpickrInstance.setDate(selectedDate, true);
                }
                citaModal.show();
            },
            eventDrop: info => handleEventDrop(info),
            loading: isLoading => {
                const refreshBtnIcon = document.querySelector('#refreshTableBtn i');
                if (refreshBtnIcon) {
                    if (isLoading) refreshBtnIcon.classList.add('fa-spin');
                    else refreshBtnIcon.classList.remove('fa-spin');
                }
            }
        });
        calendar.render();
        window.medCalendar = calendar;
    };

    const initializeForm = () => {
        const initSelect2 = (selector, placeholder, url, idKey, textKey) => {
            $(selector).select2({
                theme: 'bootstrap-5',
                dropdownParent: $('#citaModal'),
                placeholder: placeholder,
                ajax: {
                    url: url,
                    dataType: 'json',
                    delay: 250,
                    processResults: data => ({
                        results: data.map(item => ({
                            id: item[idKey],
                            text: item[textKey] + (item.especialidad ? ` - ${item.especialidad}` : '')
                        }))
                    }),
                    cache: true
                }
            });
        };

        initSelect2('#id_medico', 'Buscar médico...', '/api/medicos/disponibles', 'id_medico', 'nombre_completo');
        initSelect2('#id_paciente', 'Buscar paciente...', '/api/pacientes', 'id_paciente', 'nombre_completo');

        window.flatpickrInstance = flatpickr("#fecha_cita", {
            locale: 'es',
            minDate: 'today',
            dateFormat: 'Y-m-d',
            disable: [date => (date.getDay() === 0)]
        });
    };

    const initializeFilters = () => {
        const initFilterSelect2 = (selector, placeholder, url, idKey, textKey) => {
            $(selector).select2({
                theme: 'bootstrap-5',
                width: '100%',
                placeholder: placeholder,
                allowClear: true,
                ajax: {
                    url: url,
                    dataType: 'json',
                    delay: 250,
                    processResults: data => ({
                        results: data.map(item => ({
                            id: item[idKey],
                            text: item[textKey] + (item.especialidad ? ` - ${item.especialidad}` : '')
                        }))
                    }),
                    cache: true
                }
            });
        };

        initFilterSelect2('#filterMedico', 'Todos los médicos', '/api/medicos/disponibles', 'id_medico', 'nombre_completo');
        initFilterSelect2('#filterPaciente', 'Todos los pacientes', '/api/pacientes', 'id_paciente', 'nombre_completo');
    };

    const initializeEventListeners = () => {
        document.getElementById('refreshTableBtn')?.addEventListener('click', () => {
            calendar.refetchEvents();
            updateCounters();
        });
        $('#filterMedico, #filterPaciente').on('change', () => calendar.refetchEvents());
        document.getElementById('clearFiltersBtn')?.addEventListener('click', () => {
            $('#filterMedico, #filterPaciente').val(null).trigger('change');
        });

        $('#id_medico, #fecha_cita').on('change', () => {
            const medicoId = $('#id_medico').val();
            const fecha = $('#fecha_cita').val();
            if (medicoId && fecha) loadAvailableSlots(medicoId, fecha);
        });

        citaForm.addEventListener('submit', handleFormSubmit);
        citaForm.querySelectorAll('input, select, textarea').forEach(el => {
            el.addEventListener('input', checkFormValidity);
            el.addEventListener('change', checkFormValidity);
        });

        document.getElementById('citaModal').addEventListener('hidden.bs.modal', resetForm);
    };

    const fetchUserData = () => {
        fetch('/api/user-data')
            .then(res => res.ok ? res.json() : Promise.reject('Error'))
            .then(data => {
                const el = document.getElementById('username');
                if (el) el.textContent = data.nombre || 'Recepción';
            }).catch(() => {
                const el = document.getElementById('username');
                if (el) el.textContent = 'Recepción';
            });
    };

    // --- Lógica del Formulario ---
    const loadAvailableSlots = (medicoId, fecha) => {
        const timeSlotsContainer = document.getElementById('timeSlotsContainer');
        $('#hora_cita').val('');
        timeSlotsContainer.innerHTML = `<div class="d-flex justify-content-center align-items-center py-3"><div class="spinner-border spinner-border-sm text-primary" role="status"></div><span class="ms-2">Cargando horarios disponibles...</span></div>`;
        
        fetch(`/api/medicos/${medicoId}/horarios?fecha=${fecha}`)
            .then(response => response.ok ? response.json() : response.json().then(err => Promise.reject(err)))
            .then(horarios => {
                timeSlotsContainer.innerHTML = '';
                if (!horarios || horarios.length === 0) {
                    timeSlotsContainer.innerHTML = `<div class="alert alert-warning small p-2">No hay horarios disponibles para este día.</div>`;
                    return;
                }
                horarios.forEach(horario => {
                    const slot = document.createElement('button');
                    slot.type = 'button';
                    slot.className = 'btn btn-outline-success btn-sm time-slot';
                    slot.textContent = horario;
                    slot.addEventListener('click', function() {
                        document.querySelectorAll('.time-slot').forEach(s => s.classList.remove('active'));
                        this.classList.add('active');
                        $('#hora_cita').val(horario).trigger('change');
                    });
                    timeSlotsContainer.appendChild(slot);
                });
            })
            .catch(error => {
                timeSlotsContainer.innerHTML = `<div class="alert alert-danger small p-2">${error.error || 'Error al cargar horarios.'}</div>`;
            })
            .finally(checkFormValidity);
    };

    const checkFormValidity = () => {
        const isFormValid = citaForm.checkValidity() && document.getElementById('hora_cita').value !== '';
        submitBtn.disabled = !isFormValid;
        return isFormValid;
    };

    // --- Ver detalles de cita (Modal con toda la información) ---
    const openViewModal = (citaId) => {
        const modalContent = document.getElementById('viewCitaContent');
        const modalFooter = document.getElementById('viewCitaFooter');
        if (!modalContent || !modalFooter) return;

        modalContent.innerHTML = '<div class="text-center py-5"><div class="spinner-border text-primary" role="status"></div><p class="mt-2 text-muted">Cargando información de la cita...</p></div>';
        modalFooter.innerHTML = '<button type="button" class="btn btn-secondary" data-bs-dismiss="modal">Cerrar</button>';
        
        const modalEl = document.getElementById('viewCitaModal');
        const modalInstance = modalEl ? (bootstrap.Modal.getInstance(modalEl) || new bootstrap.Modal(modalEl)) : null;
        modalInstance?.show();

        fetch(`/api/citas/${citaId}`)
            .then(response => {
                if (!response.ok) throw new Error('Error al cargar detalles de la cita');
                return response.json();
            })
            .then(data => {
                let fechaHora = 'No especificada';
                if (data.fecha_cita) {
                    const fechaObj = new Date(data.fecha_cita + 'T00:00:00');
                    fechaHora = `${fechaObj.toLocaleDateString('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} a las ${data.hora_cita || '--:--'}`;
                }

                const statusMap = {
                    'pendiente': { class: 'bg-warning text-dark', icon: 'fa-clock', label: 'Pendiente' },
                    'completada': { class: 'bg-success text-white', icon: 'fa-check-circle', label: 'Completada' },
                    'cancelada': { class: 'bg-danger text-white', icon: 'fa-times-circle', label: 'Cancelada' }
                };
                const statusInfo = statusMap[data.estado] || { class: 'bg-secondary text-white', icon: 'fa-info-circle', label: data.estado };
                const statusBadge = `<span class="badge ${statusInfo.class} px-3 py-2 fs-6"><i class="fas ${statusInfo.icon} me-1"></i>${statusInfo.label}</span>`;

                modalContent.innerHTML = `
                    <div class="row g-3">
                        <div class="col-md-6">
                            <label class="text-muted small fw-bold">PACIENTE</label>
                            <h5 class="fw-bold text-dark"><i class="fas fa-user-injured me-2 text-primary"></i>${data.paciente_nombre || 'N/A'}</h5>
                        </div>
                        <div class="col-md-6">
                            <label class="text-muted small fw-bold">MÉDICO ASIGNADO</label>
                            <h5 class="fw-bold text-dark"><i class="fas fa-user-md me-2 text-success"></i>${data.medico_nombre || 'N/A'}</h5>
                        </div>
                        <div class="col-md-6">
                            <label class="text-muted small fw-bold">FECHA Y HORA</label>
                            <p class="fs-6 fw-semibold mb-0"><i class="fas fa-calendar-alt me-2 text-info"></i>${fechaHora}</p>
                        </div>
                        <div class="col-md-6">
                            <label class="text-muted small fw-bold">ESTADO DE LA CITA</label>
                            <div>${statusBadge}</div>
                        </div>
                        <div class="col-12">
                            <label class="text-muted small fw-bold">MOTIVO DE LA CONSULTA</label>
                            <div class="p-3 bg-light rounded border text-secondary" style="white-space: pre-wrap;">${data.motivo_consulta || 'Sin motivo especificado.'}</div>
                        </div>
                    </div>
                `;

                if (data.estado === 'pendiente') {
                    modalFooter.innerHTML = `
                        <button type="button" class="btn btn-secondary" data-bs-dismiss="modal">Cerrar</button>
                        <button type="button" class="btn btn-danger" id="cancelarBtn" data-id="${data.id_cita}"><i class="fas fa-times me-1"></i> Cancelar Cita</button>
                        <button type="button" class="btn btn-warning" id="reagendarBtn" data-id="${data.id_cita}"><i class="fas fa-edit me-1"></i> Reagendar</button>
                    `;
                    document.getElementById('reagendarBtn')?.addEventListener('click', function() {
                        modalInstance?.hide();
                        openModalForEdit(this.dataset.id);
                    });
                    document.getElementById('cancelarBtn')?.addEventListener('click', function() {
                        modalInstance?.hide();
                        cancelAppointment(this.dataset.id);
                    });
                }
            })
            .catch(error => {
                modalContent.innerHTML = `<div class="alert alert-danger"><i class="fas fa-exclamation-triangle me-2"></i>${error.message || error}</div>`;
            });
    };

    const openModalForEdit = (citaId) => {
        fetch(`/api/citas/${citaId}`)
            .then(response => response.ok ? response.json() : Promise.reject('Error al cargar datos.'))
            .then(data => {
                resetForm();
                $('#citaModalLabel').html('<i class="fas fa-edit me-2"></i> Reagendar Cita');
                $('#id_cita_edit').val(data.id_cita);
                $('#saveText').html('<i class="fas fa-save me-1"></i> Guardar Cambios');

                $('#id_medico').append(new Option(data.medico_nombre, data.id_medico, true, true)).trigger('change').prop('disabled', true);
                $('#id_paciente').append(new Option(data.paciente_nombre, data.id_paciente, true, true)).trigger('change').prop('disabled', true);

                $('#fecha_cita').val(data.fecha_cita);
                if (window.flatpickrInstance) {
                    window.flatpickrInstance.setDate(data.fecha_cita, true);
                }
                $('#motivo_consulta').val(data.motivo_consulta);

                loadAvailableSlots(data.id_medico, data.fecha_cita);
                citaModal.show();
            })
            .catch(error => showAlert(error, 'danger'));
    };

    const handleFormSubmit = (event) => {
        event.preventDefault();
        if (!checkFormValidity()) {
            if (!$('#hora_cita').val()) $('#timeSlotError').text('Seleccione un horario.');
            return;
        }

        const citaId = $('#id_cita_edit').val();
        const method = citaId ? 'PUT' : 'POST';
        const url = citaId ? `/api/citas/${citaId}` : '/api/citas';
        const formData = {
            id_medico: $('#id_medico').val(),
            id_paciente: $('#id_paciente').val(),
            fecha_cita: $('#fecha_cita').val(),
            hora_cita: $('#hora_cita').val(),
            motivo_consulta: $('#motivo_consulta').val()
        };

        submitBtn.disabled = true;
        submitBtn.querySelector('.spinner-border').classList.remove('d-none');

        const csrfToken = getCsrfToken();
        const headers = { 'Content-Type': 'application/json' };
        if (csrfToken) headers['X-CSRFToken'] = csrfToken;

        fetch(url, {
            method: method,
            headers: headers,
            body: JSON.stringify(formData)
        })
        .then(response => response.ok ? response.json() : response.json().then(err => Promise.reject(err)))
        .then(data => {
            citaModal.hide();
            showAlert(data.message || 'Cita procesada exitosamente', 'success');
            calendar.refetchEvents();
            updateCounters();
        })
        .catch(error => showAlert(error.error || 'Error en la operación.', 'danger'))
        .finally(() => {
            submitBtn.disabled = false;
            submitBtn.querySelector('.spinner-border').classList.add('d-none');
        });
    };

    const resetForm = () => {
        citaForm.reset();
        citaForm.classList.remove('was-validated');
        $('#id_cita_edit').val('');
        $('#citaModalLabel').html('<i class="fas fa-calendar-plus me-2"></i> Nueva Cita Médica');
        $('#id_medico, #id_paciente').val(null).trigger('change').prop('disabled', false);
        $('#timeSlotsContainer').html('<div class="alert alert-info small">Seleccione un médico y una fecha para ver los horarios.</div>');
        $('#timeSlotError').text('');
        submitBtn.disabled = true;
        $('#saveText').html('<i class="fas fa-save me-1"></i> Programar Cita');
    };

    const cancelAppointment = (citaId) => {
        if (!confirm('¿Está seguro de que desea cancelar esta cita?')) return;

        const csrfToken = getCsrfToken();
        const headers = { 'Content-Type': 'application/json' };
        if (csrfToken) headers['X-CSRFToken'] = csrfToken;

        fetch(`/api/citas/${citaId}/cancel`, { 
            method: 'PATCH',
            headers: headers
        })
        .then(response => response.ok ? response.json() : response.json().then(err => Promise.reject(err)))
        .then(data => {
            showAlert(data.message || 'Cita cancelada correctamente', 'success');
            calendar.refetchEvents();
            updateCounters();
        })
        .catch(error => showAlert(error.error || 'Error al cancelar la cita.', 'danger'));
    };

    const handleEventDrop = (info) => {
        const { id, start } = info.event;
        const newFecha = start.toISOString().split('T')[0];
        const newHora = ('0' + start.getHours()).slice(-2) + ':' + ('0' + start.getMinutes()).slice(-2);

        if (!confirm(`¿Reagendar esta cita al ${newFecha} a las ${newHora}?`)) {
            info.revert();
            return;
        }

        const csrfToken = getCsrfToken();
        const headers = { 'Content-Type': 'application/json' };
        if (csrfToken) headers['X-CSRFToken'] = csrfToken;

        fetch(`/api/citas/${id}/reschedule`, {
            method: 'PATCH',
            headers: headers,
            body: JSON.stringify({ fecha_cita: newFecha, hora_cita: newHora })
        })
        .then(response => response.ok ? response.json() : response.json().then(err => Promise.reject(err)))
        .then(data => {
            showAlert(data.message || 'Cita reagendada con éxito', 'success');
            updateCounters();
        })
        .catch(error => {
            showAlert(error.error || 'No se pudo reagendar. El horario podría no ser válido.', 'danger');
            info.revert();
        });
    };

    function forceSelect2Resize() {
        setTimeout(function() {
            window.dispatchEvent(new Event('resize'));
        }, 150);
    }
    
    initialize();
    forceSelect2Resize();
});
