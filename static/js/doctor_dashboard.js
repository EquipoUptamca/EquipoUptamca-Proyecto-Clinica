document.addEventListener('DOMContentLoaded', function() {

    const viewCitaModal = new bootstrap.Modal(document.getElementById('viewCitaModal'));

    // --- Inicialización ---
    function initialize() {
        initializeAsistencia(); // Inicializar lógica de asistencia
        loadUserData();
        loadStats();
        loadUpcomingAppointments();
        loadMyWeeklySchedule();
        setupEventListeners();
        updateDateTime();
        setInterval(updateDateTime, 1000); // Actualizar cada segundo
        
        // Verificar estado de asistencia automáticamente cada 5 minutos
        setInterval(verificarEstadoAsistencia, 5 * 60 * 1000);
        // Verificar también al cargar la página
        setTimeout(verificarEstadoAsistencia, 3000);
    }

    // --- Carga de Datos ---
    function loadUserData() {
        fetch('/api/user-data')
            .then(response => response.json())
            .then(data => {
                document.getElementById('username').textContent = data.nombre || 'Doctor';
                document.getElementById('userrole').textContent = data.rol || 'Médico';
            })
            .catch(error => console.error('Error al cargar datos del usuario:', error));
    }

    function loadStats() {
        fetch('/api/doctor/stats')
            .then(response => response.json())
            .then(stats => {
                document.getElementById('today-appointments').textContent = stats.today_appointments || 0;
                document.getElementById('pending-appointments').textContent = stats.pending_appointments || 0;
                document.getElementById('weekly-completed').textContent = stats.weekly_completed || 0;
            })
            .catch(error => console.error('Error al cargar estadísticas del médico:', error));
    }

    // Nueva función para verificar estado de asistencia automáticamente
    function verificarEstadoAsistencia() {
        fetch('/api/asistencia/verificar-ausentes')
            .then(response => response.json())
            .then(data => {
                if (data.estado === 'ausente_automatico') {
                    // Mostrar notificación si fue marcado automáticamente como ausente
                    mostrarNotificacionAusente(data.message);
                    // Recargar el estado de asistencia en el modal
                    if (typeof checkAsistenciaStatus === 'function') {
                        checkAsistenciaStatus();
                    }
                } else if (data.estado === 'Ausente') {
                    // Si ya está marcado como ausente
                    mostrarNotificacionInfo(`Estado de asistencia: ${data.estado}`);
                }
            })
            .catch(error => console.error('Error al verificar estado de asistencia:', error));
    }

    function mostrarNotificacionAusente(mensaje) {
        mostrarNotificacion(mensaje, 'warning');
    }

    function mostrarNotificacionInfo(mensaje) {
        mostrarNotificacion(mensaje, 'info');
    }

    function mostrarNotificacion(mensaje, tipo = 'info') {
        const colores = {
            'warning': 'text-bg-warning',
            'info': 'text-bg-info',
            'success': 'text-bg-success',
            'danger': 'text-bg-danger'
        };
        
        const colorClase = colores[tipo] || colores.info;
        
        const toastHTML = `
            <div class="toast align-items-center ${colorClase} border-0 show" role="alert" aria-live="assertive" aria-atomic="true">
                <div class="d-flex">
                    <div class="toast-body">
                        <i class="fas ${tipo === 'warning' ? 'fa-exclamation-triangle' : 'fa-info-circle'} me-2"></i>${mensaje}
                    </div>
                    <button type="button" class="btn-close btn-close-white me-2 m-auto" data-bs-dismiss="toast" aria-label="Close"></button>
                </div>
            </div>
        `;
        
        // Crear contenedor de toasts si no existe
        let toastContainer = document.getElementById('toastContainer');
        if (!toastContainer) {
            toastContainer = document.createElement('div');
            toastContainer.id = 'toastContainer';
            toastContainer.className = 'toast-container position-fixed top-0 end-0 p-3';
            document.body.appendChild(toastContainer);
        }
        
        toastContainer.insertAdjacentHTML('beforeend', toastHTML);
        
        // Auto-eliminar el toast después de 10 segundos
        setTimeout(() => {
            const toast = toastContainer.lastElementChild;
            if (toast) {
                toast.remove();
            }
        }, 10000);
    }

    function normalizeAppointmentItem(appt) {
        return {
            id: appt.id !== undefined ? appt.id : appt.id_cita,
            date: appt.date || appt.fecha_cita,
            time: (appt.time || appt.hora_cita || '00:00').substring(0, 5),
            patient_name: appt.patient_name || appt.paciente_nombre || 'N/A',
            reason: appt.reason || appt.motivo_consulta || 'No especificado',
            status: appt.status || appt.estado || 'pendiente'
        };
    }

    function loadUpcomingAppointments() {
        const tableBody = document.getElementById('upcoming-appointments-table');
        if (!tableBody) return;
        tableBody.innerHTML = `<tr><td colspan="5" class="text-center py-4"><div class="spinner-border text-success" role="status"></div></td></tr>`;

        // Asegurar botón "Ver todas" en la cabecera de la tarjeta Mis Citas
        const citasCard = tableBody.closest('.card');
        const citasHeader = citasCard ? citasCard.querySelector('.card-header') : null;
        if (citasHeader && !citasHeader.querySelector('.mis-citas-all-link')) {
            citasHeader.classList.add('d-flex', 'justify-content-between', 'align-items-center', 'flex-wrap', 'gap-2');
            const link = document.createElement('a');
            link.href = '/mis-citas-medico';
            link.className = 'btn btn-sm btn-outline-success mis-citas-all-link';
            link.innerHTML = '<i class="fas fa-list-ul me-1"></i>Ver todas mis citas';
            citasHeader.appendChild(link);
        }

        fetch('/api/upcoming-appointments')
            .then(response => response.ok ? response.json() : [])
            .then(async appointments => {
                let list = Array.isArray(appointments) ? appointments : [];
                if (list.length === 0) {
                    // Si no hay citas próximas pendientes/confirmadas desde hoy, cargar las citas asignadas al médico
                    try {
                        const detailedResp = await fetch('/api/citas/detalladas');
                        if (detailedResp.ok) {
                            const detailedList = await detailedResp.json();
                            if (Array.isArray(detailedList) && detailedList.length > 0) {
                                list = detailedList.slice(0, 10);
                            }
                        }
                    } catch (e) {
                        console.error('Error al cargar citas detalladas de respaldo:', e);
                    }
                }

                tableBody.innerHTML = '';
                if (list.length === 0) {
                    tableBody.innerHTML = `
                        <tr>
                            <td colspan="5" class="text-center text-muted py-5">
                                <i class="fas fa-calendar-times fa-3x mb-3"></i>
                                <p class="mb-0">No tiene citas asignadas.</p>
                            </td>
                        </tr>
                    `;
                    return;
                }

                list.map(normalizeAppointmentItem).forEach(appt => {
                    const row = document.createElement('tr');

                    const dateObj = new Date(`${appt.date}T${appt.time}:00`);
                    const formattedDate = !isNaN(dateObj.getTime())
                        ? dateObj.toLocaleString('es-ES', {
                            day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit'
                        })
                        : `${appt.date} ${appt.time}`;

                    let actionsHtml = `<button class="btn btn-sm btn-outline-info view-btn" data-id="${appt.id}" title="Ver Detalles"><i class="fas fa-eye"></i></button>`;

                    if (appt.status === 'pendiente') {
                        actionsHtml += ` <button class="btn btn-sm btn-outline-success confirm-btn" data-id="${appt.id}" title="Confirmar Cita"><i class="fas fa-check"></i></button>`;
                    }

                    row.innerHTML = `
                        <td>${formattedDate}</td>
                        <td>${appt.patient_name}</td>
                        <td>${appt.reason}</td>
                        <td><span class="badge bg-${MedUtils.getStatusBadgeColor(appt.status)}">${MedUtils.getStatusText(appt.status)}</span></td>
                        <td>${actionsHtml}</td>
                    `;
                    tableBody.appendChild(row);
                });
            })
            .catch(error => {
                console.error('Error al cargar citas:', error);
                tableBody.innerHTML = `<tr><td colspan="5" class="text-center text-danger py-4">Error al cargar las citas.</td></tr>`;
            });
    }

    function parseTimeToMinutes(timeStr) {
        if (!timeStr) return 0;
        const parts = String(timeStr).split(':');
        const h = parseInt(parts[0], 10) || 0;
        const m = parseInt(parts[1], 10) || 0;
        return h * 60 + m;
    }

    function formatHoursDuration(minutes) {
        if (minutes <= 0) return '0 h';
        const hours = Math.round((minutes / 60) * 10) / 10;
        return `${hours} h`;
    }

    function getShiftLabel(startStr, endStr, index) {
        const startMin = parseTimeToMinutes(startStr);
        const endMin = parseTimeToMinutes(endStr);
        const durationHours = (endMin - startMin) / 60;
        if (durationHours >= 6 && startMin < 12 * 60 && endMin > 14 * 60) {
            return 'Jornada';
        }
        if (startMin < 12 * 60) {
            return 'Mañana';
        }
        if (startMin < 18 * 60) {
            return 'Tarde';
        }
        return `Turno ${index + 1}`;
    }

    function loadMyWeeklySchedule() {
        const container = document.getElementById('my-weekly-schedule-container');
        if (!container) return;
        container.innerHTML = `<div class="text-center py-4"><div class="spinner-border text-success" role="status"></div></div>`;

        fetch('/api/doctor/my-schedule')
            .then(response => {
                if (!response.ok) {
                    return response.json().then(err => Promise.reject(err));
                }
                return response.json();
            })
            .then(scheduleData => {
                const weeklySchedule = (scheduleData && scheduleData.schedule) ? scheduleData.schedule : {};
                container.innerHTML = '';

                const daysOrder = ['Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

                // Calcular lunes de la semana actual
                const now = new Date();
                const jsDay = now.getDay(); // 0=Dom, 1=Lun..6=Sáb
                const mondayOffset = jsDay === 0 ? -6 : 1 - jsDay;
                const mondayDate = new Date(now);
                mondayDate.setDate(now.getDate() + mondayOffset);
                mondayDate.setHours(0, 0, 0, 0);

                const sundayDate = new Date(mondayDate);
                sundayDate.setDate(mondayDate.getDate() + 6);
                const fmtShort = d => d.toLocaleDateString('es-ES', { day: '2-digit', month: 'short' }).replace('.', '');
                const weekRangeText = `${fmtShort(mondayDate)} - ${fmtShort(sundayDate)}`;

                // Asegurar controles en el card-header incluso si la plantilla HTML estaba en caché
                const scheduleCard = container.closest('.card');
                const cardHeader = scheduleCard ? scheduleCard.querySelector('.card-header') : null;
                if (cardHeader && !cardHeader.querySelector('#weekly-schedule-range-badge')) {
                    cardHeader.classList.add('d-flex', 'justify-content-between', 'align-items-center', 'flex-wrap', 'gap-2');
                    const headerActions = document.createElement('div');
                    headerActions.className = 'd-flex align-items-center gap-2 flex-wrap';
                    headerActions.innerHTML = `
                        <span class="badge bg-light text-dark" id="weekly-schedule-range-badge">
                            <i class="fas fa-calendar-alt me-1 text-success"></i> Semana: ${weekRangeText}
                        </span>
                        <a href="/mi-horario" class="btn btn-sm btn-outline-success">
                            <i class="fas fa-calendar me-1"></i>Ver horario detallado
                        </a>
                    `;
                    cardHeader.appendChild(headerActions);
                } else {
                    const rangeBadge = document.getElementById('weekly-schedule-range-badge');
                    if (rangeBadge) {
                        rangeBadge.innerHTML = `<i class="fas fa-calendar-alt me-1 text-success"></i> Semana: ${weekRangeText}`;
                    }
                }

                // Calcular totales de la semana y turno de hoy
                let workingDaysCount = 0;
                let totalWeeklyMinutes = 0;
                let totalBlocksCount = 0;
                const todayIndex = jsDay === 0 ? 6 : jsDay - 1;
                const todayName = daysOrder[todayIndex];
                const todaySchedules = weeklySchedule[todayName] || [];
                const todaySummaryText = todaySchedules.length > 0
                    ? todaySchedules.map(s => `${String(s.hora_inicio || '').substring(0, 5)} - ${String(s.hora_fin || '').substring(0, 5)}`).join(', ')
                    : 'Día libre';

                daysOrder.forEach(dayName => {
                    const daySchedules = weeklySchedule[dayName] || [];
                    if (daySchedules.length > 0) {
                        workingDaysCount++;
                        daySchedules.forEach(s => {
                            totalBlocksCount++;
                            const diff = parseTimeToMinutes(s.hora_fin) - parseTimeToMinutes(s.hora_inicio);
                            if (diff > 0) totalWeeklyMinutes += diff;
                        });
                    }
                });

                const hasSchedules = totalBlocksCount > 0;

                const widget = document.createElement('div');
                widget.className = 'weekly-calendar-widget';

                // Barra de resumen superior del mini calendario
                const summaryBar = document.createElement('div');
                summaryBar.className = 'weekly-calendar-summary';
                summaryBar.innerHTML = `
                    <div class="weekly-summary-stats">
                        <span class="summary-pill">
                            <i class="fas fa-calendar-check text-success"></i>
                            <span>Días asignados: <strong>${workingDaysCount} de 7</strong></span>
                        </span>
                        <span class="summary-pill">
                            <i class="fas fa-clock text-primary"></i>
                            <span>Total semanal: <strong>${formatHoursDuration(totalWeeklyMinutes)}</strong></span>
                        </span>
                        <span class="summary-pill">
                            <i class="fas fa-calendar-day text-info"></i>
                            <span>Hoy (${todayName}): <strong>${todaySummaryText}</strong></span>
                        </span>
                    </div>
                    <div class="weekly-calendar-right">
                        <div class="weekly-calendar-legend">
                            <span class="legend-item-inline"><span class="legend-dot assigned"></span>Asignado</span>
                            <span class="legend-item-inline"><span class="legend-dot today"></span>Hoy</span>
                            <span class="legend-item-inline"><span class="legend-dot free"></span>Libre</span>
                        </div>
                    </div>
                `;
                widget.appendChild(summaryBar);

                if (!hasSchedules) {
                    const emptyNotice = document.createElement('div');
                    emptyNotice.className = 'alert alert-info d-flex align-items-center mb-0';
                    emptyNotice.innerHTML = `
                        <i class="fas fa-info-circle me-2"></i>
                        <span>Actualmente no tiene turnos asignados en la semana. Su horario aparecerá reflejado en este calendario en cuanto sea asignado.</span>
                    `;
                    widget.appendChild(emptyNotice);
                }

                // Grid calendario de 7 días
                const grid = document.createElement('div');
                grid.className = 'weekly-schedule-grid';

                daysOrder.forEach((dayName, idx) => {
                    const schedules = weeklySchedule[dayName] || [];
                    const dayDate = new Date(mondayDate);
                    dayDate.setDate(mondayDate.getDate() + idx);
                    const isToday = dayDate.toDateString() === now.toDateString();

                    const dayNum = dayDate.getDate();
                    const monthShort = dayDate.toLocaleDateString('es-ES', { month: 'short' }).replace('.', '');

                    const dayColumn = document.createElement('div');
                    dayColumn.className = `day-column ${schedules.length > 0 ? 'has-schedule' : 'is-free'}${isToday ? ' is-today' : ''}`;

                    // Cabecera del día
                    const dayHeader = document.createElement('div');
                    dayHeader.className = 'day-header';
                    dayHeader.innerHTML = `
                        <div class="day-header-top">
                            <span class="day-name">${dayName}</span>
                            ${isToday ? '<span class="today-badge">Hoy</span>' : ''}
                        </div>
                        <div class="day-date-chip">${dayNum} ${monthShort}</div>
                    `;
                    dayColumn.appendChild(dayHeader);

                    // Cuerpo con bloques de horario asignados
                    const dayBody = document.createElement('div');
                    dayBody.className = 'day-body';

                    let dayMinutes = 0;

                    if (schedules.length > 0) {
                        schedules.forEach((schedule, sIdx) => {
                            const startStr = String(schedule.hora_inicio || '').substring(0, 5);
                            const endStr = String(schedule.hora_fin || '').substring(0, 5);
                            const blockMinutes = Math.max(0, parseTimeToMinutes(endStr) - parseTimeToMinutes(startStr));
                            dayMinutes += blockMinutes;

                            const shiftLabel = getShiftLabel(startStr, endStr, sIdx);
                            const durationText = formatHoursDuration(blockMinutes);

                            const scheduleBlock = document.createElement('div');
                            scheduleBlock.className = 'schedule-block';
                            scheduleBlock.innerHTML = `
                                <div class="schedule-block-header">
                                    <span class="schedule-shift-label"><i class="fas fa-stethoscope me-1"></i>${shiftLabel}</span>
                                    <span class="schedule-duration-badge">${durationText}</span>
                                </div>
                                <div class="schedule-time-range">
                                    <i class="fas fa-clock"></i>
                                    <span>${startStr} - ${endStr}</span>
                                </div>
                            `;
                            dayBody.appendChild(scheduleBlock);
                        });
                    } else {
                        const freeBlock = document.createElement('div');
                        freeBlock.className = 'schedule-free-block';
                        freeBlock.innerHTML = `
                            <i class="fas fa-calendar-minus"></i>
                            <span>Libre</span>
                            <small>Sin horario</small>
                        `;
                        dayBody.appendChild(freeBlock);
                    }

                    dayColumn.appendChild(dayBody);

                    // Pie de tarjeta del día
                    const dayFooter = document.createElement('div');
                    dayFooter.className = 'day-footer';
                    if (schedules.length > 0) {
                        dayFooter.innerHTML = `
                            <span class="day-status-pill active">
                                <i class="fas fa-check-circle"></i> Asignado (${formatHoursDuration(dayMinutes)})
                            </span>
                        `;
                    } else {
                        dayFooter.innerHTML = `
                            <span class="day-status-pill free">
                                <i class="fas fa-moon"></i> Descanso
                            </span>
                        `;
                    }
                    dayColumn.appendChild(dayFooter);

                    grid.appendChild(dayColumn);
                });

                widget.appendChild(grid);
                container.appendChild(widget);
            })
            .catch(error => {
                console.error('Error al cargar el horario semanal:', error);
                container.innerHTML = `<div class="alert alert-danger">${error.error || 'Error al cargar el horario semanal.'}</div>`;
            });
    }

    // --- Funciones de Utilidad y Eventos ---
    function setupEventListeners() {
        // Event listener for clicking on appointment rows
        const tableBody = document.getElementById('upcoming-appointments-table');
        if (tableBody) {
            tableBody.addEventListener('click', function(event) {
                const target = event.target.closest('button');
                if (!target) return;

                const citaId = target.dataset.id;

                if (target.classList.contains('view-btn')) {
                    openViewModal(citaId);
                } else if (target.classList.contains('confirm-btn')) {
                    confirmAppointment(citaId);
                }
            });
        }
    }

    function updateDateTime() {
        const now = new Date();
        const formattedDateTime = now.toLocaleString('es-ES', {
            dateStyle: 'full',
            timeStyle: 'medium'
        });
        const dateTimeElement = document.getElementById('currentDateTime');
        if (dateTimeElement) {
            dateTimeElement.textContent = formattedDateTime;
        }
    }

    function openViewModal(citaId) {
        const modalContent = document.getElementById('viewCitaContent');
        modalContent.innerHTML = '<div class="text-center py-5"><div class="spinner-border text-info" role="status"></div></div>';
        viewCitaModal.show();

        fetch(`/api/citas/${citaId}`)
            .then(response => {
                if (!response.ok) {
                    return response.json().then(err => Promise.reject(err.error || 'Error al cargar los detalles de la cita.'));
                }
                return response.json();
            })
            .then(data => {
                const fechaHora = `${new Date(data.fecha_cita + 'T00:00:00').toLocaleDateString('es-ES', { day: '2-digit', month: 'long', year: 'numeric' })} a las ${data.hora_cita}`;
                
                const statusBadge = `<span class="badge bg-${MedUtils.getStatusBadgeColor(data.estado)}">${MedUtils.getStatusText(data.estado)}</span>`;

                const detailsHtml = `
                    <div class="row">
                        <div class="col-md-6">
                            <p><strong><i class="fas fa-user-injured me-2"></i>Paciente:</strong><br>${data.paciente_nombre}</p>
                            <p><strong><i class="fas fa-calendar-alt me-2"></i>Fecha y Hora:</strong><br>${fechaHora}</p>
                        </div>
                        <div class="col-md-6">
                            <p><strong><i class="fas fa-info-circle me-2"></i>Estado:</strong><br>${statusBadge}</p>
                            <p><strong><i class="fas fa-comment-medical me-2"></i>Motivo de la Consulta:</strong></p>
                            <p class="bg-light p-2 rounded" style="white-space: pre-wrap;">${data.motivo_consulta || 'No especificado'}</p>
                        </div>
                    </div>
                `;
                modalContent.innerHTML = detailsHtml;
            })
            .catch(error => {
                console.error('Error al abrir el modal de detalles:', error);
                modalContent.innerHTML = `<div class="alert alert-danger">${error}</div>`;
            });    }

    /**
     * Muestra un modal de confirmación genérico y ejecuta una acción.
     * @param {string} title - Título del modal.
     * @param {string} body - Mensaje del modal.
     * @param {function} onConfirm - Callback a ejecutar si se confirma.
     */
    function showConfirmModal(title, body, onConfirm) {
        const confirmModalHTML = `
            <div class="modal fade" id="confirmActionModal" tabindex="-1">
                <div class="modal-dialog modal-dialog-centered">
                    <div class="modal-content">
                        <div class="modal-header bg-primary text-white">
                            <h5 class="modal-title"><i class="fas fa-question-circle me-2"></i> ${title}</h5>
                            <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal"></button>
                        </div>
                        <div class="modal-body">${body}</div>
                        <div class="modal-footer">
                            <button type="button" class="btn btn-secondary" data-bs-dismiss="modal">Cancelar</button>
                            <button type="button" id="confirmActionBtn" class="btn btn-primary">Confirmar</button>
                        </div>
                    </div>
                </div>
            </div>
        `;
        // Eliminar modal anterior si existe
        document.getElementById('confirmActionModal')?.remove();
        document.body.insertAdjacentHTML('beforeend', confirmModalHTML);

        const modalElement = document.getElementById('confirmActionModal');
        const confirmModal = new bootstrap.Modal(modalElement);

        modalElement.querySelector('#confirmActionBtn').onclick = () => {
            onConfirm();
            confirmModal.hide();
        };

        modalElement.addEventListener('hidden.bs.modal', () => modalElement.remove());
        
        confirmModal.show();
    }

    function confirmAppointment(citaId) {
        const onConfirm = () => {
        const button = document.querySelector(`.confirm-btn[data-id='${citaId}']`);
        button.disabled = true;
        button.innerHTML = '<span class="spinner-border spinner-border-sm" role="status" aria-hidden="true"></span>';

        fetch(`/api/citas/${citaId}/confirm`, {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
        })
        .then(response => {
            if (!response.ok) {
                return response.json().then(err => Promise.reject(err));
            }
            return response.json();
        })
        .then(data => {
            loadUpcomingAppointments(); 
            loadStats();
        })
        .catch(error => {
            console.error('Error al confirmar la cita:', error);
            alert(`Error: ${error.error || 'No se pudo confirmar la cita.'}`);
            button.disabled = false;
            button.innerHTML = '<i class="fas fa-check"></i>';
        });
        };

        showConfirmModal(
            'Confirmar Cita',
            '¿Está seguro de que desea confirmar esta cita?',
            onConfirm
        );
    }

    // --- LÓGICA DEL MODAL DE ASISTENCIA (ACTUALIZADA) ---
    function initializeAsistencia() {
        const asistenciaModalElement = document.getElementById('asistenciaModal');
        if (!asistenciaModalElement) return;

        const asistenciaModal = new bootstrap.Modal(asistenciaModalElement);
        const modalBody = document.getElementById('asistenciaModalBody');
        const modalFooter = document.getElementById('asistenciaModalFooter');
        const openAsistenciaBtn = document.getElementById('openAsistenciaBtn');

        let asistenciaState = null;

        // Evita re-apertura automática en loop si el usuario cerró el modal esta sesión
        const AUTO_SHOWN_KEY = 'asistenciaModalAutoShown';
        const checkAsistenciaStatus = async () => {
            try {
                const response = await fetch('/api/asistencia/hoy');
                if (!response.ok) {
                    if (response.status !== 404) {
                        throw new Error('Error al verificar asistencia');
                    }
                    asistenciaState = null;
                } else {
                    asistenciaState = await response.json();
                }

                const yaMostrado = sessionStorage.getItem(AUTO_SHOWN_KEY) === '1';
                if (!asistenciaState && !yaMostrado) {
                    sessionStorage.setItem(AUTO_SHOWN_KEY, '1');
                    asistenciaModal.show();
                }
                updateModalUI();

            } catch (error) {
                console.error(error);
                if (modalBody) {
                    modalBody.innerHTML = '<p class="text-danger">No se pudo verificar el estado de la asistencia. Intente de nuevo.</p>';
                }
            }
        };

        const updateModalUI = () => {
            if (!modalBody || !modalFooter) return;
            modalBody.innerHTML = '';
            modalFooter.innerHTML = '<button type="button" class="btn btn-secondary" data-bs-dismiss="modal">Cerrar</button>';

            if (!asistenciaState) {
                // No ha marcado entrada
                modalBody.innerHTML = `<p>No has registrado tu asistencia para hoy, <strong>${new Date().toLocaleDateString('es-ES', { dateStyle: 'full' })}</strong>.</p>`;
                const btnEntrada = document.createElement('button');
                btnEntrada.className = 'btn btn-success';
                btnEntrada.innerHTML = '<i class="fas fa-sign-in-alt me-2"></i>Registrar Entrada';
                btnEntrada.onclick = registrarEntrada;
                modalFooter.appendChild(btnEntrada);
            } else if (asistenciaState.estado_asistencia === 'Ausente') {
                // Ya fue marcado como ausente automáticamente
                modalBody.innerHTML = `<div class="alert alert-warning">
                    <h5><i class="fas fa-exclamation-triangle me-2"></i>Estado: Ausente</h5>
                    <p class="mb-0">No registraste tu asistencia dentro de tu horario laboral.</p>
                </div>`;
            } else if (asistenciaState && !asistenciaState.hora_salida) {
                // Marcó entrada, pero no salida
                let estadoBadge = '';
                if (asistenciaState.estado_asistencia === 'Tarde') {
                    estadoBadge = '<span class="badge bg-warning">Tarde</span>';
                } else {
                    estadoBadge = '<span class="badge bg-success">Presente</span>';
                }
                
                modalBody.innerHTML = `<p>${estadoBadge} Entrada registrada a las: <strong>${asistenciaState.hora_entrada}</strong>.</p>
                                       <p>Tu turno de hoy finaliza a las: <strong>${asistenciaState.horario_fin_hoy || 'N/A'}</strong>.</p>`;
                const btnSalida = document.createElement('button');
                btnSalida.id = 'btnRegistrarSalida';
                btnSalida.className = 'btn btn-primary';
                btnSalida.innerHTML = '<i class="fas fa-sign-out-alt me-2"></i>Registrar Salida';
                btnSalida.onclick = registrarSalida;

                // Habilitar botón de salida solo si la hora actual es posterior a la hora de fin de turno
                const ahora = new Date();
                const horaFinTurno = new Date();
                if (asistenciaState.horario_fin_hoy) {
                    const [h, m, s] = asistenciaState.horario_fin_hoy.split(':');
                    horaFinTurno.setHours(h, m, s);
                    if (ahora < horaFinTurno) {
                        btnSalida.disabled = true;
                        btnSalida.title = `Podrás marcar tu salida después de las ${asistenciaState.horario_fin_hoy}.`;
                    }
                }
                
                modalFooter.appendChild(btnSalida);
            } else {
                // Ya marcó entrada y salida
                modalBody.innerHTML = `<p>🎉 ¡Jornada completada por hoy!</p>
                                       <p><strong>Entrada:</strong> ${asistenciaState.hora_entrada}</p>
                                       <p><strong>Salida:</strong> ${asistenciaState.hora_salida}</p>`;
            }
        };

        const registrarEntrada = async () => {
            const hora_entrada = new Date().toTimeString().split(' ')[0]; // HH:MM:SS
            try {
                const response = await fetch('/api/asistencia', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        fecha: new Date().toISOString().split('T')[0],
                        hora_entrada: hora_entrada,
                        estado_asistencia: 'Presente'  // Valor canónico del CHECK en la BD
                    })
                });
                const data = await response.json();
                if (!response.ok) throw new Error(data.error || 'Error al registrar entrada');
                
                asistenciaModal.hide();
                mostrarNotificacion('Entrada registrada con éxito.', 'success');
                checkAsistenciaStatus(); // Recargar estado
            } catch (error) {
                alert(`Error: ${error.message}`);
            }
        };

        const registrarSalida = async () => {
            const hora_salida = new Date().toTimeString().split(' ')[0].substring(0, 5); // HH:MM
            try {
                const response = await fetch(`/api/asistencia/${asistenciaState.id_asistencia}`, {
                    method: 'PUT',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ hora_salida: hora_salida })
                });
                const data = await response.json();
                if (!response.ok) throw new Error(data.error || 'Error al registrar salida');

                asistenciaModal.hide();
                mostrarNotificacion('Salida registrada con éxito.', 'success');
                checkAsistenciaStatus(); // Recargar estado
            } catch (error) {
                alert(`Error: ${error.message}`);
            }
        };

        // Evento para abrir el modal manualmente
        if (openAsistenciaBtn) {
            openAsistenciaBtn.addEventListener('click', () => {
                updateModalUI(); // Asegurarse de que el UI esté actualizado
                asistenciaModal.show();
            });
        }

        // Al cerrar el modal, recargar el estado por si acaso
        asistenciaModalElement.addEventListener('hidden.bs.modal', () => {
            checkAsistenciaStatus();
        });

        // Carga inicial
        checkAsistenciaStatus();
    }

    // --- Iniciar la aplicación ---
    initialize();
});