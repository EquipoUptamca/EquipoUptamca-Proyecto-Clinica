$(document).ready(function() {
    // 1. Cargar datos del usuario
    const loadUserData = () => {
        fetch('/api/user-data')
            .then(response => {
                if (!response.ok) throw new Error('Error al cargar datos de usuario');
                return response.json();
            })
            .then(data => {
                $('#username').text(data.nombre || 'Administrador');
                $('#userrole').text(data.rol || 'Admin');
            })
            .catch(error => {
                console.error('Error:', error);
                showAlert('Error al cargar datos de usuario', 'danger');
            });
    };

    // 2. Inicializar DataTable
    let table; // Variable global para el DataTable

    const initializeDataTable = () => {
        table = $('#medicosTable').DataTable({
            autoWidth: false,
            ajax: {
                url: '/api/medicos',
                dataSrc: ''
            },
            columns: [
                { data: 'id_medico', visible: false },
                {
                    data: 'nombre_completo',
                    width: '18%',
                    render: function(data) {
                        return `<span class="fw-semibold">${data}</span>`;
                    }
                },
                { data: 'especialidad', width: '15%' },
                { 
                    data: 'numero_colegiado',
                    width: '10%',
                    render: data => data ? data : '<span class="text-muted">N/A</span>'
                },
                {
                    data: 'años_experiencia',
                    width: '8%',
                    render: data => data > 0 ? `${data} años` : '<span class="text-muted">N/A</span>',
                    className: 'text-center'
                },
                {
                    data: 'telefono',
                    width: '12%',
                    render: data => data ? `<a href="tel:${data}" class="text-decoration-none">${data}</a>` : '<span class="text-muted">No registrado</span>'
                },
                {
                    data: 'correo',
                    width: '20%',
                    render: data => data ? `<a href="mailto:${data}" class="text-decoration-none" title="${data}"><div class="text-truncate">${data}</div></a>` : '<span class="text-muted">No registrado</span>'
                },
                {
                    data: 'estado',
                    width: '8%',
                    render: function(data) {
                        const badgeClass = data === 'A' ? 'badge bg-success' : 'badge bg-danger';
                        const estadoText = data === 'A' ? 'Activo' : 'Inactivo';
                        return `<span class="badge ${badgeClass}">${estadoText}</span>`;
                    }
                },
                {
                    data: 'id_medico',
                    width: '9%',
                    render: function(data, type, row) {
                        return `
                            <div class="btn-group" role="group">
                                <button class="btn btn-sm btn-outline-success action-btn edit-btn" data-id="${data}" title="Editar">
                                    <i class="fas fa-edit"></i>
                                </button>
                                <button class="btn btn-sm btn-outline-primary action-btn schedule-btn" data-id="${data}" title="Gestionar horario">
                                    <i class="fas fa-calendar-alt"></i>
                                </button>
                                <button class="btn btn-sm btn-outline-danger action-btn delete-btn" data-id="${data}" title="${row.estado === 'A' ? 'Desactivar' : 'Activar'}">
                                    <i class="fas ${row.estado === 'A' ? 'fa-user-slash' : 'fa-user-check'}"></i>
                                </button>
                            </div>
                        `;
                    },
                    orderable: false
                }
            ],
            language: {
                lengthMenu: "Mostrar _MENU_ médicos por página",
                info: "Mostrando _START_ a _END_ de _TOTAL_ médicos",
                infoEmpty: "No hay médicos disponibles",
                infoFiltered: "(filtrado de _MAX_ médicos en total)",
                search: "Buscar:",
                zeroRecords: "No se encontraron médicos",
                paginate: {
                    first: "Primero",
                    last: "Último",
                    next: "Siguiente",
                    previous: "Anterior"
                }
            },
            dom: '<"dt-header"<"dt-length"l><"dt-info"i>>rt<"dt-footer"p>',
            order: [[1, 'asc']],
            responsive: true,
            initComplete: function() {
                $('.dataTables_filter input').addClass('form-control');
                $('.dataTables_length select').addClass('form-select');
            },
            drawCallback: function() {
                updateCounter(this.api());
            },
            buttons: [
                { extend: 'excelHtml5', className: 'd-none' },
                { extend: 'pdfHtml5', className: 'd-none' }
            ]
        });

        // --- EVENT LISTENERS PARA EXPORTAR ---
        $('#exportExcel').on('click', () => table.button('.buttons-excel').trigger());
        $('#exportPDF').on('click', () => table.button('.buttons-pdf').trigger());

        return table;
    };

    // Variable para almacenar el valor de búsqueda
    let searchValue = '';

    // Función para actualizar el contador dinámico desde la API
    const updateCounter = (dt = null) => {
        // Usar el DataTable pasado como parámetro o el global si existe
        const dataTable = dt || (typeof table !== 'undefined' ? table : null);
        if (dataTable && dataTable.rows) {
            const count = dataTable.rows({ search: 'applied' }).count();
            $('#totalMedicos').text(`${count} médicos`);
        }
    };

    // 3. Configurar filtros
    const setupFilters = (table) => {
        $('#filterEspecialidad').change(function() {
            const value = this.value;
            table.column(2).search(value ? '^' + value + '$' : '', true, false).draw();
            updateCounter(table);
        });

        $('#filterEstado').change(function() {
            const value = this.value;
            if (value === 'A') {
                // Filtrar solo registros con estado 'Activo'
                $.fn.dataTable.ext.search.push(function(settings, data, dataIndex) {
                    if (settings.nTable.id !== 'medicosTable') return true;
                    return data[7].includes('Activo');
                });
                table.draw();
                $.fn.dataTable.ext.search.pop();
            } else if (value === 'I') {
                // Filtrar solo registros con estado 'Inactivo'
                $.fn.dataTable.ext.search.push(function(settings, data, dataIndex) {
                    if (settings.nTable.id !== 'medicosTable') return true;
                    return data[7].includes('Inactivo');
                });
                table.draw();
                $.fn.dataTable.ext.search.pop();
            } else {
                // Mostrar todos los estados (quitar filtro)
                table.search('').columns().search('').draw();
            }
            updateCounter(table);
        });



        $('#filterSearch').on('input', function() {
            const searchValue = $(this).val().toLowerCase();
            // Aplicar búsqueda global en la tabla
            table.search(searchValue).draw();
            updateCounter(table);
        });

        $('#btnClearFilters').click(function() {
            $('#filterEspecialidad, #filterEstado').val('');
            $('#filterSearch').val('');
            table.search('').columns().search('').draw();
            updateCounter(table);
        });
    };

    // Cache de usuarios disponibles para promover
    let usuariosParaMedicoMap = {};

    // Cargar usuarios que pueden ser promovidos a médicos
    const loadUsuariosParaMedico = () => {
        const userSelect = $('#id_usuario');
        userSelect.html('<option value="">Cargando usuarios...</option>').prop('disabled', true);

        fetch('/api/usuarios-para-medico')
            .then(response => {
                if (!response.ok) throw new Error('Error al cargar usuarios');
                return response.json();
            })
            .then(users => {
                usuariosParaMedicoMap = {};
                userSelect.html('<option value="">Seleccione un usuario</option>');
                if (users && users.length > 0) {
                    users.forEach(user => {
                        usuariosParaMedicoMap[user.id_usuario] = user;
                        const cedulaDisplay = user.cedula ? ` - C.I: ${user.cedula}` : '';
                        const option = $('<option>')
                            .val(user.id_usuario)
                            .text(`${user.nombre_completo}${cedulaDisplay}`)
                            .attr('data-telefono', user.telefono || '')
                            .attr('data-correo', user.gmail || '');

                        userSelect.append(option);
                    });
                } else {
                    userSelect.append('<option value="" disabled>No hay nuevos usuarios con rol de médico pendientes</option>');
                }
                userSelect.prop('disabled', false);

                // Si ya había una selección activa, refrescar los campos
                const currentVal = userSelect.val();
                if (currentVal && usuariosParaMedicoMap[currentVal]) {
                    const u = usuariosParaMedicoMap[currentVal];
                    $('#telefono').val(u.telefono || '');
                    $('#correo').val(u.gmail || '');
                }
            })
            .catch(error => {
                console.error('Error:', error);
                userSelect.html('<option value="">Error al cargar usuarios</option>');
            });
    };

// Función auxiliar para obtener el token CSRF
const getCsrfToken = () => {
    const metaTag = document.querySelector('meta[name="csrf-token"]');
    return metaTag ? metaTag.getAttribute('content') : '';
};

// 4. Manejo del modal y formulario (VERSIÓN CORREGIDA)
const setupMedicoModal = (table) => {
    const medicoModal = new bootstrap.Modal('#medicoModal');
    const medicoForm = $('#medicoForm');
    
    // Autocompletar teléfono y correo al seleccionar usuario
    $('#id_usuario').on('change', function() {
        const userId = $(this).val();
        $(this).removeClass('is-invalid');
        const user = usuariosParaMedicoMap[userId];
        if (user) {
            $('#telefono').val(user.telefono || '');
            $('#correo').val(user.gmail || '');
        } else {
            const selectedOption = $(this).find('option:selected');
            $('#telefono').val(selectedOption.attr('data-telefono') || '');
            $('#correo').val(selectedOption.attr('data-correo') || '');
        }
        $('#correo, #telefono').removeClass('is-invalid');
    });
    
    // Validación del formulario (CORREGIDO)
    medicoForm.on('submit', function(e) {
        e.preventDefault();
        e.stopPropagation();
        
        // Reiniciar validación
        $(this).removeClass('was-validated');
        $('.is-invalid').removeClass('is-invalid');
        
        // Validar campos obligatorios según el modo (crear/editar)
        let isValid = true;
        
        if ($('#id_medico').val()) {
            // Modo edición - validar nombre completo
            if (!$('#nombre_completo').val().trim()) {
                $('#nombre_completo').addClass('is-invalid');
                isValid = false;
            }
        } else {
            // Modo creación - validar selección de usuario
            if (!$('#id_usuario').val()) {
                $('#id_usuario').addClass('is-invalid');
                isValid = false;
            }
        }
        
        // Validar campos comunes
        if (!$('#id_especialidad').val()) {
            $('#id_especialidad').addClass('is-invalid');
            isValid = false;
        }
        
        if (!$('#numero_colegiado').val().trim()) {
            $('#numero_colegiado').addClass('is-invalid');
            isValid = false;
        }
        
        // Validar email solo si está presente
        const email = $('#correo').val().trim();
        if (email && !isValidEmail(email)) {
            $('#correo').addClass('is-invalid');
            isValid = false;
        } else {
            $('#correo').removeClass('is-invalid');
        }
        
        if (!isValid) {
            return;
        }
        
        // Preparar datos para enviar
        const id = $('#id_medico').val();
        let formData = {
            id_especialidad: $('#id_especialidad').val(),
            numero_colegiado: $('#numero_colegiado').val().trim(),
            años_experiencia: $('#años_experiencia').val() || 0,
            telefono: $('#telefono').val().trim(),
            correo: email,
            estado: $('#estado').val()
        };

        if (id) {
            // Modo edición
            formData.nombre_completo = $('#nombre_completo').val().trim();
        } else {
            // Modo creación
            formData.id_usuario = $('#id_usuario').val();
        }

        const method = id ? 'PUT' : 'POST';
        const url = id ? `/api/medicos/${id}` : '/api/medicos';
        
        // Mostrar estado de carga
        $('#saveSpinner').removeClass('d-none');
        $('#saveText').text('Guardando...');
        $('button[type="submit"]').prop('disabled', true);
        
        const csrfToken = getCsrfToken();
        const headers = {
            'Content-Type': 'application/json',
        };
        if (csrfToken) {
            headers['X-CSRFToken'] = csrfToken;
        }

        // Enviar datos
        fetch(url, {
            method: method,
            headers: headers,
            body: JSON.stringify(formData)
        })
        .then(response => {
            if (!response.ok) {
                return response.json().then(err => { 
                    throw new Error(err.error || 'Error del servidor'); 
                });
            }
            return response.json();
        })
        .then(data => {
            table.ajax.reload(null, false);
            medicoModal.hide();
            loadUsuariosParaMedico();
            showAlert(data.message || `Médico ${id ? 'actualizado' : 'creado'} exitosamente`, 'success');
        })
        .catch(error => {
            console.error('Error:', error);
            showAlert(error.message || 'Error al guardar el médico', 'danger');
        })
        .finally(() => {
            $('#saveSpinner').addClass('d-none');
            $('#saveText').text('Guardar');
            $('button[type="submit"]').prop('disabled', false);
        });
    });

    // Nuevo médico (CORREGIDO)
    $('#nuevoMedicoBtn').click(function() {
        medicoForm[0].reset();
        medicoForm.removeClass('was-validated');
        $('.is-invalid').removeClass('is-invalid');
        
        $('#modalTitle').text('Nuevo Perfil de Médico');
        $('#id_medico').val('');
        $('#estado').val('A');
        
        // Mostrar selector de usuario y ocultar campo de nombre
        $('#usuarioSelectGroup').show();
        $('#nombreCompletoGroup').hide();
        loadUsuariosParaMedico();

        medicoModal.show();
    });

    // Editar médico (CORREGIDO)
    $('#medicosTable').on('click', '.edit-btn', function() {
        const id = $(this).data('id');
        fetch(`/api/medicos/${id}`)
            .then(response => {
                if (!response.ok) throw new Error('Médico no encontrado');
                return response.json();
            })
            .then(medico => {
                medicoForm[0].reset();
                medicoForm.removeClass('was-validated');
                $('.is-invalid').removeClass('is-invalid');
                
                $('#modalTitle').text(`Editar Médico: ${medico.nombre_completo}`);
                
                // Ocultar selector de usuario y mostrar campo de nombre
                $('#usuarioSelectGroup').hide();
                $('#nombreCompletoGroup').show();

                // Llenar el formulario
                $('#id_medico').val(medico.id_medico);
                $('#nombre_completo').val(medico.nombre_completo);
                $('#id_especialidad').val(medico.id_especialidad);
                $('#numero_colegiado').val(medico.numero_colegiado);
                $('#años_experiencia').val(medico.años_experiencia);
                $('#telefono').val(medico.telefono);
                $('#correo').val(medico.correo);
                $('#estado').val(medico.estado);

                medicoModal.show();
            })
            .catch(error => {
                console.error('Error:', error);
                showAlert(error.message || 'Error al cargar datos del médico', 'danger');
            });
    });

    // Limpiar validación cuando se cambian los campos
    $('#medicoForm input, #medicoForm select').on('input change', function() {
        $(this).removeClass('is-invalid');
    });

    // Cerrar modal con el botón de cancelar o la 'X'
    $('#medicoModal .btn-secondary, #medicoModal .btn-close').click(function() {
        medicoModal.hide();
    });

    medicoModal._element.addEventListener('hidden.bs.modal', function () {
        medicoForm.removeClass('was-validated');
        $('.is-invalid').removeClass('is-invalid');
    });
};

// ... (el resto del código se mantiene igual)

    // 5. Manejo de acciones
    const setupActions = (table) => {
        // Eliminar/Activar médico
        $('#medicosTable').on('click', '.delete-btn', function(e) {
            e.stopPropagation();
            const id = $(this).data('id');
            const row = table.row($(this).closest('tr'));
            const medico = row.data();
            const action = medico.estado === 'A' ? 'desactivar' : 'activar';
            const actionText = medico.estado === 'A' ? 'desactivado' : 'activado';
            
            window.showCustomConfirm({
                title: `Confirmar ${action.charAt(0).toUpperCase() + action.slice(1)}`,
                icon: action === 'desactivar' ? 'fa-user-slash' : 'fa-user-check',
                iconType: action === 'desactivar' ? 'danger' : 'success',
                message: `¿Está seguro que desea <strong>${action}</strong> al médico <strong>${medico.nombre_completo}</strong>?`,
                buttonText: `Sí, ${action}`,
                buttonClass: action === 'desactivar' ? 'btn-danger' : 'btn-success',
                onConfirm: () => {
                    const csrfToken = getCsrfToken();
                    const headers = {};
                    if (csrfToken) headers['X-CSRFToken'] = csrfToken;

                    fetch(`/api/medicos/${id}`, {
                        method: 'DELETE',
                        headers: headers
                    })
                    .then(response => {
                        if (!response.ok) return response.json().then(err => { throw err; });
                        return response.json();
                    })
                    .then(data => {
                        table.ajax.reload(null, false);
                        showAlert(data.message || `Médico ${actionText} correctamente`, 'success');
                    })
                    .catch(error => {
                        console.error('Error:', error);
                        showAlert(error.message || 'Error al cambiar estado del médico', 'danger');
                    });
                }
            });
        });

        // Redirigir a horarios
        $('#medicosTable').on('click', '.schedule-btn', function(e) {
            e.preventDefault();
            const id = $(this).data('id');
            if (id) {
                window.location.href = `/horarios?id=${id}`;
            }
        });

        // Seleccionar fila
        $('#medicosTable').on('click', 'tbody tr', function(e) {
            if (!$(e.target).is('button, a, input, select, textarea')) {
                const id = table.row(this).data().id_medico;
                $('.edit-btn[data-id="'+id+'"]').click();
            }
        });
    };

    // 6. Mostrar notificaciones
    const showAlert = (message, type) => {
        const alertId = 'alert-' + Date.now();
        const alert = $(`
            <div id="${alertId}" class="alert alert-${type} fade show position-fixed top-0 end-0 m-3" role="alert" style="z-index: 9999; min-width: 300px;">
                <div class="d-flex align-items-center justify-content-between">
                    <div class="d-flex align-items-center flex-grow-1">
                        <i class="fas ${type === 'success' ? 'fa-check-circle' : 'fa-exclamation-circle'} me-3"></i>
                        <div class="alert-message">${message}</div>
                    </div>
                    <button type="button" class="btn-close custom-alert-close" data-bs-dismiss="alert" aria-label="Close" onclick="$('#${alertId}').fadeOut(300, function() { $(this).remove(); })"></button>
                </div>
            </div>
        `);

        $('body').append(alert);

        setTimeout(() => {
            const alertElement = document.getElementById(alertId);
            if (alertElement) {
                $(alertElement).fadeOut(300, function() { $(this).remove(); });
            }
        }, 5000);
    };

    // 7. Cargar especialidades dinámicamente
    const loadEspecialidades = () => {
        fetch('/api/medicos/especialidades')
            .then(response => {
                if (!response.ok) throw new Error('Error al cargar especialidades');
                return response.json();
            })
            .then(groupedEspecialidades => {
                const filterSelect = $('#filterEspecialidad');
                const modalSelect = $('#id_especialidad');
                
                // Limpiar opciones existentes (excepto la primera)
                filterSelect.find('option:not(:first)').remove();
                modalSelect.find('option:not(:first)').remove();

                // Iterar sobre el objeto de especialidades agrupadas
                for (const category in groupedEspecialidades) {
                    if (groupedEspecialidades.hasOwnProperty(category)) {
                        const optgroup = $('<optgroup>').attr('label', category);
                        
                        groupedEspecialidades[category].forEach(especialidad => {
                            // Añadir al filtro de la tabla (solo el nombre)
                            if (filterSelect.find(`option[value="${especialidad.nombre}"]`).length === 0) {
                                filterSelect.append($('<option>').val(especialidad.nombre).text(especialidad.nombre));
                            }
                            
                            // Añadir al select del modal (con id y nombre)
                            optgroup.append($('<option>').val(especialidad.id).text(especialidad.nombre));
                        });
                        modalSelect.append(optgroup);
                    }
                }
            })
            .catch(error => {
                console.error('Error al cargar especialidades:', error);
            });
    };

    // 8. Validación de formulario
    const setupFormValidation = () => {
        $('#telefono').on('input', function() {
            const value = $(this).val().replace(/\D/g, '');
            $(this).val(value);
        });

        $('#años_experiencia').on('input', function() {
            const value = $(this).val().replace(/\D/g, '');
            $(this).val(value);
        });

        $('#correo').on('input blur', function() {
            const email = $(this).val().trim();
            if (email && !isValidEmail(email)) {
                $(this).addClass('is-invalid');
            } else {
                $(this).removeClass('is-invalid');
            }
        });
    };

    // 9. Función auxiliar para validar email
    const isValidEmail = (email) => {
        const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
        return emailRegex.test(email);
    };

    // 10. Inicializar tooltips
    const initializeTooltips = () => {
        const tooltipTriggerList = [].slice.call(document.querySelectorAll('[data-bs-toggle="tooltip"]'));
        tooltipTriggerList.map(function (tooltipTriggerEl) {
            return new bootstrap.Tooltip(tooltipTriggerEl);
        });
    };

    // Inicialización completa
    const initializeApp = () => {
        loadUserData();
        const table = initializeDataTable();
        setupFilters(table);
        setupMedicoModal(table);
        setupActions(table);
        loadEspecialidades();
        setupFormValidation();
        initializeTooltips();

        // Recargar tabla periódicamente
        setInterval(() => {
            table.ajax.reload(null, false);
        }, 300000);
    };

    // Iniciar la aplicación
    initializeApp();
});