// [MODULO 10] REEMPLAZOS (p2): buscador, jerarquia anyos/meses/dias, tarjetas, formulario wizard, graficas semanales
function inicializarBuscador() {
  const btnToggle = document.getElementById('search-panel-title');
  const form = document.getElementById('form-search-relevos');
  const radios = document.querySelectorAll('input[name="searchMode"]');
  const btnClear = document.getElementById('btn-limpiar-busqueda');
  const btnClose = document.getElementById('btn-cerrar-resultados');
  const btnAddSearch = document.getElementById('btn-add-relevo-search');

  btnToggle?.addEventListener('click', () => {
    const expandido = btnToggle.getAttribute('aria-expanded') === 'true';
    btnToggle.setAttribute('aria-expanded', String(!expandido));
    form.hidden = expandido;
    if (!expandido) {
      form.querySelector('input, select, textarea')?.focus();
      poblarSelectProgramaFiltro();
    }
  });

  radios.forEach((radio) => {
    radio.addEventListener('change', () => {
      const modo = radio.value;
      document.querySelectorAll('[data-search-group]').forEach((grupo) => {
        const grupoTipo = grupo.getAttribute('data-search-group');
        // Los filtros adicionales (programa, estado, rango) siempre permanecen visibles
        const esAdicional = ['programa', 'estado', 'rango'].includes(grupoTipo);
        const visible = esAdicional || grupoTipo === modo;
        grupo.hidden = !visible;
        grupo.classList.toggle('is-visible', visible);
      });
    });
  });

  form?.addEventListener('submit', (e) => {
    e.preventDefault();
    ejecutarBusquedaMultifiltro();
  });

  btnClear?.addEventListener('click', limpiarFiltrosBusqueda);
  btnClose?.addEventListener('click', () => {
    const box = document.getElementById('search-results-container');
    if (box) box.hidden = true;
  });

  btnAddSearch?.addEventListener('click', () => {
    try {
      const { minISO } = p2CalcularRangoFechas();
      p2AbrirModalRelevo(p2FormatearISO(new Date()), false, minISO);
    } catch (error) {
      console.error('Error in search results add button click:', error);
    }
  });
}

function ejecutarBusquedaMultifiltro() {
  const modo = document.querySelector('input[name="searchMode"]:checked')?.value || 'fecha';
  let hallazgos = [];

  if (modo === 'fecha') hallazgos = filtrarPorFecha();
  if (modo === 'nombre') hallazgos = filtrarPorNombre();
  if (modo === 'hora') hallazgos = filtrarPorHora();

  // Aplicar filtros adicionales (programa, estado, rango de fechas)
  hallazgos = aplicarFiltrosAdicionales(hallazgos);

  mostrarResultadosBusqueda(hallazgos);
}

function aplicarFiltrosAdicionales(lista) {
  const programa = (document.getElementById('search-programa')?.value || '').trim();
  const estado = (document.getElementById('search-estado')?.value || '').trim();
  const desde = (document.getElementById('search-desde')?.value || '').trim();
  const hasta = (document.getElementById('search-hasta')?.value || '').trim();

  if (!programa && !estado && !desde && !hasta) return lista;

  return lista.filter((rel) => {
    if (programa && (rel.programa || '').toLowerCase() !== programa.toLowerCase()) return false;
    if (estado && rel.estado !== estado) return false;
    if (desde || hasta) {
      const rFecha = rel.fecha;
      if (desde && rFecha < desde) return false;
      if (hasta && rFecha > hasta) return false;
    }
    return true;
  });
}

// Barra de busqueda por fecha
function filtrarPorFecha() {
  const diaStr = (document.getElementById('search-dia')?.value || '').trim();
  const mesStr = (document.getElementById('search-mes')?.value || '').trim();
  const anioStr = (document.getElementById('search-anio')?.value || '').trim();

  if (!diaStr && !mesStr && !anioStr) {
    return [...appState.db.relevos];
  }

  const diaNum = diaStr ? Number(diaStr) : null;
  const mesNum = mesStr ? Number(mesStr) : null;
  const anioNum = anioStr ? Number(anioStr) : null;

  return appState.db.relevos.filter((rel) => {
    const [rAnio, rMes, rDia] = rel.fecha.split('-').map(Number);
    if (anioNum !== null && rAnio !== anioNum) return false;
    if (mesNum !== null && rMes !== mesNum) return false;
    if (diaNum !== null && rDia !== diaNum) return false;
    return true;
  });
}

// Barra de busqueda por nombre
function filtrarPorNombre() {
  const texto = (document.getElementById('search-nombre')?.value || '').trim().toLowerCase();
  if (!texto) return [...appState.db.relevos];

  return appState.db.relevos.filter((rel) => {
    const titular = (rel.titular || '').toLowerCase();
    const relevo = (rel.relevo || '').toLowerCase();
    return titular.includes(texto) || relevo.includes(texto);
  });
}

// Barra de busqueda por hora
function filtrarPorHora() {
  const horaStr = (document.getElementById('search-hora')?.value || '').trim();
  if (!horaStr) return [...appState.db.relevos];

  const minBuscado = horaAMinutos(horaStr);
  return appState.db.relevos.filter((rel) => {
    const ini = horaAMinutos(rel.horaInicio);
    const fin = horaAMinutos(rel.horaFin);
    if (ini < 0 || fin < 0) return false;
    return minBuscado >= ini && minBuscado <= fin;
  });
}

function mostrarResultadosBusqueda(hallazgos) {
  const box = document.getElementById('search-results-container');
  const count = document.getElementById('search-results-count');
  const list = document.getElementById('search-results-list');
  const tpl = document.getElementById('template-relevo-card');
  const btnAddSearch = document.getElementById('btn-add-relevo-search');
  if (!box || !list) return;

  box.hidden = false;
  if (count) count.textContent = String(hallazgos.length);
  list.innerHTML = '';

  // Mostrar botón de agregar reemplazo en los resultados de búsqueda
  if (btnAddSearch) {
    const modo = document.querySelector('input[name="searchMode"]:checked')?.value || 'fecha';
    let fechaReferencia = null;
    if (modo === 'fecha') {
      const diaStr = (document.getElementById('search-dia')?.value || '').trim();
      const mesStr = (document.getElementById('search-mes')?.value || '').trim();
      const anioStr = (document.getElementById('search-anio')?.value || '').trim();
      const hoy = new Date();
      const dia = diaStr ? Number(diaStr) : hoy.getDate();
      const mes = mesStr ? Number(mesStr) : hoy.getMonth() + 1;
      const anio = anioStr ? Number(anioStr) : hoy.getFullYear();
      fechaReferencia = `${anio}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
    }
    const puedeAgregar = fechaReferencia ? p2EstaFechaEnRango(fechaReferencia) : true;
    btnAddSearch.hidden = !puedeAgregar;
  }

  if (hallazgos.length === 0) {
    const empty = document.createElement('p');
    empty.className = 'empty-state';
    empty.textContent = 'No se encontraron reemplazos que coincidan con el filtro.';
    list.appendChild(empty);
    return;
  }

  hallazgos.forEach((rel) => {
    list.appendChild(crearTarjetaRelevo(rel, tpl));
  });
}

function limpiarFiltrosBusqueda() {
  document.getElementById('form-search-relevos')?.reset();
  document.querySelectorAll('[data-search-group]').forEach((grupo) => {
    const esFecha = grupo.getAttribute('data-search-group') === 'fecha';
    grupo.hidden = !esFecha;
    grupo.classList.toggle('is-visible', esFecha);
  });

  const box = document.getElementById('search-results-container');
  const list = document.getElementById('search-results-list');
  if (box) box.hidden = true;
  if (list) list.innerHTML = '';
}

// VERIFICA SI UN RELEVO SE PUEDE EDITAR (DENTRO DEL RANGO PERMITIDO)
function puedeEditarRelevo(fechaRelevoISO) {
  return p2EstaFechaEnRango(fechaRelevoISO);
}

function editarRelevo(relevoId) {
  const actual = appState.db.relevos.find((r) => r.id === relevoId);
  if (!actual) return;

  if (!puedeEditarRelevo(actual.fecha)) {
    abrirAlertaGenerica('No se puede editar este reemplazo porque tiene más de 1 mes de antigüedad.');
    return;
  }

  const modal = document.getElementById('modal-editar-relevo');
  const form = document.getElementById('form-editar-relevo');
  const dateEl = document.getElementById('relevo-edit-date');
  const idInput = document.getElementById('relevo-edit-id');
  const canalSelect = document.getElementById('relevo-edit-canal');
  const horaInicioSelect = document.getElementById('relevo-edit-hora-inicio');
  const fechaInput = document.getElementById('relevo-edit-fecha');
  const horaFinInput = document.getElementById('relevo-edit-hora-fin');
  const programaInput = document.getElementById('relevo-edit-programa');
  const titularSelect = document.getElementById('relevo-edit-titular');
  const cubridorInput = document.getElementById('relevo-edit-cubridor');
  const motivoSelect = document.getElementById('relevo-edit-motivo');
  const estadoSelect = document.getElementById('relevo-edit-estado');
  const observacionesTextarea = document.getElementById('relevo-edit-observaciones');
  const feedback = document.getElementById('relevo-edit-feedback');
  const feedbackMsg = document.getElementById('relevo-edit-message');

  if (!modal || !form) return;

  idInput.value = actual.id;
  if (dateEl) dateEl.textContent = actual.fecha;
  fechaInput.value = actual.fecha;
  programaInput.value = actual.programa || '';
  cubridorInput.value = actual.relevo || '';
  motivoSelect.value = actual.motivo || '';
  estadoSelect.value = actual.estado || '';
  observacionesTextarea.value = actual.observaciones || '';
  horaFinInput.value = actual.horaFin || '';

  canalSelect.replaceChildren(new Option('Selecciona un canal', ''));
  (appState.db.channels || []).forEach((c) => {
    canalSelect.add(new Option(c.name, c.id, false, c.id === actual.canalId));
  });
  canalSelect.value = actual.canalId || '';

  titularSelect.replaceChildren(new Option('Selecciona el principal', ''));
  (appState.db.presentadores || []).forEach((p) => {
    titularSelect.add(new Option(p.nombre, p.nombre, false, p.nombre === actual.titular));
  });

  horaInicioSelect.replaceChildren(new Option(actual.horaInicio, actual.horaInicio, true, true));

  if (feedback) { feedback.hidden = true; feedbackMsg.textContent = ''; }

  const onSubmit = (e) => {
    e.preventDefault();
    form.removeEventListener('submit', onSubmit);

    const editado = {
      ...actual,
      programa: (programaInput.value || '').trim(),
      horaInicio: (horaInicioSelect.value || '').trim(),
      horaFin: (horaFinInput.value || '').trim(),
      titular: (titularSelect.value || '').trim(),
      relevo: (cubridorInput.value || '').trim(),
      motivo: (motivoSelect.value || '').trim(),
      estado: p2ObtenerEstadoValido((estadoSelect.value || '').trim()) || 'Pendiente',
      observaciones: (observacionesTextarea.value || '').trim()
    };

    const chk = validarDatosRelevo(editado, actual.id);
    if (!chk.valido) {
      if (feedback) {
        feedbackMsg.textContent = chk.errores.join('\n');
        feedback.hidden = false;
      }
      form.addEventListener('submit', onSubmit);
      return;
    }

    const cruces = p2ObtenerCrucesRelevo(appState.db, editado, actual.id);
    const crucePersona = cruces.find((item) => item.mismaPersona);
    if (crucePersona) {
      abrirAlertaGenerica(`No se puede guardar: ${crucePersona.relevo.titular} o ${crucePersona.relevo.relevo} ya tiene otro reemplazo en ese horario el ${editado.fecha}.`);
      form.addEventListener('submit', onSubmit);
      return;
    }
    if (cruces.length > 0) {
      const resumenCruces = cruces.map(({ relevo: item, mismoPrograma }) =>
        `${item.horaInicio}-${item.horaFin} · ${item.programa}${mismoPrograma ? ' (mismo programa)' : ''}`
      ).join('\n');
      abrirConfirmacionGenerica(`El reemplazo se cruza con otro horario:\n${resumenCruces}\n¿Guardar de todas formas?`, (confirmado) => {
        if (!confirmado) {
          form.addEventListener('submit', onSubmit);
          return;
        }
        Object.assign(actual, editado);
        guardarDB();
        refrescarTodo();
        cerrarModal('modal-editar-relevo');
      });
      return;
    }

    Object.assign(actual, editado);
    guardarDB();
    refrescarTodo();
    cerrarModal('modal-editar-relevo');
  };

  // Evitar acumulacion de handlers submit de ediciones anteriores:
  // se retira cualquier handler previo antes de adjuntar el nuevo,
  // de modo que al guardar solo se aplique sobre el registro vigente.
  if (form._p2EditSubmit) {
    form.removeEventListener('submit', form._p2EditSubmit);
  }
  form._p2EditSubmit = onSubmit;
  form.addEventListener('submit', onSubmit);
  abrirModal('modal-editar-relevo');
}

function contarRelevosEnSemana(nombrePersona, fechaISO, excluirId = null) {
  if (!nombrePersona || !fechaISO) return 0;
  const semanaId = obtenerClaveSemanaISO(fechaISO);
  const objetivo = nombrePersona.trim().toLowerCase();

  return appState.db.relevos.filter((r) => {
    if (excluirId && r.id === excluirId) return false;
    if (obtenerClaveSemanaISO(r.fecha) !== semanaId) return false;
    return (r.relevo || '').trim().toLowerCase() === objetivo;
  }).length;
}

function validarDatosRelevo(relevo, excluirId = null) {
  const errores = [];

  if (!relevo.fecha) errores.push('La fecha es obligatoria.');
  if (!relevo.programa || !relevo.programa.trim()) errores.push('El programa es obligatorio.');
  if (!relevo.titular || !relevo.titular.trim()) errores.push('El locutor principal es obligatorio.');
  if (!p2ObtenerEstadoValido(relevo.estado)) errores.push('Selecciona Cubierto, Pendiente o Sin cubrir.');

  if (
    relevo.relevo &&
    relevo.titular &&
    relevo.relevo.trim().toLowerCase() === relevo.titular.trim().toLowerCase()
  ) {
    errores.push('Quien cubre no puede ser la misma persona que el locutor principal.');
  }

  if (relevo.horaInicio && relevo.horaFin) {
    if (horaAMinutos(relevo.horaFin) <= horaAMinutos(relevo.horaInicio)) {
      errores.push('La hora de fin debe ser posterior a la hora de inicio.');
    }
  }

  if (relevo.relevo && relevo.relevo.trim() && relevo.fecha) {
    const totalSemana = contarRelevosEnSemana(relevo.relevo, relevo.fecha, excluirId);
    if (totalSemana >= 3) {
      errores.push(
        `${relevo.relevo} ya supera o alcanza el límite de 3 reemplazos en la semana de ${relevo.fecha}.`
      );
    }
  }

  return {
    valido: errores.length === 0,
    errores
  };
}

function sugerirRelevo(relevo) {
  const titularLower = (relevo.titular || '').trim().toLowerCase();
  const relevoActualLower = (relevo.relevo || '').trim().toLowerCase();

  const disponibles = appState.db.presentadores
    .filter((p) => p.disponible)
    .map((p) => p.nombre)
    .filter((nombre) => {
      const nLower = nombre.toLowerCase();
      if (nLower === titularLower || nLower === relevoActualLower) return false;
      return contarRelevosEnSemana(nombre, relevo.fecha, relevo.id) < 3;
    });

  return disponibles[0] || null;
}

// Inicializar botón volver en sección detalle de día
function inicializarDiaDetalle() {
  document.getElementById('btn-volver-dia-detalle')?.addEventListener('click', () => {
    cambiarNivel('year-detail');
  });
}

// Inicializar botón volver en sección detalle de año
function inicializarAnioDetalle() {
  document.getElementById('btn-volver-anio-detalle')?.addEventListener('click', () => {
    cambiarNivel('years');
  });

  // Botón para agregar reemplazo en el detalle del año
  const btnAddAnioDetalle = document.getElementById('btn-add-relevo-anio-detalle');
  if (btnAddAnioDetalle) {
    btnAddAnioDetalle.addEventListener('click', () => {
      try {
        const { minISO } = p2CalcularRangoFechas();
        // Usar el 1 de enero del año seleccionado como fecha por defecto
        const anio = appState.nav.anio || new Date().getFullYear();
        const fechaDefault = `${anio}-01-01`;
        p2AbrirModalRelevo(fechaDefault, false, minISO);
      } catch (error) {
        console.error('Error in year detail add button click:', error);
      }
    });
  }
}

function integrarFormularioEnSeccionRelevos() {
  const seccionRelevos = document.getElementById('seccion-relevos');
  const bloqueAgregarRelevo = document.getElementById('bloque-agregar-relevo');
  const btnToggle = document.getElementById('btn-toggle-relevo-form');
  if (!seccionRelevos || !bloqueAgregarRelevo) {
    throw new Error('No se encontró la sección de relevos o el bloque para agregar relevos.');
  }
  const searchPanel = seccionRelevos.querySelector('.search-panel');
  // Mover botón + Nuevo relevo al inicio de la sección (antes de la búsqueda)
  if (btnToggle && searchPanel) {
    seccionRelevos.insertBefore(btnToggle, searchPanel);
  }
  // Mover el encabezado (título + descripción) justo encima del botón
  const headerAgregarRelevo = bloqueAgregarRelevo.querySelector('.relevo-creation__header');
  if (headerAgregarRelevo && btnToggle) {
    seccionRelevos.insertBefore(headerAgregarRelevo, btnToggle);
  }
  // El bloque de agregar relevo (con el modal) se queda al final o se puede mover
  // El bloque weekly-reliefs ya está en el HTML en su lugar correcto
  bloqueAgregarRelevo.hidden = false;
}

// Inicializacion principal
document.addEventListener('DOMContentLoaded', () => {
  try {
    try { integrarFormularioEnSeccionRelevos(); } catch (e) { console.warn('integrarFormularioEnSeccionRelevos failed:', e); }

    // FIX: Cerrar modal-agregar-relevo si quedó abierto de sesión anterior
    const dialogRelevo = document.getElementById('modal-agregar-relevo');
    if (dialogRelevo?.open) {
      dialogRelevo.close();
      document.getElementById('btn-toggle-relevo-form')?.setAttribute('aria-expanded', 'false');
    }

    try { cargarDB(); } catch (e) { console.warn('cargarDB failed:', e); }
    try { inicializarModalesConfirmacion(); } catch (e) { console.warn('inicializarModalesConfirmacion failed:', e); }
    try { inicializarBorradoTotal(); } catch (e) { console.warn('inicializarBorradoTotal failed:', e); }
    try { inicializarNavbar(); } catch (e) { console.warn('inicializarNavbar failed:', e); }
    try { inicializarSidebar(); } catch (e) { console.warn('inicializarSidebar failed:', e); }
    try { inicializarControlAnios(); } catch (e) { console.warn('inicializarControlAnios failed:', e); }
    try { inicializarBuscador(); } catch (e) { console.warn('inicializarBuscador failed:', e); }
    try { inicializarSincronizacionAlmacenamiento(); } catch (e) { console.warn('inicializarSincronizacionAlmacenamiento failed:', e); }
    try { inicializarDiaDetalle(); } catch (e) { console.warn('inicializarDiaDetalle failed:', e); }
    try { inicializarAnioDetalle(); } catch (e) { console.warn('inicializarAnioDetalle failed:', e); }
    try { renderizarVistaAnios(); } catch (e) { console.warn('renderizarVistaAnios failed:', e); }
    try { renderizarBreadcrumbs(); } catch (e) { console.warn('renderizarBreadcrumbs failed:', e); }
    try { p4ActualizarMonitores(); } catch (e) { console.warn('p4ActualizarMonitores failed:', e); }
    try { refrescarTodo(); } catch (e) { console.warn('refrescarTodo startup failed:', e); }
    try { seleccionarSeccion('seccion-inicio'); } catch (e) { console.warn('seleccionarSeccion startup failed:', e); }
    try { cambiarNivel('years'); } catch (e) { console.warn('cambiarNivel startup failed:', e); }
    // Estado base del historial: permite que "Atras" vuelva a la app
    // en lugar de salir de la pagina en el primer nivel.
    try {
      history.replaceState({ ondaViva: true, nav: obtenerEstadoNavegacion() }, '');
    } catch (e) { console.warn('history.replaceState startup failed:', e); }
  } catch (e) {
    console.error('Error en inicializacion principal:', e);
  }
  // Fallback: asegurar que la nav este inicializada aunque falle algo antes
  setTimeout(() => {
    const navbar = document.getElementById('navbar');
    if (navbar && navbar.dataset.navbarBound !== '1') {
      try { inicializarNavbar(); } catch (e) { console.warn('inicializarNavbar fallback failed:', e); }
      try { inicializarSidebar(); } catch (e) { console.warn('inicializarSidebar fallback failed:', e); }
    }
  }, 100);
});

// p2RenderizarListadoRelevos: renderiza un listado completo de relevos (alias de renderizarTodosLosRelevos)
// Se expone en window para compatibilidad global
function p2RenderizarListadoRelevos() {
  try {
    if (typeof renderizarTodosLosRelevos === 'function') {
      renderizarTodosLosRelevos();
    }
  } catch (e) {
    console.warn('p2RenderizarListadoRelevos failed:', e);
  }
}
window.p2RenderizarListadoRelevos = p2RenderizarListadoRelevos;

// Parte 2: Agregar relevos
const P2_STORAGE_KEY = 'ondaVivaBitacoraRelevos_v3';

const P2_MESES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
];

const P2_DEFAULT_DB = {
  recorridoCompletado: false,
  anios: [],
  // PRESENTADORES INICIALES (VACÝO, SIN SEED)
  presentadores: [],
  relevos: []
};

let p2SugerenciaActual = null;
let p2ProgramaEditadoManualmente = false;
let p2CamposAutocompletados = { programa: '', horaInicio: '', horaFin: '' };
let p2CamposEditadosManualmente = { programa: false, horaInicio: false, horaFin: false };

// Relevo ajeno a la semana: modo, fecha limite (domingo) y titulo del modal
let p2ModoAjenoASemana = false;
let p2FechaLimiteAjenoASemana = '';

// VISTA DEL REGISTRO SEMANAL
let p2ModoVista = 'pastel';
let p2TipoGrafica = 'pastel';
let p2DatosGraficaSemana = [];

function p2AplicarVistaSemana() {
  const contenedorDias = document.getElementById('weekly-reliefs-days');
  const chart = document.getElementById('weekly-reliefs-chart');
  const select = document.getElementById('weekly-view-select');
  const esGrafica = p2ModoVista !== 'table';

  if (contenedorDias) contenedorDias.hidden = esGrafica;
  if (chart) chart.hidden = !esGrafica;
  if (select) {
    const valor = esGrafica ? p2TipoGrafica : 'table';
    if (select.value !== valor) select.value = valor;
    if (!select.dataset.bound) {
      select.dataset.bound = '1';
      select.addEventListener('change', (e) => {
        const val = e.target.value || 'table';
        if (val === 'table') {
          p2ModoVista = 'table';
        } else {
          p2TipoGrafica = val;
          p2ModoVista = 'bars';
        }
        p2AplicarVistaSemana();
      });
    }
  }
  if (!esGrafica || !chart) return;

  const filas = p2DatosGraficaSemana || [];
  const fmt = (v) => `${v} reemplazo${Number(v) === 1 ? '' : 's'}`;
  const fn = p2TipoGrafica === 'barras'
    ? p5ConstruirBarrasVerticales
    : p2TipoGrafica === 'pastel'
      ? p5ConstruirPastel
      : p2TipoGrafica === 'lineas'
        ? p5ConstruirLineas
        : p5ConstruirBarras;
  fn('weekly-reliefs-chart', filas, fmt, { filtrarCeros: false, mostrarMensajeVacio: false });
}

// Rango de fechas permitido
function p2FormatearISO(dateObj) {
  const y = dateObj.getFullYear();
  const m = String(dateObj.getMonth() + 1).padStart(2, '0');
  const d = String(dateObj.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function p2ParsearISO(isoStr) {
  const [y, m, d] = isoStr.split('-').map(Number);
  return new Date(y, m - 1, d);
}

// SUMA MESES CON AJUSTE DE DÝA (EVITA DESBORDE)
function p2SumarMeses(fecha, delta) {
  const dia = fecha.getDate();
  const d = new Date(fecha.getFullYear(), fecha.getMonth(), 1);
  d.setMonth(d.getMonth() + delta);
  const ultimoDia = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(dia, ultimoDia));
  return d;
}

// CALCULA RANGO: DESDE 1 MES ATRÝS HASTA 2 MESES ADELANTE
function p2CalcularRangoFechas(fechaBase = new Date()) {
  const base = new Date(fechaBase.getFullYear(), fechaBase.getMonth(), fechaBase.getDate());

  const minDate = p2SumarMeses(base, -1);
  const maxDate = p2SumarMeses(base, 2);

  return {
    minISO: p2FormatearISO(minDate),
    maxISO: p2FormatearISO(maxDate),
    minDate,
    maxDate
  };
}

function p2ConfigurarInputFecha() {
  const inputFecha = document.getElementById('relevo-fecha');
  const ayudaFecha = document.getElementById('relevo-date-range-help');
  if (!inputFecha) return;
  inputFecha.readOnly = true;
  if (ayudaFecha) ayudaFecha.textContent = 'Fecha permitida: desde 1 mes atrás hasta 2 meses adelante.';
}

function p2EstaFechaEnRango(fechaISO) {
  if (!fechaISO) return false;
  const { minDate, maxDate } = p2CalcularRangoFechas();
  const objetivo = p2ParsearISO(fechaISO);
  return objetivo >= minDate && objetivo <= maxDate;
}

// Almacenamiento y catalogos
function p2CargarDB() {
  if (typeof appState !== 'undefined' && appState.db) {
    return appState.db;
  }
  return clonarPlantilla();
}

function p2GuardarDB(db) {
  if (typeof appState !== 'undefined' && appState.db) {
    appState.db = db;
  }
  if (typeof guardarDB === 'function') {
    guardarDB();
  }
}

function p2SincronizarCatalogos() {
  const db = p2CargarDB();
  const selectPrograma = document.getElementById('relevo-programa');
  const selectTitular = document.getElementById('relevo-titular');
  const selectRelevo = document.getElementById('relevo-cubridor');
  const selectCanal = document.getElementById('relevo-canal');
  const nombresPrograma = [...new Set((db.programas || []).map((p) => p.nombre).filter(Boolean))];
  const nombresPresentador = [...new Set((db.presentadores || []).map((p) => p.nombre).filter(Boolean))];
  const actualizarDataList = (id, nombres) => {
    const list = document.getElementById(id);
    if (!list) return;
    list.replaceChildren(...nombres.map((nombre) => {
      const option = document.createElement('option');
      option.value = nombre;
      return option;
    }));
  };

  actualizarDataList('catalogo-programas-relevo', nombresPrograma);
  actualizarDataList('catalogo-presentadores-relevo', nombresPresentador);

  if (selectTitular) {
    const actual = selectTitular.value;
    selectTitular.replaceChildren(new Option('Selecciona el principal', ''));
    nombresPresentador.forEach((nombre) => selectTitular.add(new Option(nombre, nombre)));
    if (nombresPresentador.includes(actual)) selectTitular.value = actual;
  }

  if (selectCanal) {
    const actual = selectCanal.value;
    selectCanal.replaceChildren(new Option('Selecciona un canal', ''));
    (db.channels || []).forEach((canal) => selectCanal.add(new Option(canal.name, canal.id)));
    selectCanal.value = (db.channels || []).some((canal) => canal.id === actual)
      ? actual
      : '';
  }
}

// Autocompletar datos de presentador
function p2ObtenerDatosAutocompletado(nombre, db) {
  const clave = (nombre || '').trim().toLocaleLowerCase();
  if (!clave) return null;
  const presentador = (db.presentadores || []).find(
    (item) => (item.nombre || '').trim().toLocaleLowerCase() === clave
  );
  if (!presentador) return null;

  const programas = typeof p3ObtenerProgramasPresentador === 'function'
    ? p3ObtenerProgramasPresentador(presentador)
    : [presentador.programa].filter(Boolean);
  const horarios = typeof p3ObtenerHorariosFranja === 'function'
    ? p3ObtenerHorariosFranja(presentador, db)
    : [];
  if (horarios.length === 0 && typeof p3ObtenerFranjaEstructurada === 'function') {
    const franja = p3ObtenerFranjaEstructurada(presentador);
    if (franja) {
      horarios.push({
        hora: p3ConvertirCamposHora24(franja.inicio),
        fin: p3ConvertirCamposHora24(franja.fin),
        programa: programas.length === 1 ? programas[0] : '',
        dia: ''
      });
    }
  }
  return { presentador, programas, horarios };
}

function p2ActualizarCatalogoProgramas(programas = null) {
  const list = document.getElementById('catalogo-programas-relevo');
  if (!list) return;
  const db = p2CargarDB();
  const nombres = programas || [...new Set(
    (db.programas || []).map((item) => item.nombre).filter(Boolean)
  )];
  list.replaceChildren(...nombres.map((nombre) => {
    const option = document.createElement('option');
    option.value = nombre;
    return option;
  }));
}

function p2ReiniciarEstadoAutocompletado() {
  p2ProgramaEditadoManualmente = false;
  p2CamposAutocompletados = { programa: '', horaInicio: '', horaFin: '' };
  p2CamposEditadosManualmente = { programa: false, horaInicio: false, horaFin: false };
  ['titular', 'cubridor'].forEach((rol) => {
    const ayuda = document.getElementById(`relevo-${rol}-autofill-help`);
    if (ayuda) ayuda.textContent = '';
  });
  p2ActualizarCatalogoProgramas();
}

function p2LimpiarAutocompletadoAnterior() {
  const ids = {
    programa: 'relevo-programa',
    horaInicio: 'relevo-hora-inicio',
    horaFin: 'relevo-hora-fin'
  };
  Object.entries(ids).forEach(([campo, id]) => {
    const input = document.getElementById(id);
    if (input && !p2CamposEditadosManualmente[campo] && input.value === p2CamposAutocompletados[campo]) {
      input.value = '';
    }
    p2CamposAutocompletados[campo] = '';
  });
}

function p2AutocompletarPresentador(nombre, rol) {
  const ayuda = document.getElementById(`relevo-${rol}-autofill-help`);
  const datos = p2ObtenerDatosAutocompletado(nombre, p2CargarDB());
  if (!datos) {
    if (rol === 'titular') {
      p2LimpiarAutocompletadoAnterior();
      p2ActualizarCatalogoProgramas();
    }
    if (ayuda) ayuda.textContent = '';
    return;
  }

  const { presentador, programas, horarios } = datos;
  const resumenProgramas = programas.join(', ');
  const resumenHorarios = horarios.map((horario) =>
    `${horario.dia ? `${horario.dia}: ` : ''}${horario.hora}${horario.fin ? `–${horario.fin}` : ''}`
  ).filter(Boolean);

  if (rol !== 'titular') {
    if (ayuda) {
      ayuda.textContent = resumenProgramas
        ? `${presentador.nombre} presenta: ${resumenProgramas}${resumenHorarios.length ? `. Horarios: ${resumenHorarios.join('; ')}` : ''}.`
        : '';
    }
    return;
  }

  p2LimpiarAutocompletadoAnterior();
  if (!p2ProgramaEditadoManualmente && programas.length === 1) {
    const inputPrograma = document.getElementById('relevo-programa');
    if (inputPrograma) {
      inputPrograma.value = programas[0];
      p2CamposAutocompletados.programa = programas[0];
    }
  }
  p2ActualizarCatalogoProgramas(programas.length > 1 ? programas : null);

  if (horarios.length === 1) {
    const horario = horarios[0];
    const inicio = document.getElementById('relevo-hora-inicio');
    const fin = document.getElementById('relevo-hora-fin');
    if (inicio && horario.hora && !p2CamposEditadosManualmente.horaInicio) {
      inicio.value = horario.hora;
      p2CamposAutocompletados.horaInicio = horario.hora;
    }
    if (fin && horario.fin && !p2CamposEditadosManualmente.horaFin) {
      fin.value = horario.fin;
      p2CamposAutocompletados.horaFin = horario.fin;
    }
  }

  if (ayuda) {
    const programasInfo = programas.length > 1
      ? `Programas asociados: ${resumenProgramas}. Elige uno para este reemplazo.`
      : `Programa asociado: ${resumenProgramas || 'sin programa registrado'}.`;
    const horariosInfo = resumenHorarios.length > 0
      ? ` Horario${resumenHorarios.length > 1 ? 's' : ''}: ${resumenHorarios.join('; ')}.`
      : '';
    ayuda.textContent = `${programasInfo}${horariosInfo}`;
  }
}

// Reglas y validaciones del formulario
function p2HoraAMinutos(hhmm) {
  if (!hhmm || !hhmm.includes(':')) return -1;
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function p2ClaveSemanaISO(fechaISO) {
  const f = p2ParsearISO(fechaISO);
  const utc = new Date(Date.UTC(f.getFullYear(), f.getMonth(), f.getDate()));
  const diaNum = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - diaNum);
  const inicioAnio = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const numSemana = Math.ceil((((utc - inicioAnio) / 86400000) + 1) / 7);
  return `${utc.getUTCFullYear()}-W${String(numSemana).padStart(2, '0')}`;
}

function p2ContarRelevosSemanales(db, nombrePersona, fechaISO) {
  if (!nombrePersona || !fechaISO) return 0;
  const semanaClave = p2ClaveSemanaISO(fechaISO);
  const objetivo = nombrePersona.trim().toLowerCase();

  return (db.relevos || []).filter((r) => {
    if (p2ClaveSemanaISO(r.fecha) !== semanaClave) return false;
    return (r.relevo || '').trim().toLowerCase() === objetivo;
  }).length;
}

function p2ExisteChoqueHorario(db, fechaISO, horaInicio, horaFin, nombrePersona) {
  if (!fechaISO || !horaInicio || !horaFin || !nombrePersona) return false;
  const iniA = p2HoraAMinutos(horaInicio);
  const finA = p2HoraAMinutos(horaFin);
  if (iniA < 0 || finA <= iniA) return false;

  const objetivo = nombrePersona.trim().toLowerCase();
  return (db.relevos || []).some((r) => {
    if (r.fecha !== fechaISO) return false;
    const cubre = (r.relevo || '').trim().toLowerCase() === objetivo;
    if (!cubre) return false;
    const iniB = p2HoraAMinutos(r.horaInicio);
    const finB = p2HoraAMinutos(r.horaFin);
    if (iniB < 0 || finB <= iniB) return false;
    return iniA < finB && finA > iniB;
  });
}

function p2ObtenerBloquesFranja(db, fechaISO, canalId) {
  if (!fechaISO || !canalId) return [];
  const canal = (db.channels || []).find((item) => item.id === canalId);
  if (!canal) return [];

  const bloquesPorInicio = new Map();
  const fecha = p2ParsearISO(fechaISO);
  const dia = typeof P4CF_DAYS !== 'undefined'
    ? P4CF_DAYS.find((item) => item.numero === fecha.getDay())
    : null;
  const semanaDelMes = Math.ceil(fecha.getDate() / 7);
  const semanaKey = canal.modality === 'mensual' ? String(semanaDelMes) : '1';

  if (
    dia
    && Number.isInteger(canal.offWeekday)
    && fecha.getDay() !== canal.offWeekday
    && typeof p4cfIntervalosDeCanal === 'function'
  ) {
    const cells = canal.weeks?.[semanaKey]?.cells || {};
    p4cfNormalizeChannel(canal);
    p4cfIntervalosDeCanal(canal).forEach((intervalo) => {
      const celda = cells[`${dia.key}-${intervalo.cellKey}`];
      if (!celda || !celda.text) return;
      if (p2HoraAMinutos(intervalo.end) <= p2HoraAMinutos(intervalo.start)) return;
      bloquesPorInicio.set(intervalo.start, {
        start: intervalo.start,
        end: intervalo.end,
        program: celda.text,
        presenter: celda.presentador || ''
      });
    });
  }

  if (typeof p4ObtenerHorarioMensual === 'function' && typeof p4BloqueAplicaFecha === 'function') {
    const mensual = p4ObtenerHorarioMensual(db, canalId, fechaISO.slice(0, 7), false);
    (mensual?.blocks || [])
      .filter((bloque) => p4BloqueAplicaFecha(bloque, fechaISO, mensual.offWeekday))
      .forEach((bloque) => {
        if (!bloquesPorInicio.has(bloque.start)) {
          bloquesPorInicio.set(bloque.start, {
            start: bloque.start,
            end: bloque.end,
            program: bloque.program,
            presenter: bloque.presenter
          });
        }
      });
  }

  return [...bloquesPorInicio.values()].sort((a, b) => a.start.localeCompare(b.start));
}

function p2ObtenerBloqueSeleccionado(datos, db = p2CargarDB()) {
  return p2ObtenerBloquesFranja(db, datos.fecha, datos.canalId)
    .find((bloque) => bloque.start === datos.horaInicio) || null;
}

// Comparacion de rangos horarios
function p2RangosSeSolapan(horaInicioA, horaFinA, horaInicioB, horaFinB) {
  const iniA = p2HoraAMinutos(horaInicioA);
  const finA = p2HoraAMinutos(horaFinA);
  const iniB = p2HoraAMinutos(horaInicioB);
  const finB = p2HoraAMinutos(horaFinB);
  if (iniA < 0 || finA <= iniA || iniB < 0 || finB <= iniB) return false;
  return iniA < finB && finA > iniB;
}

// Verificar si un suplente tiene choque de horario en algún canal (programa propio)
function p2VerificarChoqueHorarioSuplente(db, nombreSuplente, fechaISO, horaInicio, horaFin) {
  if (!nombreSuplente || !fechaISO || !horaInicio || !horaFin) return null;
  const objetivo = nombreSuplente.trim().toLowerCase();
  const iniA = p2HoraAMinutos(horaInicio);
  const finA = p2HoraAMinutos(horaFin);
  if (iniA < 0 || finA <= iniA) return null;

  // Buscar en la programación de TODOS los canales (weeks.cells)
  for (const canal of (db.channels || [])) {
    if (canal.offWeekday === p2ParsearISO(fechaISO).getDay()) continue;
    const semanaKey = '1';
    if (typeof p4cfNormalizeChannel === 'function') p4cfNormalizeChannel(canal);
    const cells = canal.weeks?.[semanaKey]?.cells || {};
    const intervalos = p4cfIntervalosDeCanal(canal);
    for (const intervalo of intervalos) {
      const diaKey = ['domingo','lunes','martes','miercoles','jueves','viernes','sabado'][p2ParsearISO(fechaISO).getDay()];
      const cellKeyReal = `${diaKey}-${intervalo.cellKey}`;
      const celda = cells[cellKeyReal];
      if (!celda || !celda.text) continue;
      const presenter = (celda.presentador || '').trim().toLowerCase();
      if (presenter !== objetivo) continue;
      const iniB = p2HoraAMinutos(intervalo.start);
      const finB = p2HoraAMinutos(intervalo.end);
      if (iniB < 0 || finB <= iniB) continue;
      if (iniA < finB && finA > iniB) {
        return {
          programa: celda.text,
          canal: canal.name,
          inicio: intervalo.start,
          fin: intervalo.end
        };
      }
    }
  }
  return null;
}

// Verificar si una persona ya está asignada como suplente en esa fecha y franja
function p2VerificarSuplenteExistente(db, nombreSuplente, fechaISO, horaInicio, horaFin) {
  if (!nombreSuplente || !fechaISO || !horaInicio || !horaFin) return null;
  const objetivo = nombreSuplente.trim().toLowerCase();
  const iniA = p2HoraAMinutos(horaInicio);
  const finA = p2HoraAMinutos(horaFin);
  if (iniA < 0 || finA <= iniA) return null;

  return (db.relevos || []).find((rel) => {
    if (rel.fecha !== fechaISO) return false;
    const relevoNombre = (rel.relevo || '').trim().toLowerCase();
    if (relevoNombre !== objetivo) return false;
    const iniB = p2HoraAMinutos(rel.horaInicio);
    const finB = p2HoraAMinutos(rel.horaFin);
    if (iniB < 0 || finB <= iniB) return false;
    return iniA < finB && finA > iniB;
  });
}

// Contar suplencias semanales por persona
function p2ContarSuplenciasSemanales(db, fechaISO) {
  const inicioSemana = p2ParsearISO(fechaISO);
  const dia = inicioSemana.getDay();
  const offset = dia === 0 ? -6 : 1 - dia; // Lunes = 1
  inicioSemana.setDate(inicioSemana.getDate() + offset);
  const finSemana = new Date(inicioSemana);
  finSemana.setDate(inicioSemana.getDate() + 6);
  const isoInicio = p2FormatearISO(inicioSemana);
  const isoFin = p2FormatearISO(finSemana);

  const conteo = {};
  (db.relevos || []).forEach((rel) => {
    if (rel.fecha >= isoInicio && rel.fecha <= isoFin && rel.relevo) {
      const nombre = rel.relevo.trim().toLowerCase();
      conteo[nombre] = (conteo[nombre] || 0) + 1;
    }
  });
  return conteo;
}

// Obtener sugerencia de equidad: persona con menos suplencias que no tiene choque
function p2ObtenerSugerenciaEquidad(db, datos, excluirNombre = '') {
  const conteoSemanal = p2ContarSuplenciasSemanales(db, datos.fecha);
  const titularLower = (datos.titular || '').trim().toLowerCase();
  const relevoActualLower = (datos.relevo || '').trim().toLowerCase();
  const excluirLower = excluirNombre.trim().toLowerCase();

  const candidatos = (db.presentadores || [])
    .filter((p) => p.disponible !== false)
    .filter((p) => {
      const nombre = (p.nombre || '').trim().toLowerCase();
      if (!nombre || nombre === titularLower || nombre === relevoActualLower || nombre === excluirLower) return false;
      // Verificar choque de horario con programa propio
      const choquePrograma = p2VerificarChoqueHorarioSuplente(db, p.nombre, datos.fecha, datos.horaInicio, datos.horaFin);
      if (choquePrograma) return false;
      // Verificar si ya está asignado como suplente en ese momento
      const choqueSuplente = p2VerificarSuplenteExistente(db, p.nombre, datos.fecha, datos.horaInicio, datos.horaFin);
      if (choqueSuplente) return false;
      return true;
    })
    .sort((a, b) => {
      const countA = conteoSemanal[a.nombre.trim().toLowerCase()] || 0;
      const countB = conteoSemanal[b.nombre.trim().toLowerCase()] || 0;
      return countA - countB;
    });

  if (candidatos.length === 0) return null;

  const mejor = candidatos[0];
  const mejorCount = conteoSemanal[mejor.nombre.trim().toLowerCase()] || 0;
  const actualCount = conteoSemanal[relevoActualLower] || 0;

  if (actualCount > 0 && mejorCount < actualCount) {
    return mejor.nombre;
  }
  return null;
}

function p2ObtenerCrucesRelevo(db, relevo, excluirId = null) {
  const normalizar = (valor) => (valor || '').trim().toLocaleLowerCase();
  return (db.relevos || []).filter((actual) => {
    if (actual.id === excluirId || actual.fecha !== relevo.fecha) return false;
    return p2RangosSeSolapan(relevo.horaInicio, relevo.horaFin, actual.horaInicio, actual.horaFin);
  }).map((actual) => {
    const mismaPersona = [relevo.titular, relevo.relevo].filter(Boolean).some((nombre) =>
      [actual.titular, actual.relevo].filter(Boolean).some((otro) => normalizar(nombre) === normalizar(otro))
    );
    const mismoPrograma = normalizar(relevo.programa) === normalizar(actual.programa);
    return { relevo: actual, mismaPersona, mismoPrograma };
  });
}

function p2ObtenerEstadoValido(estado) {
  const normalizado = (estado || '').trim().toLocaleLowerCase();
  if (normalizado === 'cubierto') return 'Cubierto';
  if (normalizado === 'confirmado') return 'Pendiente';
  if (normalizado === 'pendiente' || normalizado === 'en espera') return 'Pendiente';
  if (normalizado === 'sin cubrir' || normalizado === 'no emitido') return 'Sin cubrir';
  return '';
}

function p2BuscarSugerenciaRelevo(db, datos) {
  const titularLower = (datos.titular || '').trim().toLowerCase();
  const actualRelevoLower = (datos.relevo || '').trim().toLowerCase();
  const candidatos = (db.presentadores || [])
    .filter((presentador) => presentador.disponible !== false)
    .filter((presentador) => {
      const nombre = (presentador.nombre || '').trim();
      const nombreLower = nombre.toLowerCase();
      if (!nombreLower || nombreLower === titularLower || nombreLower === actualRelevoLower) return false;
      if (datos.fecha && p2ContarRelevosSemanales(db, nombre, datos.fecha) >= 3) return false;
      if (
        datos.fecha
        && datos.horaInicio
        && datos.horaFin
        && p2ExisteChoqueHorario(db, datos.fecha, datos.horaInicio, datos.horaFin, nombre)
      ) return false;
      if (
        datos.fecha
        && datos.horaInicio
        && datos.horaFin
        && p2VerificarChoqueHorarioSuplente(db, nombre, datos.fecha, datos.horaInicio, datos.horaFin)
      ) return false;
      if (
        datos.fecha
        && datos.horaInicio
        && datos.horaFin
        && p2VerificarSuplenteExistente(db, nombre, datos.fecha, datos.horaInicio, datos.horaFin)
      ) return false;
      return true;
    })
    .sort((a, b) => {
      const cargasSemana = p2ContarRelevosSemanales(db, a.nombre, datos.fecha)
        - p2ContarRelevosSemanales(db, b.nombre, datos.fecha);
      if (cargasSemana !== 0) return cargasSemana;
      const cargasHistoricasA = (db.relevos || []).filter(
        (relevo) => (relevo.relevo || '').trim().toLowerCase() === a.nombre.trim().toLowerCase()
      ).length;
      const cargasHistoricasB = (db.relevos || []).filter(
        (relevo) => (relevo.relevo || '').trim().toLowerCase() === b.nombre.trim().toLowerCase()
      ).length;
      return cargasHistoricasA - cargasHistoricasB;
    });

  return candidatos[0]?.nombre || null;
}

function p2LimpiarErroresCampos() {
  document.querySelectorAll('#form-agregar-relevo .form-error').forEach((el) => {
    el.textContent = '';
    el.hidden = true;
  });
  document.querySelectorAll('#form-agregar-relevo .is-invalid').forEach((el) => {
    el.classList.remove('is-invalid');
  });
}

function p2MarcarErrorCampo(errorId, inputId, mensaje) {
  const errEl = document.getElementById(errorId);
  const inpEl = document.getElementById(inputId);
  if (errEl) {
    errEl.textContent = mensaje;
    errEl.hidden = false;
  }
  if (inpEl) {
    inpEl.classList.add('is-invalid');
  }
}

function p2ValidarFormulario(datos, db) {
  p2LimpiarErroresCampos();
  const erroresGenerales = [];
  let alertaLimiteOSugerencia = null;

  if (!datos.fecha) {
    p2MarcarErrorCampo('relevo-fecha-error', 'relevo-fecha', 'Selecciona la fecha del relevo.');
    erroresGenerales.push('La fecha es obligatoria.');
  } else if (!p2EstaFechaEnRango(datos.fecha)) {
    const { minISO, maxISO } = p2CalcularRangoFechas();
    const msg = `La fecha debe estar entre ${minISO} (1 mes atrás) y ${maxISO} (2 meses adelante).`;
    p2MarcarErrorCampo('relevo-fecha-error', 'relevo-fecha', msg);
    erroresGenerales.push(msg);
  }

  // NUEVO RELEVO AJENO A LA SEMANA: bloquea fechas anteriores al domingo de la semana activa
  if (p2ModoAjenoASemana && datos.fecha && p2FechaLimiteAjenoASemana && datos.fecha < p2FechaLimiteAjenoASemana) {
    const msg = `La fecha no puede ser anterior al domingo ${p2FechaLimiteAjenoASemana}. Selecciona el domingo o una fecha posterior.`;
    p2MarcarErrorCampo('relevo-fecha-error', 'relevo-fecha', msg);
    erroresGenerales.push(msg);
  }

  if (!datos.canalId || !(db.channels || []).some((canal) => canal.id === datos.canalId)) {
    erroresGenerales.push('Selecciona un canal válido para la emisión.');
  }

  const bloqueFranja = p2ObtenerBloqueSeleccionado(datos, db);
  if (!bloqueFranja) {
    const msg = 'No hay un horario de transmisión configurado para el canal, la fecha y la hora seleccionados.';
    p2MarcarErrorCampo('relevo-hora-inicio-error', 'relevo-hora-inicio', msg);
    erroresGenerales.push(msg);
  } else if (
    datos.horaFin !== bloqueFranja.end
    || datos.programa !== bloqueFranja.program
    || (bloqueFranja.presenter && datos.titular !== bloqueFranja.presenter)
  ) {
    const msg = 'El programa, la hora de salida y el presentador deben coincidir con el horario de transmisión.';
    p2MarcarErrorCampo('relevo-hora-inicio-error', 'relevo-hora-inicio', msg);
    erroresGenerales.push(msg);
  }

  if (!datos.programa) {
    p2MarcarErrorCampo('relevo-programa-error', 'relevo-programa', 'Selecciona un programa.');
    erroresGenerales.push('El programa es obligatorio.');
  }

  if (!datos.horaInicio) {
    p2MarcarErrorCampo('relevo-hora-inicio-error', 'relevo-hora-inicio', 'Indica la hora de inicio.');
    erroresGenerales.push('La hora de inicio es obligatoria.');
  }

  if (!datos.horaFin) {
    p2MarcarErrorCampo('relevo-hora-fin-error', 'relevo-hora-fin', 'Indica la hora de fin.');
    erroresGenerales.push('La hora de fin es obligatoria.');
  }

  if (datos.horaInicio && datos.horaFin) {
    if (p2HoraAMinutos(datos.horaFin) <= p2HoraAMinutos(datos.horaInicio)) {
      const msg = 'La hora de fin debe ser posterior a la hora de inicio.';
      p2MarcarErrorCampo('relevo-hora-fin-error', 'relevo-hora-fin', msg);
      erroresGenerales.push(msg);
    }
  }

  if (!datos.titular) {
    p2MarcarErrorCampo('relevo-titular-error', 'relevo-titular', 'Selecciona el locutor principal.');
    erroresGenerales.push('El locutor principal es obligatorio.');
  }

  const normalizarCombo = (texto) => (texto || '').toString().trim().replace(/\s+/g, ' ').toLocaleLowerCase();
  const coincideConFranja = Boolean(
    bloqueFranja
    && normalizarCombo(bloqueFranja.program) === normalizarCombo(datos.programa)
    && (!bloqueFranja.presenter || normalizarCombo(bloqueFranja.presenter) === normalizarCombo(datos.titular))
  );

  const presentadorTitular = (db.presentadores || []).find(
    (presentador) => normalizarCombo(presentador.nombre) === normalizarCombo(datos.titular)
  );
  if (presentadorTitular && datos.programa && !coincideConFranja) {
    const programasTitular = typeof p3ObtenerProgramasPresentador === 'function'
      ? p3ObtenerProgramasPresentador(presentadorTitular)
      : [presentadorTitular.programa];
    if (!programasTitular.some((programa) => normalizarCombo(programa) === normalizarCombo(datos.programa))) {
      const msg = `${datos.titular} no está asociado con ${datos.programa}. Revisa la combinación de presentador y programa.`;
      p2MarcarErrorCampo('relevo-programa-error', 'relevo-programa', msg);
      erroresGenerales.push(msg);
    }
  }

  if (datos.relevo && datos.titular && datos.relevo === datos.titular) {
    const msg = 'Quien cubre no puede ser la misma persona que el principal.';
    p2MarcarErrorCampo('relevo-cubridor-error', 'relevo-cubridor', msg);
    erroresGenerales.push(msg);
  }

  if (datos.relevo && datos.fecha) {
    const presObj = (db.presentadores || []).find(
      (p) => p.nombre.toLowerCase() === datos.relevo.trim().toLowerCase()
    );
    const cargaSemanal = p2ContarRelevosSemanales(db, datos.relevo, datos.fecha);
    if (presObj && presObj.disponible === false) {
      const msg = `${datos.relevo} no está disponible en este momento.`;
      p2MarcarErrorCampo('relevo-cubridor-error', 'relevo-cubridor', msg);
      erroresGenerales.push(msg);
      alertaLimiteOSugerencia = msg;
    } else if (cargaSemanal >= 3) {
      const msg = `${datos.relevo} ya alcanzó el límite de máximo 3 reemplazos en esta semana.`;
      p2MarcarErrorCampo('relevo-cubridor-error', 'relevo-cubridor', msg);
      erroresGenerales.push(msg);
      alertaLimiteOSugerencia = msg;
    }
  }

  if (!p2ObtenerEstadoValido(datos.estado)) {
      p2MarcarErrorCampo('relevo-estado-error', 'relevo-estado', 'Selecciona el estado del reemplazo.');
    erroresGenerales.push('El estado es obligatorio.');
  }

  if (!datos.relevo && datos.estado === 'Cubierto') {
    p2MarcarErrorCampo('relevo-estado-error', 'relevo-estado', 'No puedes marcar como Cubierto sin asignar a quien cubre.');
    erroresGenerales.push('No puedes marcar como Cubierto sin asignar a quien cubre.');
  }

  let sugerencia = null;
  if (alertaLimiteOSugerencia || (!datos.relevo && datos.titular)) {
    sugerencia = p2BuscarSugerenciaRelevo(db, datos);
  }

  return {
    valido: erroresGenerales.length === 0,
    errores: erroresGenerales,
    sugerencia
  };
}

// Mensajes y retroalimentacion
function p2MostrarRetroalimentacion(tipo, texto, sugerencia = null) {
  const panel = document.getElementById('relevo-form-feedback');
  const msgEl = document.getElementById('relevo-feedback-message');
  const sugBox = document.getElementById('relevo-suggestion-box');
  const sugText = document.getElementById('relevo-suggestion-text');

  if (!panel || !msgEl) return;

  panel.hidden = false;
  panel.classList.remove('is-success', 'is-error', 'is-warning');
  panel.classList.add(`is-${tipo}`);
  msgEl.textContent = texto;

  p2SugerenciaActual = sugerencia || null;

  if (sugBox && sugText) {
    if (sugerencia) {
      sugText.textContent = `Sugerencia de relevo: ${sugerencia}`;
      sugBox.hidden = false;
    } else {
      sugText.textContent = '';
      sugBox.hidden = true;
    }
  }
}

function p2OcultarRetroalimentacion() {
  const panel = document.getElementById('relevo-form-feedback');
  const sugBox = document.getElementById('relevo-suggestion-box');
  if (panel) {
    panel.hidden = true;
    panel.classList.remove('is-success', 'is-error', 'is-warning');
  }
  if (sugBox) sugBox.hidden = true;
  p2SugerenciaActual = null;
}

function p2MostrarToastGuardado() {
  const toast = document.getElementById('toast-guardado');
  if (!toast) return;
  toast.hidden = false;
  toast.classList.add('toast--visible');
  setTimeout(() => {
    toast.classList.remove('toast--visible');
    toast.hidden = true;
  }, 3000);
}

function p2ActualizarSugerenciaProactiva() {
  const db = p2CargarDB();
  const datos = p2ObtenerDatosFormulario();
  const panel = document.getElementById('relevo-form-feedback');
  const msgEl = document.getElementById('relevo-feedback-message');
  const sugBox = document.getElementById('relevo-suggestion-box');
  const sugText = document.getElementById('relevo-suggestion-text');
  const sugerenciaPanel = document.getElementById('relevo-sugerencia-paso2');
  const sugerenciaTexto = document.getElementById('relevo-sugerencia-texto-paso2');
  if (!panel || !msgEl || !sugBox || !sugText) return;

  if (!datos.titular || !datos.fecha || datos.relevo) {
    p2OcultarRetroalimentacion();
    if (sugerenciaPanel) sugerenciaPanel.hidden = true;
    return;
  }

  const sugerencia = p2BuscarSugerenciaRelevo(db, datos);
  if (!sugerencia) {
    p2OcultarRetroalimentacion();
    if (sugerenciaPanel) sugerenciaPanel.hidden = true;
    return;
  }

  const carga = p2ContarRelevosSemanales(db, sugerencia, datos.fecha);
  p2SugerenciaActual = sugerencia;

  // Ocultar feedback del formulario, mostrar sugerencia solo en paso 2
  panel.hidden = true;
  panel.classList.remove('is-success', 'is-error', 'is-warning');
  sugBox.hidden = true;

if (sugerenciaPanel && sugerenciaTexto) {
    sugerenciaTexto.textContent = `Sugerencia de relevo: ${p2SugerenciaActual}`;
    sugerenciaPanel.hidden = false;
  }
}

// Guardado en calendario
function p2ObtenerDatosFormulario() {
  return {
    fecha: (document.getElementById('relevo-fecha')?.value || '').trim(),
    canalId: (document.getElementById('relevo-canal')?.value || '').trim(),
    programa: (document.getElementById('relevo-programa')?.value || '').trim(),
    horaInicio: (document.getElementById('relevo-hora-inicio')?.value || '').trim(),
    horaFin: (document.getElementById('relevo-hora-fin')?.value || '').trim(),
    titular: (document.getElementById('relevo-titular')?.value || '').trim(),
    relevo: (document.getElementById('relevo-cubridor')?.value || '').trim(),
    motivo: (document.getElementById('relevo-motivo')?.value || '').trim(),
    estado: (document.getElementById('relevo-estado')?.value || '').trim(),
    observaciones: (document.getElementById('relevo-observaciones')?.value || '').trim()
  };
}

function p2GuardarRelevoEnCalendario(datos) {
  const db = p2CargarDB();
  const [anioStr, mesStr, diaStr] = datos.fecha.split('-');
  const anioNum = Number(anioStr);
  const mesNum = Number(mesStr);
  const diaNum = Number(diaStr);

  const nuevoRelevo = {
    id: `rel-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    fecha: datos.fecha,
    canalId: datos.canalId || '',
    programa: datos.programa,
    horaInicio: datos.horaInicio,
    horaFin: datos.horaFin,
    titular: datos.titular,
    relevo: datos.relevo,
    motivo: datos.motivo,
    estado: p2ObtenerEstadoValido(datos.estado),
    observaciones: datos.observaciones
  };

  db.relevos = Array.isArray(db.relevos) ? db.relevos : [];
  db.relevos.push(nuevoRelevo);

  const aniosActuales = Array.isArray(db.anios) ? db.anios : [];
  if (!aniosActuales.includes(anioNum)) {
    aniosActuales.push(anioNum);
  }
  db.anios = [...new Set(aniosActuales.map(Number).filter(Number.isInteger))].sort((a, b) => a - b);

  p2GuardarDB(db);
  refrescarTodo();

  const nombreMes = P2_MESES[mesNum - 1] || mesStr;
  return {
    relevo: nuevoRelevo,
    resumenUbicacion: `Año ${anioNum}, mes de ${nombreMes}, día ${diaNum} (${datos.fecha})`
  };
}

function p2RefrescarVistasCalendario(anioNum, mesNum, fechaISO) {
  if (typeof renderizarVistaAnios === 'function') {
    renderizarVistaAnios();
  }
  if (typeof renderizarVistaMeses === 'function' && anioNum) {
    renderizarVistaMeses(anioNum);
  }
  if (typeof renderizarDetalleAnio === 'function' && anioNum) {
    renderizarDetalleAnio(anioNum);
  }
  if (typeof renderizarDetalleDiaNuevaSeccion === 'function' && fechaISO) {
    renderizarDetalleDiaNuevaSeccion(fechaISO);
  }
  if (typeof ejecutarBusquedaMultifiltro === 'function') {
    const resBox = document.getElementById('search-results-container');
    if (resBox && !resBox.hidden) {
      ejecutarBusquedaMultifiltro();
    }
  }
}

function p2LimpiarFormulario() {
  const form = document.getElementById('form-agregar-relevo');
  form?.reset();
  p2LimpiarErroresCampos();
  p2OcultarRetroalimentacion();
  p2ReiniciarEstadoAutocompletado();
  p2ReiniciarWizardRelevo();
  p2ConfigurarInputFecha();
}

function p2ActualizarHorariosPorCanal() {
  const fecha = document.getElementById('relevo-fecha')?.value || '';
  const channelId = document.getElementById('relevo-canal')?.value || '';
  const selectHora = document.getElementById('relevo-hora-inicio');
  const ayuda = document.getElementById('relevo-date-range-help');
  const db = p2CargarDB();
  if (!selectHora) return;

  selectHora.replaceChildren(new Option('Selecciona una hora', ''));
  const bloques = p2ObtenerBloquesFranja(db, fecha, channelId);
  bloques.forEach((bloque) => {
    selectHora.add(new Option(`${bloque.start} · ${bloque.program}`, bloque.start));
  });

  const programa = document.getElementById('relevo-programa');
  const titular = document.getElementById('relevo-titular');
  const horaFin = document.getElementById('relevo-hora-fin');
  if (programa) programa.value = '';
  if (titular) titular.value = '';
  if (horaFin) horaFin.value = '';

  if (ayuda) {
    ayuda.textContent = !fecha
      ? 'Selecciona una fecha para consultar las horas disponibles.'
      : !channelId
        ? 'Selecciona un canal para consultar su horario de transmisión en esta fecha.'
        : bloques.length
          ? ''
          : 'No hay emisiones configuradas para este canal y fecha.';
  }
  p2ActualizarSugerenciaProactiva();
}

function p2AutocompletarDesdeFranja() {
  const datos = p2ObtenerDatosFormulario();
  const bloque = p2ObtenerBloqueSeleccionado(datos);
  const programa = document.getElementById('relevo-programa');
  const titular = document.getElementById('relevo-titular');
  const horaFin = document.getElementById('relevo-hora-fin');
  const ayudaTitular = document.getElementById('relevo-titular-autofill-help');
  const db = p2CargarDB();

  if (!bloque) {
    if (programa) programa.value = '';
    if (titular) titular.value = '';
    if (horaFin) horaFin.value = '';
    if (ayudaTitular) ayudaTitular.textContent = '';
    p2ActualizarSugerenciaProactiva();
    return;
  }

  if (programa) programa.value = bloque.program || '';
  if (horaFin) horaFin.value = bloque.end || '';
  if (titular) {
    const tieneTitular = Array.from(titular.options).some((opcion) => opcion.value === bloque.presenter);
    if (bloque.presenter && !tieneTitular) titular.add(new Option(bloque.presenter, bloque.presenter));
    titular.value = bloque.presenter || '';
  }
  if (ayudaTitular) ayudaTitular.textContent = 'Presentador asignado según el horario de transmisión.';
  p2LimpiarErroresCampos();
  p2ActualizarSugerenciaProactiva();
  p4ActualizarAvisoCrucesRelevo();
}

function p2AbrirModalRelevo(fechaISO, esAjenoASemana = false, minFecha = null, bloquearFecha = false) {
  try {
    const dialog = document.getElementById('modal-agregar-relevo');
    const form = document.getElementById('form-agregar-relevo');
    const inputFecha = document.getElementById('relevo-fecha');
    const fechaModal = document.getElementById('relevo-modal-date');
    const btnToggleForm = document.getElementById('btn-toggle-relevo-form');
    const estadoSemana = document.getElementById('weekly-reliefs-status');
    const tituloModal = document.getElementById('heading-agregar-relevo-modal');
    if (!dialog || !form || !inputFecha) {
      console.error('p2AbrirModalRelevo: Required elements not found');
      return;
    }

    p2ModoAjenoASemana = !!esAjenoASemana;
    p2FechaLimiteAjenoASemana = p2ModoAjenoASemana ? fechaISO : '';

    p2LimpiarFormulario();
    inputFecha.value = fechaISO;
    if (p2ModoAjenoASemana) {
      // NUEVO RELEVO AJENO A LA SEMANA: fecha editable desde el domingo en adelante
      inputFecha.readOnly = false;
      inputFecha.min = fechaISO;
      if (tituloModal) tituloModal.textContent = 'Nuevo reemplazo ajeno a la semana';
    } else if (bloquearFecha) {
      // Reemplazo semanal: día bloqueado al día seleccionado
      inputFecha.readOnly = true;
      const { minISO, maxISO } = p2CalcularRangoFechas();
      inputFecha.min = minISO;
      inputFecha.max = maxISO;
      if (tituloModal) tituloModal.textContent = 'Nuevo reemplazo';
    } else {
      // Comportamiento original: fecha editable dentro del rango
      inputFecha.readOnly = false;
      const { minISO, maxISO } = p2CalcularRangoFechas();
      if (minFecha) {
        inputFecha.min = minFecha;
      } else {
        inputFecha.min = minISO;
      }
      inputFecha.max = maxISO;
      if (tituloModal) tituloModal.textContent = 'Nuevo reemplazo';
    }
    p2SincronizarCatalogos();
    if (fechaModal) {
      const fecha = p2ParsearISO(fechaISO);
      const textoFecha = new Intl.DateTimeFormat('es', {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        year: 'numeric'
      }).format(fecha);
      fechaModal.textContent = `${textoFecha.charAt(0).toLocaleUpperCase()}${textoFecha.slice(1)}`;
    }
    if (estadoSemana) estadoSemana.hidden = true;
    p2ActualizarHorariosPorCanal();
    if (!dialog.open) dialog.showModal();
    btnToggleForm?.setAttribute('aria-expanded', 'true');
    document.getElementById('relevo-canal')?.focus();
  } catch (error) {
    console.error('Error in p2AbrirModalRelevo:', error);
  }
}

function p2CerrarModalRelevo() {
  const dialog = document.getElementById('modal-agregar-relevo');
  const inputFecha = document.getElementById('relevo-fecha');
  const tituloModal = document.getElementById('heading-agregar-relevo-modal');
  
  // FIX: Cerrar dialog si está abierto
  if (dialog?.open) {
    dialog.close();
  }
  
  // FIX: Siempre resetear aria-expanded
  document.getElementById('btn-toggle-relevo-form')?.setAttribute('aria-expanded', 'false');
  
  p2ModoAjenoASemana = false;
  p2FechaLimiteAjenoASemana = '';
  
  if (inputFecha) {
    inputFecha.readOnly = true;
    inputFecha.min = '';
    inputFecha.max = '';
  }
  if (tituloModal) tituloModal.textContent = 'Nuevo reemplazo';
}

// Resumen semanal
function p2RenderizarRelevosSemana() {
  const contenedor = document.getElementById('weekly-reliefs-days');
  const rangoEl = document.getElementById('weekly-reliefs-range');
  if (!contenedor) return;

  const hoy = new Date();
  const inicio = new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate());
  const diaSemana = (inicio.getDay() + 6) % 7;
  inicio.setDate(inicio.getDate() - diaSemana);
  const fin = new Date(inicio);
  fin.setDate(inicio.getDate() + 6);
  const isoInicio = p2FormatearISO(inicio);
  const isoFin = p2FormatearISO(fin);
  const db = p2CargarDB();
  const relevos = (db.relevos || [])
    .filter((rel) => rel.fecha >= isoInicio && rel.fecha <= isoFin)
    .sort((a, b) => a.fecha.localeCompare(b.fecha) || a.horaInicio.localeCompare(b.horaInicio));
  const diasAbiertos = new Set(
    Array.from(contenedor.querySelectorAll('[data-action="toggle-day"][aria-expanded="true"]'))
      .map((boton) => boton.dataset.date)
  );

  if (rangoEl) rangoEl.textContent = `${isoInicio} al ${isoFin}`;
  contenedor.replaceChildren();

  const dias = [
    { nombre: 'Lunes', offset: 0 },
    { nombre: 'Martes', offset: 1 },
    { nombre: 'Miércoles', offset: 2 },
    { nombre: 'Jueves', offset: 3 },
    { nombre: 'Viernes', offset: 4 },
    { nombre: 'Sábado', offset: 5 },
    { nombre: 'Domingo', offset: 6 }
  ];

  const COLORES_SEMANA = [
    'var(--color-rojo)',
    'var(--color-durazno)',
    'var(--color-verde-claro)',
    'var(--color-verde-medio)'
  ];

  const conteos = [];

  dias.forEach(({ nombre, offset }) => {
    const fechaDia = new Date(inicio);
    fechaDia.setDate(inicio.getDate() + offset);
    const fechaISO = p2FormatearISO(fechaDia);
    const registrosDia = relevos.filter((rel) => rel.fecha === fechaISO);
    conteos.push({ etiqueta: nombre, valor: registrosDia.length, fecha: fechaISO });
    const tablaId = `weekly-reliefs-table-${fechaISO}`;
    const hoyISO = p2FormatearISO(new Date());
    const abierto = diasAbiertos.size === 0 ? fechaISO === hoyISO : diasAbiertos.has(fechaISO);

    const filaDia = document.createElement('article');
    filaDia.className = 'weekly-reliefs__day' + (fechaISO === hoyISO ? ' hoy' : '');
    filaDia.style.setProperty('--color-dia', COLORES_SEMANA[offset % COLORES_SEMANA.length]);
    const encabezado = document.createElement('div');
    encabezado.className = 'weekly-reliefs__day-header';

    const toggle = document.createElement('button');
    toggle.type = 'button';
    toggle.className = 'weekly-reliefs__day-toggle' + (fechaISO === hoyISO ? ' hoy' : '');
    toggle.dataset.action = 'toggle-day';
    toggle.dataset.date = fechaISO;
    toggle.setAttribute('aria-expanded', String(abierto));
    toggle.setAttribute('aria-controls', tablaId);
    const nombreDia = document.createElement('span');
    nombreDia.className = 'weekly-reliefs__day-name';
    nombreDia.textContent = nombre;
    const fechaVisible = document.createElement('span');
    fechaVisible.className = 'weekly-reliefs__day-date';
    fechaVisible.textContent = new Intl.DateTimeFormat('es', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    }).format(fechaDia);
    const contador = document.createElement('span');
    contador.className = 'weekly-reliefs__day-count';
    contador.textContent = `${registrosDia.length} reemplazo${registrosDia.length === 1 ? '' : 's'}`;
    toggle.append(nombreDia, fechaVisible, contador);

    const agregar = document.createElement('button');
    agregar.type = 'button';
    agregar.className = 'weekly-reliefs__add';
    agregar.dataset.action = 'add-relief';
    agregar.dataset.date = fechaISO;
    agregar.setAttribute('aria-label', `Agregar relevo para ${nombre} ${fechaVisible.textContent}`);
    agregar.textContent = '+';
    encabezado.append(toggle, agregar);

    const regionTabla = document.createElement('div');
    regionTabla.id = tablaId;
    regionTabla.className = 'weekly-reliefs__table-wrap';
    regionTabla.hidden = !abierto;
    const tabla = document.createElement('table');
    tabla.className = 'weekly-reliefs__table';
    const caption = document.createElement('caption');
    caption.textContent = `Reemplazos de ${nombre} ${fechaVisible.textContent}`;
    const thead = document.createElement('thead');
    const encabezadoTabla = document.createElement('tr');
      ['Horario', 'Canal', 'Programa', 'Principal', 'Reemplazo', 'Motivo', 'Estado', 'Observaciones', 'Acciones']
        .forEach((etiqueta) => {
        const th = document.createElement('th');
        th.scope = 'col';
        th.textContent = etiqueta;
        encabezadoTabla.appendChild(th);
      });
    thead.appendChild(encabezadoTabla);
    const tbody = document.createElement('tbody');

    if (registrosDia.length === 0) {
      const tr = document.createElement('tr');
      const td = document.createElement('td');
      td.colSpan = 9;
      td.className = 'weekly-reliefs__empty-cell';
      td.textContent = 'No hay reemplazos registrados para este día.';
      tr.appendChild(td);
      tbody.appendChild(tr);
    } else {
      registrosDia.forEach((rel) => {
        const tr = document.createElement('tr');
        const canal = (db.channels || []).find((item) => item.id === rel.canalId);
        const valores = [
          `${rel.horaInicio}–${rel.horaFin}`,
          canal?.name || 'Canal no identificado',
          rel.programa || '—',
          rel.titular || '—',
          rel.relevo || 'Sin asignar',
          rel.motivo || '—'
        ];
        valores.forEach((valor) => {
          const td = document.createElement('td');
          td.textContent = valor;
          tr.appendChild(td);
        });

        const estadoTd = document.createElement('td');
        const estadoSelect = document.createElement('select');
        estadoSelect.className = 'form-control form-control--status';
        estadoSelect.setAttribute('aria-label', `Estado de ${rel.programa} del ${rel.fecha}`);
        ['Cubierto', 'Pendiente', 'Sin cubrir'].forEach((value) => {
          estadoSelect.add(new Option(value, value));
        });
        estadoSelect.value = p2ObtenerEstadoValido(rel.estado) || 'Pendiente';
        estadoSelect.addEventListener('change', () => p2ActualizarEstadoRelevo(rel.id, estadoSelect.value));
        estadoTd.appendChild(estadoSelect);
        tr.appendChild(estadoTd);

        const observacionesTd = document.createElement('td');
        observacionesTd.textContent = rel.observaciones || '—';
        tr.appendChild(observacionesTd);

        const accionesTd = document.createElement('td');
        accionesTd.className = 'weekly-reliefs__actions-cell';

        const acciones = document.createElement('span');
        acciones.className = 'weekly-reliefs__actions';

        const btnEditar = document.createElement('button');
        btnEditar.type = 'button';
        btnEditar.className = 'btn btn--secondary btn--sm weekly-reliefs__btn-icon';
        btnEditar.setAttribute('aria-label', 'Editar');
        btnEditar.title = 'Editar';
        btnEditar.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>';
        btnEditar.disabled = !puedeEditarRelevo(rel.fecha);
        btnEditar.addEventListener('click', () => editarRelevo(rel.id));

        const btnBorrar = document.createElement('button');
        btnBorrar.type = 'button';
        btnBorrar.className = 'btn btn--danger btn--sm weekly-reliefs__btn-icon';
        btnBorrar.setAttribute('aria-label', 'Borrar');
        btnBorrar.title = 'Borrar';
        btnBorrar.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/><line x1="10" y1="11" x2="10" y2="17"/><line x1="14" y1="11" x2="14" y2="17"/></svg>';
        btnBorrar.addEventListener('click', () => admConfirmarBorrarRelevo(rel));

        acciones.append(btnEditar, btnBorrar);
        accionesTd.appendChild(acciones);
        tr.appendChild(accionesTd);
        tbody.appendChild(tr);
      });
    }

    tabla.append(caption, thead, tbody);
    regionTabla.appendChild(tabla);
    filaDia.append(encabezado, regionTabla);
    contenedor.appendChild(filaDia);
  });

  p2DatosGraficaSemana = conteos;
  p2AplicarVistaSemana();
}

// Estado y navegación del wizard de relevo
let p2PasoActualRelevo = 1;

function p2MostrarPasoRelevo(paso) {
  document.querySelectorAll('#form-agregar-relevo .wizard-panel').forEach((panel) => {
    const esActivo = panel.dataset.step === String(paso);
    panel.hidden = !esActivo;
    panel.classList.toggle('wizard-panel--active', esActivo);
  });
  document.querySelectorAll('#form-agregar-relevo .wizard-step').forEach((btn) => {
    const pasoBtn = btn.dataset.step;
    const esActivo = pasoBtn === String(paso);
    const esAnterior = Number(pasoBtn) < paso;
    btn.classList.toggle('wizard-step--active', esActivo);
    btn.setAttribute('aria-selected', String(esActivo));
    btn.disabled = !esActivo && !esAnterior;
  });
  const btnAnterior = document.getElementById('btn-anterior-relevo');
  const btnSiguiente = document.getElementById('btn-siguiente-relevo');
  const btnGuardar = document.getElementById('btn-guardar-relevo');
  if (btnAnterior) btnAnterior.hidden = paso <= 1;
  if (btnSiguiente) btnSiguiente.hidden = paso >= 3;
  if (btnGuardar) btnGuardar.hidden = paso < 3;

  // Descripción personalizada por paso
  document.querySelectorAll('.paso-desc').forEach((el) => el.hidden = true);
  const descActiva = document.getElementById(`relevo-paso-desc-${paso}`);
  if (descActiva) descActiva.hidden = false;

  // Calcular y mostrar sugerencia en tiempo real al entrar al paso 2
  if (paso === 2) {
    p2ActualizarSugerenciaProactiva();
  }

  // Mostrar sugerencia solo en el paso 2
  const sugerenciaPanel = document.getElementById('relevo-sugerencia-paso2');
  if (sugerenciaPanel) {
    if (paso === 2 && p2SugerenciaActual) {
      const texto = document.getElementById('relevo-sugerencia-texto-paso2');
      if (texto) texto.textContent = `Sugerencia de relevo: ${p2SugerenciaActual}`;
      sugerenciaPanel.hidden = false;
    } else {
      sugerenciaPanel.hidden = true;
    }
  }
}

function p2ValidarPasoRelevo(paso) {
  p2LimpiarErroresCampos();
  const datos = p2ObtenerDatosFormulario();
  let valido = true;
  const errores = [];

  if (paso === 1) {
    if (!datos.canalId) {
      p2MarcarErrorCampo('relevo-canal-error', 'relevo-canal', 'Selecciona un canal.');
      errores.push('Selecciona un canal.');
      valido = false;
    }
    if (!datos.horaInicio) {
      p2MarcarErrorCampo('relevo-hora-inicio-error', 'relevo-hora-inicio', 'Selecciona una hora de inicio.');
      errores.push('Selecciona una hora de inicio.');
      valido = false;
    }
    if (!datos.fecha) {
      p2MarcarErrorCampo('relevo-fecha-error', 'relevo-fecha', 'Selecciona la fecha del reemplazo.');
      errores.push('Selecciona la fecha.');
      valido = false;
    }
  } else if (paso === 2) {
    if (!datos.programa) {
      p2MarcarErrorCampo('relevo-programa-error', 'relevo-programa', 'Selecciona un programa.');
      errores.push('Selecciona un programa.');
      valido = false;
    }
    if (!datos.titular) {
    p2MarcarErrorCampo('relevo-titular-error', 'relevo-titular', 'Selecciona el locutor principal.');
      errores.push('Selecciona el locutor principal.');
      valido = false;
    }
    if (datos.relevo && datos.titular && datos.relevo === datos.titular) {
      p2MarcarErrorCampo('relevo-cubridor-error', 'relevo-cubridor', 'Quien cubre no puede ser el mismo que el principal.');
      errores.push('Quien cubre no puede ser el mismo que el principal.');
      valido = false;
    }
  } else if (paso === 3) {
    if (!datos.estado) {
    p2MarcarErrorCampo('relevo-estado-error', 'relevo-estado', 'Selecciona el estado del reemplazo.');
      errores.push('Selecciona el estado.');
      valido = false;
    }
    if (!datos.relevo && datos.estado === 'Cubierto') {
      p2MarcarErrorCampo('relevo-estado-error', 'relevo-estado', 'No puedes marcar como Cubierto sin asignar a quien cubre.');
      errores.push('No puedes marcar como Cubierto sin asignar a quien cubre.');
      valido = false;
    }
  }

  if (!valido && errores.length > 0) {
    p2MostrarRetroalimentacion('error', errores.join(' '));
  } else {
    p2OcultarRetroalimentacion();
  }
  return valido;
}

function p2ReiniciarWizardRelevo() {
  p2PasoActualRelevo = 1;
  p2MostrarPasoRelevo(1);
  p2LimpiarErroresCampos();
  p2OcultarRetroalimentacion();
}

// Inicializacion de la Parte 2
function inicializarParte2AgregarRelevo() {
  const form = document.getElementById('form-agregar-relevo');
  const btnLimpiar = document.getElementById('btn-limpiar-relevo');
  const btnAplicarSugerencia = document.getElementById('btn-apply-relevo-suggestion');
  const btnToggleForm = document.getElementById('btn-toggle-relevo-form');
  const btnCerrarModal = document.getElementById('btn-close-relevo-form');
  const dialog = document.getElementById('modal-agregar-relevo');
  const contenedorDias = document.getElementById('weekly-reliefs-days');
  const selectCanal = document.getElementById('relevo-canal');
  const selectHoraInicio = document.getElementById('relevo-hora-inicio');
  const btnSiguiente = document.getElementById('btn-siguiente-relevo');
  const btnAnterior = document.getElementById('btn-anterior-relevo');
  const btnGuardar = document.getElementById('btn-guardar-relevo');

  if (!form) return;

  // Garantizar el listener del boton "+ Nuevo relevo" de forma idempotente,
  // independientemente de Firebase (documento inexistente al inicio) o del
  // modo localStorage / sin conexion. asegurarListenerNuevoRelevo() ya evita
  // duplicados con la marca dataset.relevoBound.
  if (typeof asegurarListenerNuevoRelevo === 'function') {
    asegurarListenerNuevoRelevo();
  }

  // FIX: Cerrar dialog si quedó abierto por session restore
  if (dialog?.open) {
    dialog.close();
    btnToggleForm?.setAttribute('aria-expanded', 'false');
  }

  p2ReiniciarWizardRelevo();
  p2ConfigurarInputFecha();
  p2SincronizarCatalogos();
  p2RenderizarRelevosSemana();

  const cubridor = document.getElementById('relevo-cubridor');
  const actualizarCrucesProgramacion = () => p4ActualizarAvisoCrucesRelevo();
  [
    'relevo-fecha',
    'relevo-canal',
    'relevo-hora-inicio',
    'relevo-hora-fin',
    'relevo-titular',
    'relevo-cubridor'
  ].forEach((id) => {
    const control = document.getElementById(id);
    control?.addEventListener('input', actualizarCrucesProgramacion);
    control?.addEventListener('change', actualizarCrucesProgramacion);
  });

selectCanal?.addEventListener('change', () => {
    p2ActualizarHorariosPorCanal();
    p2LimpiarErroresCampos();
    p2OcultarRetroalimentacion();
  });


  // FECHA PRIMERO: REINICIA HORAS Y RECARGA FRANJA
  document.getElementById('relevo-fecha')?.addEventListener('change', () => {
    const selectHora = document.getElementById('relevo-hora-inicio');
    const horaFin = document.getElementById('relevo-hora-fin');
    if (selectHora) selectHora.value = '';
    if (horaFin) horaFin.value = '';
    p2ActualizarHorariosPorCanal();
    p2LimpiarErroresCampos();
    p2OcultarRetroalimentacion();
  });

  // Actualizar sugerencia en tiempo real cuando cambien campos relevantes en paso 2
  function p2ActualizarSugerenciaSiPaso2() {
    if (p2PasoActualRelevo === 2) {
      p2ActualizarSugerenciaProactiva();
    }
  }
  ['relevo-titular', 'relevo-fecha', 'relevo-hora-inicio', 'relevo-hora-fin'].forEach((id) => {
    const control = document.getElementById(id);
    control?.addEventListener('change', p2ActualizarSugerenciaSiPaso2);
    control?.addEventListener('input', p2ActualizarSugerenciaSiPaso2);
  });


  selectHoraInicio?.addEventListener('change', p2AutocompletarDesdeFranja);

  // ===== CUSTOM DROPDOWN PARA "QUIEN CUBRE" =====
  const cubridorSugerencias = document.getElementById('relevo-cubridor-sugerencias');
  let cubridorActiveIndex = -1;

  function p2FiltrarPresentadoresCubridor(texto) {
    const db = p2CargarDB();
    const titular = (document.getElementById('relevo-titular')?.value || '').trim().toLowerCase();
    const fecha = document.getElementById('relevo-fecha')?.value || '';
    const horaInicio = document.getElementById('relevo-hora-inicio')?.value || '';
    const horaFin = document.getElementById('relevo-hora-fin')?.value || '';
    const t = (texto || '').trim().toLowerCase();

    if (t.length < 3) return [];

    return (db.presentadores || [])
      .filter((p) => p.disponible !== false)
      .filter((p) => {
        const nombre = (p.nombre || '').trim();
        const nombreLower = nombre.toLowerCase();
        if (!nombreLower || nombreLower === titular) return false;
        if (!nombreLower.includes(t)) return false;
        if (fecha && p2ContarRelevosSemanales(db, nombre, fecha) >= 3) return false;
        if (fecha && horaInicio && horaFin && p2ExisteChoqueHorario(db, fecha, horaInicio, horaFin, nombre)) return false;
        const choquePrograma = p2VerificarChoqueHorarioSuplente(db, nombre, fecha, horaInicio, horaFin);
        if (choquePrograma) return false;
        const suplenteExistente = p2VerificarSuplenteExistente(db, nombre, fecha, horaInicio, horaFin);
        if (suplenteExistente) return false;
        return true;
      })
      .map((p) => p.nombre)
      .slice(0, 10);
  }

  function p2MostrarSugerenciasCubridor(nombres) {
    if (!cubridorSugerencias) return;
    cubridorSugerencias.innerHTML = '';
    cubridorActiveIndex = -1;

    if (!nombres.length) {
      cubridorSugerencias.hidden = true;
      return;
    }

    nombres.forEach((nombre, idx) => {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'autocomplete-list__item';
      item.dataset.nombre = nombre;
      item.textContent = nombre;
      item.setAttribute('role', 'option');
      item.addEventListener('click', () => {
        cubridor.value = nombre;
        cubridorSugerencias.hidden = true;
        cubridor.focus();
        p2AutocompletarPresentador(nombre, 'cubridor');
        p2ActualizarSugerenciaProactiva();
        p4ActualizarAvisoCrucesRelevo();
      });
      cubridorSugerencias.appendChild(item);
    });

    const cubridor = document.getElementById('relevo-cubridor');
    if (cubridor) {
      const rect = cubridor.getBoundingClientRect();
      cubridorSugerencias.style.position = 'fixed';
      cubridorSugerencias.style.left = `${rect.left}px`;
      cubridorSugerencias.style.top = `${rect.bottom + 4}px`;
      cubridorSugerencias.style.width = `${rect.width}px`;
      cubridorSugerencias.style.zIndex = '1000';
    }
    cubridorSugerencias.hidden = false;
  }

  function p2OcultarSugerenciasCubridor() {
    if (cubridorSugerencias) cubridorSugerencias.hidden = true;
    cubridorActiveIndex = -1;
  }

  function p2NavegarSugerenciasCubridor(direccion) {
    if (!cubridorSugerencias || cubridorSugerencias.hidden) return;
    const items = [...cubridorSugerencias.querySelectorAll('.autocomplete-list__item')];
    if (!items.length) return;
    cubridorActiveIndex = (cubridorActiveIndex + direccion + items.length) % items.length;
    items.forEach((it, i) => it.classList.toggle('is-active', i === cubridorActiveIndex));
    if (items[cubridorActiveIndex]) items[cubridorActiveIndex].focus();
  }

  function p2SeleccionarSugerenciaCubridor() {
    if (!cubridorSugerencias || cubridorSugerencias.hidden) return false;
    const items = [...cubridorSugerencias.querySelectorAll('.autocomplete-list__item')];
    if (cubridorActiveIndex >= 0 && items[cubridorActiveIndex]) {
      const nombre = items[cubridorActiveIndex].dataset.nombre;
      cubridor.value = nombre;
      cubridorSugerencias.hidden = true;
      cubridor.focus();
      p2AutocompletarPresentador(nombre, 'cubridor');
      p2ActualizarSugerenciaProactiva();
      p4ActualizarAvisoCrucesRelevo();
      return true;
    }
    return false;
  }

  cubridor?.addEventListener('input', (e) => {
    const texto = e.target.value;
    p2AutocompletarPresentador(texto, 'cubridor');
    p2ActualizarSugerenciaProactiva();
    const nombres = p2FiltrarPresentadoresCubridor(texto);
    p2MostrarSugerenciasCubridor(nombres);
  });

  cubridor?.addEventListener('focus', () => {
    const texto = cubridor.value;
    if (texto.trim().length >= 3) {
      const nombres = p2FiltrarPresentadoresCubridor(texto);
      p2MostrarSugerenciasCubridor(nombres);
    }
  });

  cubridor?.addEventListener('blur', (e) => {
    // Delay para permitir click en sugerencia
    setTimeout(() => p2OcultarSugerenciasCubridor(), 150);
  });

  cubridor?.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      p2OcultarSugerenciasCubridor();
      cubridor.blur();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      p2NavegarSugerenciasCubridor(1);
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      p2NavegarSugerenciasCubridor(-1);
      return;
    }
    if (e.key === 'Enter') {
      if (p2SeleccionarSugerenciaCubridor()) {
        e.preventDefault();
      }
      return;
    }
  });

  cubridor?.addEventListener('change', () => {
    const db = p2CargarDB();
    const datos = p2ObtenerDatosFormulario();
    if (!datos.relevo) return;
    const choquePrograma = p2VerificarChoqueHorarioSuplente(db, datos.relevo, datos.fecha, datos.horaInicio, datos.horaFin);
    if (choquePrograma) {
      document.getElementById('conflicto-message').textContent = `${datos.relevo} tiene programado el programa ${choquePrograma.programa}, no puedes ponerlo como reemplazo.`;
      abrirModal('modal-relevo-conflicto');
      cubridor.value = '';
      return;
    }
    const suplenteExistente = p2VerificarSuplenteExistente(db, datos.relevo, datos.fecha, datos.horaInicio, datos.horaFin);
    if (suplenteExistente) {
      document.getElementById('conflicto-message').textContent = `${datos.relevo} ya está cubriendo como reemplazo en ese mismo momento (${suplenteExistente.fecha} ${suplenteExistente.horaInicio}–${suplenteExistente.horaFin}, ${suplenteExistente.programa}), no puede volver a asignarse.`;
      abrirModal('modal-relevo-conflicto');
      cubridor.value = '';
    }
  });

  form.addEventListener('reset', () => window.setTimeout(p2ReiniciarEstadoAutocompletado, 0));

  btnCerrarModal?.addEventListener('click', p2CerrarModalRelevo);
  dialog?.addEventListener('close', () => btnToggleForm?.setAttribute('aria-expanded', 'false'));
  dialog?.addEventListener('click', (event) => {
    if (event.target === dialog) p2CerrarModalRelevo();
  });
  contenedorDias?.addEventListener('click', (event) => {
    const boton = event.target.closest('button[data-action]');
    if (!boton) return;
    if (boton.dataset.action === 'add-relief') {
      try {
        const { minISO } = p2CalcularRangoFechas();
        p2AbrirModalRelevo(boton.dataset.date, false, minISO, true);
      } catch (error) {
        console.error('Error in table add button click:', error);
      }
      return;
    }
    if (boton.dataset.action === 'toggle-day') {
      const tabla = document.getElementById(boton.getAttribute('aria-controls'));
      const abierto = boton.getAttribute('aria-expanded') === 'true';
      boton.setAttribute('aria-expanded', String(!abierto));
      if (tabla) tabla.hidden = abierto;
    }
  });

  btnAplicarSugerencia?.addEventListener('click', () => {
    const selectRelevo = document.getElementById('relevo-cubridor');
    const selectEstado = document.getElementById('relevo-estado');
    if (!p2SugerenciaActual || !selectRelevo) return;

    selectRelevo.value = p2SugerenciaActual;
    p2AutocompletarPresentador(p2SugerenciaActual, 'cubridor');
    if (selectEstado && (!selectEstado.value || selectEstado.value === 'Sin cubrir' || selectEstado.value === 'Pendiente')) {
      selectEstado.value = 'Cubierto';
    }
    p2LimpiarErroresCampos();
    p2OcultarRetroalimentacion();
    p4ActualizarAvisoCrucesRelevo();
  });

  const btnAplicarSugerenciaPaso2 = document.getElementById('btn-aplicar-sugerencia-paso2');
  btnAplicarSugerenciaPaso2?.addEventListener('click', () => {
    const selectRelevo = document.getElementById('relevo-cubridor');
    const selectEstado = document.getElementById('relevo-estado');
    if (!p2SugerenciaActual || !selectRelevo) return;

    selectRelevo.value = p2SugerenciaActual;
    p2AutocompletarPresentador(p2SugerenciaActual, 'cubridor');
    if (selectEstado && (!selectEstado.value || selectEstado.value === 'Sin cubrir' || selectEstado.value === 'Pendiente')) {
      selectEstado.value = 'Cubierto';
    }
    p2LimpiarErroresCampos();
    p2OcultarRetroalimentacion();
    p4ActualizarAvisoCrucesRelevo();
    const sugerenciaPanel = document.getElementById('relevo-sugerencia-paso2');
    if (sugerenciaPanel) sugerenciaPanel.hidden = true;
  });

  btnLimpiar?.addEventListener('click', () => {
    const fecha = document.getElementById('relevo-fecha')?.value || p2FormatearISO(new Date());
    p2LimpiarFormulario();
    document.getElementById('relevo-fecha').value = fecha;
    p2SincronizarCatalogos();
    p2ActualizarHorariosPorCanal();
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    const db = p2CargarDB();
    const datos = p2ObtenerDatosFormulario();
    if (datos.relevo && !p2SuplenteRegistrado(db, datos.relevo)) {
      p2AbrirModalSuplente(datos.relevo, datos.programa, form);
      return;
    }
    const resultadoValidacion = p2ValidarFormulario(datos, db);

    if (!resultadoValidacion.valido) {
      p2MostrarRetroalimentacion(
        'error',
        resultadoValidacion.errores.join(' '),
        resultadoValidacion.sugerencia
      );
      return;
    }

    const crucesHorario = p2ObtenerCrucesRelevo(db, datos);
    const cruceMismaPersona = crucesHorario.find((cruce) => cruce.mismaPersona);
    if (cruceMismaPersona) {
      p2MostrarRetroalimentacion(
        'error',
        `No se puede guardar: el mismo presentador ya tiene un reemplazo el ${cruceMismaPersona.relevo.fecha}, ${cruceMismaPersona.relevo.horaInicio}–${cruceMismaPersona.relevo.horaFin} (${cruceMismaPersona.relevo.programa}).`
      );
      return;
    }
    if (crucesHorario.length > 0) {
      const resumenCruces = crucesHorario.map(({ relevo, mismoPrograma }) =>
        `${relevo.horaInicio}–${relevo.horaFin} · ${relevo.programa}${mismoPrograma ? ' (mismo programa)' : ''}`
      ).join('\n');
      abrirConfirmacionGenerica(
        `Hay otro reemplazo que se cruza en esta fecha:\n${resumenCruces}\n¿Deseas guardar de todas formas?`,
        (confirmado) => {
          if (!confirmado) return;
          
          const crucesProgramacion = p4BuscarCrucesEnVivo(db, datos);
          if (crucesProgramacion.length > 0) {
            abrirConfirmacionGenerica(
              p4FormatearAvisoCruces(datos, crucesProgramacion),
              (confirmado2) => {
                if (!confirmado2) return;
                continuarGuardadoRelevo(datos, form);
              },
              { titulo: 'Advertencia de cruce en vivo', textoConfirmar: 'Continuar', claseConfirmar: 'btn--danger' }
            );
          } else {
            continuarGuardadoRelevo(datos, form);
          }
        },
        { titulo: 'Cruce de horario', textoConfirmar: 'Guardar de todas formas', claseConfirmar: 'btn--danger' }
      );
      return;
    }

    if (datos.relevo) {
      // 1. Validación: choque de horario del suplente en la programación de canales (programa propio)
      const choquePrograma = p2VerificarChoqueHorarioSuplente(db, datos.relevo, datos.fecha, datos.horaInicio, datos.horaFin);
      if (choquePrograma) {
        const mensaje = `${datos.relevo} tiene programado el programa ${choquePrograma.programa}, no puedes ponerlo como reemplazo.`;
        document.getElementById('conflicto-message').textContent = mensaje;
        abrirModal('modal-relevo-conflicto');
        return;
      }

      // 2. Validación: ya asignado como suplente en ese mismo momento
      const suplenteExistente = p2VerificarSuplenteExistente(db, datos.relevo, datos.fecha, datos.horaInicio, datos.horaFin);
      if (suplenteExistente) {
        const mensaje = `${datos.relevo} ya está cubriendo como reemplazo en ese mismo momento (${suplenteExistente.fecha} ${suplenteExistente.horaInicio}–${suplenteExistente.horaFin}, ${suplenteExistente.programa}), no puede volver a asignarse.`;
        document.getElementById('conflicto-message').textContent = mensaje;
        abrirModal('modal-relevo-conflicto');
        return;
      }

      // 3. Sugerencia de equidad semanal
      const sugerenciaEquidad = p2ObtenerSugerenciaEquidad(db, datos);
      if (sugerenciaEquidad) {
        document.getElementById('sugerencia-message').textContent = `Te sugerimos poner a ${sugerenciaEquidad} para que sea equitativo.`;
        const modalSugerencia = document.getElementById('modal-relevo-sugerencia');
        const btnAceptar = document.getElementById('btn-aceptar-sugerencia');
        const btnRechazar = document.getElementById('btn-rechazar-sugerencia');

        const cerrarYSeguir = () => {
          cerrarModal('modal-relevo-sugerencia');
          guardarYcerrar();
        };
        const cerrarYAceptar = () => {
          cerrarModal('modal-relevo-sugerencia');
          datos.relevo = sugerenciaEquidad;
          guardarYcerrar();
        };

        // Limpiar listeners previos
        const nuevoBtnAceptar = btnAceptar.cloneNode(true);
        const nuevoBtnRechazar = btnRechazar.cloneNode(true);
        btnAceptar.parentNode.replaceChild(nuevoBtnAceptar, btnAceptar);
        btnRechazar.parentNode.replaceChild(nuevoBtnRechazar, btnRechazar);

        nuevoBtnAceptar.addEventListener('click', cerrarYAceptar);
        nuevoBtnRechazar.addEventListener('click', cerrarYSeguir);

        abrirModal('modal-relevo-sugerencia');
        return;
      }
    }

    const guardado = p2GuardarRelevoEnCalendario(datos);
    p2MostrarToastGuardado();
    form.reset();
    p2LimpiarErroresCampos();
    p2ReiniciarEstadoAutocompletado();
    p2ConfigurarInputFecha();
    p2RenderizarRelevosSemana();
    p2SincronizarCatalogos();
    p3RenderizarPresentadores();
    p4RenderizarTablaOficial(p4CargarDB());
    p5ActualizarEstadisticas();
    p2OcultarRetroalimentacion();
    p2CerrarModalRelevo();
    const estadoSemana = document.getElementById('weekly-reliefs-status');
    if (estadoSemana) {
      estadoSemana.textContent = `Reemplazo guardado correctamente en ${guardado.resumenUbicacion}.`;
      estadoSemana.hidden = false;
    }
  });

  function guardarYcerrar() {
    const guardado = p2GuardarRelevoEnCalendario(datos);
    p2MostrarToastGuardado();
    form.reset();
    p2LimpiarErroresCampos();
    p2ReiniciarEstadoAutocompletado();
    p2ConfigurarInputFecha();
    p2RenderizarRelevosSemana();
    p2SincronizarCatalogos();
    p3RenderizarPresentadores();
    p4RenderizarTablaOficial(p4CargarDB());
    p5ActualizarEstadisticas();
    p2OcultarRetroalimentacion();
    p2CerrarModalRelevo();
    const estadoSemana = document.getElementById('weekly-reliefs-status');
    if (estadoSemana) {
      estadoSemana.textContent = `Reemplazo guardado correctamente en ${guardado.resumenUbicacion}.`;
      estadoSemana.hidden = false;
    }
    refrescarTodo();
  }

  btnSiguiente?.addEventListener('click', () => {
    if (!p2ValidarPasoRelevo(p2PasoActualRelevo)) return;
    if (p2PasoActualRelevo < 3) {
      p2PasoActualRelevo++;
      p2MostrarPasoRelevo(p2PasoActualRelevo);
    }
  });

  btnAnterior?.addEventListener('click', () => {
    p2OcultarRetroalimentacion();
    if (p2PasoActualRelevo > 1) {
      p2PasoActualRelevo--;
      p2MostrarPasoRelevo(p2PasoActualRelevo);
    }
  });

  // Permitir volver a un paso anterior haciendo clic en su pestana
  form.querySelectorAll('.wizard-step').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.disabled) return;
      const paso = Number(btn.dataset.step);
      if (!Number.isInteger(paso) || paso < 1) return;
      p2PasoActualRelevo = paso;
      p2MostrarPasoRelevo(paso);
    });
  });

  function continuarGuardadoRelevo(datos, form) {
    if (datos.relevo) {
      // 1. Validación: choque de horario del suplente en la programación de canales (programa propio)
      const choquePrograma = p2VerificarChoqueHorarioSuplente(db, datos.relevo, datos.fecha, datos.horaInicio, datos.horaFin);
      if (choquePrograma) {
        const mensaje = `${datos.relevo} tiene programado el programa ${choquePrograma.programa}, no puedes ponerlo como reemplazo.`;
        document.getElementById('conflicto-message').textContent = mensaje;
        abrirModal('modal-relevo-conflicto');
        return;
      }

      // 2. Validación: ya asignado como suplente en ese mismo momento
      const suplenteExistente = p2VerificarSuplenteExistente(db, datos.relevo, datos.fecha, datos.horaInicio, datos.horaFin);
      if (suplenteExistente) {
        const mensaje = `${datos.relevo} ya está cubriendo como reemplazo en ese mismo momento (${suplenteExistente.fecha} ${suplenteExistente.horaInicio}–${suplenteExistente.horaFin}, ${suplenteExistente.programa}), no puede volver a asignarse.`;
        document.getElementById('conflicto-message').textContent = mensaje;
        abrirModal('modal-relevo-conflicto');
        return;
      }

      // 3. Sugerencia de equidad semanal
      const sugerenciaEquidad = p2ObtenerSugerenciaEquidad(db, datos);
      if (sugerenciaEquidad) {
        document.getElementById('sugerencia-message').textContent = `Te sugerimos poner a ${sugerenciaEquidad} para que sea equitativo.`;
        const modalSugerencia = document.getElementById('modal-relevo-sugerencia');
        const btnAceptar = document.getElementById('btn-aceptar-sugerencia');
        const btnRechazar = document.getElementById('btn-rechazar-sugerencia');

        const cerrarYSeguir = () => {
          cerrarModal('modal-relevo-sugerencia');
          guardarYcerrar();
        };
        const cerrarYAceptar = () => {
          cerrarModal('modal-relevo-sugerencia');
          datos.relevo = sugerenciaEquidad;
          guardarYcerrar();
        };

        // Limpiar listeners previos
        const nuevoBtnAceptar = btnAceptar.cloneNode(true);
        const nuevoBtnRechazar = btnRechazar.cloneNode(true);
        btnAceptar.parentNode.replaceChild(nuevoBtnAceptar, btnAceptar);
        btnRechazar.parentNode.replaceChild(nuevoBtnRechazar, btnRechazar);

        nuevoBtnAceptar.addEventListener('click', cerrarYAceptar);
        nuevoBtnRechazar.addEventListener('click', cerrarYSeguir);

        abrirModal('modal-relevo-sugerencia');
        return;
      }
    }
    guardarYcerrar();
  }

  // Bot�n toggle "Ver todos" / "Ver menos" en la secci�n de reemplazos recientes
  const btnVerTodos = document.getElementById('btn-ver-todos-relevos');

  function toggleVerTodosRelevos() {
    const cont = document.getElementById('relevos-recientes-list');
    const empty = document.getElementById('relevos-recientes-empty');
    const seccion = document.querySelector('.relevos-recientes');

    if (!cont || !seccion) {
      console.warn('[toggle] No se encontr� #relevos-recientes-list o #relevos-recientes en el DOM');
      return;
    }

    const modoActual = btnVerTodos.dataset.modo || 'recientes';
    console.log('[toggle] modoActual:', modoActual);

    if (modoActual === 'todos') {
      // Volver a mostrar solo los 2 m�s recientes
      if (typeof renderizarRelevosRecientes === 'function') {
        renderizarRelevosRecientes();
      }
      btnVerTodos.dataset.modo = 'recientes';
      btnVerTodos.textContent = 'Ver todos los reemplazos';
      return;
    }

    // Modo 'recientes': mostrar TODOS los relevos ordenados descendente
    const box = document.getElementById('search-results-container');
    if (box) box.hidden = true;

    const relevos = (appState.db && appState.db.relevos) || [];
    console.log('[toggle] Total relevos en DB:', relevos.length);

    const ordenados = [...relevos].sort((a, b) => {
      if (b.fecha !== a.fecha) return b.fecha.localeCompare(a.fecha);
      return (b.horaInicio || '').localeCompare(b.horaInicio || '');
    });

    cont.replaceChildren();

    if (ordenados.length === 0) {
      cont.hidden = true;
      if (empty) empty.hidden = false;
      seccion.hidden = false;
      btnVerTodos.dataset.modo = 'recientes';
      btnVerTodos.textContent = 'Ver todos los reemplazos';
      return;
    }

    cont.hidden = false;
    if (empty) empty.hidden = true;

    const tpl = document.getElementById('template-relevo-card');
    let creadas = 0;
    ordenados.forEach((rel) => {
      let card;
      try {
        card = typeof crearTarjetaRelevo === 'function'
          ? crearTarjetaRelevo(rel, tpl)
          : null;
      } catch (e) {
        console.error('[toggle] Error creando tarjeta:', e, rel);
        card = null;
      }
      if (!card) {
        card = document.createElement('div');
        card.textContent = rel.fecha + ' � ' + rel.programa + ' � ' + rel.titular;
        card.style.padding = '12px';
        card.style.border = '1px solid #e5e7eb';
        card.style.borderRadius = '8px';
        card.style.marginBottom = '12px';
        card.style.background = '#fff';
      }
      cont.appendChild(card);
      creadas++;
    });
    console.log('[toggle] Tarjetas creadas:', creadas);

    btnVerTodos.dataset.modo = 'todos';
    btnVerTodos.textContent = 'Ver menos reemplazos';
    seccion.hidden = false;
  }

  btnVerTodos?.addEventListener('click', toggleVerTodosRelevos);
  try { renderizarRelevosRecientes(); } catch (e) { console.warn('renderizarRelevosRecientes (inicializarParte2) failed:', e); }
}

document.addEventListener('DOMContentLoaded', inicializarParte2AgregarRelevo);




