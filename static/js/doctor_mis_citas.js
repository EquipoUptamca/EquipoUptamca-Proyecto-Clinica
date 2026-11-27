document.addEventListener('DOMContentLoaded', async function() {
    // Asegurar que los modales de Confirmación, Fórmula y Diagnóstico existan en el DOM
    function ensureModalsExist() {
        if (!document.getElementById('confirm-modal')) {
            document.body.insertAdjacentHTML('beforeend', `
                <div class="modal modal-confirm hidden" id="confirm-modal">
                    <div class="modal-content">
                        <div class="modal-header">
                            <h2><i class="fas fa-check-circle modal-icon"></i> Confirmar Cita</h2>
                            <button type="button" class="close-btn" id="close-modal">&times;</button>
                        </div>
                        <div class="modal-body">
                            <p>¿Está seguro de que desea confirmar la siguiente cita médica?</p>
                            <div class="cita-details-modal">
                                <p><strong>Paciente:</strong> <span id="modal-paciente"></span></p>
                                <p><strong>Fecha:</strong> <span id="modal-fecha"></span></p>
                                <p><strong>Hora:</strong> <span id="modal-hora"></span></p>
                                <p><strong>Motivo:</strong> <span id="modal-motivo"></span></p>
                            </div>
                        </div>
                        <div class="modal-footer">
                            <button type="button" class="btn-secondary" id="cancel-confirm">Cancelar</button>
                            <button type="button" class="btn-primary" id="confirm-cita">Confirmar Cita</button>
                        </div>
                    </div>
                </div>
            `);
        }

        if (!document.getElementById('formula-modal')) {
            document.body.insertAdjacentHTML('beforeend', `
                <div class="modal modal-formula hidden" id="formula-modal">
                    <div class="modal-content">
                        <div class="modal-header">
                            <h2><i class="fas fa-pills modal-icon"></i> Asignar Fórmula / Medicamentos</h2>
                            <button type="button" class="close-btn" id="close-formula-modal">&times;</button>
                        </div>
                        <div class="modal-body">
                            <div class="formula-patient-banner">
                                <div class="medicamento-grid">
                                    <div class="form-group">
                                        <label><i class="fas fa-user-injured" style="color:var(--color-primary, #1a936f); margin-right:0.35rem;"></i>Paciente</label>
                                        <input type="text" id="formula-paciente" readonly />
                                    </div>
                                    <div class="form-group">
                                        <label><i class="fas fa-calendar-alt" style="color:var(--color-primary, #1a936f); margin-right:0.35rem;"></i>Fecha y Hora de Consulta</label>
                                        <div class="formula-date-time-group">
                                            <input type="text" id="formula-fecha" readonly />
                                            <input type="text" id="formula-hora" readonly />
                                        </div>
                                    </div>
                                </div>
                            </div>
                            <div class="medicamentos-header">
                                <h4><i class="fas fa-prescription-bottle-alt" style="color:var(--color-primary, #1a936f);"></i> Medicamentos Recetados</h4>
                                <button type="button" class="btn-add-medication" id="add-medicamento-btn">
                                    <i class="fas fa-plus"></i> Agregar Medicamento
                                </button>
                            </div>
                            <div class="medicamentos-container" id="medicamentos-container"></div>
                            <div class="form-message" id="formula-message"></div>
                        </div>
                        <div class="modal-footer">
                            <button type="button" class="btn-secondary" id="cancel-formula">Cancelar</button>
                            <button type="button" class="btn-primary" id="save-formula"><i class="fas fa-save"></i> Guardar Fórmula</button>
                        </div>
                    </div>
                </div>
            `);
        }

        if (!document.getElementById('diagnostico-modal')) {
            document.body.insertAdjacentHTML('beforeend', `
                <div class="modal modal-diagnostico hidden" id="diagnostico-modal">
                    <div class="modal-content">
                        <div class="modal-header">
                            <h2><i class="fas fa-notes-medical modal-icon"></i> Diagnóstico de la Consulta</h2>
                            <button type="button" class="close-btn" id="close-diagnostico-modal">&times;</button>
                        </div>
                        <div class="modal-body">
                            <div class="formula-patient-banner">
                                <div class="medicamento-grid">
                                    <div class="form-group">
                                        <label><i class="fas fa-user-injured" style="color:var(--color-primary, #1a936f); margin-right:0.35rem;"></i>Paciente</label>
                                        <input type="text" id="diagnostico-paciente" readonly />
                                    </div>
                                    <div class="form-group">
                                        <label><i class="fas fa-calendar-alt" style="color:var(--color-primary, #1a936f); margin-right:0.35rem;"></i>Fecha y Hora</label>
                                        <div class="formula-date-time-group">
                                            <input type="text" id="diagnostico-fecha" readonly />
                                            <input type="text" id="diagnostico-hora" readonly />
                                        </div>
                                    </div>
                                    <div class="form-group full-width">
                                        <label><i class="fas fa-comment-medical" style="color:var(--color-primary, #1a936f); margin-right:0.35rem;"></i>Motivo de Consulta</label>
                                        <input type="text" id="diagnostico-motivo" readonly />
                                    </div>
                                </div>
                            </div>
                            <div class="form-group">
                                <label for="diagnostico-enfermedad">Enfermedad o Causa Principal *</label>
                                <input type="text" id="diagnostico-enfermedad" placeholder="Ej. Hipertensión arterial, Infección respiratoria..." />
                            </div>
                            <div class="form-group" style="margin-bottom:0;">
                                <label for="diagnostico-descripcion">Descripción de Síntomas y Observaciones</label>
                                <textarea id="diagnostico-descripcion" placeholder="Describa hallazgos clínicos, síntomas y plan de tratamiento..."></textarea>
                            </div>
                            <div class="form-message" id="diagnostico-message"></div>
                        </div>
                        <div class="modal-footer">
                            <button type="button" class="btn-secondary" id="cancel-diagnostico">Cancelar</button>
                            <button type="button" class="btn-primary" id="save-diagnostico"><i class="fas fa-save"></i> Guardar Diagnóstico</button>
                        </div>
                    </div>
                </div>
            `);
        }
    }

    ensureModalsExist();

    const elements = {
        citasList: document.getElementById('citas-list'),
        loading: document.getElementById('loading'),
        noCitas: document.getElementById('no-citas'),
        pendingCount: document.getElementById('pending-count'),
        confirmedCount: document.getElementById('confirmed-count'),
        todayCount: document.getElementById('today-count'),
        filterDate: document.getElementById('filter-date'),
        filterStatus: document.getElementById('filter-status'),
        clearFiltersBtn: document.getElementById('clear-filters'),
        refreshBtn: document.getElementById('refresh-btn'),
        confirmModal: document.getElementById('confirm-modal'),
        closeModalBtn: document.getElementById('close-modal'),
        cancelConfirmBtn: document.getElementById('cancel-confirm'),
        confirmCitaBtn: document.getElementById('confirm-cita'),
        formulaModal: document.getElementById('formula-modal'),
        closeFormulaModalBtn: document.getElementById('close-formula-modal'),
        cancelFormulaBtn: document.getElementById('cancel-formula'),
        saveFormulaBtn: document.getElementById('save-formula'),
        formulaPacienteInput: document.getElementById('formula-paciente'),
        formulaFechaInput: document.getElementById('formula-fecha'),
        formulaHoraInput: document.getElementById('formula-hora'),
        formulaPerfusionSelect: document.getElementById('formula-perfusion'),
        formulaDosisInput: document.getElementById('formula-dosis'),
        formulaFrecuenciaInput: document.getElementById('formula-frecuencia'),
        formulaIndicacionesInput: document.getElementById('formula-indicaciones'),
        formulaMessage: document.getElementById('formula-message'),
        diagnosticoModal: document.getElementById('diagnostico-modal'),
        closeDiagnosticoModalBtn: document.getElementById('close-diagnostico-modal'),
        cancelDiagnosticoBtn: document.getElementById('cancel-diagnostico'),
        saveDiagnosticoBtn: document.getElementById('save-diagnostico'),
        diagnosticoPacienteInput: document.getElementById('diagnostico-paciente'),
        diagnosticoFechaInput: document.getElementById('diagnostico-fecha'),
        diagnosticoHoraInput: document.getElementById('diagnostico-hora'),
        diagnosticoMotivoInput: document.getElementById('diagnostico-motivo'),
        diagnosticoEnfermedadInput: document.getElementById('diagnostico-enfermedad'),
        diagnosticoDescripcionInput: document.getElementById('diagnostico-descripcion'),
        diagnosticoMessage: document.getElementById('diagnostico-message'),
        addMedicamentoBtn: document.getElementById('add-medicamento-btn'),
        medicamentosContainer: document.getElementById('medicamentos-container'),
        paginationControls: document.getElementById('pagination-controls'),
    };

    let allCitas = [];
    let filteredCitas = [];
    let availablePerfusiones = [];
    let citaToConfirmId = null;
    let citaToCancelId = null;
    let currentFormulaCitaId = null;
    let currentDiagnosticoCitaId = null;
    let currentPage = 1;
    const pageSize = 8;
    let medicamentoIndex = 0;

    // Función mejorada para obtener citas
    const fetchCitas = async () => {
        showLoading(true);
        try {
            // Si tu backend requiere autenticación por sesión, añade credentials: 'include'
            const response = await fetch('/api/citas/detalladas', {
                credentials: 'include'  // Opcional: envía cookies de sesión
            });

            if (!response.ok) {
                let errorMsg = `Error HTTP ${response.status}`;
                try {
                    const errorData = await response.json();
                    errorMsg = errorData.error || errorMsg;
                } catch (_) {
                    // Si no es JSON, intentamos leer texto plano
                    errorMsg = await response.text().catch(() => errorMsg);
                }
                throw new Error(errorMsg);
            }

            const data = await response.json();

            // Validar que sea un arreglo
            if (!Array.isArray(data)) {
                throw new Error('La respuesta del servidor no es un arreglo de citas');
            }

            allCitas = data;
            filterAndRenderCitas();
            updateStats();
        } catch (error) {
            console.error('Error al cargar citas:', error);
            elements.citasList.innerHTML = `
                <div class="no-citas">
                    <i class="fas fa-exclamation-triangle"></i>
                    <h3>Error al cargar citas</h3>
                    <p>${error.message}</p>
                    <button onclick="location.reload()" class="btn-refresh" style="margin-top:15px;">
                        <i class="fas fa-sync-alt"></i> Reintentar
                    </button>
                </div>
            `;
            elements.noCitas.classList.add('hidden');
        } finally {
            showLoading(false);
        }
    };

    const fetchPerfusiones = async () => {
        try {
            const response = await fetch('/api/perfusiones', {
                credentials: 'include'
            });
            if (!response.ok) {
                throw new Error('No se pudieron cargar los medicamentos.');
            }
            availablePerfusiones = await response.json();
        } catch (error) {
            console.error('Error cargando la lista de perfusiones:', error);
            availablePerfusiones = [];
        }
    };

    const filterAndRenderCitas = () => {
        const dateFilter = elements.filterDate.value;
        const statusFilter = elements.filterStatus.value;

        currentPage = 1;
        filteredCitas = allCitas.filter(cita => {
            const matchDate = !dateFilter || cita.fecha_cita === dateFilter;
            const matchStatus = statusFilter === 'all' || cita.estado === statusFilter;
            return matchDate && matchStatus;
        });

        renderCitasPage();
    };

    const renderCitasPage = () => {
        const totalPages = Math.max(1, Math.ceil(filteredCitas.length / pageSize));
        if (currentPage > totalPages) currentPage = totalPages;
        const start = (currentPage - 1) * pageSize;
        const pageCitas = filteredCitas.slice(start, start + pageSize);

        renderCitas(pageCitas);
        renderPaginationControls(totalPages);
    };

    const renderCitas = (citas) => {
        elements.citasList.innerHTML = '';
        if (citas.length === 0) {
            elements.noCitas.classList.remove('hidden');
            return;
        }
        elements.noCitas.classList.add('hidden');

        citas.forEach(cita => {
            const citaElement = document.createElement('div');
            citaElement.className = 'cita-item';
            citaElement.dataset.citaId = cita.id_cita;

            const estadoClass = `estado-${cita.estado}`;
            const isActionable = cita.estado === 'pendiente' || cita.estado === 'confirmada';
            const showPrintButton = cita.estado !== 'cancelada';

            citaElement.innerHTML = `
                <div class="cita-info">
                    <div class="cita-header">
                        <span class="cita-paciente"><i class="fas fa-user-injured" style="color:var(--color-primary, #1a936f); margin-right:0.4rem;"></i>${cita.paciente_nombre || 'Paciente'}</span>
                        <span class="cita-estado ${estadoClass}">${cita.estado}</span>
                    </div>
                    <div class="cita-body">
                        <div class="cita-meta-row">
                            <span class="cita-meta-item"><i class="fas fa-calendar-alt"></i> <strong>Fecha:</strong> ${cita.fecha_cita}</span>
                            <span class="cita-meta-item"><i class="fas fa-clock"></i> <strong>Hora:</strong> ${cita.hora_cita}</span>
                            ${cita.paciente_cedula ? `<span class="cita-meta-item"><i class="fas fa-id-card"></i> <strong>Cédula:</strong> ${cita.paciente_cedula}</span>` : ''}
                        </div>
                        <p><strong>Motivo:</strong> ${cita.motivo_consulta || 'No especificado'}</p>
                    </div>
                </div>
                <div class="cita-actions">
                    <button class="btn-action btn-formula" data-id="${cita.id_cita}"><i class="fas fa-pills"></i> Fórmula</button>
                    ${showPrintButton ? `<button class="btn-action btn-print" data-id="${cita.id_cita}"><i class="fas fa-print"></i> Imprimir Receta</button>` : ''}
                    <button class="btn-action btn-diagnostico" data-id="${cita.id_cita}"><i class="fas fa-notes-medical"></i> Diagnóstico</button>
                    ${cita.estado === 'pendiente' ? `<button class="btn-action btn-confirm" data-id="${cita.id_cita}"><i class="fas fa-check"></i> Confirmar</button>` : ''}
                    ${isActionable ? `<button class="btn-action btn-complete" data-id="${cita.id_cita}"><i class="fas fa-check-double"></i> Completar Cita</button>` : ''}
                    ${isActionable ? `<button class="btn-action btn-cancel" data-id="${cita.id_cita}"><i class="fas fa-times"></i> Cancelar</button>` : ''}
                </div>
            `;
            elements.citasList.appendChild(citaElement);
        });
    };

    const updateStats = () => {
        const now = new Date();
        const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
        elements.pendingCount.textContent = allCitas.filter(c => c.estado === 'pendiente').length;
        elements.confirmedCount.textContent = allCitas.filter(c => c.estado === 'confirmada').length;
        elements.todayCount.textContent = allCitas.filter(c => c.fecha_cita === today && c.estado !== 'cancelada').length;
    };

    const renderPaginationControls = (totalPages) => {
        const pagination = elements.paginationControls;
        if (filteredCitas.length === 0 || totalPages <= 1) {
            pagination.classList.add('hidden');
            pagination.innerHTML = '';
            return;
        }

        const buttons = [];
        buttons.push(`<button class="pagination-button" data-page="${currentPage - 1}" ${currentPage === 1 ? 'disabled' : ''}><i class="fas fa-chevron-left"></i> Anterior</button>`);

        for (let page = 1; page <= totalPages; page += 1) {
            buttons.push(`<button class="pagination-button ${page === currentPage ? 'active' : ''}" data-page="${page}">${page}</button>`);
        }

        buttons.push(`<button class="pagination-button" data-page="${currentPage + 1}" ${currentPage === totalPages ? 'disabled' : ''}>Siguiente <i class="fas fa-chevron-right"></i></button>`);

        pagination.innerHTML = buttons.join('');
        pagination.classList.remove('hidden');
    };

    const goToPage = (page) => {
        const totalPages = Math.max(1, Math.ceil(filteredCitas.length / pageSize));
        if (page < 1 || page > totalPages || page === currentPage) return;
        currentPage = page;
        renderCitasPage();
    };

    const showLoading = (isLoading) => {
        elements.loading.style.display = isLoading ? 'block' : 'none';
        elements.citasList.style.display = isLoading ? 'none' : 'block';
        if (isLoading) elements.noCitas.classList.add('hidden');
    };

    const handleMedicamentoControls = (event) => {
        const removeButton = event.target.closest('.remove-medication');
        if (!removeButton) return;
        const row = removeButton.closest('.medicamento-row');
        if (!row) return;

        const assignmentId = row.dataset.assignmentId;
        if (assignmentId) {
            const confirmDelete = confirm('¿Desea eliminar esta fórmula antigua del paciente?');
            if (!confirmDelete) return;
            deleteExistingMedication(assignmentId, row);
            return;
        }

        removeMedicamentoRow(row);
    };

    const handleAction = async (citaId, action) => {
        let url, method, successMessage, notificationType, notificationTitle;

        switch (action) {
            case 'confirm':
                url = `/api/citas/${citaId}/confirm`;
                method = 'PATCH';
                successMessage = 'La cita ha sido confirmada exitosamente.';
                notificationType = 'success';
                notificationTitle = '¡Cita Confirmada!';
                break;
            case 'complete':
                url = `/api/citas/${citaId}/complete`;
                method = 'PATCH';
                successMessage = 'La cita ha sido marcada como completada.';
                notificationType = 'completed';
                notificationTitle = '¡Cita Completada!';
                break;
            case 'cancel':
                url = `/api/citas/${citaId}/cancel`;
                method = 'PATCH';
                successMessage = 'La cita ha sido cancelada exitosamente.';
                notificationType = 'info';
                notificationTitle = 'Cita Cancelada';
                break;
            default:
                return;
        }

        try {
            const response = await fetch(url, { 
                method,
                credentials: 'include'
            });
            const result = await response.json();
            if (!response.ok) {
                throw new Error(result.error || 'Ocurrió un error.');
            }
            showNotification(notificationTitle, successMessage, notificationType);
            fetchCitas();
        } catch (error) {
            console.error(`Error en la acción ${action}:`, error);
            showNotification('Error', `Error: ${error.message}`, 'error');
        }
    };

    const showNotification = (title, message, type = 'info') => {
        const notification = document.createElement('div');
        notification.className = `notification notification-${type}`;

        let iconClass;
        switch(type) {
            case 'success':
                iconClass = 'fas fa-check-circle';
                break;
            case 'completed':
                iconClass = 'fas fa-check-double';
                break;
            case 'error':
                iconClass = 'fas fa-exclamation-circle';
                break;
            case 'warning':
                iconClass = 'fas fa-exclamation-triangle';
                break;
            default:
                iconClass = 'fas fa-info-circle';
        }

        notification.innerHTML = `
            <i class="${iconClass} notification-icon"></i>
            <div class="notification-content">
                <div class="notification-title">${title}</div>
                <div class="notification-message">${message}</div>
            </div>
            <button class="notification-close">&times;</button>
            <div class="notification-progress"></div>
        `;

        document.body.appendChild(notification);
        setTimeout(() => notification.classList.add('show'), 10);

        const autoClose = setTimeout(() => closeNotification(notification), 5000);
        const closeBtn = notification.querySelector('.notification-close');
        closeBtn.addEventListener('click', () => {
            clearTimeout(autoClose);
            closeNotification(notification);
        });

        notification.addEventListener('mouseenter', () => {
            const progressBar = notification.querySelector('.notification-progress');
            if (progressBar) progressBar.style.animationPlayState = 'paused';
        });

        notification.addEventListener('mouseleave', () => {
            const progressBar = notification.querySelector('.notification-progress');
            if (progressBar) progressBar.style.animationPlayState = 'running';
        });
    };

    const closeNotification = (notification) => {
        notification.classList.remove('show');
        setTimeout(() => {
            if (notification.parentNode) {
                notification.parentNode.removeChild(notification);
            }
        }, 400);
    };

    const openConfirmModal = (citaId) => {
        const cita = allCitas.find(c => c.id_cita === citaId);
        if (!cita) return;

        citaToConfirmId = citaId;
        document.getElementById('modal-paciente').textContent = cita.paciente_nombre;
        document.getElementById('modal-fecha').textContent = cita.fecha_cita;
        document.getElementById('modal-hora').textContent = cita.hora_cita;
        document.getElementById('modal-motivo').textContent = cita.motivo_consulta;
        elements.confirmModal.classList.remove('hidden');
    };

    const openCancelModal = (citaId) => {
        const cita = allCitas.find(c => c.id_cita === citaId);
        if (!cita) return;

        citaToCancelId = citaId;
        let cancelModal = document.getElementById('cancel-modal');
        if (!cancelModal) {
            cancelModal = document.createElement('div');
            cancelModal.id = 'cancel-modal';
            cancelModal.className = 'modal modal-cancel hidden';
            cancelModal.innerHTML = `
                <div class="modal-content">
                    <div class="modal-header">
                        <h2><i class="fas fa-exclamation-triangle modal-icon"></i> Cancelar Cita</h2>
                        <button class="close-btn">&times;</button>
                    </div>
                    <div class="modal-body">
                        <div class="warning-icon">
                            <i class="fas fa-exclamation-circle"></i>
                        </div>
                        <h3 style="color: var(--warning-color); margin-bottom: 15px; text-align: center;">¿Está seguro de que desea cancelar esta cita?</h3>
                        <div class="warning-message">
                            <p><i class="fas fa-info-circle"></i> Esta acción no se puede deshacer</p>
                        </div>
                        <div class="cita-info-cancel">
                            <p><strong>Paciente:</strong> <span id="cancel-modal-paciente"></span></p>
                            <p><strong>Fecha:</strong> <span id="cancel-modal-fecha"></span></p>
                            <p><strong>Hora:</strong> <span id="cancel-modal-hora"></span></p>
                            <p><strong>Motivo:</strong> <span id="cancel-modal-motivo"></span></p>
                        </div>
                    </div>
                    <div class="modal-footer">
                        <button class="btn-cancel-secondary" id="cancel-modal-cancel">No, Conservar Cita</button>
                        <button class="btn-cancel-confirm" id="cancel-modal-confirm">Sí, Cancelar Cita</button>
                    </div>
                </div>
            `;
            document.body.appendChild(cancelModal);
            cancelModal.querySelector('.close-btn').addEventListener('click', closeCancelModal);
            cancelModal.querySelector('#cancel-modal-cancel').addEventListener('click', closeCancelModal);
            cancelModal.querySelector('#cancel-modal-confirm').addEventListener('click', () => {
                if (citaToCancelId) {
                    handleAction(citaToCancelId, 'cancel');
                    closeCancelModal();
                }
            });
            cancelModal.addEventListener('click', (e) => {
                if (e.target === cancelModal) {
                    closeCancelModal();
                }
            });
        }

        document.getElementById('cancel-modal-paciente').textContent = cita.paciente_nombre;
        document.getElementById('cancel-modal-fecha').textContent = cita.fecha_cita;
        document.getElementById('cancel-modal-hora').textContent = cita.hora_cita;
        document.getElementById('cancel-modal-motivo').textContent = cita.motivo_consulta;
        cancelModal.classList.remove('hidden');
    };

    const closeConfirmModal = () => {
        elements.confirmModal.classList.add('hidden');
        citaToConfirmId = null;
    };

    const closeCancelModal = () => {
        const cancelModal = document.getElementById('cancel-modal');
        if (cancelModal) {
            cancelModal.classList.add('hidden');
        }
        citaToCancelId = null;
    };

    const resetFormulaForm = () => {
        elements.medicamentosContainer.innerHTML = '';
        medicamentoIndex = 0;
        elements.formulaMessage.textContent = '';
    };

    const addMedicamentoRow = () => {
        const row = createMedicamentoRow();
        elements.medicamentosContainer.appendChild(row);
    };

    const removeMedicamentoRow = (rowElement) => {
        rowElement.remove();
    };

    const createMedicamentoRow = (data = null) => {
        medicamentoIndex += 1;
        const row = document.createElement('div');
        row.className = 'medicamento-row';
        row.dataset.index = medicamentoIndex;
        const isExisting = Boolean(data && data.id_asignacion);
        if (isExisting) {
            row.dataset.assignmentId = data.id_asignacion;
            row.dataset.existing = 'true';
        }

        row.innerHTML = `
            <div class="row-header">
                <h4>
                    <i class="fas fa-capsules" style="color:var(--color-primary, #1a936f);"></i>
                    <span>${isExisting ? `Fórmula anterior #${medicamentoIndex}` : `Medicamento #${medicamentoIndex}`}</span>
                    <span class="med-badge-status ${isExisting ? 'saved' : 'new'}">${isExisting ? 'Registrada' : 'Nuevo'}</span>
                </h4>
                <button type="button" class="remove-medication"><i class="fas fa-trash-alt"></i> Eliminar</button>
            </div>
            <div class="medicamento-grid">
                <div class="form-group full-width">
                    <label>Medicamento / Perfusión *</label>
                    <select class="formula-perfusion"></select>
                </div>
                <div class="form-group">
                    <label>Dosis específica</label>
                    <input type="text" class="formula-dosis" placeholder="Ej. 500 mg, 1 ampolla, 20 ml">
                </div>
                <div class="form-group">
                    <label>Frecuencia / Pauta</label>
                    <input type="text" class="formula-frecuencia" placeholder="Ej. Cada 8 horas por 7 días">
                </div>
                <div class="form-group full-width">
                    <label>Indicaciones / Observaciones</label>
                    <textarea class="formula-indicaciones" placeholder="Instrucciones de administración y notas del médico..."></textarea>
                </div>
            </div>
        `;
        const selectElement = row.querySelector('.formula-perfusion');
        populateMedicamentoSelect(selectElement);

        if (data) {
            selectElement.value = data.id_perfusion || '';
            row.querySelector('.formula-dosis').value = data.dosis_especifica || '';
            row.querySelector('.formula-frecuencia').value = data.frecuencia || '';
            row.querySelector('.formula-indicaciones').value = data.indicaciones || '';

            if (isExisting) {
                selectElement.disabled = true;
                row.querySelector('.formula-dosis').disabled = true;
                row.querySelector('.formula-frecuencia').disabled = true;
                row.querySelector('.formula-indicaciones').disabled = true;
            }
        }

        return row;
    };

    const populateMedicamentoSelect = (selectElement) => {
        selectElement.innerHTML = '';
        if (!availablePerfusiones.length) {
            selectElement.innerHTML = '<option value="">No hay medicamentos disponibles</option>';
            selectElement.disabled = true;
            return;
        }
        selectElement.disabled = false;
        selectElement.innerHTML = '<option value="">Seleccione un medicamento</option>' +
            availablePerfusiones.map(perfusion =>
                `<option value="${perfusion.id_perfusion}">${perfusion.nombre_farmaco}${perfusion.dosis_recomendada ? ` - ${perfusion.dosis_recomendada}` : ''}</option>`
            ).join('');
    };

    const loadExistingMedicamentos = async (id_paciente) => {
        try {
            const response = await fetch(`/api/pacientes/${id_paciente}/perfusiones`, {
                credentials: 'include'
            });
            if (!response.ok) {
                throw new Error('No se pudieron cargar las fórmulas previas.');
            }

            const existing = await response.json();
            existing.reverse().forEach((med) => {
                const row = createMedicamentoRow(med);
                elements.medicamentosContainer.appendChild(row);
            });
        } catch (error) {
            console.error('Error cargando fórmulas previas:', error);
        }
    };

    const deleteExistingMedication = async (assignmentId, rowElement) => {
        try {
            const response = await fetch(`/api/pacientes_perfusiones/${assignmentId}`, {
                method: 'DELETE',
                credentials: 'include'
            });
            const result = await response.json();
            if (!response.ok) {
                throw new Error(result.error || 'Error al eliminar la fórmula antigua.');
            }
            rowElement.remove();
            showNotification('Fórmula eliminada', result.message || 'Se eliminó correctamente la fórmula antigua.', 'success');
        } catch (error) {
            console.error('Error eliminando fórmula antigua:', error);
            showNotification('Error', error.message, 'error');
        }
    };

    const openFormulaModal = async (citaId) => {
        const cita = allCitas.find(c => c.id_cita === citaId);
        if (!cita) return;

        currentFormulaCitaId = citaId;
        elements.formulaPacienteInput.value = cita.paciente_nombre;
        elements.formulaFechaInput.value = cita.fecha_cita;
        elements.formulaHoraInput.value = cita.hora_cita;
        resetFormulaForm();
        if (!availablePerfusiones.length) {
            await fetchPerfusiones();
        }
        await loadExistingMedicamentos(cita.id_paciente);
        addMedicamentoRow();
        elements.formulaModal.classList.remove('hidden');
    };

    const closeFormulaModal = () => {
        elements.formulaModal.classList.add('hidden');
        currentFormulaCitaId = null;
    };

    const openDiagnosticoModal = async (citaId) => {
        const cita = allCitas.find(c => c.id_cita === citaId);
        if (!cita) return;

        currentDiagnosticoCitaId = citaId;
        elements.diagnosticoPacienteInput.value = cita.paciente_nombre || '';
        elements.diagnosticoFechaInput.value = cita.fecha_cita || '';
        elements.diagnosticoHoraInput.value = cita.hora_cita || '';
        elements.diagnosticoMotivoInput.value = cita.motivo_consulta || '';
        elements.diagnosticoEnfermedadInput.value = '';
        elements.diagnosticoDescripcionInput.value = '';
        elements.diagnosticoMessage.textContent = '';

        try {
            const response = await fetch(`/api/citas/${citaId}/diagnostico`, {
                credentials: 'include'
            });
            if (response.ok) {
                const data = await response.json();
                if (data && data.enfermedad_causa) {
                    elements.diagnosticoEnfermedadInput.value = data.enfermedad_causa || '';
                    elements.diagnosticoDescripcionInput.value = data.descripcion_sintomas || '';
                }
            }
        } catch (error) {
            console.error('Error cargando diagnóstico:', error);
        }

        elements.diagnosticoModal.classList.remove('hidden');
    };

    const closeDiagnosticoModal = () => {
        elements.diagnosticoModal.classList.add('hidden');
        currentDiagnosticoCitaId = null;
        elements.diagnosticoMessage.textContent = '';
    };

    const submitDiagnostico = async () => {
        if (!currentDiagnosticoCitaId) return;

        const enfermedad = elements.diagnosticoEnfermedadInput.value.trim();
        const descripcion = elements.diagnosticoDescripcionInput.value.trim();

        if (!enfermedad) {
            elements.diagnosticoMessage.textContent = 'La enfermedad o causa es obligatoria.';
            return;
        }

        try {
            const response = await fetch(`/api/citas/${currentDiagnosticoCitaId}/diagnostico`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                credentials: 'include',
                body: JSON.stringify({
                    enfermedad_causa: enfermedad,
                    descripcion_sintomas: descripcion
                })
            });

            const result = await response.json();
            if (!response.ok) {
                throw new Error(result.error || 'Error al guardar el diagnóstico.');
            }

            showNotification('Diagnóstico guardado', result.message || 'El diagnóstico se ha guardado correctamente.', 'success');
            closeDiagnosticoModal();
            fetchCitas();
        } catch (error) {
            console.error('Error guardando diagnóstico:', error);
            elements.diagnosticoMessage.textContent = error.message;
        }
    };

    const escapeHtml = (value) => {
        return String(value ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    };

    const formatReadableDate = (isoDate) => {
        if (!isoDate) return 'N/A';
        const d = new Date(`${isoDate}T00:00:00`);
        if (isNaN(d.getTime())) return isoDate;
        return d.toLocaleDateString('es-ES', {
            day: '2-digit',
            month: 'long',
            year: 'numeric'
        });
    };

    const printReceta = async (citaId) => {
        const cita = allCitas.find(c => c.id_cita === citaId);
        if (!cita) {
            showNotification('Error', 'No se encontró la cita para imprimir.', 'error');
            return;
        }

        try {
            const [perfResp, diagResp, userResp] = await Promise.all([
                fetch(`/api/pacientes/${cita.id_paciente}/perfusiones`, { credentials: 'include' }),
                fetch(`/api/citas/${citaId}/diagnostico`, { credentials: 'include' }).catch(() => null),
                fetch('/api/user-data', { credentials: 'include' }).catch(() => null)
            ]);

            if (!perfResp.ok) {
                const errorData = await perfResp.json().catch(() => ({}));
                throw new Error(errorData.error || 'No se pudieron obtener las perfusiones del paciente.');
            }

            const perfusiones = await perfResp.json();
            const diagnostico = (diagResp && diagResp.ok) ? await diagResp.json().catch(() => ({})) : {};
            const doctorProfile = (userResp && userResp.ok) ? await userResp.json().catch(() => ({})) : {};

            const doctorName = escapeHtml(cita.medico_nombre || doctorProfile.nombre || 'Dr(a).');
            const especialidad = escapeHtml(cita.especialidad || doctorProfile.especialidad || 'Medicina General');
            const numeroColegiado = escapeHtml(doctorProfile.numero_colegiado || '');
            const doctorTelefono = escapeHtml(doctorProfile.telefono || '');
            const doctorEmail = escapeHtml(doctorProfile.email || '');

            const pacienteNombre = escapeHtml(cita.paciente_nombre || 'Paciente');
            const pacienteCedula = escapeHtml(cita.paciente_cedula || 'No registrada');
            const fechaCitaRaw = cita.fecha_cita || '';
            const fechaCitaFormatted = escapeHtml(formatReadableDate(fechaCitaRaw));
            const horaCita = escapeHtml((cita.hora_cita || '').substring(0, 5));
            const motivo = escapeHtml(cita.motivo_consulta || 'Consulta médica');
            const folioReceta = `REC-${String(cita.id_cita).padStart(5, '0')}`;
            const fechaEmision = escapeHtml(new Date().toLocaleDateString('es-ES', {
                day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit'
            }));
            const logoUrl = `${window.location.origin}/static/img/Logo.webp`;

            const diagCausa = escapeHtml(diagnostico?.enfermedad_causa || '');
            const diagSintomas = escapeHtml(diagnostico?.descripcion_sintomas || '');

            const recetaRows = perfusiones.length > 0 ? perfusiones.map((p, idx) => {
                const num = String(idx + 1).padStart(2, '0');
                const farmaco = escapeHtml(p.nombre_farmaco || 'Medicamento');
                const dosis = escapeHtml(p.dosis_especifica || p.dosis_recomendada || 'Según indicación');
                const frecuencia = escapeHtml(p.frecuencia || 'Según pauta médica');
                const indicaciones = escapeHtml(p.indicaciones || 'Seguir indicaciones del médico tratante');
                const fechaAsig = p.fecha_asignacion ? `<div class="med-date">Prescrito: ${escapeHtml(p.fecha_asignacion.split(' ')[0])}</div>` : '';
                return `
                    <tr>
                        <td class="col-num">${num}</td>
                        <td class="col-med">
                            <div class="med-name">${farmaco}</div>
                            ${fechaAsig}
                        </td>
                        <td class="col-dosis"><span class="dosis-pill">${dosis}</span></td>
                        <td class="col-freq">${frecuencia}</td>
                        <td class="col-ind">${indicaciones}</td>
                    </tr>
                `;
            }).join('') : `
                <tr>
                    <td colspan="5" class="empty-rx">
                        No se han registrado medicamentos específicos en esta receta electrónica.
                    </td>
                </tr>
            `;

            const printWindow = window.open('', '_blank');
            if (!printWindow) {
                showNotification('Aviso', 'Habilite las ventanas emergentes para visualizar e imprimir la receta.', 'warning');
                return;
            }

            printWindow.document.write(`
                <!DOCTYPE html>
                <html lang="es">
                <head>
                    <meta charset="UTF-8">
                    <title>Receta Médica ${folioReceta} - ${pacienteNombre}</title>
                    <style>
                        :root {
                            --primary: #1a936f;
                            --primary-dark: #116c50;
                            --primary-soft: #e8f5f0;
                            --secondary: #0b3954;
                            --accent: #ffc857;
                            --text: #1e293b;
                            --muted: #64748b;
                            --border: #cbd5e1;
                            --surface: #f8fafc;
                        }
                        * {
                            box-sizing: border-box;
                            -webkit-print-color-adjust: exact !important;
                            print-color-adjust: exact !important;
                        }
                        body {
                            font-family: 'Segoe UI', 'Helvetica Neue', Arial, sans-serif;
                            margin: 0;
                            padding: 0;
                            color: var(--text);
                            background: #e2e8f0;
                            line-height: 1.45;
                        }
                        /* Barra superior interactiva (solo en pantalla) */
                        .preview-toolbar {
                            position: sticky;
                            top: 0;
                            z-index: 100;
                            display: flex;
                            align-items: center;
                            justify-content: space-between;
                            flex-wrap: wrap;
                            gap: 12px;
                            padding: 12px 24px;
                            background: var(--secondary);
                            color: #ffffff;
                            box-shadow: 0 2px 10px rgba(0, 0, 0, 0.18);
                        }
                        .preview-toolbar-title {
                            display: flex;
                            align-items: center;
                            gap: 10px;
                            font-size: 14px;
                            font-weight: 600;
                        }
                        .preview-toolbar-badge {
                            background: rgba(255, 255, 255, 0.16);
                            padding: 3px 10px;
                            border-radius: 999px;
                            font-size: 12px;
                            font-weight: 700;
                            letter-spacing: 0.4px;
                        }
                        .preview-toolbar-actions {
                            display: flex;
                            gap: 10px;
                        }
                        .toolbar-btn {
                            border: none;
                            border-radius: 6px;
                            padding: 8px 16px;
                            font-size: 13px;
                            font-weight: 700;
                            cursor: pointer;
                            transition: opacity 0.15s ease;
                        }
                        .toolbar-btn:hover { opacity: 0.92; }
                        .toolbar-btn-print {
                            background: var(--primary);
                            color: #ffffff;
                        }
                        .toolbar-btn-close {
                            background: rgba(255, 255, 255, 0.15);
                            color: #ffffff;
                        }

                        /* Hoja de receta clínica */
                        .page {
                            width: 100%;
                            max-width: 850px;
                            margin: 24px auto;
                            background: #ffffff;
                            border-radius: 12px;
                            box-shadow: 0 10px 30px rgba(15, 23, 42, 0.12);
                            overflow: hidden;
                            position: relative;
                        }
                        .page-top-accent {
                            height: 8px;
                            background: linear-gradient(90deg, var(--primary-dark) 0%, var(--primary) 55%, var(--secondary) 100%);
                        }
                        .page-inner {
                            padding: 28px 34px 32px;
                        }

                        /* Encabezado institucional y del médico */
                        .print-header {
                            display: flex;
                            align-items: flex-start;
                            justify-content: space-between;
                            gap: 20px;
                            padding-bottom: 18px;
                            margin-bottom: 20px;
                            border-bottom: 2px solid var(--primary);
                        }
                        .clinic-brand {
                            display: flex;
                            align-items: center;
                            gap: 16px;
                        }
                        .clinic-logo {
                            width: 68px;
                            height: 68px;
                            object-fit: contain;
                            border-radius: 10px;
                            border: 1px solid #e2e8f0;
                            padding: 4px;
                            background: #ffffff;
                        }
                        .clinic-title h1 {
                            margin: 0;
                            font-size: 23px;
                            font-weight: 800;
                            color: var(--secondary);
                            letter-spacing: 0.3px;
                        }
                        .clinic-title .clinic-subtitle {
                            margin: 2px 0 6px;
                            font-size: 12px;
                            font-weight: 600;
                            text-transform: uppercase;
                            letter-spacing: 0.6px;
                            color: var(--primary-dark);
                        }
                        .doctor-header-details {
                            font-size: 12.5px;
                            color: #334155;
                            line-height: 1.4;
                        }
                        .doctor-header-details strong {
                            color: var(--secondary);
                        }

                        .prescription-meta {
                            text-align: right;
                            min-width: 210px;
                        }
                        .rx-official-badge {
                            display: inline-block;
                            background: var(--primary-soft);
                            color: var(--primary-dark);
                            border: 1px solid rgba(26, 147, 111, 0.35);
                            font-size: 11px;
                            font-weight: 800;
                            text-transform: uppercase;
                            letter-spacing: 0.7px;
                            padding: 4px 10px;
                            border-radius: 999px;
                            margin-bottom: 8px;
                        }
                        .folio-box {
                            font-size: 16px;
                            font-weight: 800;
                            color: var(--secondary);
                            margin-bottom: 4px;
                        }
                        .folio-box span {
                            color: var(--primary-dark);
                        }
                        .meta-line {
                            font-size: 12px;
                            color: var(--muted);
                            margin: 2px 0;
                        }

                        /* Bloque de datos del paciente y consulta */
                        .section-label {
                            display: flex;
                            align-items: center;
                            justify-content: space-between;
                            font-size: 11.5px;
                            font-weight: 800;
                            text-transform: uppercase;
                            letter-spacing: 0.7px;
                            color: var(--secondary);
                            margin: 0 0 8px;
                        }
                        .patient-panel {
                            border: 1px solid var(--border);
                            border-radius: 10px;
                            background: var(--surface);
                            padding: 14px 16px;
                            margin-bottom: 18px;
                        }
                        .patient-grid {
                            display: grid;
                            grid-template-columns: 2fr 1.1fr 1.4fr;
                            gap: 12px 16px;
                            padding-bottom: 12px;
                            border-bottom: 1px dashed var(--border);
                        }
                        .field-item {
                            min-width: 0;
                        }
                        .field-label {
                            display: block;
                            font-size: 11px;
                            font-weight: 700;
                            text-transform: uppercase;
                            letter-spacing: 0.4px;
                            color: var(--muted);
                            margin-bottom: 2px;
                        }
                        .field-value {
                            font-size: 14px;
                            font-weight: 700;
                            color: var(--secondary);
                            word-break: break-word;
                        }
                        .clinical-grid {
                            display: grid;
                            grid-template-columns: ${diagCausa ? '1fr 1fr' : '1fr'};
                            gap: 12px 16px;
                            padding-top: 12px;
                        }
                        .clinical-box {
                            background: #ffffff;
                            border: 1px solid #e2e8f0;
                            border-left: 3px solid var(--primary);
                            border-radius: 6px;
                            padding: 8px 12px;
                        }
                        .clinical-box.diag-box {
                            border-left-color: var(--secondary);
                        }
                        .clinical-box p {
                            margin: 2px 0 0;
                            font-size: 13px;
                            color: var(--text);
                        }

                        /* Sección Rx de prescripción */
                        .rx-header {
                            display: flex;
                            align-items: center;
                            justify-content: space-between;
                            background: linear-gradient(135deg, var(--secondary) 0%, #124e73 100%);
                            color: #ffffff;
                            padding: 9px 14px;
                            border-radius: 8px 8px 0 0;
                        }
                        .rx-header-left {
                            display: flex;
                            align-items: center;
                            gap: 10px;
                        }
                        .rx-symbol {
                            display: inline-flex;
                            align-items: center;
                            justify-content: center;
                            width: 28px;
                            height: 28px;
                            border-radius: 6px;
                            background: var(--primary);
                            color: #ffffff;
                            font-family: Georgia, 'Times New Roman', serif;
                            font-size: 18px;
                            font-weight: 700;
                        }
                        .rx-title {
                            font-size: 13px;
                            font-weight: 700;
                            text-transform: uppercase;
                            letter-spacing: 0.6px;
                        }
                        .rx-count {
                            font-size: 11.5px;
                            font-weight: 600;
                            background: rgba(255, 255, 255, 0.16);
                            padding: 2px 10px;
                            border-radius: 999px;
                        }

                        .receta-table {
                            width: 100%;
                            border-collapse: collapse;
                            margin-bottom: 18px;
                            border: 1px solid var(--border);
                            border-top: none;
                        }
                        .receta-table th {
                            background: var(--primary-soft);
                            color: var(--primary-dark);
                            font-size: 11.5px;
                            font-weight: 800;
                            text-transform: uppercase;
                            letter-spacing: 0.4px;
                            padding: 10px 12px;
                            border-bottom: 1px solid var(--border);
                            text-align: left;
                        }
                        .receta-table td {
                            padding: 11px 12px;
                            border-bottom: 1px solid #e2e8f0;
                            font-size: 13px;
                            color: var(--text);
                            vertical-align: middle;
                        }
                        .receta-table tbody tr:nth-child(even) {
                            background: #fafcfd;
                        }
                        .col-num {
                            width: 38px;
                            text-align: center;
                            font-weight: 800;
                            color: var(--primary-dark);
                        }
                        .col-med { width: 26%; }
                        .med-name {
                            font-weight: 700;
                            color: var(--secondary);
                            font-size: 13.5px;
                        }
                        .med-date {
                            font-size: 11px;
                            color: var(--muted);
                            margin-top: 2px;
                        }
                        .col-dosis { width: 18%; }
                        .dosis-pill {
                            display: inline-block;
                            background: var(--primary-soft);
                            color: var(--primary-dark);
                            border: 1px solid rgba(26, 147, 111, 0.28);
                            padding: 3px 9px;
                            border-radius: 999px;
                            font-weight: 700;
                            font-size: 12px;
                        }
                        .col-freq {
                            width: 22%;
                            font-weight: 600;
                            color: #334155;
                        }
                        .col-ind {
                            color: #334155;
                        }
                        .empty-rx {
                            text-align: center;
                            padding: 24px !important;
                            color: var(--muted) !important;
                            font-style: italic;
                        }

                        /* Recomendaciones e indicaciones generales */
                        .recommendations-box {
                            border: 1px solid #d1fae5;
                            background: #f0fdf4;
                            border-radius: 8px;
                            padding: 10px 14px;
                            margin-bottom: 28px;
                            font-size: 12px;
                            color: #065f46;
                        }
                        .recommendations-box strong {
                            display: block;
                            font-size: 11.5px;
                            text-transform: uppercase;
                            letter-spacing: 0.4px;
                            margin-bottom: 3px;
                            color: var(--primary-dark);
                        }

                        /* Firmas y sello */
                        .signature-grid {
                            display: grid;
                            grid-template-columns: 1fr 1fr;
                            gap: 36px;
                            margin-top: 36px;
                            padding-top: 10px;
                            align-items: end;
                        }
                        .signature-block {
                            text-align: center;
                        }
                        .signature-space {
                            height: 56px;
                            border-bottom: 1.5px solid var(--secondary);
                            margin-bottom: 8px;
                            display: flex;
                            align-items: center;
                            justify-content: center;
                        }
                        .stamp-box {
                            height: 56px;
                            border: 1.5px dashed #94a3b8;
                            border-radius: 8px;
                            margin-bottom: 8px;
                            display: flex;
                            align-items: center;
                            justify-content: center;
                            font-size: 11px;
                            color: #94a3b8;
                            text-transform: uppercase;
                            letter-spacing: 0.6px;
                        }
                        .sig-title {
                            font-size: 13px;
                            font-weight: 700;
                            color: var(--secondary);
                        }
                        .sig-sub {
                            font-size: 11.5px;
                            color: var(--muted);
                        }

                        /* Pie de página institucional */
                        .footer-bar {
                            margin-top: 24px;
                            padding-top: 12px;
                            border-top: 1px solid #e2e8f0;
                            display: flex;
                            justify-content: space-between;
                            align-items: center;
                            flex-wrap: wrap;
                            gap: 8px;
                            font-size: 11px;
                            color: var(--muted);
                        }

                        @page {
                            size: letter;
                            margin: 12mm 14mm;
                        }
                        @media print {
                            body {
                                background: #ffffff;
                            }
                            .preview-toolbar {
                                display: none !important;
                            }
                            .page {
                                margin: 0;
                                max-width: 100%;
                                box-shadow: none;
                                border-radius: 0;
                            }
                            .page-inner {
                                padding: 14px 6px;
                            }
                            .print-header, .patient-panel, .receta-table, .recommendations-box, .signature-grid {
                                page-break-inside: avoid;
                            }
                        }
                    </style>
                </head>
                <body>
                    <div class="preview-toolbar">
                        <div class="preview-toolbar-title">
                            <span>Receta Médica Oficial</span>
                            <span class="preview-toolbar-badge">${folioReceta}</span>
                        </div>
                        <div class="preview-toolbar-actions">
                            <button type="button" class="toolbar-btn toolbar-btn-print" onclick="window.print()">
                                Imprimir / Guardar PDF
                            </button>
                            <button type="button" class="toolbar-btn toolbar-btn-close" onclick="window.close()">
                                Cerrar
                            </button>
                        </div>
                    </div>

                    <div class="page">
                        <div class="page-top-accent"></div>
                        <div class="page-inner">
                            <div class="print-header">
                                <div class="clinic-brand">
                                    <img class="clinic-logo" src="${logoUrl}" alt="Logo MedAsistencia">
                                    <div class="clinic-title">
                                        <h1>MedAsistencia</h1>
                                        <div class="clinic-subtitle">Centro de Especialidades y Gestión Clínica</div>
                                        <div class="doctor-header-details">
                                            <strong>Médico Tratante:</strong> ${doctorName} &nbsp;|&nbsp; <strong>Especialidad:</strong> ${especialidad}
                                            ${numeroColegiado ? `<br><strong>N° Colegiado / MPPS:</strong> ${numeroColegiado}` : ''}
                                            ${(doctorTelefono || doctorEmail) ? `<br>${doctorTelefono ? `Tel: ${doctorTelefono}` : ''}${doctorTelefono && doctorEmail ? ' &nbsp;·&nbsp; ' : ''}${doctorEmail ? `Correo: ${doctorEmail}` : ''}` : ''}
                                        </div>
                                    </div>
                                </div>
                                <div class="prescription-meta">
                                    <div class="rx-official-badge">Receta Médica Oficial</div>
                                    <div class="folio-box">Folio: <span>${folioReceta}</span></div>
                                    <div class="meta-line"><strong>Fecha Consulta:</strong> ${fechaCitaFormatted}</div>
                                    <div class="meta-line"><strong>Hora:</strong> ${horaCita}</div>
                                    <div class="meta-line"><strong>Emisión:</strong> ${fechaEmision}</div>
                                </div>
                            </div>

                            <div class="section-label">
                                <span>Identificación del Paciente y Evaluación Clínica</span>
                                <span>Cita #${cita.id_cita}</span>
                            </div>
                            <div class="patient-panel">
                                <div class="patient-grid">
                                    <div class="field-item">
                                        <span class="field-label">Nombre del Paciente</span>
                                        <span class="field-value">${pacienteNombre}</span>
                                    </div>
                                    <div class="field-item">
                                        <span class="field-label">Cédula / Documento</span>
                                        <span class="field-value">${pacienteCedula}</span>
                                    </div>
                                    <div class="field-item">
                                        <span class="field-label">Servicio / Especialidad</span>
                                        <span class="field-value">${especialidad}</span>
                                    </div>
                                </div>
                                <div class="clinical-grid">
                                    <div class="clinical-box">
                                        <span class="field-label">Motivo de Consulta</span>
                                        <p>${motivo}</p>
                                    </div>
                                    ${diagCausa ? `
                                        <div class="clinical-box diag-box">
                                            <span class="field-label">Diagnóstico Clínico</span>
                                            <p><strong>${diagCausa}</strong>${diagSintomas ? ` — ${diagSintomas}` : ''}</p>
                                        </div>
                                    ` : ''}
                                </div>
                            </div>

                            <div class="rx-header">
                                <div class="rx-header-left">
                                    <span class="rx-symbol">&#8478;</span>
                                    <span class="rx-title">Prescripción Farmacológica e Indicaciones</span>
                                </div>
                                <span class="rx-count">${perfusiones.length} ${perfusiones.length === 1 ? 'medicamento prescrito' : 'medicamentos prescritos'}</span>
                            </div>
                            <table class="receta-table">
                                <thead>
                                    <tr>
                                        <th class="col-num">#</th>
                                        <th>Medicamento / Fármaco</th>
                                        <th>Dosis</th>
                                        <th>Frecuencia / Pauta</th>
                                        <th>Indicaciones para el Paciente</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${recetaRows}
                                </tbody>
                            </table>

                            <div class="recommendations-box">
                                <strong>Indicaciones Generales y Precauciones</strong>
                                Cumpla estrictamente con las dosis, horarios y duración del tratamiento indicados por su médico. No se automedique ni modifique la pauta prescrita. En caso de reacción adversa, acuda de inmediato al centro de salud.
                            </div>

                            <div class="signature-grid">
                                <div class="signature-block">
                                    <div class="signature-space"></div>
                                    <div class="sig-title">${doctorName}</div>
                                    <div class="sig-sub">${especialidad}${numeroColegiado ? ` · Col. ${numeroColegiado}` : ''}</div>
                                    <div class="sig-sub">Firma del Médico Tratante</div>
                                </div>
                                <div class="signature-block">
                                    <div class="stamp-box">Espacio para Sello Húmedo</div>
                                    <div class="sig-title">Sello y Validación Clínica</div>
                                    <div class="sig-sub">MedAsistencia — Control de Prescripciones</div>
                                </div>
                            </div>

                            <div class="footer-bar">
                                <span>Documento clínico emitido electrónicamente por MedAsistencia · Folio ${folioReceta}</span>
                                <span>Verifique siempre la identidad del paciente y la prescripción vigente</span>
                            </div>
                        </div>
                    </div>
                </body>
                </html>
            `);
            printWindow.document.close();
            printWindow.focus();
            setTimeout(() => {
                printWindow.print();
            }, 450);
        } catch (error) {
            console.error('Error al imprimir receta:', error);
            showNotification('Error', error.message, 'error');
        }
    };

    const collectMedicamentosData = () => {
        const rows = [...elements.medicamentosContainer.querySelectorAll('.medicamento-row')];
        return rows
            .filter(row => !row.dataset.assignmentId)
            .map((row) => {
                const perfusionSelect = row.querySelector('.formula-perfusion');
                const dosisInput = row.querySelector('.formula-dosis');
                const frecuenciaInput = row.querySelector('.formula-frecuencia');
                const indicacionesInput = row.querySelector('.formula-indicaciones');
                return {
                    id_perfusion: parseInt(perfusionSelect.value, 10) || null,
                    dosis_especifica: dosisInput.value.trim(),
                    frecuencia: frecuenciaInput.value.trim(),
                    indicaciones: indicacionesInput.value.trim()
                };
            });
    };

    const submitFormulaAssignment = async () => {
        if (!currentFormulaCitaId) {
            showNotification('Error', 'No se ha seleccionado una cita.', 'error');
            return;
        }

        const medicamentos = collectMedicamentosData();
        if (!medicamentos.length) {
            elements.formulaMessage.textContent = 'Debe agregar al menos un medicamento.';
            return;
        }

        const invalidRow = medicamentos.find(m => !m.id_perfusion);
        if (invalidRow) {
            elements.formulaMessage.textContent = 'Cada medicamento debe tener una selección válida.';
            return;
        }

        elements.formulaMessage.textContent = '';
        const cita = allCitas.find(c => c.id_cita === currentFormulaCitaId);
        if (!cita) {
            showNotification('Error', 'No se encontró la cita seleccionada.', 'error');
            return;
        }

        try {
            const response = await fetch('/api/pacientes_perfusiones', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                credentials: 'include',
                body: JSON.stringify({
                    id_cita: currentFormulaCitaId,
                    id_paciente: cita.id_paciente,
                    id_medico: cita.id_medico,
                    medicamentos: medicamentos
                })
            });

            const result = await response.json();
            if (!response.ok) {
                throw new Error(result.error || 'Error al guardar la fórmula.');
            }

            showNotification('Asignación guardada', result.message || 'La fórmula se guardó correctamente.', 'success');
            closeFormulaModal();
        } catch (error) {
            console.error('Error guardando fórmula:', error);
            showNotification('Error', error.message, 'error');
        }
    };

    // Event listeners
    elements.citasList?.addEventListener('click', (e) => {
        const target = e.target.closest('button.btn-action');
        if (!target) return;

        const citaId = parseInt(target.dataset.id, 10);
        if (target.classList.contains('btn-formula')) {
            openFormulaModal(citaId);
        } else if (target.classList.contains('btn-print')) {
            printReceta(citaId);
        } else if (target.classList.contains('btn-diagnostico')) {
            openDiagnosticoModal(citaId);
        } else if (target.classList.contains('btn-confirm')) {
            openConfirmModal(citaId);
        } else if (target.classList.contains('btn-complete')) {
            handleAction(citaId, 'complete');
        } else if (target.classList.contains('btn-cancel')) {
            openCancelModal(citaId);
        }
    });

    elements.formulaModal?.addEventListener('click', handleMedicamentoControls);
    elements.addMedicamentoBtn?.addEventListener('click', addMedicamentoRow);
    elements.saveFormulaBtn?.addEventListener('click', submitFormulaAssignment);
    elements.closeFormulaModalBtn?.addEventListener('click', closeFormulaModal);
    elements.cancelFormulaBtn?.addEventListener('click', closeFormulaModal);
    elements.closeDiagnosticoModalBtn?.addEventListener('click', closeDiagnosticoModal);
    elements.cancelDiagnosticoBtn?.addEventListener('click', closeDiagnosticoModal);
    elements.saveDiagnosticoBtn?.addEventListener('click', submitDiagnostico);

    elements.filterDate?.addEventListener('change', filterAndRenderCitas);
    elements.filterStatus?.addEventListener('change', filterAndRenderCitas);

    elements.clearFiltersBtn?.addEventListener('click', () => {
        if (elements.filterDate) elements.filterDate.value = '';
        if (elements.filterStatus) elements.filterStatus.value = 'all';
        filterAndRenderCitas();
    });

    elements.refreshBtn?.addEventListener('click', fetchCitas);
    elements.closeModalBtn?.addEventListener('click', closeConfirmModal);
    elements.cancelConfirmBtn?.addEventListener('click', closeConfirmModal);
    elements.confirmCitaBtn?.addEventListener('click', () => {
        if (citaToConfirmId) {
            handleAction(citaToConfirmId, 'confirm');
            closeConfirmModal();
        }
    });

    elements.paginationControls?.addEventListener('click', (e) => {
        const button = e.target.closest('.pagination-button');
        if (!button || button.disabled) return;
        const page = Number(button.dataset.page);
        if (!Number.isNaN(page)) {
            goToPage(page);
        }
    });

    window.addEventListener('click', (e) => {
        if (e.target === elements.confirmModal) {
            closeConfirmModal();
        }
        if (e.target === elements.formulaModal) {
            closeFormulaModal();
        }
        if (e.target === elements.diagnosticoModal) {
            closeDiagnosticoModal();
        }
    });

    // Inicializar datos
    await Promise.all([fetchPerfusiones(), fetchCitas()]);
});