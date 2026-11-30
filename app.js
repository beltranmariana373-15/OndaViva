// Estado y localStorage
const STORAGE_KEY = 'ondaVivaBitacoraRelevos_v3';
const LEGACY_STORAGE_KEY = 'ondaVivaBitacoraRelevos_v2';
const DATA_WIPE_KEY = 'ondaVivaDatosEliminados';

// CONFIGURACIÓN DE FIREBASE
const firebaseConfig = {
  apiKey: "AIzaSyD0OImDmUj3a-yczcSoMXUmRtvvJPwQ_zs",
  authDomain: "onda-viva-1a370.firebaseapp.com",
  projectId: "onda-viva-1a370",
  storageBucket: "onda-viva-1a370.firebasestorage.app",
  messagingSenderId: "234509049370",
  appId: "1:234509049370:web:8e55a398cc791f2f7d7ba3",
  measurementId: "G-DDLM1DJYJR"
};

// FIREBASE: RUTA COMPARTIDA Y REFERENCIA (Cloud Firestore — colección OndaViva, documento OndaViva)
let firebaseDbRef = null;
let firebaseListo = false;
let firebaseEscuchando = false;

try {
  if (typeof firebase === 'undefined') throw new Error('SDK DE FIREBASE NO CARGADO');
  firebase.initializeApp(firebaseConfig);
  const db = firebase.firestore();
  firebaseDbRef = db.collection('OndaViva').doc('OndaViva');
  firebaseListo = true;
} catch (err) {
  console.warn('Firebase no disponible, la app sigue sin conexión:', err);
}

const MESES_NOMBRE = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
];

const DIAS_SEMANA_CORTOS = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'];

const INITIAL_STATE_TEMPLATE = {
  recorridoCompletado: false,
  anios: [],
  schemaVersion: 3,
  channels: [],
  notasEspeciales: [],
  programas: [],
  presentadores: [],
  relevos: [],
};

const appState = {
  db: null,
  nav: {
    seccion: 'seccion-inicio',
    nivel: 'years',
    anio: null,
    mes: null,
    fecha: null
  },
  confirmCallback: null,
  confirmGenericCallback: null,
  alertGenericCallback: null,
  confirmGenericBtnClass: 'btn--danger'
};

function clonarPlantilla() {
  return JSON.parse(JSON.stringify(INITIAL_STATE_TEMPLATE));
}

function ordenarAniosAsc(listaAnios) {
  return [...new Set(listaAnios.map(Number).filter(Number.isInteger))].sort((a, b) => a - b);
}

// APLICA LOS DATOS RECIBIDOS DE FIREBASE AL ESTADO Y REPINTA TODA LA VISTA
function asegurarListenerNuevoRelevo() {
  const btnToggleForm = document.getElementById('btn-toggle-relevo-form');
  if (!btnToggleForm || btnToggleForm.dataset.relevoBound === '1') return;
  btnToggleForm.addEventListener('click', () => {
    try {
      p2SincronizarCatalogos();
      const hoy = new Date();
      const fechaISO = p2FormatearISO(hoy);
      const { minISO } = p2CalcularRangoFechas(hoy);
      p2AbrirModalRelevo(fechaISO, false, minISO);
    } catch (error) {
      console.error('Error in main toggle button click:', error);
    }
  });
  btnToggleForm.dataset.relevoBound = '1';
}

function aplicarDatosFirebase(datos) {
  if (!datos) {
    appState.db = clonarPlantilla();
    refrescarTodo();
    asegurarListenerNuevoRelevo();
    return;
  }

  const siguiente = {
    ...clonarPlantilla(),
    ...datos,
    schemaVersion: 3,
    anios: ordenarAniosAsc(Array.isArray(datos.anios) ? datos.anios : []),
    relevos: Array.isArray(datos.relevos)
      ? datos.relevos.map((relevo) => ({
        ...relevo,
        estado: p2ObtenerEstadoValido(relevo.estado) || 'Pendiente'
      }))
      : []
  };

  if (JSON.stringify(siguiente) === JSON.stringify(appState.db)) return;
  appState.db = p4NormalizarDB(siguiente);
  refrescarTodo();
  asegurarListenerNuevoRelevo();
}



function cargarDB() {
  // PRIMERO: Cargar desde localStorage (inmediato, síncrono, funciona offline)
  try {
    const local = localStorage.getItem(STORAGE_KEY);
    if (local) {
      const parsed = JSON.parse(local);
      appState.db = p4NormalizarDB({
        ...clonarPlantilla(),
        ...parsed,
        anios: ordenarAniosAsc(Array.isArray(parsed.anios) ? parsed.anios : []),
        relevos: Array.isArray(parsed.relevos)
          ? parsed.relevos.map((relevo) => ({
              ...relevo,
              estado: p2ObtenerEstadoValido(relevo.estado) || 'Pendiente'
            }))
          : []
      });
      refrescarTodo();
      console.log('[DB] Datos cargados desde localStorage');
    } else {
      appState.db = clonarPlantilla();
    }
  } catch (e) {
    console.warn('[DB] Error leyendo localStorage:', e);
    appState.db = clonarPlantilla();
  }

  // SEGUNDO: Intentar Firebase (asíncrono, sobrescribe si hay datos más nuevos)
  if (!firebaseListo) {
    console.log('[DB] Firebase no disponible, usando solo localStorage');
    return;
  }
  if (firebaseEscuchando) return;
  firebaseEscuchando = true;

  try {
    firebaseDbRef.onSnapshot((snapshot) => {
      if (snapshot.exists) {
        aplicarDatosFirebase(snapshot.data());
      }
    }, (err) => {
      firebaseEscuchando = false;
      console.warn('[DB] Firebase rechazó la lectura (revisa las reglas de Cloud Firestore):', err);
    });
  } catch (err) {
    firebaseEscuchando = false;
    console.warn('[DB] Firebase no pudo escuchar la ruta compartida:', err);
  }
}



function guardarDB() {
  if (!appState.db) return;

  // LOCALSTORAGE: Siempre guardar (rápido, confiable, funciona offline)
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(appState.db));
  } catch (e) {
    console.warn('[DB] Error guardando en localStorage:', e);
  }

  // FIREBASE: Si está disponible
  if (firebaseListo) {
    firebaseDbRef.set(appState.db).catch((e) => {
      console.warn('[DB] Firebase no pudo guardar (revisa las reglas de Cloud Firestore):', e);
    });
  }
  avisarCambioCompartido();
}



// SINCRONIZACIÓN EN VIVO ENTRE PESTAÑAS/VENTANAS
// TODOS LEEN Y ESCRIBEN SOBRE LA MISMA CLAVE COMPARTIDA
const SYNC_CHANNEL_NAME = 'ondaVivaSync';
let syncChannel = null;


function recargarDatosCompartidos(origen) {
  // FUENTE DE VERDAD: Firebase (si está disponible y tiene datos)
  if (firebaseListo && firebaseDbRef) {
    firebaseDbRef.get().then((snapshot) => {
      if (snapshot.exists) {
        aplicarDatosFirebase(snapshot.data());
        return;
      }
      // Si no existe documento en Firebase, caer a localStorage
      cargarDesdeLocalStorage();
    }).catch((e) => {
      console.warn('[DB] Recarga desde Firebase falló, usando localStorage:', e);
      cargarDesdeLocalStorage();
    });
    return;
  }
  // Firebase no disponible: usar localStorage directamente
  cargarDesdeLocalStorage();
}

function cargarDesdeLocalStorage() {
  try {
    const local = localStorage.getItem(STORAGE_KEY);
    if (local) {
      const parsed = JSON.parse(local);
      aplicarDatosFirebase({
        ...clonarPlantilla(),
        ...parsed,
        anios: ordenarAniosAsc(Array.isArray(parsed.anios) ? parsed.anios : []),
        relevos: Array.isArray(parsed.relevos)
          ? parsed.relevos.map((relevo) => ({
              ...relevo,
              estado: p2ObtenerEstadoValido(relevo.estado) || 'Pendiente'
            }))
          : []
      });
      console.log('[DB] Datos recargados desde localStorage (origen:', origen + ')');
    } else {
      refrescarTodo();
    }
  } catch (e) {
    console.warn('[DB] Error recargando desde localStorage:', e);
    refrescarTodo();
  }
}



function inicializarSincronizacionAlmacenamiento() {
  // CAMBIOS DE ALMACENAMIENTO ENTRE PESTAÑAS
  window.addEventListener('storage', (event) => {
    if (event.key === STORAGE_KEY || event.key === DATA_WIPE_KEY) {
      recargarDatosCompartidos('storage');
    }
  });

  // CANAL DE SINCRONIZACIÓN MISMO ORIGEN
  try {
    if ('BroadcastChannel' in window) {
      syncChannel = new BroadcastChannel(SYNC_CHANNEL_NAME);
      syncChannel.onmessage = () => recargarDatosCompartidos('canal');
    }
  } catch (e) { console.warn('BroadcastChannel no disponible:', e); }

  // REVISIÓN AL ENFOCAR O ACTIVAR LA PESTAÑA
  window.addEventListener('focus', () => recargarDatosCompartidos('focus'));
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') recargarDatosCompartidos('visible');
  });
}



// AVISO DE CAMBIO A OTRAS PESTAÑAS TRAS GUARDAR
function avisarCambioCompartido() {
  try { syncChannel?.postMessage({ tipo: 'cambio' }); } catch (e) { /* IGNORAR */ }
}



function borrarTodoYReiniciar() {
  abrirConfirmacion(
    '¿Deseas borrar todos los datos guardados y reiniciar la bitácora desde cero?',
    () => {
      localStorage.removeItem(STORAGE_KEY);
      appState.db = clonarPlantilla();
      appState.db.recorridoCompletado = false;
      appState.nav = {
        seccion: 'seccion-inicio',
        nivel: 'years',
        anio: null,
        mes: null,
        fecha: null
      };
      guardarDB();
      refrescarTodo();
      limpiarFiltrosBusqueda();
      cambiarNivel('years');
    }
  );
}

// Utilidades de fecha y tiempo
function fechaDesdeISO(isoStr) {
  const [y, m, d] = isoStr.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function fechaAISO(anio, mes1a12, dia) {
  return `${anio}-${String(mes1a12).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

function hoyISO() {
  const ahora = new Date();
  return fechaAISO(ahora.getFullYear(), ahora.getMonth() + 1, ahora.getDate());
}

function horaAMinutos(hhmm) {
  if (!hhmm || !hhmm.includes(':')) return -1;
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function obtenerRelevosDelDia(fechaISO) {
  return appState.db.relevos.filter((r) => r.fecha === fechaISO);
}

function obtenerClaveSemanaISO(fechaISO) {
  const f = fechaDesdeISO(fechaISO);
  const utc = new Date(Date.UTC(f.getFullYear(), f.getMonth(), f.getDate()));
  const diaNum = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - diaNum);
  const inicioAnio = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const numSemana = Math.ceil((((utc - inicioAnio) / 86400000) + 1) / 7);
  return `${utc.getUTCFullYear()}-W${String(numSemana).padStart(2, '0')}`;
}

// Modales y confirmaciones
function abrirModal(id) {
  const el = document.getElementById(id);
  if (!el) return;
  if (typeof el.showModal === 'function') {
    if (!el.open) el.showModal();
  } else {
    el.setAttribute('open', '');
  }
}

function cerrarModal(id) {
  const el = document.getElementById(id);
  if (!el) return;
  if (typeof el.close === 'function') {
    if (el.open) el.close();
  } else {
    el.removeAttribute('open');
  }
}

function abrirConfirmacion(mensaje, callback) {
  const msgEl = document.getElementById('confirm-delete-message');
  if (msgEl) msgEl.textContent = mensaje;
  appState.confirmCallback = callback;
  abrirModal('modal-confirm-delete');
}

// Funciones para modales genéricos (reemplazan window.confirm y window.alert)
function abrirConfirmacionGenerica(mensaje, callback, opciones = {}) {
  const titleEl = document.getElementById('confirm-generic-title');
  const msgEl = document.getElementById('confirm-generic-message');
  const okBtn = document.getElementById('btn-confirm-generic-ok');
  const cancelBtn = document.getElementById('btn-confirm-generic-cancel');
  
  if (titleEl) titleEl.textContent = opciones.titulo || 'Confirmar acción';
  if (msgEl) msgEl.textContent = mensaje;
  if (okBtn) okBtn.textContent = opciones.textoConfirmar || 'Confirmar';
  if (cancelBtn) cancelBtn.textContent = opciones.textoCancelar || 'Cancelar';
  
  // Guardar callback y opciones de estilo del botón
  appState.confirmGenericCallback = callback;
  appState.confirmGenericBtnClass = opciones.claseConfirmar || 'btn--danger';
  
  if (okBtn) {
    okBtn.className = `btn ${appState.confirmGenericBtnClass}`;
  }
  
  abrirModal('modal-confirm-generic');
}

function abrirAlertaGenerica(mensaje, callback, opciones = {}) {
  const titleEl = document.getElementById('alert-generic-title');
  const msgEl = document.getElementById('alert-generic-message');
  const okBtn = document.getElementById('btn-alert-generic-ok');
  
  if (titleEl) titleEl.textContent = opciones.titulo || 'Aviso';
  if (msgEl) msgEl.textContent = mensaje;
  if (okBtn) okBtn.textContent = opciones.textoOk || 'Entendido';
  
  appState.alertGenericCallback = callback;
  
  abrirModal('modal-alert-generic');
}

function inicializarModalesConfirmacion() {
  document.getElementById('btn-cancel-delete')?.addEventListener('click', () => {
    appState.confirmCallback = null;
    cerrarModal('modal-confirm-delete');
  });

  document.getElementById('btn-confirm-delete')?.addEventListener('click', () => {
    const fn = appState.confirmCallback;
    appState.confirmCallback = null;
    cerrarModal('modal-confirm-delete');
    if (typeof fn === 'function') fn();
  });

  // Modal genérico de confirmación
  document.getElementById('btn-confirm-generic-cancel')?.addEventListener('click', () => {
    appState.confirmGenericCallback = null;
    cerrarModal('modal-confirm-generic');
  });

  document.getElementById('btn-confirm-generic-ok')?.addEventListener('click', () => {
    const fn = appState.confirmGenericCallback;
    appState.confirmGenericCallback = null;
    cerrarModal('modal-confirm-generic');
    if (typeof fn === 'function') fn(true);
  });

  // Modal genérico de alerta
  document.getElementById('btn-alert-generic-ok')?.addEventListener('click', () => {
    const fn = appState.alertGenericCallback;
    appState.alertGenericCallback = null;
    cerrarModal('modal-alert-generic');
    if (typeof fn === 'function') fn();
  });

  // Modal de choque de horario para suplente
  document.getElementById('btn-cerrar-conflicto')?.addEventListener('click', () => {
    cerrarModal('modal-relevo-conflicto');
  });

  // Cerrar modal de sugerencia al hacer click en el backdrop
  document.getElementById('modal-relevo-conflicto')?.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) cerrarModal('modal-relevo-conflicto');
  });
  document.getElementById('modal-relevo-sugerencia')?.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) cerrarModal('modal-relevo-sugerencia');
  });
  
  // Cerrar modales genéricos al hacer click en backdrop
  document.getElementById('modal-confirm-generic')?.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) {
      appState.confirmGenericCallback = null;
      cerrarModal('modal-confirm-generic');
    }
  });
  document.getElementById('modal-alert-generic')?.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) {
      appState.alertGenericCallback = null;
      cerrarModal('modal-alert-generic');
    }
  });

  // Modal: programa inexistente al guardar horario
  document.getElementById('modal-programa-inexistente')?.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) cerrarModal('modal-programa-inexistente');
  });
  document.getElementById('btn-programa-inexistente-cancel')?.addEventListener('click', () => {
    cerrarModal('modal-programa-inexistente');
  });
}

// Atajo y boton eliminar
function crearEstadoVacio() {
  return {
    recorridoCompletado: false,
    historialPresentadoresBorrado: true,
    anios: [],
    schemaVersion: 3,
    channels: [],
    programas: [],
    presentadores: [],
    relevos: [],
    notasEspeciales: []
  };
}

function inicializarBorradoTotal() {
  const panel = document.getElementById('delete-all-panel');
  const btnDelete = document.getElementById('btn-delete-all');
  const btnClose = document.getElementById('btn-close-delete-all');
  const feedback = document.getElementById('delete-all-feedback');

  const estaEditando = (target) => {
    if (!(target instanceof Element)) return false;
    return target.closest('input, textarea, select, [contenteditable="true"]') !== null;
  };

  document.addEventListener('keydown', (event) => {
    if (!event.ctrlKey || event.metaKey || event.key.toLowerCase() !== 'e') return;
    if (estaEditando(event.target)) return;
    event.preventDefault();
    if (panel) panel.hidden = !panel.hidden;
  });

  btnClose?.addEventListener('click', () => {
    if (panel) panel.hidden = true;
  });

  btnDelete?.addEventListener('click', () => {
    abrirConfirmacionGenerica(
      '¿Estás seguro de que quieres borrar toda la información? Se eliminarán reemplazos, presentadores, programas, canales y notas.',
      (confirmado) => {
        if (!confirmado) return;
        borrarTodaLaInformacion();

        if (panel) panel.hidden = true;
        if (feedback) {
          feedback.hidden = false;
          window.setTimeout(() => {
            feedback.hidden = true;
          }, 4000);
        }
      },
      { titulo: 'Borrar toda la información', textoConfirmar: 'Sí, borrar todo', claseConfirmar: 'btn--danger' }
    );
  });
}

// Borrar toda la informacion
function borrarTodaLaInformacion() {
  if (firebaseListo) {
    firebaseDbRef.set(crearEstadoVacio());
  }
  // Limpiar localStorage también
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch (e) {
    console.warn('[DB] Error limpiando localStorage:', e);
  }
  appState.db = crearEstadoVacio();
  appState.nav = {
    seccion: 'seccion-inicio',
    nivel: 'years',
    anio: null,
    mes: null,
    fecha: null
  };

  cerrarModal('modal-tour-prompt');
  limpiarFiltrosBusqueda();
  seleccionarSeccion('seccion-inicio');
  cambiarNivel('years');

  document.getElementById('form-agregar-relevo')?.reset();
  document.getElementById('form-schedule-block')?.reset();
  refrescarTodo();

  const statsMes = document.getElementById('stats-mes');
  const statsAnio = document.getElementById('stats-anio');
  if (statsMes) statsMes.value = '';
  if (statsAnio) statsAnio.value = String(new Date().getFullYear());
p5ActualizarEstadisticas();
}


function obtenerPasosTour() {
  if (appState.tour.modo === 'profundo') {
    return RECORRIDO_PROFUNDO[appState.tour.seccionProfunda] || null;
  }
  return RECORRIDO_SUPERFICIAL;
}
function pintarPasoTour() {
  // OBTENER PASOS Y PASO ACTUAL
  const pasos = obtenerPasosTour();
  if (!pasos || pasos.length === 0) {
    terminarTour();
    return;
  }
  if (appState.tour.paso >= pasos.length || appState.tour.paso < 0) {
    terminarTour();
    return;
  }

  const pasoData = pasos[appState.tour.paso];
  if (pasoData.section) seleccionarSeccion(pasoData.section);

  // ABRIR FORMULARIO EN PASO AVATAR
  if (pasoData.avatar) {
    try {
      p3CambiarModoFormulario('individual');
      p3MostrarModalPresentador(null);
    } catch (e) {}
    tourFormPresentadorAbierto = true;
    document.getElementById('btn-toggle-avatar-editor')?.focus();
  } else if (tourFormPresentadorAbierto) {
    try { p3CerrarModalPresentador(); } catch (e) {}
    tourFormPresentadorAbierto = false;
  }



  // REFERENCIAS DOM Y UI
  const highlight = document.getElementById('tour-highlight');
  const tooltip = document.getElementById('tour-tooltip');
  const counter = document.getElementById('tour-step-counter');
  const title = document.getElementById('tour-step-title');
  const desc = document.getElementById('tour-step-description');
  const btnPrev = document.getElementById('btn-tour-prev');
  const btnNext = document.getElementById('btn-tour-next');
  const btnFinish = document.getElementById('btn-tour-finish');

  if (counter) counter.textContent = `Paso ${appState.tour.paso + 1} de ${pasos.length}`;
  if (title) title.textContent = pasoData.titulo;
  if (desc) desc.textContent = pasoData.texto;

  if (btnPrev) btnPrev.disabled = appState.tour.paso === 0;
  const ultimo = appState.tour.paso === pasos.length - 1;
  if (btnNext) btnNext.hidden = ultimo;
  if (btnFinish) btnFinish.hidden = !ultimo;



  // OBTENER OBJETIVO Y SCROLL AL TARGET
  const target = pasoData.selector ? document.querySelector(pasoData.selector) : null;
  let rect = null;
  if (target) {
    target.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' });
    rect = target.getBoundingClientRect();
  }



  // HIGHLIGHT SOBRE EL ELEMENTO OBJETIVO
  if (highlight) {
    if (target && rect) {
      highlight.style.display = '';
      highlight.style.top = `${rect.top - 4}px`;
      highlight.style.left = `${rect.left - 4}px`;
      highlight.style.width = `${rect.width + 8}px`;
      highlight.style.height = `${rect.height + 8}px`;
    } else {
      highlight.style.display = 'none';
    }
  }



  // POSICIONAR TOOLTIP CERCA DEL TARGET
  if (tooltip) {
    const margin = 24;
    tooltip.style.bottom = 'auto';
    tooltip.style.height = 'auto';
    const tooltipWidth = Math.min(420, window.innerWidth - margin * 2);
    tooltip.style.maxHeight = '80vh';
    const tooltipHeight = tooltip.offsetHeight || 220;
    let top;
    let left;

    if (target && rect) {
      let t = rect.bottom + 12;
      let l = rect.left;
      if (t + tooltipHeight + margin > window.innerHeight) {
        t = rect.top - tooltipHeight - 12;
      }
      if (t < margin) {
        t = margin;
      }
      if (l + tooltipWidth + margin > window.innerWidth) {
        l = window.innerWidth - tooltipWidth - margin;
      }
      if (l < margin) {
        l = margin;
      }
      top = t;
      left = l;
    } else {
      top = Math.max(margin, (window.innerHeight - tooltipHeight) / 2);
      left = Math.max(margin, (window.innerWidth - tooltipWidth) / 2);
    }

    if (top + tooltipHeight + margin > window.innerHeight) {
      top = Math.max(margin, window.innerHeight - tooltipHeight - margin);
    }
    if (top < margin) {
      top = margin;
    }
    if (left + tooltipWidth + margin > window.innerWidth) {
      left = window.innerWidth - tooltipWidth - margin;
    }
    if (left < margin) {
      left = margin;
    }
    tooltip.style.top = `${top}px`;
    tooltip.style.left = `${left}px`;
    tooltip.style.transform = 'none';
  }
}

// Navbar y navegacion de secciones
function inicializarNavbar() {
  const toggleBtn = document.getElementById('btn-menu-toggle');
  const menu = document.getElementById('navbar-menu');
  const navbar = document.querySelector('.navbar');
  const container = document.querySelector('.navbar__container');
  const nav = document.querySelector('.navbar__nav');
  if (menu && menu.dataset.navBound === '1') return;
  const buttons = document.querySelectorAll('[data-section-target]');
  const brand = document.querySelector('.navbar__brand');

  let actualizandoNavbar = false;
  const actualizarColapso = () => {
    if (actualizandoNavbar || !navbar || !container || !nav) return;
    actualizandoNavbar = true;
    navbar.classList.remove('navbar--collapsed');
    void container.offsetWidth;
    const desborda = container.scrollWidth > container.clientWidth + 1;
    const nuevo = desborda;
    if (nuevo) navbar.classList.add('navbar--collapsed');
    else navbar.classList.remove('navbar--collapsed');
    if (!nuevo) menu?.classList.remove('is-open');
    actualizandoNavbar = false;
  };

  if (typeof ResizeObserver === 'function' && container) {
    const ro = new ResizeObserver(actualizarColapso);
    ro.observe(container);
    ro.observe(nav);
  }
  window.addEventListener('resize', actualizarColapso);
  actualizarColapso();
  setTimeout(actualizarColapso, 100);

  toggleBtn?.addEventListener('click', () => {
    const abierto = toggleBtn.getAttribute('aria-expanded') === 'true';
    toggleBtn.setAttribute('aria-expanded', String(!abierto));
    menu?.classList.toggle('is-open', !abierto);
  });

  // MAS OPCIONES
  const moreBtn = document.getElementById('btn-more-options');
  const moreMenu = document.getElementById('more-options-menu');
  const moreItem = moreBtn?.closest('.navbar__item--more');
  const cerrarMore = () => {
    if (!moreMenu || moreMenu.hidden) return;
    moreMenu.hidden = true;
    moreBtn?.setAttribute('aria-expanded', 'false');
    moreItem?.classList.remove('is-open');
  };
  const alternarMore = () => {
    if (!moreMenu) return;
    if (moreMenu.hidden) {
      moreMenu.hidden = false;
      moreBtn?.setAttribute('aria-expanded', 'true');
      moreItem?.classList.add('is-open');
    } else {
      cerrarMore();
    }
  };
  moreBtn?.addEventListener('click', (e) => {
    e.stopPropagation();
    alternarMore();
  });
  document.addEventListener('click', (e) => {
    if (!moreItem?.contains(e.target)) cerrarMore();
  });

  buttons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const targetId = btn.getAttribute('data-section-target');
      seleccionarSeccion(targetId);
      cerrarMore();
      if (menu?.classList.contains('is-open')) {
        menu.classList.remove('is-open');
        toggleBtn?.setAttribute('aria-expanded', 'false');
      }
    });
  });

  brand?.addEventListener('click', (e) => {
    e.preventDefault();
    seleccionarSeccion('seccion-inicio');
    cambiarNivel('years');
  });

  if (menu) menu.dataset.navBound = '1';
}

// HISTORIAL DE NAVEGACION (boton "Atras" del navegador/celular)
let restaurandoDesdeHistorial = false;
let pushHistorialPendiente = null;

function obtenerEstadoNavegacion() {
  const n = appState.nav;
  return {
    seccion: n.seccion,
    nivel: n.nivel,
    anio: n.anio,
    mes: n.mes,
    fecha: n.fecha
  };
}

function estadosNavegacionIguales(a, b) {
  return !!a && !!b
    && a.seccion === b.seccion
    && a.nivel === b.nivel
    && a.anio === b.anio
    && a.mes === b.mes
    && a.fecha === b.fecha;
}

// Registra el estado actual en el historial, colapsando varias llamadas
// sincronas en una sola entrada (evita duplicados al navegar).
function registrarEstadoHistorial() {
  if (restaurandoDesdeHistorial) return;
  if (pushHistorialPendiente) return;
  pushHistorialPendiente = setTimeout(() => {
    pushHistorialPendiente = null;
    if (restaurandoDesdeHistorial) return;
    const estado = obtenerEstadoNavegacion();
    if (estadosNavegacionIguales(history.state && history.state.nav, estado)) return;
    history.pushState({ ondaViva: true, nav: estado }, '');
  }, 0);
}

function aplicarEstadoNavegacion(estado) {
  const base = { seccion: 'seccion-inicio', nivel: 'years', anio: null, mes: null, fecha: null };
  const destino = { ...base, ...(estado || {}) };
  appState.nav.seccion = destino.seccion;
  appState.nav.nivel = destino.nivel;
  appState.nav.anio = destino.anio ?? null;
  appState.nav.mes = destino.mes ?? null;
  appState.nav.fecha = destino.fecha ?? null;
  seleccionarSeccion(appState.nav.seccion, { sinHistorial: true });
  cambiarNivel(appState.nav.nivel, { sinHistorial: true });
}

window.addEventListener('popstate', (e) => {
  restaurandoDesdeHistorial = true;
  try {
    const estado = e.state && e.state.ondaViva ? e.state.nav : null;
    aplicarEstadoNavegacion(estado);
  } finally {
    restaurandoDesdeHistorial = false;
  }
});

function seleccionarSeccion(seccionId, opciones = {}) {
  appState.nav.seccion = seccionId;

  document.querySelectorAll('.app-section').forEach((sec) => {
    const activa = sec.id === seccionId;
    sec.hidden = !activa;
    sec.classList.toggle('is-active', activa);
  });

  document.querySelectorAll('[data-section-target]').forEach((btn) => {
    const activa = btn.getAttribute('data-section-target') === seccionId;
    btn.classList.toggle('is-active', activa);
    if (activa) {
      btn.setAttribute('aria-current', 'page');
    } else {
      btn.removeAttribute('aria-current');
    }
  });

  // MARCAR MAS OPCIONES COMO ACTIVO
  const moreBtnActivo = document.getElementById('btn-more-options');
  if (moreBtnActivo) {
    const activoEnMore = !!document.querySelector('#more-options-menu [data-section-target].is-active');
    moreBtnActivo.classList.toggle('is-active', activoEnMore);
    if (activoEnMore) moreBtnActivo.setAttribute('aria-current', 'page');
    else moreBtnActivo.removeAttribute('aria-current');
  }

  if (seccionId === 'seccion-canales') {
    try { p4cfRenderCanalesList(); } catch (e) { console.warn('p4cfRenderCanalesList failed:', e); }
    p4cfAplicarResaltadoConfigPendiente();
  }
  if (seccionId === 'seccion-relevos') {
    try { p2RenderizarRelevosSemana(); } catch (e) { console.warn('p2RenderizarRelevosSemana failed:', e); }
    const guiada = document.getElementById('guiada-bienvenida-relevos');
    if (guiada) guiada.hidden = true;
  }
  if (seccionId === 'seccion-inicio') {
    try { p4ActualizarMonitores(); } catch (e) { console.warn('p4ActualizarMonitores failed:', e); }
  }
  if (seccionId === 'seccion-administracion') {
    try { admRenderizarDetalleBorrado(); admRenderizarPapelera(); } catch (e) { console.warn('admRenderizar failed:', e); }
  }
  if (seccionId === 'seccion-anio-detalle') {
    ajustarTopHeaderAnio();
  }

  if (!opciones.sinHistorial) registrarEstadoHistorial();
}

// Relevos por año
function inicializarControlAnios() {
  const btnAdd = document.getElementById('btn-add-year-card');
  const btnCancel = document.getElementById('btn-cancel-add-year');
  const formAdd = document.getElementById('form-add-year');
  const inputYear = document.getElementById('input-new-year');
  const grid = document.getElementById('years-grid');

  btnAdd?.addEventListener('click', () => {
    if (inputYear) inputYear.value = '';
    abrirModal('modal-add-year');
    inputYear?.focus();
  });

  btnCancel?.addEventListener('click', () => {
    cerrarModal('modal-add-year');
  });

  formAdd?.addEventListener('submit', (e) => {
    e.preventDefault();
    const anio = Number(inputYear?.value);
    if (!Number.isInteger(anio) || anio < 1900 || anio > 9999) {
      abrirAlertaGenerica('Por favor, escribe un año correcto (entre 1900 y 9999).');
      return;
    }

    if (!appState.db.anios.includes(anio)) {
      appState.db.anios = ordenarAniosAsc([...appState.db.anios, anio]);
      guardarDB();
      refrescarTodo();
    }

    cerrarModal('modal-add-year');
    renderizarVistaAnios();
  });

  grid?.addEventListener('click', (e) => {
    const delBtn = e.target.closest('[data-action="delete-year"]');
    if (delBtn) {
      e.stopPropagation();
      const anioBorrar = Number(delBtn.getAttribute('data-year'));
      admConfirmarBorrarAnio(anioBorrar);
      return;
    }

    const selBtn = e.target.closest('[data-action="select-year"]');
    if (selBtn) {
      appState.nav.anio = Number(selBtn.getAttribute('data-year'));
      appState.nav.mes = null;
      appState.nav.fecha = null;
      cambiarNivel('year-detail');
    }
  });
}

function renderizarVistaAnios() {
  const grid = document.getElementById('years-grid');
  const addCard = document.getElementById('btn-add-year-card');
  if (!grid || !addCard) return;

  appState.db.anios = ordenarAniosAsc(appState.db.anios);
  grid.querySelectorAll('.year-card[data-year]').forEach((el) => el.remove());

  appState.db.anios.forEach((anio) => {
    const cantidad = appState.db.relevos.filter((r) => r.fecha.startsWith(`${anio}-`)).length;
    const card = document.createElement('article');
    card.className = 'year-card';
    card.dataset.year = String(anio);
    card.innerHTML = `
      <button type="button" class="year-card__select" data-action="select-year" data-year="${anio}">
        <span class="year-card__number">${anio}</span>
        <span class="year-card__meta">${cantidad} reemplazo${cantidad === 1 ? '' : 's'}</span>
      </button>
      <button
        type="button"
        class="year-card__delete"
        data-action="delete-year"
        data-year="${anio}"
        aria-label="Eliminar año ${anio}"
        title="Eliminar año"
      >&times;</button>
    `;
    grid.insertBefore(card, addCard);
  });
}

// Relevos por meses
function renderizarVistaMeses(anio) {
  const grid = document.getElementById('months-grid');
  if (!grid) return;
  grid.innerHTML = '';

  for (let idx = 0; idx < 12; idx++) {
    const mesNum = idx + 1;
    const offsetInicio = (new Date(anio, idx, 1).getDay() + 6) % 7;
    const diasMes = new Date(anio, mesNum, 0).getDate();
    const prefijoMes = `${anio}-${String(mesNum).padStart(2, '0')}-`;
    const relevosMes = appState.db.relevos.filter((relevo) => relevo.fecha.startsWith(prefijoMes));
    const diasConRelevos = new Set(relevosMes.map((relevo) => relevo.fecha)).size;

    let celdas = '';
    for (let b = 0; b < offsetInicio; b++) {
      celdas += `<span class="mini-calendar__cell mini-calendar__cell--empty" aria-hidden="true"></span>`;
    }

    for (let d = 1; d <= diasMes; d++) {
      const iso = fechaAISO(anio, mesNum, d);
      const tiene = obtenerRelevosDelDia(iso).length > 0;
      const cls = tiene ? ' has-relevo is-underlined' : '';
      celdas += `<span class="mini-calendar__cell${cls}" data-date="${iso}" title="${iso}">${d}</span>`;
    }

    const card = document.createElement('article');
    card.className = 'month-card';
    card.dataset.month = String(mesNum);
    card.innerHTML = `
      <header class="month-card__header">
        <h3 class="month-card__title">${MESES_NOMBRE[idx]} ${anio}</h3>
        <button type="button" class="btn btn--primary btn--sm month-card__add-relevo" data-mes="${mesNum}" data-anio="${anio}" aria-label="Agregar reemplazo en ${MESES_NOMBRE[idx]} ${anio}">+ Agregar reemplazo</button>
      </header>
      <p class="month-card__summary">${relevosMes.length} reemplazo${relevosMes.length === 1 ? '' : 's'} · ${diasConRelevos} día${diasConRelevos === 1 ? '' : 's'} con registros</p>
      <div class="mini-calendar__weekdays">
        ${DIAS_SEMANA_CORTOS.map((wd) => `<span class="mini-calendar__weekday">${wd}</span>`).join('')}
      </div>
      <div class="mini-calendar__grid">${celdas}</div>
    `;

    card.addEventListener('click', (e) => {
      const cell = e.target.closest('.mini-calendar__cell[data-date]');
      if (cell) {
        if (obtenerRelevosDelDia(cell.dataset.date).length === 0) {
          mostrarVentanaSinRelevos(cell.dataset.date);
          return;
        }
        appState.nav.mes = mesNum;
        appState.nav.fecha = cell.dataset.date;
        cambiarNivel('day-detail');
      }
    });

    // Botón para agregar reemplazo en el mes
    card.querySelector('.month-card__add-relevo')?.addEventListener('click', (e) => {
      e.stopPropagation();
      try {
        const { minISO } = p2CalcularRangoFechas();
        // Usar el primer día del mes como fecha por defecto
        const fechaDefault = `${anio}-${String(mesNum).padStart(2, '0')}-01`;
        p2AbrirModalRelevo(fechaDefault, false, minISO);
      } catch (error) {
        console.error('Error in month card add button click:', error);
      }
    });

    grid.appendChild(card);
  }
}

// Detalle del año: muestra todos los meses con sus días
function renderizarDetalleAnio(anio) {
  const content = document.getElementById('anio-detalle-content');
  const titleEl = document.getElementById('anio-detalle-title');
  const btnAddAnioDetalle = document.getElementById('btn-add-relevo-anio-detalle');
  if (!content) return;

  if (titleEl) titleEl.textContent = String(anio);
  content.innerHTML = '';

  // Botón de agregar reemplazo en el header del año siempre visible
  if (btnAddAnioDetalle) {
    btnAddAnioDetalle.hidden = false;
  }

  const grid = document.createElement('div');
  grid.className = 'anio-detalle-grid';
  content.appendChild(grid);

  for (let idx = 0; idx < 12; idx++) {
    const mesNum = idx + 1;
    const offsetInicio = (new Date(anio, idx, 1).getDay() + 6) % 7;
    const diasMes = new Date(anio, mesNum, 0).getDate();
    const prefijoMes = `${anio}-${String(mesNum).padStart(2, '0')}-`;
    const relevosMes = appState.db.relevos.filter((relevo) => relevo.fecha.startsWith(prefijoMes));
    const diasConRelevos = new Set(relevosMes.map((relevo) => relevo.fecha)).size;

    let celdas = '';
    for (let b = 0; b < offsetInicio; b++) {
      celdas += `<span class="mini-calendar__cell mini-calendar__cell--empty" aria-hidden="true"></span>`;
    }

    for (let d = 1; d <= diasMes; d++) {
      const iso = fechaAISO(anio, mesNum, d);
      const tiene = obtenerRelevosDelDia(iso).length > 0;
      const cls = tiene ? ' has-relevo is-underlined' : '';
      celdas += `<span class="mini-calendar__cell${cls}" data-date="${iso}" title="${iso}">${d}</span>`;
    }

    const card = document.createElement('article');
    card.className = 'month-card';
    card.dataset.month = String(mesNum);
    card.innerHTML = `
      <header class="month-card__header">
        <h3 class="month-card__title">${MESES_NOMBRE[idx]} ${anio}</h3>
        <button type="button" class="btn btn--primary btn--sm month-card__add-relevo" data-mes="${mesNum}" data-anio="${anio}" aria-label="Agregar reemplazo en ${MESES_NOMBRE[idx]} ${anio}">+ Agregar reemplazo</button>
      </header>
      <p class="month-card__summary">${relevosMes.length} reemplazo${relevosMes.length === 1 ? '' : 's'} · ${diasConRelevos} día${diasConRelevos === 1 ? '' : 's'} con registros</p>
      <div class="mini-calendar__weekdays">
        ${DIAS_SEMANA_CORTOS.map((wd) => `<span class="mini-calendar__weekday">${wd}</span>`).join('')}
      </div>
      <div class="mini-calendar__grid">${celdas}</div>
    `;

    card.addEventListener('click', (e) => {
      const cell = e.target.closest('.mini-calendar__cell[data-date]');
      if (cell) {
        if (obtenerRelevosDelDia(cell.dataset.date).length === 0) {
          mostrarVentanaSinRelevos(cell.dataset.date);
          return;
        }
        appState.nav.mes = mesNum;
        appState.nav.fecha = cell.dataset.date;
        cambiarNivel('day-detail');
      }
    });

    // Botón para agregar reemplazo en el mes
    card.querySelector('.month-card__add-relevo')?.addEventListener('click', (e) => {
      e.stopPropagation();
      try {
        const { minISO } = p2CalcularRangoFechas();
        const fechaDefault = `${anio}-${String(mesNum).padStart(2, '0')}-01`;
        p2AbrirModalRelevo(fechaDefault, false, minISO);
      } catch (error) {
        console.error('Error in year detail month card add button click:', error);
      }
    });

    grid.appendChild(card);
  }
}

// Detalle del dia
function renderizarDetalleDia(fechaISO) {
  const title = document.getElementById('day-detail-title');
  const list = document.getElementById('day-relevos-list');
  const tpl = document.getElementById('template-relevo-card');
  if (!list) return;

  list.querySelectorAll('.relevo-card, .empty-state').forEach((el) => el.remove());

  const items = obtenerRelevosDelDia(fechaISO);
  const fecha = fechaDesdeISO(fechaISO);
  const fechaTexto = fecha.toLocaleDateString('es-ES', {
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  });
  if (title) title.textContent = `Reemplazos del ${fechaTexto} (${items.length})`;
  if (items.length === 0) {
    const vacio = document.createElement('p');
    vacio.className = 'empty-state';
    vacio.textContent = 'No hay reemplazos registrados para este día.';
    list.appendChild(vacio);
    return;
  }

  items.forEach((rel) => {
    list.appendChild(crearTarjetaRelevo(rel, tpl));
  });
}

// VENTANA FLOTANTE: DÍA SIN RELEVOS
function mostrarVentanaSinRelevos(fechaISO) {
  const msg = document.getElementById('dia-sin-relevos-message');
  const btnAdd = document.getElementById('btn-dia-sin-relevos-add');
  const btnClose = document.getElementById('btn-dia-sin-relevos-close');
  const puedeAgregar = p2EstaFechaEnRango(fechaISO);

  if (msg) {
    msg.textContent = puedeAgregar
      ? 'No hay reemplazos en esta fecha.'
      : 'No hay reemplazos en esta fecha, y es una fecha alejada de la actual, por lo que no podrás agregar un reemplazo.';
  }

  if (btnAdd) {
    btnAdd.hidden = !puedeAgregar;
    btnAdd.onclick = () => {
      try {
        cerrarModal('modal-dia-sin-relevos');
        const { minISO } = p2CalcularRangoFechas();
        p2AbrirModalRelevo(fechaISO, false, minISO, true);
      } catch (error) {
        console.error('Error in dia-sin-relevos add button click:', error);
      }
    };
  }

  if (btnClose) btnClose.onclick = () => cerrarModal('modal-dia-sin-relevos');

  abrirModal('modal-dia-sin-relevos');
}

// Nueva función para renderizar el detalle del día en la sección independiente
function renderizarDetalleDiaNuevaSeccion(fechaISO) {
  const content = document.getElementById('dia-detalle-content');
  const tpl = document.getElementById('template-relevo-card');
  if (!content) return;

  content.innerHTML = '';

  const items = obtenerRelevosDelDia(fechaISO);
  const fecha = fechaDesdeISO(fechaISO);
  const fechaTexto = fecha.toLocaleDateString('es-ES', {
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  });
  const puedeAgregar = p2EstaFechaEnRango(fechaISO);

  const header = document.createElement('header');
  header.className = 'dia-detalle__header';
  header.innerHTML = `
    <h3>Reemplazos del ${fechaTexto} (${items.length})</h3>
    ${puedeAgregar ? `<button type="button" id="btn-add-relevo-dia-detalle" class="btn btn--primary btn--sm">+ Registrar reemplazo en este día</button>` : ''}
  `;
  content.appendChild(header);

  const list = document.createElement('div');
  list.className = 'relevos-detail-list';
  content.appendChild(list);

  header.querySelector('#btn-add-relevo-dia-detalle')?.addEventListener('click', () => {
    try {
      const { minISO } = p2CalcularRangoFechas();
      p2AbrirModalRelevo(fechaISO, false, minISO, true);
    } catch (error) {
      console.error('Error in dia-detalle add button click:', error);
    }
  });

  if (items.length === 0) {
    const vacio = document.createElement('p');
    vacio.className = 'empty-state';
    vacio.textContent = puedeAgregar
      ? 'No hay reemplazos registrados para este día.'
      : 'No hay reemplazos en esta fecha, y es una fecha alejada de la actual, por lo que no podrás agregar un reemplazo.';
    list.appendChild(vacio);
    return;
  }

  items.forEach((rel) => {
    list.appendChild(crearTarjetaRelevo(rel, tpl));
  });
}

function crearTarjetaRelevo(relevo, tpl) {
  let card;
  if (tpl && tpl.content) {
    card = tpl.content.firstElementChild.cloneNode(true);
  } else {
    card = document.createElement('article');
    card.className = 'relevo-card';
    card.innerHTML = `
      <header class="relevo-card__header">
        <div class="relevo-card__program-info">
          <span class="relevo-card__date" data-field="fecha"></span>
          <h4 class="relevo-card__program" data-field="programa"></h4>
          <span class="relevo-card__schedule" data-field="horario"></span>
        </div>
        <span class="relevo-card__status" data-field="estado"></span>
      </header>
      <div class="relevo-card__body">
        <dl class="relevo-card__details">
          <div class="relevo-card__detail-item"><dt>Locutor principal:</dt><dd data-field="titular"></dd></div>
          <div class="relevo-card__detail-item"><dt>Quien cubre:</dt><dd data-field="relevo"></dd></div>
          <div class="relevo-card__detail-item"><dt>Motivo:</dt><dd data-field="motivo"></dd></div>
          <div class="relevo-card__detail-item relevo-card__detail-item--full"><dt>Observaciones:</dt><dd data-field="observaciones"></dd></div>
        </dl>
      </div>
      <footer class="relevo-card__actions">
        <select class="form-control form-control--status" data-action="change-state" aria-label="Estado del relevo">
          <option value="Cubierto">Cubierto</option>
          <option value="Pendiente">Pendiente</option>
          <option value="Sin cubrir">Sin cubrir</option>
        </select>
        <button type="button" class="btn btn--secondary btn--sm" data-action="edit-relevo">Editar</button>
        <button type="button" class="btn btn--outline btn--sm" data-action="suggest-relevo">Sugerir reemplazo</button>
        <button type="button" class="btn btn--danger btn--sm" data-action="delete-relevo">Eliminar</button>
      </footer>
    `;
  }

  card.dataset.relevoId = relevo.id;
  card.querySelector('[data-field="fecha"]').textContent = relevo.fecha;
  card.querySelector('[data-field="programa"]').textContent = relevo.programa;
  card.querySelector('[data-field="horario"]').textContent = `${relevo.horaInicio} - ${relevo.horaFin}`;
  const estado = p2ObtenerEstadoValido(relevo.estado) || 'Pendiente';
  const estadoBadge = card.querySelector('[data-field="estado"]');
  estadoBadge.textContent = estado;
  estadoBadge.dataset.status = estado.toLocaleLowerCase().replace(' ', '-');
  card.querySelector('[data-field="titular"]').textContent = relevo.titular;
  card.querySelector('[data-field="relevo"]').textContent = relevo.relevo || 'Sin asignar';
  card.querySelector('[data-field="motivo"]').textContent = relevo.motivo || 'No especificado';
  card.querySelector('[data-field="observaciones"]').textContent = relevo.observaciones || 'Sin observaciones';

  const editable = puedeEditarRelevo(relevo.fecha);

  const estadoSelect = card.querySelector('[data-action="change-state"]');
  if (estadoSelect) {
    estadoSelect.value = estado;
    estadoSelect.disabled = !editable;
    estadoSelect.setAttribute('aria-label', `Estado de ${relevo.programa} del ${relevo.fecha}`);
    estadoSelect.addEventListener('change', () => p2ActualizarEstadoRelevo(relevo.id, estadoSelect.value));
  }

  const btnEditarRelevo = card.querySelector('[data-action="edit-relevo"]');
  if (btnEditarRelevo) {
    btnEditarRelevo.disabled = !editable;
    btnEditarRelevo.addEventListener('click', () => {
      editarRelevo(relevo.id);
    });
  }

  const btnSugerirRelevo = card.querySelector('[data-action="suggest-relevo"]');
  if (btnSugerirRelevo) {
    btnSugerirRelevo.disabled = !editable;
  }

  btnSugerirRelevo?.addEventListener('click', () => {
    const candidato = sugerirRelevo(relevo);
    if (!candidato) {
      abrirAlertaGenerica('No hay presentadores libres esta semana. Cada uno ya tiene el máximo de 3 reemplazos asignados.');
      return;
    }
    abrirConfirmacionGenerica(`Sugerencia disponible: ${candidato}. ¿Deseas asignarlo a este reemplazo?`, (confirmado) => {
      if (confirmado) {
        relevo.relevo = candidato;
        guardarDB();
        refrescarTodo();
      }
    });
  });

  card.querySelector('[data-action="delete-relevo"]')?.addEventListener('click', () => {
    admConfirmarBorrarRelevo(relevo);
  });

  return card;
}

function actualizarVistasVisibles() {
  refrescarTodo();
}

function refrescarTodo() {
  p2SincronizarCatalogos();
  p3SincronizarSelectoresParte2(p3CargarDB());
  p3RenderizarPresentadores();
  p4SincronizarSelectoresFranja(p4CargarDB());
  p4RenderizarTablaOficial(p4CargarDB());
  p4RenderizarNotasEspeciales(p4CargarDB());
  p4cfRenderCanalesList();
  p4cfSincronizarBotonConfigInicial();
  p4ActualizarMonitores();
  p5ActualizarEstadisticas();
  renderizarVistaAnios();
  if (appState.nav.fecha && appState.nav.nivel === 'day-detail') {
    renderizarDetalleDiaNuevaSeccion(appState.nav.fecha);
  }
  if (appState.nav.anio && appState.nav.nivel === 'year-detail') {
    renderizarDetalleAnio(appState.nav.anio);
  }
  p2RenderizarRelevosSemana();
  const resBox = document.getElementById('search-results-container');
  if (resBox && !resBox.hidden) ejecutarBusquedaMultifiltro();
  admRenderizarDetalleBorrado();
  admRenderizarPapelera();
  p4cfRenderGrilla();
  poblarSelectProgramaFiltro();
  mostrarAlertasPendientesHoyManana();
}

// Sincronizar estado de relevo
function p2ActualizarEstadoRelevo(relevoId, estado) {
  const estadoValido = p2ObtenerEstadoValido(estado);
  if (!estadoValido) return;
  const relevo = appState.db.relevos.find((item) => item.id === relevoId);
  if (!relevo) return;
  relevo.estado = estadoValido;
  guardarDB();
  refrescarTodo();
}

// Breadcrumbs y jerarquia
function cambiarNivel(nivel, opciones = {}) {
  if (nivel === 'years') {
    appState.nav.anio = null;
    appState.nav.mes = null;
    appState.nav.fecha = null;
  } else if (nivel === 'months') {
    appState.nav.mes = null;
    appState.nav.fecha = null;
  } else if (nivel === 'year-detail') {
    appState.nav.mes = null;
    appState.nav.fecha = null;
  }
  appState.nav.nivel = nivel;

  const hierarchyViews = {
    years: document.getElementById('view-years'),
    months: document.getElementById('view-months')
  };

  Object.entries(hierarchyViews).forEach(([clave, el]) => {
    if (!el) return;
    const activa = clave === nivel;
    el.hidden = !activa;
    el.classList.toggle('is-active', activa);
  });

  const seccionDiaDetalle = document.getElementById('seccion-dia-detalle');
  const seccionAnioDetalle = document.getElementById('seccion-anio-detalle');
  const seccionRelevos = document.getElementById('seccion-relevos');
  const bloqueAgregarRelevo = document.getElementById('bloque-agregar-relevo');

  // Las subvistas de Relevos SOLO deben mostrarse cuando la seccion activa
  // es Relevos. Si la seccion activa es otra (Inicio, Canales, Locutores,
  // Respaldo...), se ocultan todas para que "Relevos" nunca se cuele.
  const seccionActivaEsRelevos = appState.nav.seccion === 'seccion-relevos';

  const ocultarSubvistasRelevos = () => {
    if (seccionDiaDetalle) {
      seccionDiaDetalle.hidden = true;
      seccionDiaDetalle.classList.remove('is-active');
    }
    if (seccionAnioDetalle) {
      seccionAnioDetalle.hidden = true;
      seccionAnioDetalle.classList.remove('is-active');
    }
    if (seccionRelevos) {
      seccionRelevos.hidden = true;
      seccionRelevos.classList.remove('is-active');
    }
    if (bloqueAgregarRelevo) bloqueAgregarRelevo.hidden = true;
  };

  if (!seccionActivaEsRelevos) {
    ocultarSubvistasRelevos();
  } else if (nivel === 'day-detail') {
    if (seccionDiaDetalle) {
      seccionDiaDetalle.hidden = false;
      seccionDiaDetalle.classList.add('is-active');
    }
    if (seccionRelevos) {
      seccionRelevos.hidden = true;
      seccionRelevos.classList.remove('is-active');
    }
    if (seccionAnioDetalle) {
      seccionAnioDetalle.hidden = true;
      seccionAnioDetalle.classList.remove('is-active');
    }
    if (bloqueAgregarRelevo) bloqueAgregarRelevo.hidden = true;
    if (appState.nav.fecha) {
      renderizarDetalleDiaNuevaSeccion(appState.nav.fecha);
    }
  } else if (nivel === 'year-detail') {
    if (seccionAnioDetalle) {
      seccionAnioDetalle.hidden = false;
      seccionAnioDetalle.classList.add('is-active');
    }
    if (seccionRelevos) {
      seccionRelevos.hidden = true;
      seccionRelevos.classList.remove('is-active');
    }
    if (seccionDiaDetalle) {
      seccionDiaDetalle.hidden = true;
      seccionDiaDetalle.classList.remove('is-active');
    }
    if (bloqueAgregarRelevo) bloqueAgregarRelevo.hidden = true;
    if (appState.nav.anio) {
      renderizarDetalleAnio(appState.nav.anio);
    }
  } else {
    if (seccionDiaDetalle) {
      seccionDiaDetalle.hidden = true;
      seccionDiaDetalle.classList.remove('is-active');
    }
    if (seccionAnioDetalle) {
      seccionAnioDetalle.hidden = true;
      seccionAnioDetalle.classList.remove('is-active');
    }
    if (seccionRelevos) {
      seccionRelevos.hidden = false;
      seccionRelevos.classList.add('is-active');
    }
    if (bloqueAgregarRelevo) bloqueAgregarRelevo.hidden = false;
  }

  if (nivel === 'years') renderizarVistaAnios();
  if (nivel === 'months' && appState.nav.anio) renderizarVistaMeses(appState.nav.anio);

  renderizarBreadcrumbs();

  if (!opciones.sinHistorial) registrarEstadoHistorial();
}

function renderizarBreadcrumbs() {
  const list = document.getElementById('breadcrumbs-list');
  if (!list) return;

  const { nivel, anio, mes, fecha } = appState.nav;
  const subtitle = document.getElementById('hierarchy-subtitle');
  const pasos = [{ label: 'Años', level: 'years' }];

  if (subtitle) {
    if (nivel === 'years') subtitle.textContent = 'Selecciona un año para consultar sus reemplazos.';
    if (nivel === 'year-detail') subtitle.textContent = `Meses y días de ${anio}. Selecciona un día para ver sus reemplazos.`;
    if (nivel === 'day-detail' && fecha) {
      subtitle.textContent = 'Consulta los reemplazos registrados para esta fecha.';
    }
  }

  if (anio && ['year-detail', 'day-detail'].includes(nivel)) {
    pasos.push({ label: String(anio), level: 'year-detail' });
  }
  if (mes && nivel === 'day-detail') {
    pasos.push({ label: MESES_NOMBRE[mes - 1], level: 'months' });
  }
  if (fecha && nivel === 'day-detail') {
    pasos.push({ label: `Día ${Number(fecha.split('-')[2])}`, level: 'day-detail' });
  }

  list.innerHTML = pasos
    .map((p, idx) => {
      const actual = idx === pasos.length - 1;
      return `
        <li class="breadcrumbs__item">
          <button
            type="button"
            class="breadcrumbs__link${actual ? ' is-current' : ''}"
            data-crumb="${p.level}"
            ${actual ? 'aria-current="page"' : ''}
          >${p.label}</button>
        </li>
      `;
    })
    .join('');

  list.querySelectorAll('[data-crumb]').forEach((btn) => {
    btn.addEventListener('click', () => {
      cambiarNivel(btn.getAttribute('data-crumb'));
    });
  });
}

// Buscador multifiltro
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
  const searchPanel = seccionRelevos.querySelector('.search-panel');
  const btnToggle = document.getElementById('btn-toggle-relevo-form');
  if (!seccionRelevos || !bloqueAgregarRelevo) {
    throw new Error('No se encontró la sección de relevos o el bloque para agregar relevos.');
  }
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
    const btns = document.querySelectorAll('[data-section-target]');
    if (btns.length > 0 && !btns[0].onclick) {
      try { inicializarNavbar(); } catch (e) { console.warn('inicializarNavbar fallback failed:', e); }
    }
  }, 100);
});

// Parte 2: Agregar relevos
const P2_STORAGE_KEY = 'ondaVivaBitacoraRelevos_v3';

const P2_MESES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
];

const P2_DEFAULT_DB = {
  recorridoCompletado: false,
  anios: [],
  // PRESENTADORES INICIALES (VACÍO, SIN SEED)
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
let p2ModoVista = 'bars';
let p2TipoGrafica = 'barras';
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
  fn('weekly-reliefs-chart', filas, fmt);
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

// SUMA MESES CON AJUSTE DE DÍA (EVITA DESBORDE)
function p2SumarMeses(fecha, delta) {
  const dia = fecha.getDate();
  const d = new Date(fecha.getFullYear(), fecha.getMonth(), 1);
  d.setMonth(d.getMonth() + delta);
  const ultimoDia = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
  d.setDate(Math.min(dia, ultimoDia));
  return d;
}

// CALCULA RANGO: DESDE 1 MES ATRÁS HASTA 2 MESES ADELANTE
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
    if (canal.offWeekday === new Date(fechaISO).getDay()) continue;
    const semanaKey = '1';
    if (typeof p4cfNormalizeChannel === 'function') p4cfNormalizeChannel(canal);
    const cells = canal.weeks?.[semanaKey]?.cells || {};
    const intervalos = p4cfIntervalosDeCanal(canal);
    for (const intervalo of intervalos) {
      const diaKey = ['domingo','lunes','martes','miercoles','jueves','viernes','sabado'][new Date(fechaISO).getDay()];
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
  const inicioSemana = new Date(fechaISO);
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
      return !(
        datos.fecha
        && datos.horaInicio
        && datos.horaFin
        && p2ExisteChoqueHorario(db, datos.fecha, datos.horaInicio, datos.horaFin, nombre)
      );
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
      sugText.textContent = `Quien cubre sugerido: ${sugerencia}`;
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
    sugerenciaTexto.textContent = `Quien cubre sugerido: ${sugerencia}`;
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
  const emptyEl = document.getElementById('weekly-reliefs-empty');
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
        const btnEditar = document.createElement('button');
        btnEditar.type = 'button';
        btnEditar.className = 'btn btn--secondary btn--sm';
        btnEditar.textContent = 'Editar';
        btnEditar.disabled = !puedeEditarRelevo(rel.fecha);
        btnEditar.addEventListener('click', () => editarRelevo(rel.id));
        const btnBorrar = document.createElement('button');
        btnBorrar.type = 'button';
        btnBorrar.className = 'btn btn--danger btn--sm';
        btnBorrar.textContent = 'Borrar';
        btnBorrar.addEventListener('click', () => admConfirmarBorrarRelevo(rel));
        accionesTd.append(btnEditar, btnBorrar);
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

  if (emptyEl) {
    emptyEl.hidden = relevos.length > 0;
    // Botón para agregar reemplazo cuando la semana está vacía
    const btnAddWeeklyEmpty = document.getElementById('btn-add-relevo-weekly-empty');
    if (btnAddWeeklyEmpty) {
      btnAddWeeklyEmpty.onclick = () => {
        try {
          const { minISO } = p2CalcularRangoFechas();
          p2AbrirModalRelevo(p2FormatearISO(new Date()), false, minISO);
        } catch (error) {
          console.error('Error in weekly empty add button click:', error);
        }
      };
    }
  }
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

  // Mostrar sugerencia solo en el paso 2
  const sugerenciaPanel = document.getElementById('relevo-sugerencia-paso2');
  if (sugerenciaPanel) {
    if (paso === 2 && p2SugerenciaActual) {
      const texto = document.getElementById('relevo-sugerencia-texto-paso2');
      if (texto) texto.textContent = `Quien cubre sugerido: ${p2SugerenciaActual}`;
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
      p2MarcarErrorCampo('relevo-hora-inicio-error', 'relevo-canal', 'Selecciona un canal.');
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



  selectHoraInicio?.addEventListener('change', p2AutocompletarDesdeFranja);
  cubridor?.addEventListener('input', () => p2AutocompletarPresentador(cubridor.value, 'cubridor'));
  cubridor?.addEventListener('input', p2ActualizarSugerenciaProactiva);
  cubridor?.addEventListener('change', p2ActualizarSugerenciaProactiva);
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
    if (selectEstado && (!selectEstado.value || selectEstado.value === 'Sin cubrir' || selectEstado.value === 'Pendiente')) {
      selectEstado.value = 'Cubierto';
    }
    p2LimpiarErroresCampos();
    p2OcultarRetroalimentacion();
    p4ActualizarAvisoCrucesRelevo();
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
  }

}

document.addEventListener('DOMContentLoaded', inicializarParte2AgregarRelevo);


// Parte 3: Presentadores y programas
const P3_STORAGE_KEY = 'ondaVivaBitacoraRelevos_v3';

// PRESENTADORES POR DEFECTO (VACÍO, SIN SEED)
const P3_PRESENTADORES_DEFECTO = [];

const P3_BASE_DB = {
  recorridoCompletado: false,
  anios: [],
  historialPresentadoresBorrado: false,
  programasCatalogoMigrado: false,
  programas: [],
  presentadores: [],
  relevos: []
};

let p3PresentadorEditandoId = null;
let p3AvatarEditadoManualmente = false;
let p3PresentadorModalTrigger = null;
let p3PresentadorModalBorrador = false;
let p3ProgramaEditandoId = null;
let p3ProgramaModalTrigger = null;
let p3PresentadoresMostrarTodos = false;
let p3ProgramasMostrarTodos = false;
let p3PresentadoresIndiceRotacion = 0;
let p3ProgramasIndiceRotacion = 0;
let p3PresentadoresTimerRotacion = null;
let p3ProgramasTimerRotacion = null;
let p3TarjetasExpandidas = 0;
let p3RotacionPausadaPorHover = false;
let p3ListenersRotacionAgregados = false;

function p3RotacionEstaPausada() {
  return p3RotacionPausadaPorHover || p3TarjetasExpandidas > 0;
}

function p3CerrarOtrasTarjetas(tipo, cardExcluida) {
  const selectores = tipo === 'programas' ? '.program-card.is-expanded' : '.presenter-card.is-expanded';
  document.querySelectorAll(selectores).forEach((otra) => {
    if (otra === cardExcluida) return;
    const otroToggle = otra.querySelector(tipo === 'programas' ? '.program-card__toggle' : '.presenter-card__toggle');
    const otrosDetalles = otra.querySelector(tipo === 'programas' ? '.program-card__details' : '.presenter-card__details');
    if (otroToggle && otroToggle.getAttribute('aria-expanded') === 'true') {
      otroToggle.setAttribute('aria-expanded', 'false');
    }
    if (otrosDetalles) otrosDetalles.hidden = true;
    otra.classList.remove('is-expanded');
  });
}

// Capas SVG del avatar
const P3_AVATAR_DEFAULT = {
  fondo: 'crema',
  piel: 'dorado',
  ojos: 'clasicos',
  expresion: 'sonrisa',
  cabello: 'corto',
  colorCabello: '#633600',
  accesorio: 'audifonos',
  estilo: 'monocromatico',
  colorNeutro: '#633600',
  monoRosa: false,
  aretes: false
};

const P3_AVATAR_DEFAULT_ANTERIOR = {
  fondo: 'crema',
  piel: 'dorado',
  ojos: 'clasicos',
  expresion: 'sonrisa',
  cabello: 'corto',
  colorCabello: '#633600',
  accesorio: 'audifonos',
  estilo: 'personalizado',
  colorNeutro: '#633600',
  monoRosa: false,
  aretes: false
};

const P3_AVATAR_CAPAS = {
  fondos: {
    crema: '<rect width="160" height="160" rx="28" fill="#FFEDB9"/><circle cx="126" cy="31" r="20" fill="#FFFFFF" opacity=".38"/>',
    amarillo: '<rect width="160" height="160" rx="28" fill="#FFCB56"/><circle cx="30" cy="128" r="24" fill="#FFFFFF" opacity=".3"/>',
    melocoton: '<rect width="160" height="160" rx="28" fill="#FFA259"/><circle cx="124" cy="32" r="23" fill="#FFEDB9" opacity=".55"/>',
    coral: '<rect width="160" height="160" rx="28" fill="#FF7E7E"/><circle cx="31" cy="31" r="22" fill="#FFFFFF" opacity=".28"/>'
  },
  pieles: {
    clara: '#F6D7BC',
    dorado: '#E8B887',
    canela: '#C9875C',
    profundo: '#8D543D'
  },
  ojos: {
    clasicos: '<g fill="#29231D"><ellipse cx="65" cy="78" rx="3.3" ry="4.3"/><ellipse cx="95" cy="78" rx="3.3" ry="4.3"/></g><g fill="#FFFFFF"><circle cx="66" cy="76.5" r="1.1"/><circle cx="96" cy="76.5" r="1.1"/></g>',
    alegres: '<g fill="none" stroke="#29231D" stroke-width="3.5" stroke-linecap="round"><path d="M56 79 Q64 70 72 79"/><path d="M88 79 Q96 70 104 79"/></g>',
    grandes: '<g><ellipse cx="65" cy="78" rx="7" ry="9" fill="#FFFFFF" stroke="#633600" stroke-width="1.5"/><ellipse cx="95" cy="78" rx="7" ry="9" fill="#FFFFFF" stroke="#633600" stroke-width="1.5"/><circle cx="66" cy="79" r="3.2" fill="#29231D"/><circle cx="96" cy="79" r="3.2" fill="#29231D"/></g>',
    lentes: '<g><ellipse cx="65" cy="78" rx="7" ry="8" fill="#FFFFFF" stroke="#29231D" stroke-width="2.5"/><ellipse cx="95" cy="78" rx="7" ry="8" fill="#FFFFFF" stroke="#29231D" stroke-width="2.5"/><circle cx="66" cy="79" r="2.7" fill="#29231D"/><circle cx="96" cy="79" r="2.7" fill="#29231D"/><path d="M72 77 Q80 73 88 77" fill="none" stroke="#29231D" stroke-width="2.5" stroke-linecap="round"/></g>'
  },
  expresiones: {
    sonrisa: '<path d="M67 99 Q80 110 93 99" fill="none" stroke="#8A3D38" stroke-width="3" stroke-linecap="round"/>',
    carcajada: '<ellipse cx="80" cy="101" rx="12" ry="10" fill="#8A3D38"/><path d="M71 99 Q80 94 89 99 Q86 104 80 104 Q74 104 71 99" fill="#FFFFFF"/>',
    neutral: '<path d="M70 101 H90" fill="none" stroke="#8A3D38" stroke-width="3" stroke-linecap="round"/>',
    asombro: '<ellipse cx="80" cy="101" rx="5" ry="7" fill="#8A3D38"/><ellipse cx="80" cy="98" rx="2" ry="1.5" fill="#FFFFFF" opacity=".8"/>'
  },
  cabellos: {
    corto: {
      atras: '<path d="M40 78 Q34 37 62 28 Q91 17 113 40 Q125 54 120 83 L112 94 L47 93Z" fill="__COLOR__"/>',
      frente: '<path d="M43 69 Q43 34 71 31 Q98 27 116 49 Q104 45 94 53 Q81 44 70 57 Q57 51 43 69Z" fill="__COLOR__"/>'
    },
    ondas: {
      atras: '<path d="M42 77 Q34 39 61 29 Q93 17 114 42 Q128 61 119 96 Q113 103 107 94 Q100 108 93 96 Q84 108 77 96 Q68 108 61 96 Q52 104 48 93Z" fill="__COLOR__"/>',
      frente: '<path d="M43 68 Q45 34 73 31 Q100 28 116 52 Q105 48 97 55 Q86 47 77 57 Q67 49 58 63 Q50 58 43 68Z" fill="__COLOR__"/>'
    },
    recogido: {
      atras: '<path d="M111 51 Q139 45 136 72 Q134 91 119 96 L110 87Z" fill="__COLOR__"/><path d="M42 77 Q37 39 64 29 Q94 19 114 42 Q125 57 119 85 L110 94 L48 93Z" fill="__COLOR__"/>',
      frente: '<path d="M43 68 Q45 34 72 31 Q99 29 116 50 Q106 47 98 54 Q86 47 76 58 Q63 49 54 64Z" fill="__COLOR__"/>'
    },
    flequillo: {
      atras: '<path d="M40 78 Q34 37 62 28 Q91 17 113 40 Q125 54 120 83 L112 96 L47 94Z" fill="__COLOR__"/>',
      frente: '<path d="M42 69 Q42 34 71 30 Q101 28 117 54 Q105 49 98 57 Q90 48 83 63 Q73 51 66 66 Q56 57 42 73Z" fill="__COLOR__"/>'
    },
    largo: {
      atras: '<path d="M36 44 Q46 38 80 36 Q114 38 124 44 Q134 62 132 160 Q122 164 80 164 Q38 164 28 160 Q26 62 36 44Z" fill="__COLOR__"/>',
      frente: '<path d="M42 69 Q42 34 71 30 Q101 28 117 54 Q105 49 98 57 Q90 48 83 63 Q73 51 66 66 Q56 57 42 73Z" fill="__COLOR__"/>'
    }
  },
  accesorios: {
    ninguno: '',
    audifonos: '<path d="M42 81 V70 Q42 38 80 37 Q118 38 118 70 V81" fill="none" stroke="#633600" stroke-width="6" stroke-linecap="round"/><rect x="36" y="72" width="13" height="26" rx="6" fill="#B84F08" stroke="#633600" stroke-width="2"/><rect x="111" y="72" width="13" height="26" rx="6" fill="#B84F08" stroke="#633600" stroke-width="2"/>',
    gorra: '<path d="M45 52 Q48 26 80 25 Q112 26 116 54 Q92 46 68 55 Q56 58 45 52Z" fill="#B84F08" stroke="#633600" stroke-width="2"/><path d="M74 52 Q107 47 126 60 Q105 65 79 61Z" fill="#FFCB56" stroke="#633600" stroke-width="2"/>',
    microfono: '<path d="M45 76 Q43 39 80 38 Q116 39 116 76" fill="none" stroke="#633600" stroke-width="4" stroke-linecap="round"/><path d="M116 75 Q119 96 101 105 L94 107" fill="none" stroke="#633600" stroke-width="3" stroke-linecap="round"/><rect x="87" y="101" width="13" height="8" rx="4" fill="#B84F08" stroke="#633600" stroke-width="2"/>'
  },
  adornos: {
    monoRosa: '<g stroke="#A82D55" stroke-width="2"><path d="M105 44 Q91 31 94 48 Q97 58 108 52Z" fill="#FF7E9E"/><path d="M111 44 Q126 31 123 48 Q120 58 109 52Z" fill="#FF7E9E"/><circle cx="109" cy="49" r="4" fill="#FFCB56"/></g>',
    aretes: '<g fill="#FFCB56" stroke="#A85B14" stroke-width="2"><circle cx="43" cy="91" r="3"/><path d="M43 94 V103 L46 106 L49 103 L49 98" fill="none" stroke-linecap="round" stroke-linejoin="round"/><circle cx="117" cy="91" r="3"/><path d="M117 94 V103 L114 106 L111 103 L111 98" fill="none" stroke-linecap="round" stroke-linejoin="round"/></g>'
  },
  estilos: {
    personalizado: true,
    monocromatico: true
  },
  coloresCabello: ['#633600', '#29231D', '#B84F08', '#D9A441', '#C65A13'],
  coloresNeutros: ['#633600', '#29231D', '#C65A13', '#FF7E7E']
};

// Datos por defecto y persistencia
function p3CargarDB() {
  if (typeof appState !== 'undefined' && appState.db) {
    const normalized = p3NormalizarDB(appState.db);
    appState.db = normalized;
    return normalized;
  }
  return p3NormalizarDB(clonarPlantilla());
}

function p3NormalizarDB(db) {
  const base = JSON.parse(JSON.stringify(P3_BASE_DB));
  const merged = { ...base, ...(db || {}) };

// PRESENTADORES: SIN RESEED AUTOMÁTICO
  if (!Array.isArray(merged.presentadores)) {
    merged.presentadores = [];
  }

  if (!Array.isArray(merged.programas)) {
    merged.programas = [];
  }

  if (!Array.isArray(merged.relevos)) merged.relevos = [];
  merged.presentadores.forEach((presentador) => {
    const avatarAnterior = presentador.avatar;
    const eraPredeterminado = avatarAnterior
      && Object.entries(P3_AVATAR_DEFAULT_ANTERIOR).every(([clave, valor]) => avatarAnterior[clave] === valor);
    if (eraPredeterminado) {
      presentador.avatar = { ...avatarAnterior, estilo: 'monocromatico' };
    }
    presentador.avatar = p3NormalizarAvatar(presentador.avatar);
  });
  merged.presentadores.forEach((presentador) => {
    if (Array.isArray(presentador.programas) || presentador.programa) return;
    const programasPorRelevos = [...new Set(
      merged.relevos
        .filter((relevo) => (relevo.titular || '').trim().toLocaleLowerCase() === presentador.nombre.trim().toLocaleLowerCase())
        .map((relevo) => (relevo.programa || '').trim())
        .filter(Boolean)
    )];
    if (programasPorRelevos.length > 0) {
      presentador.programas = programasPorRelevos;
      presentador.programa = programasPorRelevos.join(', ');
    }
  });
  if (!Array.isArray(merged.anios) || merged.anios.length === 0) {
    merged.anios = [];
  }

  return merged;
}

function p3NormalizarAvatar(avatar) {
  const fuente = avatar && typeof avatar === 'object' ? avatar : {};
  const elegir = (grupo, valor, defecto) => Object.prototype.hasOwnProperty.call(grupo, valor)
    ? valor
    : defecto;

  return {
    fondo: elegir(P3_AVATAR_CAPAS.fondos, fuente.fondo, P3_AVATAR_DEFAULT.fondo),
    piel: elegir(P3_AVATAR_CAPAS.pieles, fuente.piel, P3_AVATAR_DEFAULT.piel),
    ojos: elegir(P3_AVATAR_CAPAS.ojos, fuente.ojos, P3_AVATAR_DEFAULT.ojos),
    expresion: elegir(P3_AVATAR_CAPAS.expresiones, fuente.expresion, P3_AVATAR_DEFAULT.expresion),
    cabello: elegir(P3_AVATAR_CAPAS.cabellos, fuente.cabello, P3_AVATAR_DEFAULT.cabello),
    colorCabello: P3_AVATAR_CAPAS.coloresCabello.includes(fuente.colorCabello)
      ? fuente.colorCabello
      : P3_AVATAR_DEFAULT.colorCabello,
    accesorio: elegir(P3_AVATAR_CAPAS.accesorios, fuente.accesorio, P3_AVATAR_DEFAULT.accesorio),
    estilo: elegir(P3_AVATAR_CAPAS.estilos, fuente.estilo, P3_AVATAR_DEFAULT.estilo),
    colorNeutro: P3_AVATAR_CAPAS.coloresNeutros.includes(fuente.colorNeutro)
      ? fuente.colorNeutro
      : P3_AVATAR_DEFAULT.colorNeutro,
    monoRosa: Boolean(fuente.monoRosa),
    aretes: Boolean(fuente.aretes)
  };
}

function p3GenerarAvatarSVG(avatar) {
  const capas = p3NormalizarAvatar(avatar);
  if (capas.estilo === 'monocromatico') {
    return `<svg class="avatar-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160" role="img" aria-label="Avatar neutro monocromático">
      <circle cx="80" cy="51" r="28" fill="${capas.colorNeutro}"/>
      <path d="M25 154 Q28 108 57 99 Q80 91 103 99 Q132 108 135 154Z" fill="${capas.colorNeutro}"/>
    </svg>`;
  }

  const cabello = P3_AVATAR_CAPAS.cabellos[capas.cabello];
  const espaldaCabello = cabello.atras.replace(/__COLOR__/g, capas.colorCabello);
  const frenteCabello = cabello.frente.replace(/__COLOR__/g, capas.colorCabello);
  const tonoPiel = P3_AVATAR_CAPAS.pieles[capas.piel];
  const adornos = [
    capas.monoRosa ? P3_AVATAR_CAPAS.adornos.monoRosa : '',
    capas.aretes ? P3_AVATAR_CAPAS.adornos.aretes : ''
  ].join('');

  return `<svg class="avatar-svg" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160" role="img" aria-label="Avatar vectorial">
    ${P3_AVATAR_CAPAS.fondos[capas.fondo]}
    ${espaldaCabello}
    <path d="M56 126 Q80 112 104 126 L116 160 H44Z" fill="#FFFFFF"/>
    <path d="M67 112 H93 V137 H67Z" fill="${tonoPiel}"/>
    <ellipse cx="42" cy="83" rx="7" ry="10" fill="${tonoPiel}"/>
    <ellipse cx="118" cy="83" rx="7" ry="10" fill="${tonoPiel}"/>
    <ellipse cx="80" cy="79" rx="38" ry="46" fill="${tonoPiel}"/>
    ${frenteCabello}
    <ellipse cx="64" cy="92" rx="5" ry="2.5" fill="#E87570" opacity=".22"/>
    <ellipse cx="96" cy="92" rx="5" ry="2.5" fill="#E87570" opacity=".22"/>
    ${P3_AVATAR_CAPAS.ojos[capas.ojos]}
    <path d="M80 82 Q77 90 81 92" fill="none" stroke="#9A6549" stroke-width="1.8" stroke-linecap="round"/>
    ${P3_AVATAR_CAPAS.expresiones[capas.expresion]}
    ${P3_AVATAR_CAPAS.accesorios[capas.accesorio]}
    ${adornos}
  </svg>`;
}

function p3LeerAvatarFormulario() {
  return p3NormalizarAvatar({
    fondo: document.getElementById('avatar-fondo')?.value,
    piel: document.getElementById('avatar-piel')?.value,
    ojos: document.getElementById('avatar-ojos')?.value,
    expresion: document.getElementById('avatar-expresion')?.value,
    cabello: document.getElementById('avatar-cabello')?.value,
    colorCabello: document.getElementById('avatar-color-cabello')?.value,
    accesorio: document.getElementById('avatar-accesorio')?.value,
    estilo: document.getElementById('avatar-estilo')?.value,
    colorNeutro: document.getElementById('avatar-color-neutro')?.value,
    monoRosa: document.getElementById('avatar-mono-rosa')?.checked,
    aretes: document.getElementById('avatar-aretes')?.checked
  });
}

function p3CargarAvatarEnFormulario(avatar) {
  const capas = p3NormalizarAvatar(avatar);
  const valores = {
    'avatar-fondo': capas.fondo,
    'avatar-piel': capas.piel,
    'avatar-ojos': capas.ojos,
    'avatar-expresion': capas.expresion,
    'avatar-cabello': capas.cabello,
    'avatar-color-cabello': capas.colorCabello,
    'avatar-accesorio': capas.accesorio,
    'avatar-estilo': capas.estilo,
    'avatar-color-neutro': capas.colorNeutro
  };

  Object.entries(valores).forEach(([id, valor]) => {
    const control = document.getElementById(id);
    if (control) control.value = valor;
  });
  const monoRosa = document.getElementById('avatar-mono-rosa');
  const aretes = document.getElementById('avatar-aretes');
  if (monoRosa) monoRosa.checked = capas.monoRosa;
  if (aretes) aretes.checked = capas.aretes;
  p3ActualizarPreviewAvatar();
}

function p3ActualizarEstadoEditorAvatar() {
  const monocromatico = document.getElementById('avatar-estilo')?.value === 'monocromatico';
  const apariencia = document.querySelector('.avatar-editor__appearance-controls');
  const adornos = document.querySelector('.avatar-editor__adornments');
  const colorNeutro = document.querySelector('[data-avatar-neutral-color]');

  if (apariencia) apariencia.hidden = monocromatico;
  if (adornos) adornos.hidden = monocromatico;
  if (colorNeutro) colorNeutro.hidden = !monocromatico;
}

function p3ActualizarPreviewAvatar() {
  p3ActualizarEstadoEditorAvatar();
  const preview = document.getElementById('avatar-preview');
  if (preview) preview.innerHTML = p3GenerarAvatarSVG(p3LeerAvatarFormulario());
}

function p3GenerarAvatarAleatorio() {
  const elegir = (opciones) => opciones[Math.floor(Math.random() * opciones.length)];
  const aleatorio = {
    fondo: elegir(Object.keys(P3_AVATAR_CAPAS.fondos)),
    piel: elegir(Object.keys(P3_AVATAR_CAPAS.pieles)),
    ojos: elegir(Object.keys(P3_AVATAR_CAPAS.ojos)),
    expresion: elegir(Object.keys(P3_AVATAR_CAPAS.expresiones)),
    cabello: elegir(Object.keys(P3_AVATAR_CAPAS.cabellos)),
    colorCabello: elegir(P3_AVATAR_CAPAS.coloresCabello),
    accesorio: elegir(Object.keys(P3_AVATAR_CAPAS.accesorios)),
    estilo: elegir(Object.keys(P3_AVATAR_CAPAS.estilos)),
    colorNeutro: elegir(P3_AVATAR_CAPAS.coloresNeutros),
    monoRosa: Math.random() > 0.5,
    aretes: Math.random() > 0.5
  };

  p3AvatarEditadoManualmente = true;
  p3CargarAvatarEnFormulario(aleatorio);
}

function p3GuardarDB(db) {
  const normalizada = p3NormalizarDB(db);
  if (typeof appState !== 'undefined' && appState.db) {
    appState.db = normalizada;
  }
  if (typeof guardarDB === 'function') {
    guardarDB();
  }
}

function p3SincronizarProgramasDesdePresentadores(db, importarProgramasLegados = false) {
  const mapa = new Map();
  (db.programas || []).forEach((programa) => {
    if (!programa || !programa.nombre) return;
    const nombre = programa.nombre.trim();
    const key = nombre.toLocaleLowerCase();
    const canalesLegacy = Array.isArray(programa.canales) ? programa.canales : [];
    const presentadoresLegacy = Array.isArray(programa.presentadores) ? programa.presentadores : [];
    const canalIds = Array.isArray(programa.channelIds) ? programa.channelIds : canalesLegacy
      .map((valor) => (db.channels || []).find((canal) => canal.id === valor || canal.name === valor)?.id)
      .filter(Boolean);
    const presentadorIds = Array.isArray(programa.presenterIds) ? programa.presenterIds : presentadoresLegacy
      .map((valor) => (db.presentadores || []).find((presentador) => presentador.id === valor || presentador.nombre === valor)?.id)
      .filter(Boolean);
    mapa.set(key, {
      ...programa,
      id: programa.id || `prog-${Date.now()}-${mapa.size}`,
      nombre,
      channelIds: [...new Set(canalIds)],
      presenterIds: [...new Set(presentadorIds)]
    });
  });
  (db.presentadores || []).forEach((pr, idx) => {
    const programas = p3ObtenerProgramasPresentador(pr);
    programas.forEach((progNombre, progIdx) => {
      const key = progNombre.toLocaleLowerCase();
      if (!mapa.has(key)) {
        if (!importarProgramasLegados) return;
        mapa.set(key, {
          id: `prog-${Date.now()}-${idx}-${progIdx}`,
          nombre: progNombre,
          franja: (pr.franja || '').trim(),
          channelIds: [],
          presenterIds: [],
          sinopsis: '',
          invitadosEspeciales: ''
        });
      }
      const programa = mapa.get(key);
      if (pr.id && !programa.presenterIds.includes(pr.id)) programa.presenterIds.push(pr.id);
      if (!programa.franja && pr.franja) programa.franja = pr.franja.trim();
    });
  });

  (db.channels || []).forEach((canal) => {
    Object.values(canal.months || {}).forEach((mensual) => {
      (mensual?.blocks || []).forEach((bloque, index) => {
        const nombre = (bloque.program || '').trim();
        if (!nombre) return;
        const key = nombre.toLocaleLowerCase();
        const presentador = (db.presentadores || []).find((item) =>
          item.id === bloque.presenterId
          || p3NormalizarTexto(item.nombre) === p3NormalizarTexto(bloque.presenter)
        );
        if (!mapa.has(key)) {
          mapa.set(key, {
            id: `prog-${Date.now()}-${index}`,
            nombre,
            franja: `${bloque.start || ''}${bloque.end ? `-${bloque.end}` : ''}`,
            channelIds: [],
            presenterIds: [],
            sinopsis: '',
            invitadosEspeciales: ''
          });
        }
        const programa = mapa.get(key);
        if (!programa.channelIds.includes(canal.id)) programa.channelIds.push(canal.id);
        if (presentador && !programa.presenterIds.includes(presentador.id)) {
          programa.presenterIds.push(presentador.id);
        }
      });
    });
    Object.values(canal.weeks || {}).forEach((semana) => {
      Object.values(semana?.cells || {}).forEach((celda, index) => {
        const nombre = celda?.tipo === 'programa' ? (celda.text || '').trim() : '';
        if (!nombre) return;
        const key = nombre.toLocaleLowerCase();
        const presentador = (db.presentadores || []).find((item) =>
          p3NormalizarTexto(item.nombre) === p3NormalizarTexto(celda?.presentador)
        );
        if (!mapa.has(key)) {
          mapa.set(key, {
            id: `prog-${Date.now()}-${index}`,
            nombre,
            franja: '',
            channelIds: [],
            presenterIds: [],
            sinopsis: '',
            invitadosEspeciales: ''
          });
        }
        const programa = mapa.get(key);
        if (!programa.channelIds.includes(canal.id)) programa.channelIds.push(canal.id);
        if (presentador && !programa.presenterIds.includes(presentador.id)) {
          programa.presenterIds.push(presentador.id);
        }
      });
    });
  });

  const presenterIds = new Set((db.presentadores || []).map((presentador) => presentador.id));
  const channelIds = new Set((db.channels || []).map((canal) => canal.id));
  mapa.forEach((programa, key) => {
    programa.presenterIds = (programa.presenterIds || []).filter((id) => presenterIds.has(id));
    programa.channelIds = (programa.channelIds || []).filter((id) => channelIds.has(id));
    (db.channels || []).forEach((canal) => {
      const bloquesMensuales = Object.values(canal.months || {}).flatMap((mensual) => mensual?.blocks || []);
      const tieneBloqueMensual = bloquesMensuales.some(
        (bloque) => (bloque.program || '').trim().toLocaleLowerCase() === key
      );
      const tieneBloqueSemanal = Object.values(canal.weeks || {}).some((semana) =>
        Object.values(semana?.cells || {}).some((celda) =>
          [celda?.text, celda?.program, celda?.programa]
            .some((valor) => (valor || '').trim().toLocaleLowerCase() === key)
        )
      );
      if ((tieneBloqueMensual || tieneBloqueSemanal) && !programa.channelIds.includes(canal.id)) {
        programa.channelIds.push(canal.id);
      }
    });
  });
  db.programas = Array.from(mapa.values());
}

function p3ObtenerProgramasPresentador(presentador) {
  const programas = Array.isArray(presentador.programas)
    ? presentador.programas
    : [presentador.programa];
  return [...new Set(programas.map((nombre) => (nombre || '').trim()).filter(Boolean))];
}

function p3ActualizarVentanaLista(tipo) {
  const esPresentadores = tipo === 'presentadores';
  const grid = document.getElementById(esPresentadores ? 'presentadores-grid' : 'programas-grid');
  const toggle = document.getElementById(esPresentadores ? 'btn-toggle-all-presentadores' : 'btn-toggle-all-programas');
  const selector = esPresentadores ? '.presenter-card[data-presenter-id]' : '.program-card[data-program-id]';
  const mostrarTodos = esPresentadores ? p3PresentadoresMostrarTodos : p3ProgramasMostrarTodos;
  const timer = esPresentadores ? p3PresentadoresTimerRotacion : p3ProgramasTimerRotacion;
  const cards = grid ? [...grid.querySelectorAll(selector)] : [];
  const coincidencias = cards.filter((card) => card.dataset.searchMatch !== 'false');
  let inicio = esPresentadores ? p3PresentadoresIndiceRotacion : p3ProgramasIndiceRotacion;

  if (timer) window.clearInterval(timer);
  if (coincidencias.length <= 3) {
    inicio = 0;
  } else {
    inicio %= coincidencias.length;
  }
  if (esPresentadores) p3PresentadoresIndiceRotacion = inicio;
  else p3ProgramasIndiceRotacion = inicio;

  const visibles = new Set();
  if (mostrarTodos || coincidencias.length <= 3) {
    coincidencias.forEach((card) => visibles.add(card));
  } else {
    for (let offset = 0; offset < 3; offset++) {
      visibles.add(coincidencias[(inicio + offset) % coincidencias.length]);
    }
  }

void grid?.offsetWidth;
  cards.forEach((card) => {
    const debeMostrar = visibles.has(card);
    const estabaOculta = card.hidden;
    card.hidden = !debeMostrar;
    if (debeMostrar && estabaOculta) {
      card.classList.remove('card-rotation-enter');
      card.classList.add('card-rotation-enter');
    }
  });
  const tarjetaAgregar = grid?.querySelector('.presenter-add-card');
  if (tarjetaAgregar) tarjetaAgregar.hidden = false;

  if (toggle) {
    toggle.hidden = coincidencias.length <= 3;
    toggle.setAttribute('aria-expanded', String(mostrarTodos));
    toggle.textContent = mostrarTodos
      ? `Mostrar menos ${esPresentadores ? 'presentadores' : 'programas'}`
      : `Ver todos los ${esPresentadores ? 'presentadores' : 'programas'} (${coincidencias.length})`;
  }

  if (mostrarTodos || coincidencias.length <= 3 || !grid) return;
  const seccion = document.getElementById('seccion-presentadores');
  if (document.hidden || seccion?.hidden) return;
  const siguienteRotacion = () => {
    const mostrarTodosAhora = esPresentadores ? p3PresentadoresMostrarTodos : p3ProgramasMostrarTodos;
    if (p3RotacionEstaPausada() || mostrarTodosAhora || document.hidden || seccion?.hidden) return;
    const actuales = [...grid.querySelectorAll(selector)].filter((card) => card.dataset.searchMatch !== 'false');
    if (actuales.length <= 3) return;
    if (esPresentadores) p3PresentadoresIndiceRotacion = (p3PresentadoresIndiceRotacion + 3) % actuales.length;
    else p3ProgramasIndiceRotacion = (p3ProgramasIndiceRotacion + 3) % actuales.length;
    p3ActualizarVentanaLista(tipo);
  };
  const nuevoTimer = window.setInterval(siguienteRotacion, 6500);
  if (esPresentadores) p3PresentadoresTimerRotacion = nuevoTimer;
  else p3ProgramasTimerRotacion = nuevoTimer;

  if (!p3ListenersRotacionAgregados) {
    p3ListenersRotacionAgregados = true;
    ['presentadores-grid', 'programas-grid'].forEach((id) => {
      const g = document.getElementById(id);
      if (!g) return;
      g.addEventListener('mouseenter', () => { p3RotacionPausadaPorHover = true; });
      g.addEventListener('mouseleave', () => { p3RotacionPausadaPorHover = false; });
    });
  }
}

function p3FiltrarPresentadores() {
  const input = document.getElementById('presentadores-buscar');
  const btnClear = document.getElementById('presentadores-buscar-limpiar');
  const emptyMsg = document.getElementById('presentadores-buscar-vacio');
  const grid = document.getElementById('presentadores-grid');
  const term = p3NormalizarTexto(input ? input.value : '');

  if (btnClear) btnClear.hidden = !term;

  let visibles = 0;
  grid?.querySelectorAll('.presenter-card[data-presenter-id]').forEach((card) => {
    const nombre = p3NormalizarTexto(card.querySelector('[data-field="nombre"]')?.textContent || '');
    const programa = p3NormalizarTexto(card.querySelector('[data-field="programa"]')?.textContent || '');
    const coincide = !term || nombre.includes(term) || programa.includes(term);
    card.dataset.searchMatch = String(coincide);
    if (coincide) visibles++;
  });
  if (emptyMsg) emptyMsg.hidden = term === '' || visibles > 0;
  p3ActualizarVentanaLista('presentadores');
}

function p3FiltrarProgramas() {
  const input = document.getElementById('programas-buscar');
  const btnClear = document.getElementById('programas-buscar-limpiar');
  const emptyMsg = document.getElementById('programas-buscar-vacio');
  const emptyState = document.getElementById('programas-empty-state');
  const term = p3NormalizarTexto(input?.value || '');
  if (btnClear) btnClear.hidden = !term;

  let visibles = 0;
  document.querySelectorAll('#programas-grid .program-card').forEach((card) => {
    const coincide = !term || p3NormalizarTexto(card.dataset.searchText || '').includes(term);
    card.dataset.searchMatch = String(coincide);
    if (coincide) visibles++;
  });
  if (emptyMsg) emptyMsg.hidden = term === '' || visibles > 0;
  if (emptyState) emptyState.hidden = term !== '' || document.querySelectorAll('#programas-grid .program-card').length > 0;
  p3ActualizarVentanaLista('programas');
}

function p3RenombrarProgramaEnDatos(db, nombreAnterior, nombreNuevo) {
  const anterior = p3NormalizarTexto(nombreAnterior);
  if (!anterior || anterior === p3NormalizarTexto(nombreNuevo)) return;

  (db.presentadores || []).forEach((presentador) => {
    presentador.programas = p3ObtenerProgramasPresentador(presentador).map((nombre) =>
      p3NormalizarTexto(nombre) === anterior ? nombreNuevo : nombre
    );
    presentador.programa = presentador.programas.join(', ');
    (presentador.horarios || []).forEach((horario) => {
      if (p3NormalizarTexto(horario.programa) === anterior) horario.programa = nombreNuevo;
    });
  });
  (db.relevos || []).forEach((relevo) => {
    if (p3NormalizarTexto(relevo.programa) === anterior) relevo.programa = nombreNuevo;
  });
  (db.channels || []).forEach((canal) => {
    Object.values(canal.months || {}).forEach((mensual) => {
      (mensual?.blocks || []).forEach((bloque) => {
        if (p3NormalizarTexto(bloque.program) === anterior) bloque.program = nombreNuevo;
      });
    });
    Object.values(canal.weeks || {}).forEach((semana) => {
      Object.values(semana.cells || {}).forEach((celda) => {
        ['text', 'program', 'programa'].forEach((campo) => {
          if (p3NormalizarTexto(celda[campo]) === anterior) celda[campo] = nombreNuevo;
        });
      });
    });
  });
}

function p3CargarOpcionesPrograma(programa = null) {
  const db = p3CargarDB();
  const inputPresentadores = document.getElementById('programa-presentadores');
  const datalist = document.getElementById('programa-presentadores-sugerencias');
  const contenedorSugeridos = document.getElementById('programa-presentadores-sugeridos');
  if (!inputPresentadores) return;

  const presentadores = db.presentadores || [];

  if (datalist) {
    datalist.replaceChildren(...presentadores.map((presentador) => new Option(presentador.nombre, presentador.nombre)));
  }

  let seleccionados = new Set();
  if (programa) {
    const porId = (programa.presenterIds || [])
      .map((id) => presentadores.find((presentador) => presentador.id === id)?.nombre)
      .filter(Boolean);
    const porNombre = presentadores
      .filter((presentador) => p3ObtenerProgramasPresentador(presentador)
        .some((nombre) => p3ClaveNombre(nombre) === p3ClaveNombre(programa.nombre)))
      .map((presentador) => presentador.nombre);
    seleccionados = new Set([...porId, ...porNombre]);
  }
  inputPresentadores.value = [...seleccionados].join(', ');

  if (contenedorSugeridos) {
    contenedorSugeridos.replaceChildren(...presentadores.map((presentador) => {
      const chip = document.createElement('button');
      chip.type = 'button';
      chip.className = 'presenter-suggestion-chip';
      chip.textContent = presentador.nombre;
      chip.addEventListener('click', () => {
        const actuales = (inputPresentadores.value || '')
          .split(',')
          .map((valor) => valor.trim())
          .filter(Boolean);
        if (!actuales.some((nombre) => p3ClaveNombre(nombre) === p3ClaveNombre(presentador.nombre))) {
          actuales.push(presentador.nombre);
          inputPresentadores.value = actuales.join(', ');
        }
        inputPresentadores.focus();
      });
      return chip;
    }));
  }
}

function p3ActualizarCatalogoProgramasPresentadores(db = p3CargarDB()) {
  const list = document.getElementById('catalogo-programas-presentadores');
  if (!list) return;
  list.replaceChildren(...(db.programas || []).map((programa) => new Option(programa.nombre, programa.nombre)));
}

function p3AbrirFormularioPrograma(programaId = null, trigger = null) {
  const dialog = document.getElementById('programa-dialog');
  const form = document.getElementById('form-programa');
  const db = p3CargarDB();
  if (!dialog || !form) return;

  const programa = programaId
    ? (db.programas || []).find((item) => item.id === programaId)
    : null;
  if (programaId && !programa) return;
  p3ProgramaEditandoId = programa?.id || null;
  p3ProgramaModalTrigger = trigger;
  form.reset();
  document.getElementById('programa-id').value = programa?.id || '';
  document.getElementById('programa-nombre').value = programa?.nombre || '';
  document.getElementById('programa-sinopsis').value = programa?.sinopsis || programa?.descripcion || '';
  document.getElementById('programa-invitados').value = programa?.invitadosEspeciales || programa?.invitados || '';
  document.getElementById('programa-dialog-title').textContent = programa ? 'Editar programa' : 'Añadir programa';
  document.getElementById('btn-guardar-programa').textContent = programa ? 'Guardar cambios' : 'Guardar programa';
  const error = document.getElementById('programa-form-error');
  error.hidden = true;
  error.textContent = '';
  p3CargarOpcionesPrograma(programa);
  dialog.showModal();
  document.getElementById('programa-nombre')?.focus();
}

function p3CerrarFormularioPrograma() {
  const dialog = document.getElementById('programa-dialog');
  if (dialog?.open) dialog.close();
}

function p3GuardarPrograma(event) {
  event.preventDefault();
  const error = document.getElementById('programa-form-error');
  const nombre = document.getElementById('programa-nombre').value.trim();
  const presentadoresTexto = document.getElementById('programa-presentadores').value.trim();
  const sinopsis = document.getElementById('programa-sinopsis').value.trim();
  const invitadosEspeciales = document.getElementById('programa-invitados').value.trim();
  const db = p3CargarDB();
  const actual = p3ProgramaEditandoId
    ? (db.programas || []).find((programa) => programa.id === p3ProgramaEditandoId)
    : null;
  const nombreDuplicado = (db.programas || []).some((programa) =>
    programa.id !== p3ProgramaEditandoId
    && p3ClaveNombre(programa.nombre) === p3ClaveNombre(nombre)
  );

  let mensajeError = '';
  if (!nombre) mensajeError = 'Escribe el nombre del programa.';
  else if (nombreDuplicado) mensajeError = 'Ya existe un programa con ese nombre.';
  else if (p3ProgramaEditandoId && !actual) {
    mensajeError = 'No se encontró el programa que intentas editar. Cierra el formulario y vuelve a intentarlo.';
  }

  if (mensajeError) {
    error.textContent = mensajeError;
    error.hidden = false;
    document.getElementById('programa-nombre')?.focus();
    return;
  }

  // RESOLVER O CREAR PRESENTADORES A PARTIR DE LOS NOMBRES ESCRITOS
  const nombresPresentadores = [...new Set(
    presentadoresTexto.split(',').map((valor) => valor.trim()).filter(Boolean)
  )];
  const presentadoresFinales = [];
  nombresPresentadores.forEach((nombrePresentador) => {
    const existente = (db.presentadores || []).find((presentador) =>
      p3ClaveNombre(presentador.nombre) === p3ClaveNombre(nombrePresentador)
    );
    if (existente) {
      if (!presentadoresFinales.includes(existente.id)) presentadoresFinales.push(existente.id);
      return;
    }
    const nuevoPresentador = {
      id: `pres-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      nombre: nombrePresentador,
      programa: nombre,
      programas: [nombre],
      franja: '',
      franjaHorario: null,
      horarios: [],
      avatar: p3NormalizarAvatar({ ...P3_AVATAR_DEFAULT }),
      disponible: true,
      esDefecto: false
    };
    db.presentadores.push(nuevoPresentador);
    db.historialPresentadoresBorrado = false;
    presentadoresFinales.push(nuevoPresentador.id);
  });

  const nombreAnterior = actual?.nombre || '';
  if (actual && nombreAnterior !== nombre) p3RenombrarProgramaEnDatos(db, nombreAnterior, nombre);
  const nuevoPrograma = {
    ...(actual || {}),
    id: actual?.id || `prog-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
    nombre,
    channelIds: actual?.channelIds || [],
    presenterIds: [...new Set(presentadoresFinales)],
    sinopsis,
    invitadosEspeciales
  };
  if (actual) {
    db.programas = db.programas.map((programa) => programa.id === actual.id ? nuevoPrograma : programa);
  } else {
    db.programas.push(nuevoPrograma);
  }

  const presentadoresSeleccionados = new Set(presentadoresFinales);
  db.presentadores.forEach((presentador) => {
    let programas = p3ObtenerProgramasPresentador(presentador);
    if (actual) {
      programas = programas.filter((programa) =>
        p3ClaveNombre(programa) !== p3ClaveNombre(nombreAnterior)
        && p3ClaveNombre(programa) !== p3ClaveNombre(nombre)
      );
    } else {
      programas = programas.filter((programa) => p3ClaveNombre(programa) !== p3ClaveNombre(nombre));
    }
    if (presentadoresSeleccionados.has(presentador.id)
      && !programas.some((programa) => p3ClaveNombre(programa) === p3ClaveNombre(nombre))) {
      programas.push(nombre);
    }
    presentador.programas = [...new Set(programas)];
    presentador.programa = presentador.programas.join(', ');
  });

  p3SincronizarProgramasDesdePresentadores(db);
  p3GuardarDB(db);
  refrescarTodo();
  p3CerrarFormularioPrograma();
  p3MostrarMensaje('success', actual ? `Se actualizó el programa "${nombre}".` : `Se agregó el programa "${nombre}".`);
}

// Horarios AM PM de presentador
function p3MinutosHora12(hora, minuto, periodo) {
  const horaNumero = Number(hora);
  const minutoNumero = Number(minuto);
  if (!Number.isInteger(horaNumero) || horaNumero < 1 || horaNumero > 12) return -1;
  if (!Number.isInteger(minutoNumero) || minutoNumero < 0 || minutoNumero > 59) return -1;
  if (periodo !== 'AM' && periodo !== 'PM') return -1;
  return ((horaNumero % 12) + (periodo === 'PM' ? 12 : 0)) * 60 + minutoNumero;
}

function p3ConvertirCamposHora24(hora) {
  if (!hora) return '';
  const minutos = p3MinutosHora12(hora.hora, hora.minuto, hora.periodo);
  if (minutos < 0) return '';
  return `${String(Math.floor(minutos / 60)).padStart(2, '0')}:${String(minutos % 60).padStart(2, '0')}`;
}

function p3FormatearHora12(hora) {
  return `${String(hora.hora).padStart(2, '0')}:${String(hora.minuto).padStart(2, '0')} ${hora.periodo}`;
}

function p3ObtenerFranjaEstructurada(presentador) {
  const estructurada = presentador.franjaHorario;
  if (
    estructurada?.inicio
    && estructurada?.fin
    && p3MinutosHora12(estructurada.inicio.hora, estructurada.inicio.minuto, estructurada.inicio.periodo) >= 0
    && p3MinutosHora12(estructurada.fin.hora, estructurada.fin.minuto, estructurada.fin.periodo) >= 0
    && p3MinutosHora12(estructurada.fin.hora, estructurada.fin.minuto, estructurada.fin.periodo)
      > p3MinutosHora12(estructurada.inicio.hora, estructurada.inicio.minuto, estructurada.inicio.periodo)
  ) {
    return {
      inicio: { ...estructurada.inicio },
      fin: { ...estructurada.fin }
    };
  }

  const texto = (presentador.franja || '').trim();
  const coincidencia = texto.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?\s*[-–]\s*(\d{1,2}):(\d{2})\s*(AM|PM)?$/i);
  if (!coincidencia) return null;

  const convertir = (horaTexto, minutoTexto, periodoTexto) => {
    const horaTextoNumero = Number(horaTexto);
    const minuto = Number(minutoTexto);
    const periodo = periodoTexto?.toUpperCase();
    if (minuto > 59) return null;
    if (periodo) {
      if (horaTextoNumero < 1 || horaTextoNumero > 12) return null;
      return { hora: horaTextoNumero, minuto, periodo };
    }
    if (horaTextoNumero < 0 || horaTextoNumero > 23) return null;
    return {
      hora: horaTextoNumero % 12 || 12,
      minuto,
      periodo: horaTextoNumero < 12 ? 'AM' : 'PM'
    };
  };

  const inicio = convertir(coincidencia[1], coincidencia[2], coincidencia[3]);
  const fin = convertir(coincidencia[4], coincidencia[5], coincidencia[6] || coincidencia[3]);
  if (!inicio || !fin || p3MinutosHora12(fin.hora, fin.minuto, fin.periodo) <= p3MinutosHora12(inicio.hora, inicio.minuto, inicio.periodo)) {
    return null;
  }
  return { inicio, fin };
}

function p3LeerFranjaFormulario() {
  const inicio = {
    hora: document.getElementById('presentador-inicio-hora')?.value.trim() || '',
    minuto: document.getElementById('presentador-inicio-minuto')?.value.trim() || '',
    periodo: document.getElementById('presentador-inicio-periodo')?.value || ''
  };
  const fin = {
    hora: document.getElementById('presentador-fin-hora')?.value.trim() || '',
    minuto: document.getElementById('presentador-fin-minuto')?.value.trim() || '',
    periodo: document.getElementById('presentador-fin-periodo')?.value || ''
  };
  const errorEl = document.getElementById('presentador-franja-error');
  const campos = [
    'presentador-inicio-hora',
    'presentador-inicio-minuto',
    'presentador-inicio-periodo',
    'presentador-fin-hora',
    'presentador-fin-minuto',
    'presentador-fin-periodo'
  ];
  campos.forEach((id) => {
    const control = document.getElementById(id);
    control?.classList.remove('is-invalid');
    control?.removeAttribute('aria-invalid');
  });
  if (errorEl) {
    errorEl.textContent = '';
    errorEl.hidden = true;
  }

  const completos = [inicio, fin].every((hora) =>
    /^\d{1,2}$/.test(hora.hora)
    && /^\d{1,2}$/.test(hora.minuto)
    && (hora.periodo === 'AM' || hora.periodo === 'PM')
  );
  const inicioMinutos = p3MinutosHora12(inicio.hora, inicio.minuto, inicio.periodo);
  const finMinutos = p3MinutosHora12(fin.hora, fin.minuto, fin.periodo);
  let mensaje = '';
  if (!completos || inicioMinutos < 0 || finMinutos < 0) {
    mensaje = 'Completa el inicio y el fin con hora (1–12), minutos (00–59) y periodo AM o PM.';
  } else if (finMinutos <= inicioMinutos) {
    mensaje = 'La hora de fin debe ser posterior a la hora de inicio.';
  }
  if (mensaje) {
    if (errorEl) {
      errorEl.textContent = mensaje;
      errorEl.hidden = false;
    }
    campos.forEach((id) => {
      const control = document.getElementById(id);
      control?.classList.add('is-invalid');
      control?.setAttribute('aria-invalid', 'true');
    });
    return { valido: false, franja: '', franjaHorario: null, error: mensaje };
  }

  const franjaHorario = {
    inicio: { hora: Number(inicio.hora), minuto: Number(inicio.minuto), periodo: inicio.periodo },
    fin: { hora: Number(fin.hora), minuto: Number(fin.minuto), periodo: fin.periodo }
  };
  return {
    valido: true,
    franjaHorario,
    franja: `${p3FormatearHora12(franjaHorario.inicio)} - ${p3FormatearHora12(franjaHorario.fin)}`,
    error: ''
  };
}

function p3CargarFranjaEnFormulario(presentador) {
  const franja = p3ObtenerFranjaEstructurada(presentador);
  if (!franja) return;
  document.getElementById('presentador-inicio-hora').value = franja.inicio.hora;
  document.getElementById('presentador-inicio-minuto').value = String(franja.inicio.minuto).padStart(2, '0');
  document.getElementById('presentador-inicio-periodo').value = franja.inicio.periodo;
  document.getElementById('presentador-fin-hora').value = franja.fin.hora;
  document.getElementById('presentador-fin-minuto').value = String(franja.fin.minuto).padStart(2, '0');
  document.getElementById('presentador-fin-periodo').value = franja.fin.periodo;
}

function p3ObtenerHorariosFranja(presentador, db) {
  const claveNombre = presentador.nombre.trim().toLocaleLowerCase();
  const horarios = [
    ...(presentador.horarios || []),
    ...((db.franjaFija?.bloques || []).filter((bloque) =>
      (bloque.titular || '').trim().toLocaleLowerCase() === claveNombre
    ))
  ];
  const unicos = new Map();
  horarios.forEach((horario) => {
    const programa = (horario.programa || '').trim();
    const hora = horario.hora || horario.inicio || '';
    const clave = [horario.dia, hora, horario.fin, programa].join('|').toLocaleLowerCase();
    if (horario.dia && hora && programa && !unicos.has(clave)) unicos.set(clave, { ...horario, hora, programa });
  });
  return [...unicos.values()];
}

function p3AgregarOActualizarPresentador({ nombre, programa, franja, franjaHorario, bloque, avatar, asignacion }) {
  const db = p3CargarDB();
  let nombreFinal = nombre.trim();
  let actual = db.presentadores.find((item) => item.nombre.trim().toLocaleLowerCase() === nombreFinal.toLocaleLowerCase());
  const programaNombre = programa.trim();

  if (actual) {
    const programas = p3ObtenerProgramasPresentador(actual);
    if (!programas.some((item) => item.toLocaleLowerCase() === programaNombre.toLocaleLowerCase())) {
      abrirConfirmacionGenerica(
        `${actual.nombre} ya está asociado con ${programas.join(', ')}. ¿Es la misma persona y también presenta ${programaNombre}?`,
        (confirmarMismaPersona) => {
          if (!confirmarMismaPersona) {
            abrirAlertaGenerica('Por favor, usa un nombre diferente para esta persona.');
            return false;
          }
          if (actual) {
            const programasActuales = p3ObtenerProgramasPresentador(actual);
            if (!programasActuales.some((item) => item.toLocaleLowerCase() === programaNombre.toLocaleLowerCase())) {
          programasActuales.push(programaNombre);
          actual.programas = programasActuales;
          actual.programa = programasActuales.join(', ');
        }
      }
    });
  }
    if (bloque) {
      bloque.titular = nombreFinal;
      actual.horarios = Array.isArray(actual.horarios) ? actual.horarios : [];
      const existeHorario = actual.horarios.some((item) =>
        item.dia === bloque.dia
        && item.hora === bloque.hora
        && item.fin === bloque.fin
        && (item.programa || '').toLocaleLowerCase() === programaNombre.toLocaleLowerCase()
      );
      if (!existeHorario) actual.horarios.push({ ...bloque, programa: programaNombre });
      actual.franja = [...new Set(actual.horarios.map((item) =>
        `${item.dia}: ${item.hora}${item.fin ? `-${item.fin}` : ''} · ${item.programa}`
      ))].join(' | ');
    } else if (franja) {
      actual.franja = franja;
    }
    if (franjaHorario) actual.franjaHorario = franjaHorario;
    if (avatar) actual.avatar = p3NormalizarAvatar(avatar);
  } else {
    actual = {
      id: `pres-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      nombre: nombreFinal,
      programa: programaNombre,
      programas: [programaNombre],
      franja: franja || '',
      franjaHorario: franjaHorario || null,
      horarios: bloque ? [{ ...bloque, programa: programaNombre }] : [],
      avatar: p3NormalizarAvatar(avatar),
      disponible: true,
      esDefecto: false
    };
    db.presentadores.push(actual);
    db.historialPresentadoresBorrado = false;
  }

  if (actual && asignacion) p4AsignarProgramacion(db, actual, asignacion);
  p3AsegurarPrograma(db, programaNombre, actual?.id);
  p3SincronizarProgramasDesdePresentadores(db);
  p3GuardarDB(db);
  refrescarTodo();
  return true;
}

// Utilidades de tiempo y semana
function p3ParsearFecha(isoStr) {
  const [y, m, d] = isoStr.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function p3ClaveSemanaISO(fechaISO) {
  if (!fechaISO) return '';
  const f = p3ParsearFecha(fechaISO);
  const utc = new Date(Date.UTC(f.getFullYear(), f.getMonth(), f.getDate()));
  const diaNum = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - diaNum);
  const inicioAnio = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const numSemana = Math.ceil((((utc - inicioAnio) / 86400000) + 1) / 7);
  return `${utc.getUTCFullYear()}-W${String(numSemana).padStart(2, '0')}`;
}

function p3HoraAMinutos(hhmm) {
  if (!hhmm || !hhmm.includes(':')) return -1;
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function p3CalcularHorasRelevo(rel) {
  const ini = p3HoraAMinutos(rel.horaInicio);
  const fin = p3HoraAMinutos(rel.horaFin);
  return ini >= 0 && fin > ini ? (fin - ini) / 60 : 0;
}

function p3ObtenerSemanaReferencia(db, fechaReferencia = null) {
  if (fechaReferencia) return p3ClaveSemanaISO(fechaReferencia);
  if (typeof appState !== 'undefined' && appState.nav?.fecha) {
    return p3ClaveSemanaISO(appState.nav.fecha);
  }
  const hoy = new Date();
  const isoHoy = `${hoy.getFullYear()}-${String(hoy.getMonth() + 1).padStart(2, '0')}-${String(hoy.getDate()).padStart(2, '0')}`;
  return p3ClaveSemanaISO(isoHoy);
}

// Metricas semanales
function p3CalcularMetricasSemanales(db, nombrePresentador, semanaClave) {
  const objetivo = (nombrePresentador || '').trim().toLowerCase();
  const relevos = Array.isArray(db.relevos) ? db.relevos : [];

  const enSemana = relevos.filter((r) => p3ClaveSemanaISO(r.fecha) === semanaClave);

  const hechosEnSemana = enSemana.filter(
    (r) => (r.relevo || '').trim().toLowerCase() === objetivo
      && p2ObtenerEstadoValido(r.estado) === 'Cubierto'
  );

  const relevadoEnSemana = enSemana.filter(
    (r) => (r.titular || '').trim().toLowerCase() === objetivo
  );

  const horasCubiertas = hechosEnSemana.reduce(
    (acc, rel) => acc + p3CalcularHorasRelevo(rel),
    0
  );

  return {
    semana: semanaClave,
    relevosHechos: hechosEnSemana.length,
    vecesRelevado: relevadoEnSemana.length,
    horasCubiertas: Number(horasCubiertas.toFixed(1))
  };
}

// Aviso y sugerencia relevo
function p3SugerirNombresRelevo(db, { titular, excluirNombre, fechaISO, horaInicio, horaFin }) {
  const semanaClave = p3ObtenerSemanaReferencia(db, fechaISO);
  const titularLower = (titular || '').trim().toLowerCase();
  const excluirLower = (excluirNombre || '').trim().toLowerCase();
  const iniBuscado = p3HoraAMinutos(horaInicio);
  const finBuscado = p3HoraAMinutos(horaFin);

  const candidatos = (db.presentadores || []).filter((pr) => {
    if (pr.disponible === false) return false;
    const nLower = (pr.nombre || '').trim().toLowerCase();
    if (!nLower || nLower === titularLower || nLower === excluirLower) return false;

    if (fechaISO && iniBuscado >= 0 && finBuscado > iniBuscado) {
      const tieneChoque = (db.relevos || []).some((r) => {
        if (r.fecha !== fechaISO) return false;
        if ((r.relevo || '').trim().toLowerCase() !== nLower) return false;
        const iniR = p3HoraAMinutos(r.horaInicio);
        const finR = p3HoraAMinutos(r.horaFin);
        return iniR >= 0 && finR > iniR && iniBuscado < finR && finBuscado > iniR;
      });
      if (tieneChoque) return false;
    }

    return true;
  });

  if (candidatos.length === 0) return [];

  const conConteo = candidatos.map((pr) => ({
    nombre: pr.nombre,
    cantidad: p3CalcularMetricasSemanales(db, pr.nombre, semanaClave).relevosHechos
  }));

  const sinRelevos = conConteo.filter((item) => item.cantidad === 0);
  if (sinRelevos.length > 0) {
    return sinRelevos.map((item) => item.nombre);
  }

  const minRelevos = Math.min(...conConteo.map((item) => item.cantidad));
  return conConteo
    .filter((item) => item.cantidad === minRelevos)
    .map((item) => item.nombre);
}

function p3EvaluarLimiteSemanalRelevo(db, { candidatoRelevo, titular, fechaISO, horaInicio, horaFin, excluirId = null }) {
  if (!candidatoRelevo || !candidatoRelevo.trim()) {
    return { excedeLimite: false, mensaje: '', sugerencias: [] };
  }

  const semanaClave = p3ObtenerSemanaReferencia(db, fechaISO);
  const objetivo = candidatoRelevo.trim().toLowerCase();

  const relevosEnSemana = (db.relevos || []).filter((r) => {
    if (excluirId && r.id === excluirId) return false;
    if (p3ClaveSemanaISO(r.fecha) !== semanaClave) return false;
    return (r.relevo || '').trim().toLowerCase() === objetivo;
  }).length;

  if (relevosEnSemana >= 3) {
    const sugerencias = p3SugerirNombresRelevo(db, {
      titular,
      excluirNombre: candidatoRelevo,
      fechaISO,
      horaInicio,
      horaFin
    });
    const listaSugerida = sugerencias.length > 0 ? sugerencias.join(', ') : 'ninguno disponible';
    const mensaje = `${candidatoRelevo} ya ha relevado 3 veces, ¿seguro que quieres ponerlo a relevar? Te sugiero que pongas a ${listaSugerida}`;
    return {
      excedeLimite: true,
      cantidadActual: relevosEnSemana,
      mensaje,
      sugerencias
    };
  }

  return { excedeLimite: false, mensaje: '', sugerencias: [] };
}

// Mensajes y sincronizacion con selectores
function p3MostrarMensaje(tipo, texto) {
  const box = document.getElementById('presentadores-feedback');
  const msg = document.getElementById('presentadores-feedback-message');
  if (!box || !msg) return;

  box.hidden = false;
  box.classList.remove('is-success', 'is-error', 'is-warning');
  box.classList.add(`is-${tipo}`);
  msg.textContent = texto;
}

function p3SincronizarSelectoresParte2(db) {
  p2SincronizarCatalogos();
}

// Agregar y editar presentador
function p3LimpiarErroresPresentador() {
  ['presentador-nombre-error', 'presentador-programa-error', 'presentador-franja-error'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) {
      el.textContent = '';
      el.hidden = true;
    }
  });
  [
    'presentador-nombre',
    'presentador-programa',
    'presentador-inicio-hora',
    'presentador-inicio-minuto',
    'presentador-inicio-periodo',
    'presentador-fin-hora',
    'presentador-fin-minuto',
    'presentador-fin-periodo'
  ].forEach((id) => {
    const control = document.getElementById(id);
    control?.classList.remove('is-invalid');
    control?.removeAttribute('aria-invalid');
  });
}

function p3AgregarPresentador(e) {
  e.preventDefault();
  p3LimpiarErroresPresentador();

  const inputNombre = document.getElementById('presentador-nombre');
  const inputPrograma = document.getElementById('presentador-programa');

  const nombre = (inputNombre?.value || '').trim();
  const programa = (inputPrograma?.value || '').trim();

  let valido = true;
  if (!nombre) {
    const err = document.getElementById('presentador-nombre-error');
    if (err) {
      err.textContent = 'Ingresa el nombre del presentador.';
      err.hidden = false;
    }
    inputNombre?.classList.add('is-invalid');
    inputNombre?.setAttribute('aria-invalid', 'true');
    valido = false;
  }

  if (!valido) {
    document.querySelector('#form-agregar-presentador .is-invalid')?.focus();
    return;
  }

  const saltarProgramaModal = p3ProgramaModalSaltar;
  p3ProgramaModalSaltar = false;
  if (!saltarProgramaModal) {
    const form = inputPrograma?.closest('form');
    p3AbrirModalPrograma({
      mensaje: '¿Qué programa deseas asignar a este presentador?',
      programaActual: programa,
      callback: (nombrePrograma) => {
        if (inputPrograma) inputPrograma.value = nombrePrograma;
        p3ProgramaModalSaltar = true;
        if (form && typeof form.requestSubmit === 'function') form.requestSubmit();
        else if (form) form.dispatchEvent(new Event('submit', { cancelable: true }));
      }
    });
    return;
  }

  const db = p3CargarDB();

  if (p3PresentadorEditandoId) {
    const avatar = p3LeerAvatarFormulario();
    if (!p3GuardarEdicionPresentador(
      p3PresentadorEditandoId,
      nombre,
      programa,
      { franja: '', franjaHorario: null },
      avatar,
      null
    )) return;
    p3RestablecerFormularioPresentador(true);
    p3MostrarMensaje('success', `Actualizado: ${nombre} (${programa}).`);
    return;
  }

  if (!p3AgregarOActualizarPresentador({
    nombre,
    programa,
    franja: '',
    franjaHorario: null,
    avatar: p3LeerAvatarFormulario(),
    asignacion: null
  })) return;

  p3RestablecerFormularioPresentador(true);
  p3MostrarMensaje('success', `Se agregó a ${nombre} con el programa "${programa}".`);
}

// Procesar lista presentadores por linea
function p3ProcesarListaPresentadores(texto) {
  const lineas = (texto || '').split('\n');
  const resultados = [];
  const errores = [];

  lineas.forEach((linea, idx) => {
    const recortada = linea.trim();
    if (!recortada) return;

    const guionIdx = recortada.indexOf('-');
    if (guionIdx === -1) {
      errores.push({ linea: idx + 1, texto: recortada, error: 'Falta el guion (-) entre nombre y programa.' });
      return;
    }

    const nombre = recortada.slice(0, guionIdx).trim();
    const programa = recortada.slice(guionIdx + 1).trim();

    if (!nombre) {
      errores.push({ linea: idx + 1, texto: recortada, error: 'Nombre vacío.' });
      return;
    }
    if (!programa) {
      errores.push({ linea: idx + 1, texto: recortada, error: 'Programa/canal vacío.' });
      return;
    }

    resultados.push({ nombre, programa });
  });

  return { validos: resultados, errores };
}

// Guardar lote presentadores
function p3GuardarLotePresentadores(lista) {
  const db = p3CargarDB();
  let agregados = 0;
  const duplicados = [];

  lista.forEach(({ nombre, programa }) => {
    const nombreLower = nombre.toLowerCase();
    const existe = db.presentadores.some((p) => p.nombre.toLowerCase() === nombreLower);
    if (existe) {
      duplicados.push(nombre);
      return;
    }

    const avatar = { ...P3_AVATAR_DEFAULT };
    const nuevo = {
      id: `pres-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      nombre,
      programa,
      programas: [programa],
      franja: '',
      franjaHorario: null,
      horarios: [],
      avatar,
      disponible: true,
      esDefecto: false
    };

    db.presentadores.push(nuevo);
    agregados++;
  });

  if (agregados > 0) {
    db.historialPresentadoresBorrado = false;
    p3SincronizarProgramasDesdePresentadores(db, false);
    p3GuardarDB(db);
    refrescarTodo();
  }

  return { agregados, duplicados };
}

// Vista previa carga rapida
function p3ActualizarVistaPreviaBulk() {
  const input = document.getElementById('presentadores-bulk-input');
  const preview = document.getElementById('bulk-preview');
  if (!input || !preview) return;

  const texto = input.value;
  const { validos, errores } = p3ProcesarListaPresentadores(texto);

  if (!texto.trim()) {
    preview.hidden = true;
    preview.textContent = '';
    preview.className = 'form-help';
    return;
  }

  if (validos.length === 0 && errores.length === 0) {
    preview.hidden = true;
    preview.textContent = '';
    preview.className = 'form-help';
    return;
  }

  let mensaje = '';
  if (validos.length > 0) {
    mensaje += `Se agregarán ${validos.length} presentador${validos.length === 1 ? '' : 'es'}:\n`;
    validos.forEach((item, i) => {
      mensaje += `${i + 1}. ${item.nombre} — ${item.programa}\n`;
    });
  }
  if (errores.length > 0) {
    if (mensaje) mensaje += '\n';
    mensaje += `Líneas con formato incompleto (${errores.length}):\n`;
    errores.forEach((err) => {
      mensaje += `  Línea ${err.linea}: ${err.texto} — ${err.error}\n`;
    });
  }

  preview.textContent = mensaje.trim();
  preview.hidden = false;
  preview.className = errores.length > 0 ? 'form-help warning' : 'form-help valid';
}

// Guardar presentadores por lote
function p3GuardarPresentadoresBulk(e) {
  e.preventDefault();

  const input = document.getElementById('presentadores-bulk-input');
  const errorEl = document.getElementById('presentadores-bulk-error');
  if (!input) return;

  const texto = input.value;
  const { validos, errores } = p3ProcesarListaPresentadores(texto);

  if (validos.length === 0) {
    if (errorEl) {
      errorEl.textContent = 'No hay líneas válidas para procesar. Revisa el formato: Nombre - Programa';
      errorEl.hidden = false;
    }
    input.focus();
    return;
  }

  if (errorEl) {
    errorEl.hidden = true;
    errorEl.textContent = '';
  }

  const resultado = p3GuardarLotePresentadores(validos);

  let mensaje = '';
  if (resultado.agregados > 0) {
    mensaje = `Se agregaron ${resultado.agregados} presentador${resultado.agregados === 1 ? '' : 'es'} correctamente.`;
  }
  if (resultado.duplicados.length > 0) {
    if (mensaje) mensaje += ' ';
    mensaje += `${resultado.duplicados.length} ya existían: ${resultado.duplicados.join(', ')}.`;
  }
  if (errores.length > 0) {
    if (mensaje) mensaje += ' ';
    mensaje += `${errores.length} línea${errores.length === 1 ? '' : 's'} con formato incompleto no se procesaron.`;
  }

  p3MostrarMensaje(resultado.agregados > 0 ? 'success' : 'warning', mensaje);
  input.value = '';
  const preview = document.getElementById('bulk-preview');
  if (preview) {
    preview.hidden = true;
    preview.textContent = '';
    preview.className = 'form-help';
  }
  p3RestablecerFormularioPresentador(true);
}

// Cambiar pestaña formulario presentador
function p3CambiarModoFormulario(modo) {
  const tabIndividual = document.getElementById('tab-individual');
  const tabBulk = document.getElementById('tab-bulk');
  const panelIndividual = document.getElementById('panel-individual');
  const panelBulk = document.getElementById('panel-bulk');
  const form = document.getElementById('form-agregar-presentador');

  if (!tabIndividual || !tabBulk || !panelIndividual || !panelBulk || !form) return;

  const esBulk = modo === 'bulk';

  tabIndividual.setAttribute('aria-selected', String(!esBulk));
  tabIndividual.classList.toggle('is-active', !esBulk);
  tabBulk.setAttribute('aria-selected', String(esBulk));
  tabBulk.classList.toggle('is-active', esBulk);

  panelIndividual.hidden = esBulk;
  panelIndividual.classList.toggle('is-active', !esBulk);
  panelBulk.hidden = !esBulk;
  panelBulk.classList.toggle('is-active', esBulk);

  form.dataset.modo = esBulk ? 'bulk' : 'individual';

  if (esBulk) {
    document.getElementById('presentadores-bulk-input')?.focus();
  } else {
    document.getElementById('presentador-nombre')?.focus();
  }
}

function p3RestablecerFormularioPresentador(ocultar) {
  document.getElementById('form-agregar-presentador')?.reset();
  p3LimpiarErroresPresentador();
  p3AvatarEditadoManualmente = false;
  p3ActualizarPreviewAvatar();

  // Resetear elementos de carga rapida
  const bulkInput = document.getElementById('presentadores-bulk-input');
  const bulkPreview = document.getElementById('bulk-preview');
  const bulkError = document.getElementById('presentadores-bulk-error');
  if (bulkInput) bulkInput.value = '';
  if (bulkPreview) {
    bulkPreview.hidden = true;
    bulkPreview.textContent = '';
    bulkPreview.className = 'form-help';
  }
  if (bulkError) {
    bulkError.hidden = true;
    bulkError.textContent = '';
  }

  // Resetear a modo individual
  p3CambiarModoFormulario('individual');

  const avatarEditor = document.getElementById('avatar-editor');
  const avatarToggle = document.getElementById('btn-toggle-avatar-editor');
  if (avatarEditor) avatarEditor.hidden = true;
  if (avatarToggle) {
    avatarToggle.setAttribute('aria-expanded', 'false');
    avatarToggle.textContent = 'Personalizar avatar';
  }
  p3PresentadorEditandoId = null;
  p3PresentadorModalBorrador = false;
  const panel = document.getElementById('presenter-form-panel');
  const backdrop = document.getElementById('presenter-form-backdrop');
  const legend = document.getElementById('presenter-form-legend');
  const submit = document.getElementById('btn-agregar-presentador');
  if (panel && ocultar) {
    panel.hidden = true;
    if (backdrop) backdrop.hidden = true;
    document.body.classList.remove('presenter-modal-open');
    p3RestaurarFocoModalPresentador();
  }
  if (legend) legend.textContent = 'Agregar presentador y programa';
  if (submit) submit.textContent = 'Agregar presentador';
  p4PrepararFormularioPresentador();
  p3ActualizarBotonFormularioPresentador();
}

function p3ActualizarBotonFormularioPresentador() {
  const toggle = document.getElementById('btn-toggle-presenter-form');
  const panel = document.getElementById('presenter-form-panel');
  if (!toggle || !panel) return;

  const abierto = !panel.hidden;
  toggle.setAttribute('aria-expanded', String(abierto));
  const icono = toggle.querySelector('.presenter-add-card__plus');
  const etiqueta = toggle.querySelector('.presenter-add-card__label');
  if (icono && etiqueta) {
    icono.textContent = abierto ? '-' : '+';
    etiqueta.textContent = abierto ? 'Cerrar formulario' : 'Añadir presentador';
  } else {
    toggle.textContent = abierto ? '- Cerrar formulario' : '+ Añadir presentador';
  }
}

function p3MostrarModalPresentador(trigger) {
  const panel = document.getElementById('presenter-form-panel');
  const backdrop = document.getElementById('presenter-form-backdrop');
  if (!panel || !backdrop) return;

  if (trigger) p3PresentadorModalTrigger = trigger;
  p3PresentadorModalBorrador = false;
  panel.hidden = false;
  backdrop.hidden = false;
  document.body.classList.add('presenter-modal-open');
  p3ActualizarBotonFormularioPresentador();
  document.getElementById('presentador-nombre')?.focus();
}

function p3CerrarModalPresentador() {
  const panel = document.getElementById('presenter-form-panel');
  const backdrop = document.getElementById('presenter-form-backdrop');
  if (!panel || panel.hidden) return;

  panel.hidden = true;
  if (backdrop) backdrop.hidden = true;
  document.body.classList.remove('presenter-modal-open');
  p3PresentadorModalBorrador = true;
  p3ActualizarBotonFormularioPresentador();
  p3RestaurarFocoModalPresentador();
}

function p3RestaurarFocoModalPresentador() {
  const trigger = p3PresentadorModalTrigger?.isConnected
    ? p3PresentadorModalTrigger
    : document.getElementById('btn-toggle-presenter-form');
  p3PresentadorModalTrigger = null;
  trigger?.focus();
}

function p3ManejarTeclasModalPresentador(event) {
  const panel = document.getElementById('presenter-form-panel');
  if (!panel || panel.hidden) return;

  if (event.key === 'Escape') {
    event.preventDefault();
    p3CerrarModalPresentador();
    return;
  }
  if (event.key !== 'Tab') return;

  const elementosEnfocables = [...panel.querySelectorAll(
    'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
  )].filter((element) => !element.hidden && element.getClientRects().length > 0);
  if (elementosEnfocables.length === 0) {
    event.preventDefault();
    return;
  }

  const primero = elementosEnfocables[0];
  const ultimo = elementosEnfocables[elementosEnfocables.length - 1];
  if (!panel.contains(document.activeElement)) {
    event.preventDefault();
    (event.shiftKey ? ultimo : primero).focus();
  } else if (event.shiftKey && document.activeElement === primero) {
    event.preventDefault();
    ultimo.focus();
  } else if (!event.shiftKey && document.activeElement === ultimo) {
    event.preventDefault();
    primero.focus();
  }
}

function p3GuardarEdicionPresentador(presenterId, nombre, programa, franja, avatar, asignacion) {
  const db = p3CargarDB();
  const item = db.presentadores.find((presentador) => presentador.id === presenterId);
  if (!item) return false;
  const duplicado = db.presentadores.find((presentador) =>
    presentador.id !== presenterId
    && presentador.nombre.trim().toLocaleLowerCase() === nombre.toLocaleLowerCase()
  );
  if (duplicado) {
    abrirAlertaGenerica(`Ya hay un presentador con el nombre "${duplicado.nombre}". Usa un nombre distinto para diferenciarlo.`);
    return false;
  }

  const nombreAnterior = item.nombre;
  item.nombre = nombre;
  item.programas = [...new Set(programa.split(',').map((valor) => valor.trim()).filter(Boolean))];
  item.programa = item.programas.join(', ');
  const programasActualizados = new Set(item.programas.map(p3NormalizarTexto));
  (db.programas || []).forEach((programaRegistrado) => {
    const coincide = programasActualizados.has(p3NormalizarTexto(programaRegistrado.nombre));
    const ids = programaRegistrado.presenterIds || [];
    programaRegistrado.presenterIds = coincide
      ? [...new Set([...ids, item.id])]
      : ids.filter((id) => id !== item.id);
  });
  if (franja && franja.franja) {
    item.franja = franja.franja;
    item.franjaHorario = franja.franjaHorario;
  }
  if (avatar) item.avatar = p3NormalizarAvatar(avatar);
  p4AsignarProgramacion(db, item, asignacion);

  if (nombreAnterior.toLocaleLowerCase() !== nombre.toLocaleLowerCase()) {
    (db.relevos || []).forEach((relevo) => {
      if ((relevo.titular || '').trim().toLocaleLowerCase() === nombreAnterior.toLocaleLowerCase()) relevo.titular = nombre;
      if ((relevo.relevo || '').trim().toLocaleLowerCase() === nombreAnterior.toLocaleLowerCase()) relevo.relevo = nombre;
    });
    p4RenombrarPresentadorEnCanales(db, item.id, nombreAnterior, nombre);
  }

  item.programas.forEach((nombrePrograma) => p3AsegurarPrograma(db, nombrePrograma, item.id));
  p3SincronizarProgramasDesdePresentadores(db);
  p3GuardarDB(db);
  refrescarTodo();
  return true;
}

function p3EditarPresentador(presenterId, trigger) {
  const db = p3CargarDB();
  const item = db.presentadores.find((p) => p.id === presenterId);
  if (!item) return;

  p3RestablecerFormularioPresentador(false);
  p3PresentadorEditandoId = item.id;
  document.getElementById('presentador-nombre').value = item.nombre;
  document.getElementById('presentador-programa').value = p3ObtenerProgramasPresentador(item).join(', ');
  p3CargarFranjaEnFormulario(item);
  p4CargarAsignacionEnPresentadorForm(item);
  p3AvatarEditadoManualmente = false;
  p3CargarAvatarEnFormulario(item.avatar);

  const legend = document.getElementById('presenter-form-legend');
  const submit = document.getElementById('btn-agregar-presentador');
  if (legend) legend.textContent = `Editar a ${item.nombre}`;
  if (submit) submit.textContent = 'Guardar cambios';
  p3MostrarModalPresentador(trigger);
}

// ESTADO DEL MODAL DE ELIMINACION DE PRESENTADOR
let p3EliminarPresentadorId = null;


// ABRE EL MODAL DE DECISION AL ELIMINAR PRESENTADOR
function p3EliminarPresentador(presenterId) {
  const db = p3CargarDB();
  const item = db.presentadores.find((p) => p.id === presenterId);
  if (!item) return;

  p3EliminarPresentadorId = presenterId;
  const programas = p3ProgramasAsociadosPresentador(db, item);

  const mensaje = document.getElementById('eliminar-presentador-mensaje');
  if (mensaje) mensaje.textContent = `¿Qué deseas hacer con el/los programa(s) de "${item.nombre}"?`;
  const listaProgramas = document.getElementById('eliminar-presentador-programas');
  if (listaProgramas) {
    listaProgramas.textContent = programas.length
      ? `Programas asociados: ${programas.map((p) => p.nombre).join(', ')}.`
      : 'Este presentador no tiene programas asociados.';
  }

  p3LimpiarFormularioEliminar();
  p3LlenarSugerenciasEliminar(db, presenterId);
  const error = document.getElementById('eliminar-presentador-error');
  if (error) {
    error.hidden = true;
    error.textContent = '';
  }
  abrirModal('modal-eliminar-presentador');
}


// LIMPIA CAMPOS Y SELECCION DEL MODAL ELIMINAR
function p3LimpiarFormularioEliminar() {
  document.querySelectorAll('input[name="eliminarPresentadorAccion"]').forEach((radio) => {
    radio.checked = radio.value === 'ninguno';
  });
  ['eliminar-presentador-nuevo', 'eliminar-presentador-suplente'].forEach((id) => {
    const input = document.getElementById(id);
    if (input) input.value = '';
  });
  [
    'eliminar-presentador-nuevo-wrap',
    'eliminar-presentador-suplente-wrap',
    'eliminar-presentador-no-existe'
  ].forEach((id) => {
    const el = document.getElementById(id);
    if (el) el.hidden = true;
  });
  const btnCrear = document.getElementById('btn-crear-presentador-eliminar');
  if (btnCrear) btnCrear.hidden = true;
}


// PROGRAMAS ASOCIADOS A UN PRESENTADOR
function p3ProgramasAsociadosPresentador(db, presentador) {
  return (db.programas || []).filter((programa) => {
    const porId = (programa.presenterIds || []).includes(presentador.id);
    const porNombre = p3ObtenerProgramasPresentador(presentador)
      .some((nombre) => p3ClaveNombre(nombre) === p3ClaveNombre(programa.nombre));
    return porId || porNombre;
  });
}


// LLENA SUGERENCIAS DE PRESENTADORES EXCLUYENDO EL QUE SE ELIMINA
function p3LlenarSugerenciasEliminar(db, excluirId) {
  const presentes = (db.presentadores || []).filter((p) => p.id !== excluirId);
  ['eliminar-presentador-sugerencias', 'eliminar-presentador-sugerencias-suplente'].forEach((id) => {
    const datalist = document.getElementById(id);
    if (datalist) datalist.replaceChildren(...presentes.map((p) => new Option(p.nombre, p.nombre)));
  });
  p3PintarChipsEliminar('eliminar-presentador-sugeridos', presentes, 'eliminar-presentador-nuevo');
  p3PintarChipsEliminar('eliminar-presentador-sugeridos-suplente', presentes, 'eliminar-presentador-suplente');
}


// PINTA CHIPS CLICABLES DE SUGERIDOS
function p3PintarChipsEliminar(contenedorId, presentadores, inputId) {
  const contenedor = document.getElementById(contenedorId);
  if (!contenedor) return;
  const input = document.getElementById(inputId);
  contenedor.replaceChildren(...presentadores.map((presentador) => {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'presenter-suggestion-chip';
    chip.textContent = presentador.nombre;
    chip.addEventListener('click', () => {
      if (input) {
        input.value = presentador.nombre;
        input.focus();
      }
      if (inputId === 'eliminar-presentador-nuevo') p3ValidarNuevoPresentadorEliminar();
    });
    return chip;
  }));
}


// VALIDA SI EL NUEVO NOMBRE COINCIDE CON UN PRESENTADOR EXISTENTE
function p3ValidarNuevoPresentadorEliminar() {
  const input = document.getElementById('eliminar-presentador-nuevo');
  const aviso = document.getElementById('eliminar-presentador-no-existe');
  const btnCrear = document.getElementById('btn-crear-presentador-eliminar');
  const db = p3CargarDB();
  const nombre = (input?.value || '').trim();
  if (!nombre) {
    if (aviso) aviso.hidden = true;
    if (btnCrear) btnCrear.hidden = true;
    return;
  }
  const coincide = (db.presentadores || []).some((p) =>
    p.id !== p3EliminarPresentadorId && p3ClaveNombre(p.nombre) === p3ClaveNombre(nombre)
  );
  if (aviso) aviso.hidden = coincide;
  if (btnCrear) btnCrear.hidden = coincide;
}


// MUESTRA U OCULTA CAMPOS SEGUN LA ACCION ELEGIDA
function p3CambiarAccionEliminar() {
  const seleccionada = document.querySelector('input[name="eliminarPresentadorAccion"]:checked')?.value || 'ninguno';
  const wrapNuevo = document.getElementById('eliminar-presentador-nuevo-wrap');
  const wrapSuplente = document.getElementById('eliminar-presentador-suplente-wrap');
  if (wrapNuevo) wrapNuevo.hidden = seleccionada !== 'nuevo';
  if (wrapSuplente) wrapSuplente.hidden = seleccionada !== 'suplente';
  if (seleccionada === 'nuevo') p3ValidarNuevoPresentadorEliminar();
}


// CREA UN PRESENTADOR NUEVO CON LOS DATOS DISPONIBLES
function p3CrearPresentadorDesdeEliminar(db, nombre, programas) {
  const nombres = programas.map((p) => p.nombre);
  const nuevo = {
    id: `pres-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    nombre,
    programa: nombres.join(', '),
    programas: nombres,
    franja: '',
    franjaHorario: null,
    horarios: [],
    avatar: p3NormalizarAvatar({ ...P3_AVATAR_DEFAULT }),
    disponible: true,
    esDefecto: false
  };
  db.presentadores.push(nuevo);
  db.historialPresentadoresBorrado = false;
  return nuevo;
}


// ETIQUETA CORTA DE LA ACCION ELEGIDA
function p3EtiquetaAccion(accion) {
  return {
    eliminar: 'eliminar programas',
    nuevo: 'nuevo presentador',
    suplente: 'presentador reemplazo',
    ninguno: 'dejar sin presentador'
  }[accion] || accion;
}


// CONFIRMA LA ELIMINACION Y APLICA LA DECISION
function p3ConfirmarEliminacionPresentador(forzarCreacion = false) {
  const db = p3CargarDB();
  const eliminado = db.presentadores.find((p) => p.id === p3EliminarPresentadorId);
  const error = document.getElementById('eliminar-presentador-error');
  const mostrarError = (texto) => {
    if (error) {
      error.textContent = texto;
      error.hidden = false;
    }
  };
  if (!eliminado) {
    p3CerrarModalEliminar();
    return;
  }

  const accion = document.querySelector('input[name="eliminarPresentadorAccion"]:checked')?.value || 'ninguno';
  const programas = p3ProgramasAsociadosPresentador(db, eliminado);

  // RESOLVER PRESENTADOR DESTINO PARA NUEVO O SUPLENTE
  let presentadorDestino = null;
  if (accion === 'nuevo' || accion === 'suplente') {
    const inputId = accion === 'nuevo' ? 'eliminar-presentador-nuevo' : 'eliminar-presentador-suplente';
    const nombreDestino = (document.getElementById(inputId)?.value || '').trim();
    if (!nombreDestino) {
      mostrarError('Escribe o elige el nombre del presentador.');
      return;
    }
    presentadorDestino = (db.presentadores || []).find((p) =>
      p.id !== eliminado.id && p3ClaveNombre(p.nombre) === p3ClaveNombre(nombreDestino)
    ) || null;
    if (!presentadorDestino && accion === 'nuevo' && !forzarCreacion) {
      p3ValidarNuevoPresentadorEliminar();
      mostrarError('El nombre no coincide con un presentador existente. Usa "Crear y asignar nuevo presentador".');
      return;
    }
    if (!presentadorDestino) {
      presentadorDestino = p3CrearPresentadorDesdeEliminar(db, nombreDestino, programas);
    }
  }

  // GUARDAR DATOS ORIGINALES PARA LA PAPELERA
  const datosOriginales = JSON.parse(JSON.stringify({
    presentador: eliminado,
    programas: db.programas,
    channels: db.channels,
    relevos: db.relevos
  }));
  const itemPapelera = admCrearItem(
    'presentadores',
    'Presentadores',
    `Se quitó a ${eliminado.nombre} (${eliminado.programa}). Decisión: ${p3EtiquetaAccion(accion)}.`,
    datosOriginales
  );

  // DESVINCULAR PRIMERO AL PRESENTADOR ELIMINADO
  (db.programas || []).forEach((programa) => {
    programa.presenterIds = (programa.presenterIds || []).filter((id) => id !== eliminado.id);
  });

  // APLICAR LA DECISION SOBRE LOS PROGRAMAS ASOCIADOS
  if (accion === 'eliminar') {
    const idsProgramas = new Set(programas.map((p) => p.id));
    db.programas = (db.programas || []).filter((programa) => !idsProgramas.has(programa.id));
  } else if ((accion === 'nuevo' || accion === 'suplente') && presentadorDestino) {
    programas.forEach((programa) => {
      const actual = (db.programas || []).find((p) => p.id === programa.id);
      if (!actual) return;
      actual.presenterIds = [...new Set([...(actual.presenterIds || []), presentadorDestino.id])];
    });
    const nombresProgramas = programas.map((p) => p.nombre);
    presentadorDestino.programas = [...new Set([
      ...p3ObtenerProgramasPresentador(presentadorDestino),
      ...nombresProgramas
    ])];
    presentadorDestino.programa = presentadorDestino.programas.join(', ');
  }

  // ELIMINAR AL PRESENTADOR Y LIMPIAR REFERENCIAS
  db.presentadores = db.presentadores.filter((p) => p.id !== eliminado.id);
  if (db.presentadores.length === 0) db.historialPresentadoresBorrado = true;
  p4EliminarAsignacionesPresentador(db, eliminado);

  if (accion !== 'eliminar') p3SincronizarProgramasDesdePresentadores(db);
  p3GuardarDB(db);
  admAgregarItem(itemPapelera);
  refrescarTodo();
  p3CerrarModalEliminar();
  p3MostrarMensaje('warning', `Se quitó a ${eliminado.nombre} de la lista.`);
}


// CREA UN NUEVO PRESENTADOR Y APLICA LA DECISION
function p3CrearYAplicarNuevoPresentador() {
  const nombre = (document.getElementById('eliminar-presentador-nuevo')?.value || '').trim();
  if (!nombre) {
    p3ValidarNuevoPresentadorEliminar();
    return;
  }
  const radioNuevo = document.querySelector('input[name="eliminarPresentadorAccion"][value="nuevo"]');
  if (radioNuevo) radioNuevo.checked = true;
  p3ConfirmarEliminacionPresentador(true);
}


// CIERRA EL MODAL DE ELIMINACION
function p3CerrarModalEliminar() {
  cerrarModal('modal-eliminar-presentador');
  p3EliminarPresentadorId = null;
}


// INICIALIZA LOS CONTROLES DEL MODAL DE ELIMINACION
function p3InicializarModalEliminar() {
  document.querySelectorAll('input[name="eliminarPresentadorAccion"]').forEach((radio) => {
    radio.addEventListener('change', p3CambiarAccionEliminar);
  });
  document.getElementById('eliminar-presentador-nuevo')?.addEventListener('input', p3ValidarNuevoPresentadorEliminar);
  document.getElementById('btn-crear-presentador-eliminar')?.addEventListener('click', p3CrearYAplicarNuevoPresentador);
  document.getElementById('btn-eliminar-presentador-cancel')?.addEventListener('click', p3CerrarModalEliminar);
  document.getElementById('btn-eliminar-presentador-confirm')?.addEventListener('click', () => p3ConfirmarEliminacionPresentador());
  document.getElementById('modal-eliminar-presentador')?.addEventListener('close', () => {
    p3EliminarPresentadorId = null;
  });
}

// Borrar historial presentadores
function p3EjecutarBorradoHistorial() {
  const db = p3CargarDB();
  db.presentadores = [];
  (db.programas || []).forEach((programa) => {
    programa.presenterIds = [];
  });
  db.historialPresentadoresBorrado = true;
  p4EliminarTodasLasAsignaciones(db);

  p3GuardarDB(db);
  refrescarTodo();

  const boxConfirm = document.getElementById('confirm-borrar-historial-presentadores');
  if (boxConfirm) boxConfirm.hidden = true;

  p3MostrarMensaje(
    'warning',
    'Historial de presentadores borrado. La lista quedó vacía para crearla desde cero.'
  );
}

// Normalizar texto para busqueda (sin tildes, minusculas)
function p3NormalizarTexto(texto) {
  return (texto || '')
    .toString()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim();
}


// CLAVE DE COMPARACION DE NOMBRES (IGNORA MAYUSCULAS Y ESPACIOS EXTRA)
function p3ClaveNombre(texto) {
  return p3NormalizarTexto(texto).replace(/\s+/g, ' ');
}


// ASEGURA QUE UN PROGRAMA EXISTA Y VINCULE AL PRESENTADOR
function p3AsegurarPrograma(db, nombre, presentadorId) {
  const nombreLimpio = (nombre || '').trim();
  if (!nombreLimpio || !Array.isArray(db.programas)) {
    if (!db.programas) db.programas = [];
  }
  if (!nombreLimpio) return;
  const existente = db.programas.find((programa) =>
    p3ClaveNombre(programa.nombre) === p3ClaveNombre(nombreLimpio)
  );
  if (existente) {
    if (presentadorId) {
      existente.presenterIds = [...new Set([...(existente.presenterIds || []), presentadorId])];
    }
    return;
  }
  db.programas.push({
    id: `prog-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    nombre: nombreLimpio,
    channelIds: [],
    presenterIds: presentadorId ? [presentadorId] : [],
    sinopsis: '',
    invitadosEspeciales: ''
  });
}

function p3InicializarControlesHistorial() {
  const btnAbrirConfirm = document.getElementById('btn-borrar-historial-presentadores');
  const boxConfirm = document.getElementById('confirm-borrar-historial-presentadores');
  const btnCancelar = document.getElementById('btn-cancelar-borrar-historial');
  const btnConfirmar = document.getElementById('btn-confirmar-borrar-historial');

  btnAbrirConfirm?.addEventListener('click', () => {
    if (boxConfirm) boxConfirm.hidden = false;
  });

  btnCancelar?.addEventListener('click', () => {
    if (boxConfirm) boxConfirm.hidden = true;
  });

  btnConfirmar?.addEventListener('click', p3EjecutarBorradoHistorial);
}

function p3RenderizarProgramas() {
  const db = p3CargarDB();
  const grid = document.getElementById('programas-grid');
  const emptyState = document.getElementById('programas-empty-state');
  if (!grid) return;

  const canalesPorId = new Map((db.channels || []).map((canal) => [canal.id, canal.name]));
  const presentadoresPorId = new Map((db.presentadores || []).map((presentador) => [presentador.id, presentador.nombre]));
  const programas = db.programas || [];
  grid.replaceChildren();
  if (emptyState) emptyState.hidden = programas.length > 0;
  p3ActualizarCatalogoProgramasPresentadores(db);

  programas.forEach((programa) => {
    const card = document.createElement('article');
    card.className = 'presenter-card program-card';
    card.dataset.programId = programa.id;
    const canales = (programa.channelIds || []).map((id) => canalesPorId.get(id)).filter(Boolean);
    const presentadorIds = programa.presenterIds?.length
      ? programa.presenterIds
      : (db.presentadores || [])
        .filter((presentador) => p3ObtenerProgramasPresentador(presentador)
          .some((nombre) => p3NormalizarTexto(nombre) === p3NormalizarTexto(programa.nombre)))
        .map((presentador) => presentador.id);
    const nombresPresentadores = presentadorIds.map((id) => presentadoresPorId.get(id)).filter(Boolean);
    const sinopsis = programa.sinopsis || programa.descripcion || '';
    const invitados = programa.invitadosEspeciales || programa.invitados || '';
    card.dataset.searchText = [
      programa.nombre,
      canales.join(' '),
      nombresPresentadores.join(' '),
      sinopsis,
      invitados
    ].join(' ');
    card.innerHTML = `
      <header class="presenter-card__header">
        <button type="button" class="presenter-card__toggle program-card__toggle" aria-expanded="false">
          <span class="program-card__identity">
            <span class="presenter-card__name" data-field="program-name"></span>
            <span class="presenter-card__program" data-field="program-summary"></span>
          </span>
          <span class="presenter-card__plus" aria-hidden="true">??</span>
        </button>
      </header>
      <div class="presenter-card__details program-card__details" hidden>
        <p class="program-card__detail"><strong>Canal o canales:</strong> <span data-field="program-channels"></span></p>
        <p class="program-card__detail"><strong>Presentador o presentadores:</strong> <span data-field="program-presenters"></span></p>
        <p class="program-card__detail" data-field="program-synopsis-row"><strong>De qué trata:</strong> <span data-field="program-synopsis"></span></p>
        <p class="program-card__detail" data-field="program-guests-row"><strong>Invitados especiales:</strong> <span data-field="program-guests"></span></p>
        <footer class="presenter-card__actions">
          <button type="button" class="btn btn--secondary btn--sm" data-action="edit-program">Editar programa</button>
        </footer>
      </div>
    `;
    card.querySelector('[data-field="program-name"]').textContent = programa.nombre;
    const canalesTexto = canales.length ? canales.join(', ') : 'Sin canal asignado';
    const presentadoresTexto = nombresPresentadores.length ? nombresPresentadores.join(', ') : 'Sin presentador asignado';
    card.querySelector('[data-field="program-summary"]').textContent =
      `${canalesTexto} · ${nombresPresentadores.length} presentador${nombresPresentadores.length === 1 ? '' : 'es'}`;
    card.querySelector('[data-field="program-channels"]').textContent = canalesTexto;
    card.querySelector('[data-field="program-presenters"]').textContent = presentadoresTexto;
    card.querySelector('[data-field="program-synopsis"]').textContent = sinopsis || 'Sin descripción';
    card.querySelector('[data-field="program-guests"]').textContent = invitados || 'Sin invitados registrados';
    card.querySelector('[data-field="program-synopsis-row"]').hidden = !sinopsis;
    card.querySelector('[data-field="program-guests-row"]').hidden = !invitados;

    const toggle = card.querySelector('.program-card__toggle');
    const details = card.querySelector('.program-card__details');
    p3CerrarOtrasTarjetas('programas', card);
    toggle.addEventListener('click', () => {
      const abierto = toggle.getAttribute('aria-expanded') === 'true';
      if (!abierto) p3CerrarOtrasTarjetas('programas', card);
      toggle.setAttribute('aria-expanded', String(!abierto));
      details.hidden = abierto;
      card.classList.toggle('is-expanded', !abierto);
      p3TarjetasExpandidas = document.querySelectorAll('.presenter-card.is-expanded, .program-card.is-expanded').length;
    });
    card.querySelector('[data-action="edit-program"]').addEventListener('click', (event) => {
      p3AbrirFormularioPrograma(programa.id, event.currentTarget);
    });
    grid.appendChild(card);
  });

  // TARJETA + AÑADIR PROGRAMA DENTRO DEL GRID
  const tarjetaAgregar = document.createElement('button');
  tarjetaAgregar.type = 'button';
  tarjetaAgregar.id = 'btn-add-programa';
  tarjetaAgregar.className = 'presenter-card presenter-add-card';
  tarjetaAgregar.setAttribute('aria-label', 'Añadir programa');
  tarjetaAgregar.innerHTML = `
    <span class="presenter-add-card__plus" aria-hidden="true">+</span>
    <span class="presenter-add-card__label">Añadir programa</span>
  `;
  grid.appendChild(tarjetaAgregar);

  p3FiltrarProgramas();
}

// Renderizado de lista
function p3RenderizarPresentadores() {
  const db = p3CargarDB();
  const grid = document.getElementById('presentadores-grid');
  const emptyState = document.getElementById('presentadores-empty-state');
  const countEl = document.getElementById('presentadores-count');
  const tpl = document.getElementById('template-presenter-card');

  if (!grid) return;

  const lista = db.presentadores || [];
  if (countEl) countEl.textContent = String(lista.length);

  grid.innerHTML = '';

  if (lista.length === 0) {
    if (emptyState) emptyState.hidden = false;
  } else if (emptyState) {
    emptyState.hidden = true;
  }

  const semanaActual = p3ObtenerSemanaReferencia(db);

  lista.forEach((pr) => {
    const metricas = p3CalcularMetricasSemanales(db, pr.nombre, semanaActual);
    let card;

    if (tpl && tpl.content) {
      card = tpl.content.firstElementChild.cloneNode(true);
    } else {
      card = document.createElement('article');
      card.className = 'presenter-card';
      card.innerHTML = `
        <header class="presenter-card__header">
          <button type="button" class="presenter-card__toggle" aria-expanded="false">
            <span class="presenter-avatar" data-field="avatar" aria-hidden="true"></span>
            <span class="presenter-card__identity">
            <h4 class="presenter-card__name" data-field="nombre"></h4>
            <p class="presenter-card__program" data-field="programa"></p>
            </span>
            <span class="presenter-card__plus" aria-hidden="true">??</span>
          </button>
        </header>
        <div class="presenter-card__details" hidden>
          <span class="presenter-card__schedule" data-field="franja"></span>
          <ul class="presenter-card__schedule-list" data-field="horarios-franja"></ul>
          <span class="presenter-card__schedule p4cf-schedule-label" data-field="asignaciones-p4-label">Horario de transmisión (semanas):</span>
          <ul class="presenter-card__schedule-list" data-field="asignaciones-p4"></ul>
          <span class="badge" data-field="origen"></span>
          <dl class="presenter-card__stats">
          <div class="presenter-card__stat"><dt>Reemplazos cubiertos</dt><dd data-stat="cubiertos"></dd></div>
          <div class="presenter-card__stat"><dt>Veces relevado</dt><dd data-stat="relevado"></dd></div>
          <div class="presenter-card__stat"><dt>Horas cubiertas</dt><dd data-stat="horas"></dd></div>
          </dl>
          <footer class="presenter-card__actions">
            <button type="button" class="btn btn--secondary btn--sm" data-action="edit-presenter">Editar</button>
            <button type="button" class="btn btn--danger btn--sm" data-action="delete-presenter">Eliminar</button>
          </footer>
        </div>
      `;
    }

    card.dataset.presenterId = pr.id;
    card.dataset.defaultItem = String(Boolean(pr.esDefecto));

    card.querySelector('[data-field="nombre"]').textContent = pr.nombre;
    card.querySelector('[data-field="programa"]').textContent = pr.programa;
    let avatarSvg = '';
    try { avatarSvg = p3GenerarAvatarSVG(pr.avatar); } catch (e) { avatarSvg = ''; }
    const avatarCompacto = card.querySelector('[data-field="avatar"]');
    if (avatarCompacto) avatarCompacto.innerHTML = avatarSvg;
    const franjaEl = card.querySelector('[data-field="franja"]');
    const horariosEl = card.querySelector('[data-field="horarios-franja"]');
    const horariosFranja = p3ObtenerHorariosFranja(pr, db);
    if (franjaEl) {
      franjaEl.textContent = horariosFranja.length > 0
        ? 'Horario de transmisión asignado'
        : (pr.franja ? `${pr.franja} · Sem ${semanaActual}` : `Sem ${semanaActual}`);
    }
    if (horariosEl) {
      horariosEl.replaceChildren(...horariosFranja.map((horario) => {
        const item = document.createElement('li');
        const dia = P4_DIAS_SEMANA.find((registro) => registro.key === horario.dia)?.label || horario.dia;
        item.textContent = `${dia} · ${horario.hora}-${horario.fin} · ${horario.programa}`;
        return item;
      }));
    }

    const asignacionesLabel = card.querySelector('[data-field="asignaciones-p4-label"]');
    const asignacionesEl = card.querySelector('[data-field="asignaciones-p4"]');
    if (asignacionesEl) {
      const asignaciones = p4cfObtenerAsignacionesPresentador(pr.nombre, db);
      asignacionesEl.replaceChildren(...asignaciones.map((a) => {
        const item = document.createElement('li');
        const diaLabel = P4CF_DAYS.find((d) => d.key === a.dia)?.label || a.dia;
        const semanaTexto = a.modalidad === 'mensual' ? `· ${a.semana}` : '';
        item.textContent = `${a.programa} — ${a.canal} · ${diaLabel} ${a.hora}${semanaTexto}`;
        return item;
      }));
      const tieneAsignaciones = asignaciones.length > 0;
      if (asignacionesLabel) asignacionesLabel.hidden = !tieneAsignaciones;
      asignacionesEl.hidden = !tieneAsignaciones;
    }

    const origenEl = card.querySelector('[data-field="origen"]');
    if (origenEl) {
      origenEl.textContent = pr.esDefecto ? 'Ejemplo por defecto' : 'Registrado';
      origenEl.classList.toggle('badge--default', Boolean(pr.esDefecto));
    }

    const cubiertosEl = card.querySelector('[data-stat="cubiertos"]');
    const relevadoEl = card.querySelector('[data-stat="relevado"]');
    const horasEl = card.querySelector('[data-stat="horas"]');

    if (cubiertosEl) cubiertosEl.textContent = String(metricas.relevosHechos);
    if (relevadoEl) relevadoEl.textContent = String(metricas.vecesRelevado);
    if (horasEl) horasEl.textContent = `${metricas.horasCubiertas.toFixed(1)}h`;

    const toggleBtn = card.querySelector('.presenter-card__toggle');
    const details = card.querySelector('.presenter-card__details');
    if (toggleBtn && details) {
      toggleBtn.setAttribute('aria-expanded', 'false');
      details.hidden = true;
      p3CerrarOtrasTarjetas('presentadores', card);
      toggleBtn.addEventListener('click', () => {
        const abierto = toggleBtn.getAttribute('aria-expanded') === 'true';
        if (!abierto) p3CerrarOtrasTarjetas('presentadores', card);
        toggleBtn.setAttribute('aria-expanded', String(!abierto));
        details.hidden = abierto;
        card.classList.toggle('is-expanded', !abierto);
        p3TarjetasExpandidas = document.querySelectorAll('.presenter-card.is-expanded, .program-card.is-expanded').length;
      });
    }

    const editBtn = card.querySelector('[data-action="edit-presenter"]');
    const delBtn = card.querySelector('[data-action="delete-presenter"]');

    if (editBtn) {
      editBtn.dataset.presenterId = pr.id;
      editBtn.addEventListener('click', (event) => p3EditarPresentador(pr.id, event.currentTarget));
    }
    if (delBtn) {
      delBtn.dataset.presenterId = pr.id;
      delBtn.addEventListener('click', () => p3EliminarPresentador(pr.id));
    }

    grid.appendChild(card);
  });

  const panelFormulario = document.getElementById('presenter-form-panel');
  const formularioAbierto = Boolean(panelFormulario && !panelFormulario.hidden);
  const tarjetaAgregar = document.createElement('button');
  tarjetaAgregar.type = 'button';
  tarjetaAgregar.id = 'btn-toggle-presenter-form';
  tarjetaAgregar.className = 'presenter-card presenter-add-card';
  tarjetaAgregar.setAttribute('aria-expanded', String(formularioAbierto));
  tarjetaAgregar.setAttribute('aria-controls', 'presenter-form-panel');
  tarjetaAgregar.innerHTML = `
    <span class="presenter-add-card__plus" aria-hidden="true">${formularioAbierto ? '-' : '+'}</span>
    <span class="presenter-add-card__label">${formularioAbierto ? 'Cerrar formulario' : 'Añadir presentador'}</span>
  `;
  grid.appendChild(tarjetaAgregar);
  p3FiltrarPresentadores();
  p3RenderizarProgramas();
}

// Inicializacion de la Parte 3
function inicializarParte3Presentadores() {
  const db = p3CargarDB();
  p3SincronizarSelectoresParte2(db);
  p3RenderizarPresentadores();
  // Barra busqueda presentadores
  const inputBuscar = document.getElementById('presentadores-buscar');
  const btnLimpiarBuscar = document.getElementById('presentadores-buscar-limpiar');
  const btnLimpiarVacio = document.getElementById('presentadores-buscar-limpiar-vacio');

  inputBuscar?.addEventListener('input', p3FiltrarPresentadores);
  btnLimpiarBuscar?.addEventListener('click', () => {
    inputBuscar.value = '';
    btnLimpiarBuscar.hidden = true;
    p3FiltrarPresentadores();
  });
  btnLimpiarVacio?.addEventListener('click', () => {
    inputBuscar.value = '';
    btnLimpiarBuscar.hidden = true;
    p3FiltrarPresentadores();
  });
  const inputBuscarPrograma = document.getElementById('programas-buscar');
  const btnLimpiarPrograma = document.getElementById('programas-buscar-limpiar');
  inputBuscarPrograma?.addEventListener('input', p3FiltrarProgramas);
  btnLimpiarPrograma?.addEventListener('click', () => {
    inputBuscarPrograma.value = '';
    btnLimpiarPrograma.hidden = true;
    p3FiltrarProgramas();
  });
  document.getElementById('programas-buscar-limpiar-vacio')?.addEventListener('click', () => {
    inputBuscarPrograma.value = '';
    if (btnLimpiarPrograma) btnLimpiarPrograma.hidden = true;
    p3FiltrarProgramas();
  });
  document.getElementById('btn-toggle-all-presentadores')?.addEventListener('click', () => {
    p3PresentadoresMostrarTodos = !p3PresentadoresMostrarTodos;
    if (!p3PresentadoresMostrarTodos) p3PresentadoresIndiceRotacion = 0;
    p3ActualizarVentanaLista('presentadores');
  });
  document.getElementById('btn-toggle-all-programas')?.addEventListener('click', () => {
    p3ProgramasMostrarTodos = !p3ProgramasMostrarTodos;
    if (!p3ProgramasMostrarTodos) p3ProgramasIndiceRotacion = 0;
    p3ActualizarVentanaLista('programas');
  });
  document.getElementById('programas-grid')?.addEventListener('click', (event) => {
    const btnAdd = event.target.closest?.('#btn-add-programa');
    if (!btnAdd) return;
    p3AbrirFormularioPrograma(null, btnAdd);
  });
  document.getElementById('form-programa')?.addEventListener('submit', p3GuardarPrograma);
  document.getElementById('btn-close-programa-dialog')?.addEventListener('click', p3CerrarFormularioPrograma);
  document.getElementById('btn-cancel-programa')?.addEventListener('click', p3CerrarFormularioPrograma);
  document.getElementById('programa-dialog')?.addEventListener('close', () => {
    p3ProgramaEditandoId = null;
    const trigger = p3ProgramaModalTrigger?.isConnected
      ? p3ProgramaModalTrigger
      : document.getElementById('btn-add-programa');
    p3ProgramaModalTrigger = null;
    trigger?.focus();
  });
  p3InicializarControlesHistorial();
  p3InicializarModalEliminar();
  p3ActualizarPreviewAvatar();

  document.querySelectorAll('.avatar-editor select, .avatar-editor input[type="checkbox"]').forEach((control) => {
    control.addEventListener('change', () => {
      p3AvatarEditadoManualmente = true;
      p3ActualizarPreviewAvatar();
    });
  });
  document.getElementById('btn-avatar-random')?.addEventListener('click', p3GenerarAvatarAleatorio);

  document.getElementById('form-agregar-presentador')?.addEventListener('submit', (e) => {
    const form = e.target;
    const modo = form.dataset.modo || 'individual';
    if (modo === 'bulk') {
      p3GuardarPresentadoresBulk(e);
    } else {
      p3AgregarPresentador(e);
    }
  });

  // Pestañas modo formulario
  document.getElementById('tab-individual')?.addEventListener('click', () => p3CambiarModoFormulario('individual'));
  document.getElementById('tab-bulk')?.addEventListener('click', () => p3CambiarModoFormulario('bulk'));

  // Vista previa carga rapida
  document.getElementById('presentadores-bulk-input')?.addEventListener('input', p3ActualizarVistaPreviaBulk);

  const btnToggleAvatar = document.getElementById('btn-toggle-avatar-editor');
  btnToggleAvatar?.addEventListener('click', () => {
    const editor = document.getElementById('avatar-editor');
    if (!editor) return;
    const mostrar = editor.hidden;
    editor.hidden = !mostrar;
    btnToggleAvatar.setAttribute('aria-expanded', String(mostrar));
    btnToggleAvatar.textContent = mostrar ? 'Ocultar opciones del avatar' : 'Personalizar avatar';
    if (mostrar) editor.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });

  const gridPresentadores = document.getElementById('presentadores-grid');
  gridPresentadores?.addEventListener('click', (event) => {
    const btnToggleForm = event.target.closest?.('#btn-toggle-presenter-form');
    if (!btnToggleForm) return;
    const panel = document.getElementById('presenter-form-panel');
    if (!panel) return;
    const mostrar = panel.hidden;
    if (mostrar) {
      if (!p3PresentadorModalBorrador) p3RestablecerFormularioPresentador(false);
      p3MostrarModalPresentador(btnToggleForm);
    } else {
      p3CerrarModalPresentador();
    }
  });

  document.getElementById('btn-close-presenter-form')?.addEventListener('click', p3CerrarModalPresentador);
  const backdrop = document.getElementById('presenter-form-backdrop');
  backdrop?.addEventListener('click', (event) => {
    if (event.target === backdrop) p3CerrarModalPresentador();
  });
  document.addEventListener('keydown', p3ManejarTeclasModalPresentador);

  document.querySelectorAll('[data-section-target="seccion-presentadores"]').forEach((btn) => {
    btn.addEventListener('click', () => {
   p3RenderizarPresentadores();
   p3RenderizarProgramas();
      p3SincronizarSelectoresParte2(p3CargarDB());
    });
  });
}

document.addEventListener('DOMContentLoaded', inicializarParte3Presentadores);

// Parte 5: Estadisticas y reportes
const P5_STORAGE_KEY = 'ondaVivaBitacoraRelevos_v3';

const P5_MESES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'
];

// PRESENTADORES BASE (VACÍO, SIN SEED)
const P5_PRESENTADORES_BASE = [];

const P5_BASE_DB = {
  recorridoCompletado: false,
  anios: [],
  historialPresentadoresBorrado: false,
  programas: [],
  presentadores: [],
  relevos: []
};

let p5ModoVistaActual = 'bars';
let p5TipoGrafica = 'barras';
let p5InformacionExpandida = false;

// Estado y localStorage
function p5CargarDB() {
  if (typeof appState !== 'undefined' && appState.db) {
    const normalized = p5NormalizarDB(appState.db);
    appState.db = normalized;
    return normalized;
  }
  return p5NormalizarDB(clonarPlantilla());
}

function p5NormalizarDB(db) {
  const base = JSON.parse(JSON.stringify(P5_BASE_DB));
  const merged = { ...base, ...(db || {}) };
  if (!Array.isArray(merged.relevos)) merged.relevos = [];
// PRESENTADORES: SIN RESEED AUTOMÁTICO
  if (!Array.isArray(merged.presentadores)) {
    merged.presentadores = [];
  }
  return merged;
}

function p5HoraAMinutos(hhmm) {
  if (!hhmm || !hhmm.includes(':')) return -1;
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function p5CalcularHoras(horaInicio, horaFin) {
  const diff = p5HoraAMinutos(horaFin) - p5HoraAMinutos(horaInicio);
  return diff > 0 ? diff / 60 : 0;
}

function p5ParsearFecha(isoStr) {
  const [y, m, d] = isoStr.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function p5EsEstadoCubierto(estado) {
  return p2ObtenerEstadoValido(estado) === 'Cubierto';
}

function p5EsEstadoPendienteOSinCubrir(estado) {
  const e = (estado || '').trim().toLowerCase();
  return e === 'pendiente' || e === 'sin cubrir' || e === 'en espera' || e === 'no emitido';
}

// Cálculo de métricas para el período seleccionado.
function p5ObtenerPeriodoSeleccionado() {
  const tipo = document.getElementById('stats-period-type')?.value || '';
  const canalId = document.getElementById('stats-canal')?.value || '';
  let fechaInicio = '';
  let fechaFin = '';
  let etiqueta = '';
  let numeroSemanaSeleccionada = null;

  if (tipo === 'dia') {
    const fecha = document.getElementById('stats-fecha')?.value || '';
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return { tipo, canalId, seleccionado: false };
    const date = p5ParsearFecha(fecha);
    if (p5FechaAISO(date) !== fecha) return { tipo, canalId, seleccionado: false };
    fechaInicio = fecha;
    fechaFin = fecha;
    etiqueta = fecha;
  } else if (tipo === 'semana') {
    const value = document.getElementById('stats-semana')?.value || '';
    const match = value.match(/^(\d{4})-W(\d{2})$/);
    if (!match) return { tipo, canalId, seleccionado: false };
    const anio = Number(match[1]);
    const semana = Number(match[2]);
    if (semana < 1 || semana > 53) return { tipo, canalId, seleccionado: false };
    numeroSemanaSeleccionada = semana;
    const jan4 = new Date(anio, 0, 4);
    const dayOfWeek = jan4.getDay() || 7;
    const mondayWeek1 = new Date(jan4);
    mondayWeek1.setDate(jan4.getDate() - dayOfWeek + 1);
    const monday = new Date(mondayWeek1);
    monday.setDate(mondayWeek1.getDate() + (semana - 1) * 7);
    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);
    fechaInicio = p5FechaAISO(monday);
    fechaFin = p5FechaAISO(sunday);
    etiqueta = `Semana ${semana} de ${anio}`;
  } else if (tipo === 'mes') {
    const value = document.getElementById('stats-mes')?.value || '';
    const match = value.match(/^(\d{4})-(\d{2})$/);
    if (!match) return { tipo, canalId, seleccionado: false };
    const anio = Number(match[1]);
    const mes = Number(match[2]);
    if (mes < 1 || mes > 12) return { tipo, canalId, seleccionado: false };
    fechaInicio = `${match[1]}-${match[2]}-01`;
    fechaFin = p5FechaAISO(new Date(anio, mes, 0));
    etiqueta = `${P5_MESES[mes - 1]} ${anio}`;
  } else if (tipo === 'anio') {
    const value = document.getElementById('stats-anio')?.value || '';
    if (!/^\d{4}$/.test(value) || Number(value) < 1900 || Number(value) > 9999) {
      return { tipo, canalId, seleccionado: false };
    }
    fechaInicio = `${value}-01-01`;
    fechaFin = `${value}-12-31`;
    etiqueta = value;
  } else {
    return { tipo, canalId, seleccionado: false };
  }

  return {
    tipo,
    canalId,
    fechaInicio,
    fechaFin,
    numeroSemana: numeroSemanaSeleccionada,
    etiqueta,
    anio: Number(fechaInicio.slice(0, 4)),
    mes: Number(fechaInicio.slice(5, 7)),
    seleccionado: true
  };
}

function p5FechaAISO(fecha) {
  return `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}-${String(fecha.getDate()).padStart(2, '0')}`;
}

function p5ActualizarControlesPeriodo() {
  const tipo = document.getElementById('stats-period-type')?.value || '';
  document.querySelectorAll('[data-period-control]').forEach((control) => {
    control.hidden = control.dataset.periodControl !== tipo;
  });
  const filtroCanal = document.querySelector('[data-period-channel]');
  if (filtroCanal) filtroCanal.hidden = !tipo;
}

function p5FiltrarRelevosPeriodo(db, periodo) {
  if (!periodo?.seleccionado) return [];
  return (db.relevos || []).filter((relevo) =>
    relevo.fecha >= periodo.fechaInicio
    && relevo.fecha <= periodo.fechaFin
    && (!periodo.canalId || relevo.canalId === periodo.canalId)
  );
}

function p5CalcularSemanasPeriodo(periodo, relevosPeriodo) {
  const inicioPeriodo = p5ParsearFecha(periodo.fechaInicio);
  const finPeriodo = p5ParsearFecha(periodo.fechaFin);
  const semanas = new Map();
  const cursor = new Date(inicioPeriodo);
  let numero = 1;

  while (cursor <= finPeriodo) {
    const lunes = new Date(cursor);
    lunes.setDate(cursor.getDate() - ((cursor.getDay() + 6) % 7));
    const domingo = new Date(lunes);
    domingo.setDate(lunes.getDate() + 6);
    const inicio = p5FechaAISO(lunes) < periodo.fechaInicio ? periodo.fechaInicio : p5FechaAISO(lunes);
    const fin = p5FechaAISO(domingo) > periodo.fechaFin ? periodo.fechaFin : p5FechaAISO(domingo);
    const key = p5FechaAISO(lunes);
    if (!semanas.has(key)) {
      semanas.set(key, {
        numero: numero++,
        rango: `${inicio} al ${fin}`,
        inicio,
        fin
      });
    }
    cursor.setDate(cursor.getDate() + 1);
  }

  return [...semanas.values()].map((semana) => {
    const numero = semana.numero;
    const relevosSemana = relevosPeriodo.filter(
      (relevo) => relevo.fecha >= semana.inicio && relevo.fecha <= semana.fin
    );
    const horas = relevosSemana
      .filter((relevo) => p5EsEstadoCubierto(relevo.estado))
      .reduce((acc, relevo) => acc + p5CalcularHoras(relevo.horaInicio, relevo.horaFin), 0);
    return {
      numero,
      etiqueta: periodo.tipo === 'dia' ? 'Día seleccionado' : `Semana ${numero}`,
      rango: semana.rango,
      total: relevosSemana.length,
      horas: Number(horas.toFixed(1))
    };
  });
}

function p5ObtenerListaPresentadores(db, relevosPeriodo) {
  const nombres = new Set();
  (db.presentadores || []).forEach((p) => {
    if (p?.nombre?.trim()) nombres.add(p.nombre.trim());
  });
  relevosPeriodo.forEach((r) => {
    if (r.titular?.trim()) nombres.add(r.titular.trim());
    if (r.relevo?.trim()) nombres.add(r.relevo.trim());
  });
  return Array.from(nombres);
}

// Saldo de equidad
function p5CalcularMetricasPresentadores(db, relevosPeriodo) {
  const nombres = p5ObtenerListaPresentadores(db, relevosPeriodo);

  return nombres.map((nombre) => {
    const objetivo = nombre.toLowerCase();

    const cubiertosRelevos = relevosPeriodo.filter(
      (r) => (r.relevo || '').trim().toLowerCase() === objetivo && p5EsEstadoCubierto(r.estado)
    );

    const relevosHechosTotal = relevosPeriodo.filter(
      (r) => (r.relevo || '').trim().toLowerCase() === objetivo
    );

    const vecesRelevado = relevosPeriodo.filter(
      (r) => (r.titular || '').trim().toLowerCase() === objetivo
    ).length;

    const horasCubiertas = cubiertosRelevos.reduce(
      (acc, r) => acc + p5CalcularHoras(r.horaInicio, r.horaFin),
      0
    );

    const cubiertosCount = cubiertosRelevos.length;
    const saldoNeto = cubiertosCount - vecesRelevado;

    return {
      nombre,
      relevosHechos: relevosHechosTotal.length,
      cubiertosCount,
      vecesRelevado,
      horasCubiertas: Number(horasCubiertas.toFixed(1)),
      saldoNeto
    };
  });
}

function p5CalcularResumenPeriodo(db, periodo) {
  const relevosPeriodo = p5FiltrarRelevosPeriodo(db, periodo);
  const pendientes = relevosPeriodo.filter((relevo) => p5EsEstadoPendienteOSinCubrir(relevo.estado));
  const cubiertos = relevosPeriodo.filter((relevo) => p5EsEstadoCubierto(relevo.estado));
  const horasTotales = cubiertos.reduce(
    (acc, relevo) => acc + p5CalcularHoras(relevo.horaInicio, relevo.horaFin),
    0
  );
  const semanas = p5CalcularSemanasPeriodo(periodo, relevosPeriodo);
  const presentadores = p5CalcularMetricasPresentadores(db, relevosPeriodo);

  return {
    ...periodo,
    canalNombre: periodo.canalId
      ? (db.channels || []).find((canal) => canal.id === periodo.canalId)?.name || 'Canal'
      : 'Todos los canales',
    totalRelevos: relevosPeriodo.length,
    totalPendientes: pendientes.length,
    pendientesDetalle: pendientes,
    totalCubiertos: cubiertos.length,
    horasTotales: Number(horasTotales.toFixed(1)),
    semanas,
    presentadores
  };
}

// Renderizado resumen y pendientes
function p5RenderizarInformacionGeneral(resumen) {
  const heading = document.getElementById('heading-informacion-general');
  const kpiTotal = document.getElementById('kpi-total-relevos');
  const kpiPendientes = document.getElementById('kpi-programas-pendientes');
  const kpiHoras = document.getElementById('kpi-horas-totales');
  const kpiCubiertos = document.getElementById('kpi-relevos-cubiertos');

  if (heading) heading.textContent = `Información general · ${resumen.etiqueta}`;
  if (kpiTotal) kpiTotal.textContent = String(resumen.totalRelevos);
  if (kpiPendientes) kpiPendientes.textContent = String(resumen.totalPendientes);
  if (kpiHoras) kpiHoras.textContent = `${resumen.horasTotales.toFixed(1)}h`;
  if (kpiCubiertos) kpiCubiertos.textContent = String(resumen.totalCubiertos);

  const listaPend = document.getElementById('lista-programas-pendientes');
  const emptyPend = document.getElementById('mensaje-sin-pendientes');

  if (!listaPend) return;
  listaPend.innerHTML = '';

  if (resumen.pendientesDetalle.length === 0) {
    if (emptyPend) emptyPend.hidden = false;
    return;
  }

  if (emptyPend) emptyPend.hidden = true;

  resumen.pendientesDetalle.forEach((item) => {
    const li = document.createElement('li');
    li.className = 'pending-programs-list__item';
    li.innerHTML = `
      <strong>${item.programa || 'Programa sin nombre'}</strong> —
      <span data-field="fecha">${item.fecha}</span> ·
      <span data-field="estado">${item.estado}</span> ·
      Principal: ${item.titular || 'No asignado'}
    `;
    listaPend.appendChild(li);
  });
}

// Vista tabla y barras horizontales
function p5RenderizarTablas(resumen) {
  const tbodyHoras = document.getElementById('tbody-horas-presentador');
  const tbodySemana = document.getElementById('tbody-relevos-semana');
  const tbodyEquidad = document.getElementById('tbody-saldo-equidad');

  if (tbodyHoras) {
    tbodyHoras.innerHTML = resumen.presentadores
      .map(
        (p) => `
        <tr data-presenter="${p.nombre}">
          <th scope="row">${p.nombre}</th>
          <td data-col="relevos">${p.cubiertosCount}</td>
          <td data-col="horas">${p.horasCubiertas.toFixed(1)}h</td>
        </tr>
      `
      )
      .join('');
  }

  if (tbodySemana) {
    tbodySemana.innerHTML = resumen.semanas
      .map(
        (s) => `
        <tr data-week="${s.numero}">
          <th scope="row">${s.etiqueta}</th>
          <td data-col="rango">${s.rango}</td>
          <td data-col="total">${s.total}</td>
          <td data-col="horas">${s.horas.toFixed(1)}h</td>
        </tr>
      `
      )
      .join('');
  }

  if (tbodyEquidad) {
    tbodyEquidad.innerHTML = resumen.presentadores
      .map((p) => {
        const signo = p.saldoNeto > 0 ? `+${p.saldoNeto}` : String(p.saldoNeto);
        return `
          <tr data-presenter="${p.nombre}">
            <th scope="row">${p.nombre}</th>
            <td data-col="cubiertos">${p.cubiertosCount}</td>
            <td data-col="relevado">${p.vecesRelevado}</td>
            <td data-col="saldo">${signo}</td>
          </tr>
        `;
      })
      .join('');
  }
}

function p5ConstruirBarras(containerId, filas, formatearEtiquetaValor) {
  const chart = document.getElementById(containerId);
  if (!chart) return;
  chart.className = 'hbar-chart';

  const maxAbs = Math.max(
    1,
    ...filas.map((f) => Math.abs(Number(f.valor) || 0))
  );

  chart.innerHTML = filas
    .map((f) => {
      const val = Number(f.valor) || 0;
      const pct = Math.min(100, Math.round((Math.abs(val) / maxAbs) * 100));
      const textoValor = formatearEtiquetaValor(val);
      const fecha = f.fecha || '';
      const btnAdd = fecha
        ? `<button type="button" class="chart-add-btn" data-action="add-relief" data-date="${fecha}" aria-label="Agregar reemplazo para ${f.etiqueta}">+</button>`
        : '';
      return `
        <div class="hbar-row" data-value="${val}">
          <span class="hbar-row__label">${f.etiqueta}</span>
          <div class="hbar-row__track">
            <div class="hbar-row__fill" style="width: ${pct}%;"></div>
          </div>
          <span class="hbar-row__value">${textoValor} ${btnAdd}</span>
        </div>
      `;
    })
    .join('');
  
  // Add event listeners for the "+" buttons
  chart.querySelectorAll('.chart-add-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      try {
        e.stopPropagation();
        const fechaISO = btn.dataset.date;
        if (fechaISO && typeof p2AbrirModalRelevo === 'function') {
          const { minISO } = p2CalcularRangoFechas();
          p2AbrirModalRelevo(fechaISO, false, minISO, true);
        }
      } catch (error) {
        console.error('Error in chart add button click:', error);
      }
    });
  });
}

// BARRAS VERTICALES
function p5ConstruirBarrasVerticales(containerId, filas, formatearEtiquetaValor) {
  const chart = document.getElementById(containerId);
  if (!chart) return;
  chart.className = 'chart-vertical';
  const maxAbs = Math.max(1, ...filas.map((f) => Math.abs(Number(f.valor) || 0)));
  chart.innerHTML = filas
    .map((f) => {
      const val = Number(f.valor) || 0;
      const h = Math.min(100, Math.round((Math.abs(val) / maxAbs) * 100));
      const fecha = f.fecha || '';
      const btnAdd = fecha
        ? `<button type="button" class="chart-add-btn" data-action="add-relief" data-date="${fecha}" aria-label="Agregar reemplazo para ${f.etiqueta}">+</button>`
        : '';
      return `
        <div class="vbar">
          <span class="vbar__value">${formatearEtiquetaValor(val)} ${btnAdd}</span>
          <div class="vbar__col"><div class="vbar__fill" style="height: ${h}%;"></div></div>
          <span class="vbar__label">${f.etiqueta}</span>
        </div>
      `;
    })
    .join('');
  
  // Add event listeners for the "+" buttons
  chart.querySelectorAll('.chart-add-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      try {
        e.stopPropagation();
        const fechaISO = btn.dataset.date;
        if (fechaISO && typeof p2AbrirModalRelevo === 'function') {
          const { minISO } = p2CalcularRangoFechas();
          p2AbrirModalRelevo(fechaISO, false, minISO, true);
        }
      } catch (error) {
        console.error('Error in chart add button click:', error);
      }
    });
  });
}

// PASTEL
const P5_COLORES = ['#FF5555', '#FF937E', '#C1E59F', '#A3D78A', '#7FB2FF', '#FFD37E'];
function p5ConstruirPastel(containerId, filas, formatearEtiquetaValor) {
  const chart = document.getElementById(containerId);
  if (!chart) return;
  chart.className = 'chart-pie';
  const total = filas.reduce((s, f) => s + Math.abs(Number(f.valor) || 0), 0) || 1;
  let acc = 0;
  const stops = filas
    .map((f, i) => {
      const v = Math.abs(Number(f.valor) || 0);
      const start = (acc / total) * 100;
      acc += v;
      const end = (acc / total) * 100;
      return `${P5_COLORES[i % P5_COLORES.length]} ${start}% ${end}%`;
    })
    .join(',');
  const leyenda = filas
    .map((f, i) => {
      const fecha = f.fecha || '';
      const btnAdd = fecha
        ? `<button type="button" class="chart-add-btn" data-action="add-relief" data-date="${fecha}" aria-label="Agregar reemplazo para ${f.etiqueta}">+</button>`
        : '';
      return `<li><span class="pie-dot" style="background:${P5_COLORES[i % P5_COLORES.length]}"></span>${f.etiqueta}: ${formatearEtiquetaValor(Number(f.valor) || 0)} ${btnAdd}</li>`;
    })
    .join('');
  chart.innerHTML = `<div class="pie" style="background: conic-gradient(${stops})"></div><ul class="pie-legend">${leyenda}</ul>`;
  
  // Add event listeners for the "+" buttons
  chart.querySelectorAll('.chart-add-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      try {
        e.stopPropagation();
        const fechaISO = btn.dataset.date;
        if (fechaISO && typeof p2AbrirModalRelevo === 'function') {
          const { minISO } = p2CalcularRangoFechas();
          p2AbrirModalRelevo(fechaISO, false, minISO, true);
        }
      } catch (error) {
        console.error('Error in chart add button click:', error);
      }
    });
  });
}

// LINEAS
function p5ConstruirLineas(containerId, filas, formatearEtiquetaValor) {
  const chart = document.getElementById(containerId);
  if (!chart) return;
  chart.className = 'chart-line';
  const W = 320;
  const H = 150;
  const pad = 22;
  const vals = filas.map((f) => Number(f.valor) || 0);
  const max = Math.max(1, ...vals.map((v) => Math.abs(v)));
  const n = vals.length || 1;
  const puntos = vals
    .map((v, i) => {
      const x = pad + (n === 1 ? 0 : (i * (W - pad * 2)) / (n - 1));
      const y = H - pad - (Math.abs(v) / max) * (H - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  const leyenda = filas
    .map((f) => {
      const fecha = f.fecha || '';
      const btnAdd = fecha
        ? `<button type="button" class="chart-add-btn" data-action="add-relief" data-date="${fecha}" aria-label="Agregar reemplazo para ${f.etiqueta}">+</button>`
        : '';
      return `<li>${f.etiqueta}: ${formatearEtiquetaValor(Number(f.valor) || 0)} ${btnAdd}</li>`;
    })
    .join('');
  chart.innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" class="line-svg"><polyline points="${puntos}" fill="none" stroke="var(--color-rojo)" stroke-width="2"/></svg><ul class="line-legend">${leyenda}</ul>`;
  
  // Add event listeners for the "+" buttons
  chart.querySelectorAll('.chart-add-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      try {
        e.stopPropagation();
        const fechaISO = btn.dataset.date;
        if (fechaISO && typeof p2AbrirModalRelevo === 'function') {
          const { minISO } = p2CalcularRangoFechas();
          p2AbrirModalRelevo(fechaISO, false, minISO, true);
        }
      } catch (error) {
        console.error('Error in chart add button click:', error);
      }
    });
  });
}

// RENDER SEGUN TIPO
function p5RenderizarGraficas(resumen) {
  const tipo = p5TipoGrafica;
  const fn = tipo === 'barras'
    ? p5ConstruirBarrasVerticales
    : tipo === 'pastel'
      ? p5ConstruirPastel
      : tipo === 'lineas'
        ? p5ConstruirLineas
        : p5ConstruirBarras;

  fn('chart-horas-presentador', resumen.presentadores.map((p) => ({ etiqueta: p.nombre, valor: p.horasCubiertas })), (v) => `${Number(v).toFixed(1)}h`);
  fn('chart-relevos-semana', resumen.semanas.map((s) => ({ etiqueta: s.etiqueta, valor: s.total })), (v) => `${v} reemplazo${Number(v) === 1 ? '' : 's'}`);
  fn('chart-saldo-equidad', resumen.presentadores.map((p) => ({ etiqueta: p.nombre, valor: p.saldoNeto })), (v) => (Number(v) > 0 ? `+${v}` : String(v)));
}

function p5RenderizarGraficasBarras(resumen) {
  p5RenderizarGraficas(resumen);
}

function p5AplicarModoVista(modo) {
  p5ModoVistaActual = modo === 'bars' ? 'bars' : 'table';

  const esBarras = p5ModoVistaActual === 'bars';

  const selector = document.getElementById('stats-view-select');
  if (selector) selector.value = esBarras ? p5TipoGrafica : 'table';

  document.querySelectorAll('[data-view-panel="table"]').forEach((panel) => {
    panel.hidden = esBarras;
    panel.classList.toggle('is-visible', !esBarras);
  });

  document.querySelectorAll('[data-view-panel="bars"]').forEach((panel) => {
    panel.hidden = !esBarras;
    panel.classList.toggle('is-visible', esBarras);
  });
}

function p5EscaparExcelHtml(valor) {
  let texto = valor == null ? '' : String(valor);
  if (/^[\t\r ]*[=+\-@]/.test(texto)) texto = `'${texto}`;
  return texto
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function p5CrearTablaExcel(titulo, encabezados, filas) {
  const cabecera = encabezados.map((valor) => `<th>${p5EscaparExcelHtml(valor)}</th>`).join('');
  const cuerpo = filas.length
    ? filas.map((fila) => `<tr>${fila.map((valor) => `<td>${p5EscaparExcelHtml(valor)}</td>`).join('')}</tr>`).join('')
    : `<tr><td colspan="${encabezados.length}">Sin registros para este periodo.</td></tr>`;
  return `<table><caption>${p5EscaparExcelHtml(titulo)}</caption><thead><tr>${cabecera}</tr></thead><tbody>${cuerpo}</tbody></table>`;
}

function p5ConstruirContenidoExcel(resumen, incluirDetalles) {
  const general = p5CrearTablaExcel('Información general', ['Indicador', 'Resultado'], [
    ['Periodo', resumen.etiqueta],
    ['Canal', resumen.canalNombre],
    ['Total de reemplazos', resumen.totalRelevos],
    ['Reemplazos cubiertos', resumen.totalCubiertos],
    ['Pendientes o sin cubrir', resumen.totalPendientes],
    ['Horas totales cubiertas', `${resumen.horasTotales.toFixed(1)}h`]
  ]);
  let detalles = '';
  if (incluirDetalles) {
    detalles = [
      p5CrearTablaExcel(
        'Programas pendientes o sin cubrir',
        ['Programa', 'Fecha', 'Estado', 'Principal'],
        resumen.pendientesDetalle.map((item) => [
          item.programa || 'Programa sin nombre',
          item.fecha,
          item.estado,
          item.titular || 'No asignado'
        ])
      ),
      p5CrearTablaExcel(
        'Horas cubiertas por presentador',
        ['Presentador', 'Reemplazos cubiertos', 'Horas cubiertas'],
        resumen.presentadores.map((presentador) => [
          presentador.nombre,
          presentador.cubiertosCount,
          `${presentador.horasCubiertas.toFixed(1)}h`
        ])
      ),
      p5CrearTablaExcel(
        'Reemplazos por semana',
        ['Semana', 'Rango', 'Total de reemplazos', 'Horas'],
        resumen.semanas.map((semana) => [
          semana.etiqueta,
          semana.rango,
          semana.total,
          `${semana.horas.toFixed(1)}h`
        ])
      ),
      p5CrearTablaExcel(
        'Saldo de equidad',
        ['Presentador', 'Reemplazos cubiertos a otros', 'Veces relevado', 'Saldo neto'],
        resumen.presentadores.map((presentador) => [
          presentador.nombre,
          presentador.cubiertosCount,
          presentador.vecesRelevado,
          presentador.saldoNeto > 0 ? `+${presentador.saldoNeto}` : presentador.saldoNeto
        ])
      )
    ].join('');
  }

  return `<!doctype html><html><head><meta charset="utf-8"><style>
    body{font-family:Arial,sans-serif}table{border-collapse:collapse;margin:0 0 20px;width:100%}
    caption{text-align:left;font-size:16px;font-weight:bold;padding:8px 0}
    th,td{border:1px solid #777;padding:6px;text-align:left}th{background:#eee}
  </style></head><body><h1>Estadísticas de Onda Viva</h1>
    <p>${p5EscaparExcelHtml(resumen.etiqueta)} · ${p5EscaparExcelHtml(resumen.canalNombre)}</p>
    ${general}${detalles}
  </body></html>`;
}

function p5ExportarExcel() {
  const periodo = p5ObtenerPeriodoSeleccionado();
  if (!periodo.seleccionado) return;
  const resumen = p5CalcularResumenPeriodo(p5CargarDB(), periodo);
  const detallesAbiertos = p5InformacionExpandida;
  const contenido = p5ConstruirContenidoExcel(resumen, detallesAbiertos);
  const blob = new Blob([`\uFEFF${contenido}`], { type: 'application/vnd.ms-excel;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = `estadisticas-onda-viva-${periodo.tipo}-${periodo.fechaInicio}.xls`;
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function p5ImprimirEstadisticas() {
  if (!p5ObtenerPeriodoSeleccionado().seleccionado) return;
  window.print();
}

function p5ActualizarEstadisticas() {
  const periodo = p5ObtenerPeriodoSeleccionado();
  const resumenGeneral = document.getElementById('stats-summary');
  const mensajeSinPeriodo = document.getElementById('stats-period-empty');
  const botonMasInfo = document.getElementById('btn-p5-analytics');
  const analytics = document.getElementById('p5-analytics');
  const botonImprimir = document.getElementById('btn-imprimir-estadisticas');
  const botonExcel = document.getElementById('btn-exportar-estadisticas-excel');
  const botonCSV = document.getElementById('btn-exportar-estadisticas-csv');
  const botonPDF = document.getElementById('btn-exportar-estadisticas-pdf');

  if (!periodo.seleccionado) {
    p5InformacionExpandida = false;
    if (resumenGeneral) resumenGeneral.hidden = true;
    if (analytics) analytics.hidden = true;
    if (mensajeSinPeriodo) mensajeSinPeriodo.hidden = false;
    if (botonMasInfo) {
      botonMasInfo.hidden = true;
      botonMasInfo.setAttribute('aria-expanded', 'false');
      botonMasInfo.textContent = 'Más información';
    }
    if (botonImprimir) botonImprimir.hidden = true;
    if (botonExcel) botonExcel.hidden = true;
    if (botonCSV) botonCSV.hidden = true;
    if (botonPDF) botonPDF.hidden = true;
    return;
  }

  const resumen = p5CalcularResumenPeriodo(p5CargarDB(), periodo);
  p5RenderizarInformacionGeneral(resumen);
  p5RenderizarTablas(resumen);
  p5RenderizarGraficasBarras(resumen);
  p5AplicarModoVista(p5ModoVistaActual);

  if (resumenGeneral) resumenGeneral.hidden = false;
  if (mensajeSinPeriodo) mensajeSinPeriodo.hidden = true;
  if (analytics) analytics.hidden = !p5InformacionExpandida;
  if (botonMasInfo) {
    botonMasInfo.hidden = false;
    botonMasInfo.setAttribute('aria-expanded', 'true');
    botonMasInfo.textContent = 'Menos información';
  }
  if (botonImprimir) botonImprimir.hidden = false;
  if (botonExcel) botonExcel.hidden = false;
  if (botonCSV) botonCSV.hidden = false;
  if (botonPDF) botonPDF.hidden = false;
}

function inicializarParte5Estadisticas() {
  const tipoPeriodo = document.getElementById('stats-period-type');
  const fechaEl = document.getElementById('stats-fecha');
  const semanaEl = document.getElementById('stats-semana');
  const mesEl = document.getElementById('stats-mes');
  const anioEl = document.getElementById('stats-anio');
  const canalEl = document.getElementById('stats-canal');
  const btnMasInfo = document.getElementById('btn-p5-analytics');
  const analytics = document.getElementById('p5-analytics');

  tipoPeriodo?.addEventListener('change', () => {
    p5ActualizarControlesPeriodo();
    p5ActualizarEstadisticas();
  });
  [fechaEl, semanaEl, mesEl, anioEl].forEach((control) => {
    control?.addEventListener('change', p5ActualizarEstadisticas);
    control?.addEventListener('input', p5ActualizarEstadisticas);
  });
  canalEl?.addEventListener('change', p5ActualizarEstadisticas);

  document.getElementById('stats-view-select')?.addEventListener('change', (e) => {
    const val = e.target.value || 'table';
    if (val === 'table') {
      p5AplicarModoVista('table');
      return;
    }
    p5TipoGrafica = val;
    p5AplicarModoVista('bars');
    p5ActualizarEstadisticas();
  });
  btnMasInfo?.addEventListener('click', () => {
    p5InformacionExpandida = !p5InformacionExpandida;
    if (analytics) analytics.hidden = !p5InformacionExpandida;
    btnMasInfo.setAttribute('aria-expanded', String(p5InformacionExpandida));
    btnMasInfo.textContent = p5InformacionExpandida ? 'Ocultar información' : 'Más información';
    if (p5InformacionExpandida) analytics?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });
  document.getElementById('btn-imprimir-estadisticas')?.addEventListener('click', p5ImprimirEstadisticas);
  document.getElementById('btn-exportar-estadisticas-excel')?.addEventListener('click', p5ExportarExcel);

  document.querySelectorAll('[data-section-target="seccion-estadisticas"]').forEach((btn) => {
    btn.addEventListener('click', p5ActualizarEstadisticas);
  });

  p5ModoVistaActual = 'bars';
  p5ActualizarControlesPeriodo();
  p5ActualizarEstadisticas();
}

document.addEventListener('DOMContentLoaded', inicializarParte5Estadisticas);

// Canales y esquema mensual
const P4_DIAS_NUMERO = [
  { numero: 0, key: 'domingo', label: 'Domingo' },
  { numero: 1, key: 'lunes', label: 'Lunes' },
  { numero: 2, key: 'martes', label: 'Martes' },
  { numero: 3, key: 'miercoles', label: 'Miércoles' },
  { numero: 4, key: 'jueves', label: 'Jueves' },
  { numero: 5, key: 'viernes', label: 'Viernes' },
  { numero: 6, key: 'sabado', label: 'Sábado' }
];
const P4_STORAGE_KEY = STORAGE_KEY;
const P4_BASE_DB = clonarPlantilla();
let p4MonitorTimerId = null;

function p4MesActualISO() {
  const ahora = new Date();
  return `${ahora.getFullYear()}-${String(ahora.getMonth() + 1).padStart(2, '0')}`;
}

function p4FechaAISO(fecha) {
  return `${fecha.getFullYear()}-${String(fecha.getMonth() + 1).padStart(2, '0')}-${String(fecha.getDate()).padStart(2, '0')}`;
}

function p4InicializarCanalesEstado(db) {
  if (!Array.isArray(db.channels)) db.channels = [];
  db.channels = db.channels.filter((canal) => canal && canal.id !== 'canal-principal');
  db.channels.forEach((canal) => {
    canal.months = canal.months && typeof canal.months === 'object' ? canal.months : {};
  });
}

function p4NormalizarDB(db) {
  const normalizada = { ...clonarPlantilla(), ...(db || {}), schemaVersion: 3 };
  p4InicializarCanalesEstado(normalizada);
  if (!Array.isArray(normalizada.presentadores)) normalizada.presentadores = [];
  if (!Array.isArray(normalizada.programas)) normalizada.programas = [];
  if (!Array.isArray(normalizada.relevos)) normalizada.relevos = [];
  if (!Array.isArray(normalizada.notasEspeciales)) normalizada.notasEspeciales = [];

  normalizada.channels.forEach((canal) => {
    Object.entries(canal.months).forEach(([mes, mensual]) => {
      const monthData = mensual && typeof mensual === 'object' ? mensual : {};
      const offWeekday = Number(monthData.offWeekday);
      canal.months[mes] = {
        offWeekday: Number.isInteger(offWeekday) && offWeekday >= 0 && offWeekday <= 6 ? offWeekday : 0,
        blocks: Array.isArray(monthData.blocks) ? monthData.blocks.filter((block) =>
          block && block.id && block.program && block.presenter && block.start && block.end
        ) : []
      };
      canal.months[mes].blocks.forEach((block) => {
        block.channelId = canal.id;
        block.month = mes;
        block.pattern = block.pattern && typeof block.pattern === 'object'
          ? {
            type: ['all-active', 'weekday', 'first-weekday', 'dates'].includes(block.pattern.type)
              ? block.pattern.type
              : 'all-active',
            weekday: Number.isInteger(Number(block.pattern.weekday)) ? Number(block.pattern.weekday) : null,
            dates: Array.isArray(block.pattern.dates) ? block.pattern.dates.filter((date) =>
              typeof date === 'string' && date.startsWith(`${mes}-`)
            ) : []
          }
          : { type: 'all-active', weekday: null, dates: [] };
      });
    });
  });

  const channelIds = new Set(normalizada.channels.map((canal) => canal.id));
  normalizada.presentadores.forEach((presentador) => {
    presentador.scheduleRefs = Array.isArray(presentador.scheduleRefs)
      ? presentador.scheduleRefs.filter((ref) => ref && channelIds.has(ref.channelId) && ref.blockId)
      : [];
  });
  normalizada.relevos = normalizada.relevos.map((relevo) => ({
    ...relevo,
    canalId: channelIds.has(relevo.canalId) ? relevo.canalId : ''
  }));
  delete normalizada.franjaFija;
  return normalizada;
}

function p4MigrarEsquemaV2(legacy) {
  const migrada = {
    ...clonarPlantilla(),
    ...(legacy || {}),
    schemaVersion: 3,
    channels: Array.isArray(legacy?.channels) ? legacy.channels : [],
    notasEspeciales: Array.isArray(legacy?.notasEspeciales) ? legacy.notasEspeciales : []
  };
  const horariosViejos = legacy?.franjaFija || {};
  let bloquesViejos = Array.isArray(horariosViejos.bloques) ? horariosViejos.bloques : [];
  if (bloquesViejos.length === 0 && horariosViejos.horariosPorDia) {
    bloquesViejos = Object.entries(horariosViejos.horariosPorDia).map(([dia, horario]) => ({
      dia,
      hora: horario.inicio,
      fin: horario.fin,
      programa: horario.programa,
      titular: horario.titular
    }));
  }

  const mapaDias = Object.fromEntries(P4_DIAS_NUMERO.map((dia) => [dia.key, dia.numero]));
  const anios = Array.isArray(migrada.anios) && migrada.anios.length > 0
    ? migrada.anios
    : [new Date().getFullYear()];
  const canalMigrado = migrada.channels[0];
  if (bloquesViejos.length > 0 && canalMigrado) {
    anios.forEach((anio) => {
      for (let mes = 1; mes <= 12; mes += 1) {
        const monthKey = `${anio}-${String(mes).padStart(2, '0')}`;
        const mensual = { offWeekday: 0, blocks: [] };
        bloquesViejos.forEach((bloque, indice) => {
          const start = bloque.start || bloque.hora || bloque.inicio;
          const end = bloque.end || bloque.fin;
          const weekday = mapaDias[bloque.dia];
          if (!start || !end || !bloque.programa || !bloque.titular || weekday === undefined) return;
          const presentador = (migrada.presentadores || []).find(
            (item) => item.nombre.toLocaleLowerCase() === bloque.titular.toLocaleLowerCase()
          );
          const blockId = `migrado-${anio}-${mes}-${indice}-${Date.now()}`;
          mensual.blocks.push({
            id: blockId,
            channelId: canalMigrado.id,
            month: monthKey,
            program: bloque.programa,
            presenter: bloque.titular,
            presenterId: presentador?.id || '',
            start,
            end,
            pattern: { type: 'weekday', weekday, dates: [] },
            source: 'migrated'
          });
          if (presentador) {
            presentador.scheduleRefs = Array.isArray(presentador.scheduleRefs) ? presentador.scheduleRefs : [];
            presentador.scheduleRefs.push({ channelId: canalMigrado.id, month: monthKey, blockId });
          }
        });
        if (mensual.blocks.length > 0) {
          canalMigrado.months = canalMigrado.months && typeof canalMigrado.months === 'object'
            ? canalMigrado.months
            : {};
          canalMigrado.months[monthKey] = mensual;
        }
      }
    });
  }
  migrada.relevos = (migrada.relevos || []).map((relevo) => ({
    ...relevo,
    canalId: relevo.canalId || ''
  }));
  delete migrada.franjaFija;
  return p4NormalizarDB(migrada);
}

function p4CargarDB() {
  if (typeof appState !== 'undefined' && appState.db) {
    appState.db = p4NormalizarDB(appState.db);
    return appState.db;
  }
  return p4NormalizarDB(clonarPlantilla());
}

function p4GuardarDB(db) {
  const normalizada = p4NormalizarDB(db);
  appState.db = normalizada;
  guardarDB();
  return normalizada;
}

function p4ObtenerCanal(db, channelId) {
  return (db.channels || []).find((canal) => canal.id === channelId) || null;
}

function p4ObtenerHorarioMensual(db, channelId, month, crear = true) {
  const canal = p4ObtenerCanal(db, channelId);
  if (!canal || !/^\d{4}-\d{2}$/.test(month)) return null;
  canal.months = canal.months && typeof canal.months === 'object' ? canal.months : {};
  if (!canal.months[month] && crear) canal.months[month] = { offWeekday: 0, blocks: [] };
  return canal.months[month] || null;
}

function p4MinutosDesde24h(hora) {
  if (!/^\d{2}:\d{2}$/.test(hora || '')) return -1;
  const [horas, minutos] = hora.split(':').map(Number);
  if (horas > 23 || minutos > 59) return -1;
  return horas * 60 + minutos;
}

function p4Convertir24hA12h(hora) {
  const minutos = p4MinutosDesde24h(hora);
  if (minutos < 0) return null;
  const horas24 = Math.floor(minutos / 60);
  return {
    hora: horas24 % 12 || 12,
    minuto: minutos % 60,
    periodo: horas24 < 12 ? 'AM' : 'PM'
  };
}

function p4CrearFranjaHorario(inicio, fin) {
  return { inicio: p4Convertir24hA12h(inicio), fin: p4Convertir24hA12h(fin) };
}

function p4NombreDia(numero) {
  return P4_DIAS_NUMERO.find((dia) => dia.numero === numero)?.label || '';
}

function p4DiaNumero(fechaISO) {
  const [anio, mes, dia] = fechaISO.split('-').map(Number);
  return new Date(anio, mes - 1, dia).getDay();
}

function p4BloqueAplicaFecha(bloque, fechaISO, diaSinProgramacion) {
  if (p4DiaNumero(fechaISO) === Number(diaSinProgramacion)) return false;
  const patron = bloque.pattern || { type: 'all-active' };
  const weekday = p4DiaNumero(fechaISO);
  if (patron.type === 'weekday') return weekday === Number(patron.weekday);
  if (patron.type === 'first-weekday') {
    return weekday === Number(patron.weekday) && Number(fechaISO.slice(-2)) <= 7;
  }
  if (patron.type === 'dates') return (patron.dates || []).includes(fechaISO);
  return true;
}

function p4FechasBloque(db, bloque) {
  const mes = bloque.month;
  const [anio, mesNumero] = mes.split('-').map(Number);
  const mensual = p4ObtenerHorarioMensual(db, bloque.channelId, mes, true);
  if (!mensual) return [];
  const cantidad = new Date(anio, mesNumero, 0).getDate();
  const fechas = [];
  for (let dia = 1; dia <= cantidad; dia += 1) {
    const fechaISO = `${mes}-${String(dia).padStart(2, '0')}`;
    if (p4BloqueAplicaFecha(bloque, fechaISO, mensual.offWeekday)) fechas.push(fechaISO);
  }
  return fechas;
}

function p4DescribirPatron(bloque) {
  const patron = bloque.pattern || { type: 'all-active' };
  if (patron.type === 'weekday') return `Todos los ${p4NombreDia(Number(patron.weekday)).toLowerCase()}s`;
  if (patron.type === 'first-weekday') return `Primer ${p4NombreDia(Number(patron.weekday)).toLowerCase()}`;
  if (patron.type === 'dates') return `${(patron.dates || []).length} día(s) seleccionados`;
  return 'Todos los días activos';
}

function p4PersonaPorNombre(db, nombre) {
  return (db.presentadores || []).find(
    (presentador) => presentador.nombre.trim().toLocaleLowerCase() === (nombre || '').trim().toLocaleLowerCase()
  ) || null;
}

function p4CrearBloqueDesdeAsignacion(asignacion, presentador, programa) {
  return {
    id: asignacion.blockId || `bloque-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
    channelId: asignacion.channelId,
    month: asignacion.month,
    program: programa,
    presenter: presentador?.nombre || asignacion.presenterName || '',
    presenterId: presentador?.id || '',
    start: asignacion.start,
    end: asignacion.end,
    pattern: {
      type: asignacion.pattern.type,
      weekday: asignacion.pattern.weekday,
      dates: [...asignacion.pattern.dates]
    },
    source: 'presenters'
  };
}

function p4AsignarProgramacion(db, presentador, asignacion) {
  if (!presentador || !asignacion) return;
  const idAnterior = asignacion.blockId || '';
  db.channels.forEach((canal) => {
    Object.values(canal.months || {}).forEach((mensual) => {
      mensual.blocks = (mensual.blocks || []).filter((bloque) => bloque.id !== idAnterior);
    });
  });
  db.presentadores.forEach((item) => {
    item.scheduleRefs = (item.scheduleRefs || []).filter((ref) => ref.blockId !== idAnterior);
  });
  const mensual = p4ObtenerHorarioMensual(db, asignacion.channelId, asignacion.month);
  if (!mensual) return;
  const bloque = p4CrearBloqueDesdeAsignacion(asignacion, presentador, asignacion.programa);
  mensual.blocks.push(bloque);
  presentador.scheduleRefs = Array.isArray(presentador.scheduleRefs) ? presentador.scheduleRefs : [];
  presentador.scheduleRefs.push({
    channelId: asignacion.channelId,
    month: asignacion.month,
    blockId: bloque.id
  });
  const programas = p3ObtenerProgramasPresentador(presentador);
  if (!programas.some((nombre) => nombre.toLocaleLowerCase() === bloque.program.toLocaleLowerCase())) {
    programas.push(bloque.program);
    presentador.programas = programas;
    presentador.programa = programas.join(', ');
  }
  presentador.franjaHorario = p4CrearFranjaHorario(bloque.start, bloque.end);
  presentador.franja = `${bloque.start}–${bloque.end} · ${p4DescribirPatron(bloque)}`;
}

function p4RenombrarPresentadorEnCanales(db, presenterId, nombreAnterior, nombreNuevo) {
  db.channels.forEach((canal) => {
    Object.values(canal.months || {}).forEach((mensual) => {
      (mensual.blocks || []).forEach((bloque) => {
        if (bloque.presenterId === presenterId
          || bloque.presenter.toLocaleLowerCase() === nombreAnterior.toLocaleLowerCase()) {
          bloque.presenterId = presenterId;
          bloque.presenter = nombreNuevo;
        }
      });
    });
  });
}

function p4EliminarAsignacionesPresentador(db, presentador) {
  const nombre = presentador.nombre.trim().toLocaleLowerCase();
  db.channels.forEach((canal) => {
    Object.values(canal.months || {}).forEach((mensual) => {
      mensual.blocks = (mensual.blocks || []).filter((bloque) =>
        bloque.presenterId !== presentador.id
        && bloque.presenter.trim().toLocaleLowerCase() !== nombre
      );
    });
  });
}

function p4EliminarTodasLasAsignaciones(db) {
  (db.channels || []).forEach((canal) => {
    Object.values(canal.months || {}).forEach((mensual) => {
      mensual.blocks = [];
    });
  });
}

function p4BuscarCrucesEnVivo(db, datos) {
  if (!datos.fecha || !datos.horaInicio || !datos.horaFin) return [];
  const nombres = [
    { nombre: datos.titular, rol: 'presentador oficial' },
    { nombre: datos.relevo, rol: 'reemplazo' }
  ].filter((item) => item.nombre);
  const inicio = p4MinutosDesde24h(datos.horaInicio);
  const fin = p4MinutosDesde24h(datos.horaFin);
  if (inicio < 0 || fin <= inicio) return [];

  const cruces = [];
  (db.channels || []).forEach((canal) => {
    const month = datos.fecha.slice(0, 7);
    const mensual = p4ObtenerHorarioMensual(db, canal.id, month, false);
    (mensual?.blocks || []).forEach((bloque) => {
      if (!p4BloqueAplicaFecha(bloque, datos.fecha, mensual.offWeekday)) return;
      if (!p2RangosSeSolapan(datos.horaInicio, datos.horaFin, bloque.start, bloque.end)) return;
      nombres.forEach(({ nombre, rol }) => {
        if (bloque.presenter.toLocaleLowerCase() !== nombre.trim().toLocaleLowerCase()) return;
        if (canal.id === datos.canalId
          && bloque.program.toLocaleLowerCase() === datos.programa.toLocaleLowerCase()
          && rol === 'presentador oficial') return;
        cruces.push({
          nombre,
          rol,
          canal: canal.name,
          canalId: canal.id,
          programa: bloque.program,
          fecha: datos.fecha,
          inicio: bloque.start,
          fin: bloque.end
        });
      });
    });
  });

  (db.relevos || []).forEach((relevo) => {
    if (relevo.fecha !== datos.fecha
      || !p2RangosSeSolapan(datos.horaInicio, datos.horaFin, relevo.horaInicio, relevo.horaFin)) return;
    const canalId = relevo.canalId || '';
    const canal = p4ObtenerCanal(db, canalId);
    nombres.forEach(({ nombre, rol }) => {
      const esTitular = (relevo.titular || '').toLocaleLowerCase() === nombre.trim().toLocaleLowerCase();
      const esSuplente = (relevo.relevo || '').toLocaleLowerCase() === nombre.trim().toLocaleLowerCase();
      if (!esTitular && !esSuplente) return;
      if (canalId === datos.canalId
        && (relevo.programa || '').toLocaleLowerCase() === datos.programa.toLocaleLowerCase()) return;
      cruces.push({
        nombre,
        rol: esSuplente ? 'reemplazo' : rol,
        canal: canal?.name || 'Canal no identificado',
        canalId,
        programa: relevo.programa,
        fecha: datos.fecha,
        inicio: relevo.horaInicio,
        fin: relevo.horaFin
      });
    });
  });
  return cruces;
}

function p4BuscarCrucesParaBloque(db, propuesto, excluirId = '') {
  if (!propuesto?.start || !propuesto?.end) return [];
  const fechas = p4FechasBloque(db, propuesto);
  const inicio = p4MinutosDesde24h(propuesto.start);
  const fin = p4MinutosDesde24h(propuesto.end);
  if (inicio < 0 || fin <= inicio) return [];
  const conflictos = [];

  fechas.forEach((fecha) => {
    (db.channels || []).forEach((canal) => {
      const mensual = p4ObtenerHorarioMensual(db, canal.id, fecha.slice(0, 7), false);
      (mensual?.blocks || []).forEach((bloque) => {
        if (bloque.id === excluirId || !p4BloqueAplicaFecha(bloque, fecha, mensual.offWeekday)) return;
        if (!p2RangosSeSolapan(propuesto.start, propuesto.end, bloque.start, bloque.end)) return;
        const mismaPersona = bloque.presenter.toLocaleLowerCase() === propuesto.presenter.toLocaleLowerCase();
        if (canal.id !== propuesto.channelId && !mismaPersona) return;
        conflictos.push({
          nombre: bloque.presenter,
          rol: 'presentador oficial',
          canal: canal.name,
          canalId: canal.id,
          programa: bloque.program,
          fecha,
          inicio: bloque.start,
          fin: bloque.end
        });
      });
    });
    (db.relevos || []).forEach((relevo) => {
      if (relevo.fecha !== fecha
        || !p2RangosSeSolapan(propuesto.start, propuesto.end, relevo.horaInicio, relevo.horaFin)) return;
      const canalId = relevo.canalId || '';
      const canal = p4ObtenerCanal(db, canalId);
      const titularCoincide = relevo.titular.toLocaleLowerCase() === propuesto.presenter.toLocaleLowerCase();
      const suplenteCoincide = (relevo.relevo || '').toLocaleLowerCase() === propuesto.presenter.toLocaleLowerCase();
      if (canalId !== propuesto.channelId && !titularCoincide && !suplenteCoincide) return;
      conflictos.push({
        nombre: titularCoincide ? relevo.titular : relevo.relevo,
        rol: suplenteCoincide ? 'reemplazo' : 'presentador oficial',
        canal: canal?.name || 'Canal no identificado',
        canalId,
        programa: relevo.programa,
        fecha,
        inicio: relevo.horaInicio,
        fin: relevo.horaFin
      });
    });
  });
  return conflictos;
}

function p4FormatearAvisoCruces(datos, cruces) {
  const detalles = [...new Set(cruces.map((cruce) =>
    `${cruce.nombre} estará transmitiendo en vivo en ${cruce.canal} como ${cruce.rol} (${cruce.programa}, ${cruce.fecha} ${cruce.inicio}–${cruce.fin}).`
  ))];
  return `Advertencia de cruce en vivo:\n${detalles.join('\n')}\nSi lo asignas como reemplazo, la emisión de ese canal puede quedar cancelada o afectada. Se recomienda escoger a otra persona. ¿Deseas continuar de todos modos?`;
}

function p4FormatearAvisoCrucesBloque(asignacion, nombre, cruces) {
  const detalles = [...new Set(cruces.map((cruce) =>
    `${cruce.nombre} estará transmitiendo en vivo en ${cruce.canal} como ${cruce.rol} (${cruce.programa}, ${cruce.fecha} ${cruce.inicio}–${cruce.fin}).`
  ))];
  return `Advertencia de cruce para ${nombre} en ${p4ObtenerCanal(p4CargarDB(), asignacion.channelId)?.name || 'el canal seleccionado'}:\n${detalles.join('\n')}\nLa emisión afectada podría quedar cancelada o interrumpida. Se recomienda elegir otra persona. ¿Deseas continuar?`;
}

function p4SincronizarSelectoresFranja(db = p4CargarDB()) {
  const canales = db.channels || [];
  const sincronizar = (select, placeholder, todos = false) => {
    if (!select) return;
    const valorActual = select.value;
    select.replaceChildren();
    if (todos) select.add(new Option('Todos los canales', ''));
    else if (placeholder) select.add(new Option(placeholder, ''));
    canales.forEach((canal) => select.add(new Option(canal.name, canal.id)));
    select.value = canales.some((canal) => canal.id === valorActual)
      ? valorActual
      : (todos ? '' : canales[0]?.id || '');
  };

  sincronizar(document.getElementById('p4-channel-select'), '', false);
  sincronizar(document.getElementById('presentador-canal'), '', false);
  sincronizar(document.getElementById('stats-canal'), '', true);

  const nombresPresentadores = [...new Set((db.presentadores || []).map((item) => item.nombre).filter(Boolean))];
  const nombresProgramas = [...new Set((db.programas || []).map((item) => item.nombre).filter(Boolean))];
  ['p4-presenter-options', 'catalogo-franja-presentadores'].forEach((id) => {
    const list = document.getElementById(id);
    if (!list) return;
    list.replaceChildren(...nombresPresentadores.map((nombre) => new Option(nombre, nombre)));
  });
  const programList = document.getElementById('catalogo-franja-programas');
  if (programList) programList.replaceChildren(...nombresProgramas.map((nombre) => new Option(nombre, nombre)));

  const homePrimary = document.getElementById('home-primary-channel');
  const sectionPrimary = document.getElementById('p4-primary-channel');
  const resumen = canales.length
    ? `${canales.length} canal${canales.length === 1 ? '' : 'es'} activo${canales.length === 1 ? '' : 's'}`
    : 'No hay canales creados todavía.';
  if (homePrimary) homePrimary.textContent = resumen;
  if (sectionPrimary) sectionPrimary.textContent = resumen;
}

function p4RenderizarSelectorDias(containerId, month, channelId, pattern, selectedDates = [], selectable = false) {
  const container = document.getElementById(containerId);
  if (!container) return;
  container.dataset.selectedDates = JSON.stringify(selectedDates);
  container.replaceChildren();
  if (!/^\d{4}-\d{2}$/.test(month)) return;

  const db = p4CargarDB();
  const mensual = p4ObtenerHorarioMensual(db, channelId, month, true);
  if (!mensual) {
    container.textContent = 'Crea un canal para programar días.';
    return;
  }
  const [anio, mes] = month.split('-').map(Number);
  const primerDiaOffset = (new Date(anio, mes - 1, 1).getDay() + 6) % 7;
  const totalDias = new Date(anio, mes, 0).getDate();
  ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].forEach((label) => {
    const heading = document.createElement('span');
    heading.className = 'calendar-day-picker__weekday';
    heading.textContent = label;
    container.appendChild(heading);
  });

  for (let blank = 0; blank < primerDiaOffset; blank += 1) {
    const spacer = document.createElement('span');
    spacer.className = 'calendar-day-picker__empty';
    container.appendChild(spacer);
  }
  for (let dia = 1; dia <= totalDias; dia += 1) {
    const fecha = `${month}-${String(dia).padStart(2, '0')}`;
    if (p4DiaNumero(fecha) === mensual.offWeekday) {
      const noTransmision = document.createElement('span');
      noTransmision.className = 'calendar-day-picker__off';
      noTransmision.setAttribute('aria-label', 'Sin transmisión');
      container.appendChild(noTransmision);
      continue;
    }

    const seleccionado = selectedDates.includes(fecha);
    const aplicaPatron = p4BloqueAplicaFecha({ pattern }, fecha, mensual.offWeekday);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'calendar-day-picker__day';
    button.textContent = String(dia);
    button.dataset.date = fecha;
    button.disabled = !selectable || pattern.type !== 'dates';
    button.setAttribute('aria-pressed', String(seleccionado));
    button.setAttribute('aria-label', `${dia} de ${P2_MESES[mes - 1]}${seleccionado ? ', seleccionado' : ''}`);
    button.classList.toggle('is-selected', seleccionado);
    button.classList.toggle('is-pattern-active', !selectable && aplicaPatron);
    container.appendChild(button);
  }
}

function p4LeerAsignacionPresentador() {
  const month = document.getElementById('presentador-mes')?.value || '';
  const channelId = document.getElementById('presentador-canal')?.value || '';
  const type = document.getElementById('presentador-patron')?.value || 'all-active';
  const weekdayValue = document.getElementById('presentador-dia-semana')?.value || '';
  const offDay = p4ObtenerHorarioMensual(p4CargarDB(), channelId, month, false)?.offWeekday ?? 0;
  const selectedDates = JSON.parse(document.getElementById('presentador-calendario-dias')?.dataset.selectedDates || '[]');
  const start = p3ConvertirCamposHora24({
    hora: document.getElementById('presentador-inicio-hora')?.value || '',
    minuto: document.getElementById('presentador-inicio-minuto')?.value || '',
    periodo: document.getElementById('presentador-inicio-periodo')?.value || ''
  });
  const end = p3ConvertirCamposHora24({
    hora: document.getElementById('presentador-fin-hora')?.value || '',
    minuto: document.getElementById('presentador-fin-minuto')?.value || '',
    periodo: document.getElementById('presentador-fin-periodo')?.value || ''
  });
  let error = '';

  if (!channelId || !p4ObtenerCanal(p4CargarDB(), channelId)) error = 'Selecciona un canal válido.';
  else if (!/^\d{4}-\d{2}$/.test(month)) error = 'Selecciona el mes de programación.';
  else if (!start || !end || p4MinutosDesde24h(end) <= p4MinutosDesde24h(start)) {
    error = 'Completa un horario válido para asignar la programación.';
  } else if (['weekday', 'first-weekday'].includes(type) && Number(weekdayValue) === Number(offDay)) {
    error = 'El patrón no puede coincidir con el día semanal sin transmisión del canal.';
  } else if (type === 'dates' && selectedDates.length === 0) {
    error = 'Selecciona al menos un día activo en el calendario mensual.';
  } else if (type === 'dates' && selectedDates.some((date) =>
    !date.startsWith(`${month}-`) || p4DiaNumero(date) === Number(offDay)
  )) {
    error = 'Revisa los días seleccionados: deben pertenecer al mes y ser días activos del canal.';
  }

  return {
    valido: !error,
    error,
    asignacion: {
      blockId: document.getElementById('presentador-block-id')?.value || '',
      channelId,
      month,
      presenterName: document.getElementById('presentador-nombre')?.value.trim() || '',
      programa: document.getElementById('presentador-programa')?.value.trim() || '',
      start,
      end,
      pattern: {
        type,
        weekday: ['weekday', 'first-weekday'].includes(type) ? Number(weekdayValue) : null,
        dates: type === 'dates' ? selectedDates : []
      }
    }
  };
}

function p4ActualizarFormularioPresentador() {
  const channelId = document.getElementById('presentador-canal')?.value || '';
  const month = document.getElementById('presentador-mes')?.value || p4MesActualISO();
  const type = document.getElementById('presentador-patron')?.value || 'all-active';
  const weekdayWrap = document.getElementById('presentador-dia-semana-wrap');
  const weekday = Number(document.getElementById('presentador-dia-semana')?.value || 1);
  const help = document.getElementById('presentador-dia-sin-programacion');
  const container = document.getElementById('presentador-calendario-dias');
  const mensual = p4ObtenerHorarioMensual(p4CargarDB(), channelId, month, true);
  if (weekdayWrap) weekdayWrap.hidden = !['weekday', 'first-weekday'].includes(type);
  if (help) help.textContent = mensual
    ? `${p4NombreDia(mensual.offWeekday)} queda en blanco y sin transmisión en ${p4ObtenerCanal(p4CargarDB(), channelId)?.name || 'el canal'}.`
    : '';

  let selectedDates = [];
  try {
    selectedDates = JSON.parse(container?.dataset.selectedDates || '[]')
      .filter((date) => date.startsWith(`${month}-`) && p4DiaNumero(date) !== mensual?.offWeekday);
  } catch (error) {
    selectedDates = [];
  }
  if (container) container.dataset.selectedDates = JSON.stringify(selectedDates);
  const pattern = {
    type,
    weekday: ['weekday', 'first-weekday'].includes(type) ? weekday : null,
    dates: type === 'dates' ? selectedDates : []
  };
  p4RenderizarSelectorDias('presentador-calendario-dias', month, channelId, pattern, selectedDates, true);

  const errorEl = document.getElementById('presentador-schedule-error');
  if (errorEl) {
    errorEl.hidden = true;
    errorEl.textContent = '';
  }
  p4ActualizarAvisoCrucesPresentador();
}

function p4PrepararFormularioPresentador() {
  const form = document.getElementById('form-agregar-presentador');
  if (!form) return;
  p4SincronizarSelectoresFranja(p4CargarDB());
  const month = document.getElementById('presentador-mes');
  const channel = document.getElementById('presentador-canal');
  const pattern = document.getElementById('presentador-patron');
  const blockId = document.getElementById('presentador-block-id');
  if (month && !month.value) month.value = p4MesActualISO();
  if (channel && !channel.value) channel.value = p4CargarDB().channels[0]?.id || '';
  if (pattern) pattern.value = 'all-active';
  if (blockId) blockId.value = '';
  const picker = document.getElementById('presentador-calendario-dias');
  if (picker) picker.dataset.selectedDates = '[]';
  p4ActualizarFormularioPresentador();
}

function p4CargarAsignacionEnPresentadorForm(presentador) {
  const db = p4CargarDB();
  const referencia = (presentador.scheduleRefs || [])[0];
  const canal = referencia && p4ObtenerCanal(db, referencia.channelId);
  const mensual = canal?.months?.[referencia.month];
  const bloque = mensual?.blocks?.find((item) => item.id === referencia.blockId);
  if (!bloque) {
    p4PrepararFormularioPresentador();
    return;
  }

  document.getElementById('presentador-canal').value = canal.id;
  document.getElementById('presentador-mes').value = referencia.month;
  document.getElementById('presentador-block-id').value = bloque.id;
  document.getElementById('presentador-patron').value = bloque.pattern.type;
  if (bloque.pattern.weekday !== null) {
    document.getElementById('presentador-dia-semana').value = String(bloque.pattern.weekday);
  }
  const picker = document.getElementById('presentador-calendario-dias');
  if (picker) picker.dataset.selectedDates = JSON.stringify(bloque.pattern.dates || []);
  const setTime = (prefix, value) => {
    const time = p4Convertir24hA12h(value);
    if (!time) return;
    document.getElementById(`presentador-${prefix}-hora`).value = String(time.hora);
    document.getElementById(`presentador-${prefix}-minuto`).value = String(time.minuto).padStart(2, '0');
    document.getElementById(`presentador-${prefix}-periodo`).value = time.periodo;
  };
  setTime('inicio', bloque.start);
  setTime('fin', bloque.end);
  p4ActualizarFormularioPresentador();
}

function p4ActualizarAvisoCrucesPresentador() {
  const notice = document.getElementById('presentador-live-conflict');
  if (!notice) return;
  const resultado = p4LeerAsignacionPresentador();
  const nombre = document.getElementById('presentador-nombre')?.value.trim() || '';
  const programa = document.getElementById('presentador-programa')?.value.trim() || '';
  if (!resultado.valido || !nombre || !programa) {
    notice.hidden = true;
    notice.textContent = '';
    return;
  }
  resultado.asignacion.presenterName = nombre;
  const bloque = p4CrearBloqueDesdeAsignacion(resultado.asignacion, null, programa);
  const conflictos = p4BuscarCrucesParaBloque(
    p4CargarDB(),
    bloque,
    resultado.asignacion.blockId
  );
  notice.hidden = conflictos.length === 0;
  notice.textContent = conflictos.length > 0
    ? p4FormatearAvisoCrucesBloque(resultado.asignacion, nombre, conflictos)
    : '';
}

function p4ObtenerHoraConsulta() {
  const input = document.getElementById('p4-monitor-time');
  return input?.value ? new Date(input.value) : new Date();
}

// Mapear número de día JS (0=Dom, 1=Lun...) a key del día
function p4DiaKeyFromNumero(diaNumero) {
  const dia = P4CF_DAYS.find((d) => d.numero === diaNumero);
  return dia ? dia.key : '';
}

// Verificar si hay al menos un canal con franjas horarias configuradas (en cualquier semana)
function p4HayHorariosConfigurados(db) {
  return (db.channels || []).some((canal) =>
    Object.values(canal.weeks || {}).some((semana) =>
      Object.values(semana.cells || {}).some((celda) => celda && celda.text)
    )
  );
}

// Obtener intervalos de un canal para un día específico
function p4ObtenerIntervalosCanal(db, canal, diaSemana) {
  const personalizado = canal.divisionFranja === 'personalizado';
  if (personalizado) {
    return (canal.customIntervals || [])
      .filter((intervalo) => {
        const start = p4MinutosDesde24h(intervalo.start);
        const end = p4MinutosDesde24h(intervalo.end);
        return start >= 0 && end > start;
      })
      .map((intervalo) => ({
        id: intervalo.id,
        start: intervalo.start,
        end: intervalo.end,
        cellKey: `custom-${intervalo.id}`
      }));
  }
  const intervalMinutes = {
    hora: 60,
    'media-hora': 30,
    'cuarto-hora': 15
  }[canal.divisionFranja] || 60;
  const horas = p4cfHoras(canal.weekdayStart, canal.weekdayEnd, intervalMinutes);
  return horas.map((start, index) => ({
    id: start,
    start,
    end: horas[index + 1] || canal.weekdayEnd,
    cellKey: start
  }));
}

// Verificar si hay al menos un canal con programación para la fecha dada
function p4HayFranjasParaFecha(db, fecha) {
  const diaSemanaNum = p4DiaNumero(fecha);
  const diaKey = p4DiaKeyFromNumero(diaSemanaNum);

  return (db.channels || []).some((canal) => {
    if (diaSemanaNum === canal.offWeekday) return false;
    const weekKey = '1';
    const cells = canal.weeks?.[weekKey]?.cells || {};
    const intervalos = p4ObtenerIntervalosCanal(db, canal, diaSemanaNum);
    return intervalos.some((intervalo) => {
      const cellKey = `${diaKey}-${intervalo.cellKey}`;
      const celda = cells[cellKey];
      return celda && celda.text;
    });
  });
}

// Verificar si hay al menos un canal "en vivo" en la fecha/hora dada
function p4HayCanalesEnVivo(db, fechaHora) {
  const fecha = p4FechaAISO(fechaHora);
  const diaSemanaNum = p4DiaNumero(fecha);
  const diaKey = p4DiaKeyFromNumero(diaSemanaNum);
  const minutos = fechaHora.getHours() * 60 + fechaHora.getMinutes();

  return (db.channels || []).some((canal) => {
    if (diaSemanaNum === canal.offWeekday) return false;
    const weekKey = '1';
    const cells = canal.weeks?.[weekKey]?.cells || {};
    const intervalos = p4ObtenerIntervalosCanal(db, canal, diaSemanaNum);
    return intervalos.some((intervalo) => {
      const cellKey = `${diaKey}-${intervalo.cellKey}`;
      const celda = cells[cellKey];
      if (!celda || !celda.text) return false;
      const start = p4MinutosDesde24h(intervalo.start);
      const end = p4MinutosDesde24h(intervalo.end);
      return minutos >= start && minutos < end;
    });
  });
}

// Contar canales "en vivo" en la fecha/hora dada
function p4ContarCanalesEnVivo(db, fechaHora) {
  const fecha = p4FechaAISO(fechaHora);
  const diaSemanaNum = p4DiaNumero(fecha);
  const diaKey = p4DiaKeyFromNumero(diaSemanaNum);
  const minutos = fechaHora.getHours() * 60 + fechaHora.getMinutes();
  let total = 0;

  (db.channels || []).forEach((canal) => {
    if (diaSemanaNum === canal.offWeekday) return;
    const weekKey = '1';
    const cells = canal.weeks?.[weekKey]?.cells || {};
    const intervalos = p4ObtenerIntervalosCanal(db, canal, diaSemanaNum);
    const enVivo = intervalos.some((intervalo) => {
      const cellKey = `${diaKey}-${intervalo.cellKey}`;
      const celda = cells[cellKey];
      if (!celda || !celda.text) return false;
      const start = p4MinutosDesde24h(intervalo.start);
      const end = p4MinutosDesde24h(intervalo.end);
      return minutos >= start && minutos < end;
    });
    if (enVivo) total += 1;
  });

  return total;
}

// Renderizar monitor "En vivo" - 4 estados mutuamente excluyentes
function p4RenderizarMonitor(containerId, fechaHora = new Date()) {
  const container = document.getElementById(containerId);
  if (!container) {
    console.warn('[p4RenderizarMonitor] Container not found:', containerId);
    return;
  }
  try {
    const db = p4CargarDB();
    const fecha = p4FechaAISO(fechaHora);
    const hayHorarios = p4HayHorariosConfigurados(db);
    const hayFranjasHoy = p4HayFranjasParaFecha(db, fecha);
    const hayEnVivo = p4HayCanalesEnVivo(db, fechaHora);
    const canalesEnVivo = p4ContarCanalesEnVivo(db, fechaHora);

    console.log('[Monitor]', { containerId, fecha, hayHorarios, hayFranjasHoy, hayEnVivo, canalesEnVivo });

    container.replaceChildren();

    const wrapper = document.createElement('div');
    wrapper.className = 'live-status';

    if (!hayHorarios) {
      // 1. Sin programación: no hay canales ni franjas configuradas
      wrapper.innerHTML = `
        <span class="live-status__state live-status--sin-programacion">
          Sin programación
          <a href="#" class="live-status__action" data-action="ir-canales">Crea tu programación y canales</a>
        </span>
      `;
    } else if (!hayFranjasHoy) {
      // 2. Día sin programación: hay canales/programación pero HOY no tiene franjas
      wrapper.innerHTML = `
        <span class="live-status__state live-status--dia-sin-programacion">
          Día sin programación
        </span>
      `;
    } else if (hayEnVivo) {
      // 3. En vivo ahora: hoy tiene franjas y la hora actual está dentro de alguna
      const textoCanales = canalesEnVivo === 1 ? '1 canal' : `${canalesEnVivo} canales`;
      wrapper.innerHTML = `
        <span class="live-status__state live-status--en-vivo">
          <span class="live-status__dot" aria-hidden="true"></span>
          En vivo ahora
          <span class="live-status__count">${textoCanales}</span>
        </span>
      `;
    } else {
      // 4. Fuera del aire: hoy tiene franjas pero la hora actual está fuera de todas
      wrapper.innerHTML = `
        <span class="live-status__state live-status--fuera-aire">
          Fuera del aire
        </span>
      `;
    }

    container.appendChild(wrapper);

    // Delegación del enlace a Canales
    const actionLink = wrapper.querySelector('[data-action="ir-canales"]');
    if (actionLink) {
      actionLink.addEventListener('click', (e) => {
        e.preventDefault();
        seleccionarSeccion('seccion-canales');
      });
    }
  } catch (err) {
    console.error('[p4RenderizarMonitor] Error:', err);
    container.replaceChildren();
    container.innerHTML = `
      <div class="live-status">
        <span class="live-status__state live-status--sin-programacion">
          Sin programación
          <a href="#" class="live-status__action" data-action="ir-canales">Crea tu programación y canales</a>
        </span>
      </div>
    `;
  }
}

function p4ActualizarMonitores() {
  p4RenderizarMonitor('home-live-monitor', new Date());
  p4RenderizarMonitor('p4-live-monitor', p4ObtenerHoraConsulta());
}

function p4RenderizarTablaOficial(db = p4CargarDB()) {
  const calendar = document.getElementById('p4-month-calendar');
  if (!calendar) {
    p4ActualizarMonitores();
    return;
  }
  const channelSelect = document.getElementById('p4-channel-select');
  const monthInput = document.getElementById('p4-month-select');
  const channelId = channelSelect?.value || '';
  const month = monthInput?.value || p4MesActualISO();
  const canal = p4ObtenerCanal(db, channelId);
  const mensual = p4ObtenerHorarioMensual(db, canal?.id, month, true);
  if (!mensual || !canal) return;
  if (monthInput && monthInput.value !== month) monthInput.value = month;
  const offDay = document.getElementById('p4-off-day');
  if (offDay) offDay.value = String(mensual.offWeekday);

  calendar.replaceChildren();
  const heading = document.createElement('div');
  heading.className = 'monthly-calendar__heading';
  heading.textContent = `${canal.name} · ${P2_MESES[Number(month.slice(5, 7)) - 1]} ${month.slice(0, 4)}`;
  calendar.appendChild(heading);
  const grid = document.createElement('div');
  grid.className = 'monthly-calendar__grid';
  ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'].forEach((label) => {
    const weekday = document.createElement('span');
    weekday.className = 'monthly-calendar__weekday';
    weekday.textContent = label;
    grid.appendChild(weekday);
  });
  const [anio, mesNumero] = month.split('-').map(Number);
  const offset = (new Date(anio, mesNumero - 1, 1).getDay() + 6) % 7;
  const totalDias = new Date(anio, mesNumero, 0).getDate();
  for (let blank = 0; blank < offset; blank += 1) {
    const spacer = document.createElement('span');
    spacer.className = 'monthly-calendar__empty';
    grid.appendChild(spacer);
  }

  for (let dia = 1; dia <= totalDias; dia += 1) {
    const fecha = `${month}-${String(dia).padStart(2, '0')}`;
    if (p4DiaNumero(fecha) === mensual.offWeekday) {
      const offCell = document.createElement('div');
      offCell.className = 'monthly-calendar__day is-off';
      offCell.setAttribute('aria-label', `${p4NombreDia(mensual.offWeekday)}: sin transmisión`);
      grid.appendChild(offCell);
      continue;
    }
    const cell = document.createElement('article');
    cell.className = 'monthly-calendar__day';
    const dateButton = document.createElement('button');
    dateButton.type = 'button';
    dateButton.className = 'monthly-calendar__date';
    dateButton.dataset.action = 'select-monthly-date';
    dateButton.dataset.date = fecha;
    dateButton.textContent = String(dia);
    cell.appendChild(dateButton);

    const blocks = mensual.blocks
      .filter((bloque) => p4BloqueAplicaFecha(bloque, fecha, mensual.offWeekday))
      .sort((a, b) => a.start.localeCompare(b.start));
    if (blocks.length === 0) {
      const none = document.createElement('span');
      none.className = 'monthly-calendar__empty-state';
      none.textContent = 'Sin programación';
      cell.appendChild(none);
    }
    blocks.forEach((bloque) => {
      const item = document.createElement('div');
      item.className = 'monthly-calendar__block';
      const details = document.createElement('span');
      details.textContent = `${bloque.start}–${bloque.end} · ${bloque.program} · ${bloque.presenter}`;
      const actions = document.createElement('div');
      actions.className = 'monthly-calendar__actions';
      const edit = document.createElement('button');
      edit.type = 'button';
      edit.className = 'btn btn--secondary btn--sm';
      edit.dataset.action = 'edit-monthly-block';
      edit.dataset.blockId = bloque.id;
      edit.textContent = 'Editar';
      const remove = document.createElement('button');
      remove.type = 'button';
      remove.className = 'btn btn--danger btn--sm';
      remove.dataset.action = 'delete-monthly-block';
      remove.dataset.blockId = bloque.id;
      remove.textContent = 'Eliminar';
      actions.append(edit, remove);
      item.append(details, actions);
      cell.appendChild(item);
    });
    grid.appendChild(cell);
  }
  calendar.appendChild(grid);
  const help = document.getElementById('p4-block-off-day-help');
  if (help) help.textContent = `${p4NombreDia(mensual.offWeekday)} queda en blanco y sin transmisión este mes.`;
  p4ActualizarMonitores();
}

function p4AplicarEstadoBloqueoFranja() {
  const oldConfig = document.getElementById('p4-config-panel');
  const oldTable = document.getElementById('p4-official-schedule');
  if (oldConfig) oldConfig.hidden = true;
  if (oldTable) oldTable.hidden = true;
  p4RenderizarTablaOficial(p4CargarDB());
}

function p4MostrarAviso(tipo, texto) {
  const box = document.getElementById('p4-feedback');
  const message = document.getElementById('p4-feedback-message');
  if (!box || !message) return;
  box.hidden = false;
  box.classList.remove('is-success', 'is-error', 'is-warning');
  box.classList.add(`is-${tipo}`);
  message.textContent = texto;
}

function p4SincronizarNotas(db) {
  if (typeof p4RenderizarNotasEspeciales === 'function') p4RenderizarNotasEspeciales(db);
}

function p4ActualizarAvisoCrucesRelevo() {
  const notice = document.getElementById('relevo-live-conflict');
  if (!notice) return;
  const datos = p2ObtenerDatosFormulario();
  const cruces = p4BuscarCrucesEnVivo(p2CargarDB(), datos);
  notice.hidden = cruces.length === 0;
  notice.textContent = cruces.length > 0 ? p4FormatearAvisoCruces(datos, cruces) : '';
}

function p4LeerBloqueMensualFormulario() {
  const month = document.getElementById('p4-month-select')?.value || '';
  const channelId = document.getElementById('p4-channel-select')?.value || '';
  const type = document.getElementById('p4-block-pattern')?.value || 'all-active';
  const weekday = Number(document.getElementById('p4-block-weekday')?.value || 1);
  const mensual = p4ObtenerHorarioMensual(p4CargarDB(), channelId, month, false);
  const selectedDates = JSON.parse(document.getElementById('p4-block-day-picker')?.dataset.selectedDates || '[]');
  const assignment = {
    blockId: document.getElementById('p4-block-id')?.value || '',
    channelId,
    month,
    presenterName: document.getElementById('p4-block-presenter')?.value.trim() || '',
    programa: document.getElementById('p4-block-program')?.value.trim() || '',
    start: document.getElementById('p4-block-start')?.value || '',
    end: document.getElementById('p4-block-end')?.value || '',
    pattern: {
      type,
      weekday: ['weekday', 'first-weekday'].includes(type) ? weekday : null,
      dates: type === 'dates' ? selectedDates : []
    }
  };
  let error = '';

  if (!channelId || !p4ObtenerCanal(p4CargarDB(), channelId)) error = 'Selecciona un canal válido.';
  else if (!/^\d{4}-\d{2}$/.test(month)) error = 'Selecciona un mes.';
  else if (!assignment.programa || !assignment.presenterName) error = 'Completa el programa y el presentador.';
  else if (
    p4MinutosDesde24h(assignment.start) < 0
    || p4MinutosDesde24h(assignment.end) <= p4MinutosDesde24h(assignment.start)
  ) error = 'Indica horas válidas y una hora de fin posterior al inicio.';
  else if (
    ['weekday', 'first-weekday'].includes(type)
    && Number(weekday) === Number(mensual?.offWeekday)
  ) error = 'El patrón no puede coincidir con el día semanal sin transmisión.';
  else if (type === 'dates' && selectedDates.length === 0) error = 'Selecciona al menos un día activo del calendario.';
  else if (type === 'dates' && selectedDates.some((date) =>
    !date.startsWith(`${month}-`) || p4DiaNumero(date) === Number(mensual?.offWeekday)
  )) error = 'Los días seleccionados deben ser del mes y no pueden caer en el día sin emisión.';

  return { valido: !error, error, asignacion };
}

function p4ActualizarFormularioBloque() {
  const channelId = document.getElementById('p4-channel-select')?.value || '';
  const month = document.getElementById('p4-month-select')?.value || p4MesActualISO();
  const type = document.getElementById('p4-block-pattern')?.value || 'all-active';
  const weekdayWrap = document.getElementById('p4-block-weekday-wrap');
  const weekday = Number(document.getElementById('p4-block-weekday')?.value || 1);
  const mensual = p4ObtenerHorarioMensual(p4CargarDB(), channelId, month, true);
  const picker = document.getElementById('p4-block-day-picker');
  const help = document.getElementById('p4-block-off-day-help');
  if (weekdayWrap) weekdayWrap.hidden = !['weekday', 'first-weekday'].includes(type);
  if (help && mensual) help.textContent = `${p4NombreDia(mensual.offWeekday)} queda en blanco y sin transmisión.`;

  let selectedDates = [];
  try {
    selectedDates = JSON.parse(picker?.dataset.selectedDates || '[]')
      .filter((date) => date.startsWith(`${month}-`) && p4DiaNumero(date) !== mensual?.offWeekday);
  } catch (error) {
    selectedDates = [];
  }
  if (picker) picker.dataset.selectedDates = JSON.stringify(selectedDates);
  p4RenderizarSelectorDias('p4-block-day-picker', month, channelId, {
    type,
    weekday: ['weekday', 'first-weekday'].includes(type) ? weekday : null,
    dates: type === 'dates' ? selectedDates : []
  }, selectedDates, true);
  p4ActualizarAvisoCrucesBloque();
}

function p4ActualizarAvisoCrucesBloque() {
  const notice = document.getElementById('p4-block-conflicts');
  if (!notice) return;
  const resultado = p4LeerBloqueMensualFormulario();
  if (!resultado.valido) {
    notice.hidden = true;
    notice.textContent = '';
    return;
  }
  const bloque = p4CrearBloqueDesdeAsignacion(resultado.asignacion, null, resultado.asignacion.programa);
  bloque.source = 'channels';
  const conflictos = p4BuscarCrucesParaBloque(
    p4CargarDB(),
    bloque,
    resultado.asignacion.blockId
  );
  notice.hidden = conflictos.length === 0;
  notice.textContent = conflictos.length > 0
    ? p4FormatearAvisoCrucesBloque(resultado.asignacion, resultado.asignacion.presenterName, conflictos)
    : '';
}

function p4RenderizarSelectorDiasDesdeFormulario(containerId) {
  const p3 = containerId === 'presentador-calendario-dias';
  const channelId = document.getElementById(p3 ? 'presentador-canal' : 'p4-channel-select')?.value || '';
  const month = document.getElementById(p3 ? 'presentador-mes' : 'p4-month-select')?.value || p4MesActualISO();
  const type = document.getElementById(p3 ? 'presentador-patron' : 'p4-block-pattern')?.value || 'all-active';
  const weekday = Number(document.getElementById(p3 ? 'presentador-dia-semana' : 'p4-block-weekday')?.value || 1);
  const picker = document.getElementById(containerId);
  let selectedDates = [];
  try {
    selectedDates = JSON.parse(picker?.dataset.selectedDates || '[]');
  } catch (error) {
    selectedDates = [];
  }
  p4RenderizarSelectorDias(containerId, month, channelId, {
    type,
    weekday: ['weekday', 'first-weekday'].includes(type) ? weekday : null,
    dates: type === 'dates' ? selectedDates : []
  }, selectedDates, true);
}

function p4AlternarDiaSeleccionado(containerId, date) {
  const picker = document.getElementById(containerId);
  if (!picker) return;
  let selectedDates = [];
  try {
    selectedDates = JSON.parse(picker.dataset.selectedDates || '[]');
  } catch (error) {
    selectedDates = [];
  }
  selectedDates = selectedDates.includes(date)
    ? selectedDates.filter((item) => item !== date)
    : [...selectedDates, date].sort();
  picker.dataset.selectedDates = JSON.stringify(selectedDates);
  if (containerId === 'presentador-calendario-dias') p4ActualizarFormularioPresentador();
  else p4ActualizarFormularioBloque();
}

function p4AbrirFormularioBloque() {
  const form = document.getElementById('form-monthly-block');
  if (!form) return;
  form.reset();
  form.hidden = false;
  document.getElementById('p4-block-id').value = '';
  document.getElementById('p4-block-pattern').value = 'all-active';
  document.getElementById('p4-block-day-picker').dataset.selectedDates = '[]';
  p4ActualizarFormularioBloque();
  document.getElementById('p4-block-program')?.focus();
}

function p4CerrarFormularioBloque() {
  const form = document.getElementById('form-monthly-block');
  if (!form) return;
  form.reset();
  form.hidden = true;
  document.getElementById('p4-block-id').value = '';
  document.getElementById('p4-block-day-picker').dataset.selectedDates = '[]';
  document.getElementById('p4-block-conflicts').hidden = true;
  document.getElementById('btn-add-monthly-block')?.focus();
}

function p4CargarBloqueMensual(id) {
  const db = p4CargarDB();
  const channelId = document.getElementById('p4-channel-select')?.value || '';
  const month = document.getElementById('p4-month-select')?.value || p4MesActualISO();
  const bloque = p4ObtenerHorarioMensual(db, channelId, month, false)?.blocks.find((item) => item.id === id);
  if (!bloque) return;
  p4AbrirFormularioBloque();
  document.getElementById('p4-block-id').value = bloque.id;
  document.getElementById('p4-block-program').value = bloque.program;
  document.getElementById('p4-block-presenter').value = bloque.presenter;
  document.getElementById('p4-block-start').value = bloque.start;
  document.getElementById('p4-block-end').value = bloque.end;
  document.getElementById('p4-block-pattern').value = bloque.pattern.type;
  if (bloque.pattern.weekday !== null) {
    document.getElementById('p4-block-weekday').value = String(bloque.pattern.weekday);
  }
  document.getElementById('p4-block-day-picker').dataset.selectedDates = JSON.stringify(bloque.pattern.dates || []);
  p4ActualizarFormularioBloque();
}

function p4NormalizarTextoParaComparar(texto) {
  return (texto || '').trim().toLocaleLowerCase().replace(/\s+/g, ' ');
}

function p4GuardarBloqueMensual(event) {
  event.preventDefault();
  const resultado = p4LeerBloqueMensualFormulario();
  if (!resultado.valido) {
    p4MostrarAviso('error', resultado.error);
    return;
  }

  const db = p4CargarDB();
  const asignacion = resultado.asignacion;
  const propuesto = p4CrearBloqueDesdeAsignacion(asignacion, null, asignacion.programa);
  propuesto.source = 'channels';
  const cruces = p4BuscarCrucesParaBloque(db, propuesto, asignacion.blockId);
  
  // Filtrar cruces solo en OTROS canales (no el mismo canal)
  const crucesOtrosCanales = cruces.filter((cruce) => cruce.canalId !== asignacion.channelId);
  
  if (crucesOtrosCanales.length > 0) {
    const programaNuevoNormalizado = p4NormalizarTextoParaComparar(asignacion.programa);
    
    // Verificar si todos los cruces son el mismo programa
    const todosMismoPrograma = crucesOtrosCanales.every((cruce) => 
      p4NormalizarTextoParaComparar(cruce.programa) === programaNuevoNormalizado
    );
    
    if (!todosMismoPrograma) {
      // Hay al menos un cruce con programa DIFERENTE en otro canal -> BLOQUEAR
      const cruceDiferente = crucesOtrosCanales.find((cruce) => 
        p4NormalizarTextoParaComparar(cruce.programa) !== programaNuevoNormalizado
      );
      const mensaje = `${asignacion.presenterName} está dando ${cruceDiferente.programa} en ${cruceDiferente.canal} a esta misma hora: si es el mismo programa se transmitirá en los 2 canales, de lo contrario no podrás poner al presentador en este horario.`;
      document.getElementById('conflicto-message').textContent = mensaje;
      abrirModal('modal-relevo-conflicto');
      return;
    }
    // Si TODOS los cruces son el mismo programa: permitir guardar (simulcast)
    // Opcional: mostrar aviso informativo
    p4MostrarAviso('success', `El presentador ${asignacion.presenterName} transmitirá el mismo programa en múltiples canales (simulcast).`);
  }
  
  // También mantener la validación original de cruces en el mismo canal
  const crucesMismoCanal = cruces.filter((cruce) => cruce.canalId === asignacion.channelId);
  if (crucesMismoCanal.length > 0) {
    abrirConfirmacionGenerica(
      p4FormatearAvisoCrucesBloque(asignacion, asignacion.presenterName, crucesMismoCanal),
      (confirmado) => {
        if (!confirmado) return;
        procesarGuardadoBloque(db, asignacion);
      },
      { titulo: 'Advertencia de cruce', textoConfirmar: 'Continuar', claseConfirmar: 'btn--danger' }
    );
    return;
  }
  
  procesarGuardadoBloque(db, asignacion);
}

function procesarGuardadoBloque(db, asignacion) {
  let presentador = p4PersonaPorNombre(db, asignacion.presenterName);
  if (!presentador) {
    const canal = p4ObtenerCanal(db, asignacion.channelId);
    const confirmation = `“${asignacion.presenterName}” no está en Presentadores y programas. ¿Deseas agregarlo con “${asignacion.programa}”, ${canal.name} y el horario ${asignacion.start}–${asignacion.end}?`;
    abrirConfirmacionGenerica(
      confirmation,
      (confirmado) => {
        if (!confirmado) return;
        presentador = {
          id: `pres-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
          nombre: asignacion.presenterName,
          programa: asignacion.programa,
          programas: [asignacion.programa],
          disponible: true,
          esDefecto: false,
          avatar: p3NormalizarAvatar(null),
          scheduleRefs: []
        };
        db.presentadores.push(presentador);
        db.historialPresentadoresBorrado = false;
        
        guardarYFinalizarBloque(db, presentador, asignacion);
      },
      { titulo: 'Agregar presentador', textoConfirmar: 'Agregar y continuar', claseConfirmar: 'btn--primary' }
    );
    return;
  }
  
  guardarYFinalizarBloque(db, presentador, asignacion);
}

function guardarYFinalizarBloque(db, presentador, asignacion) {
  p4AsignarProgramacion(db, presentador, asignacion);
  p3SincronizarProgramasDesdePresentadores(db);
  const guardada = p4GuardarDB(db);
  refrescarTodo();
  p4CerrarFormularioBloque();
  p4MostrarAviso('success', `Bloque de ${asignacion.programa} guardado en ${p4ObtenerCanal(guardada, asignacion.channelId).name}.`);
}

function p4EliminarBloqueMensual(id) {
  const db = p4CargarDB();
  const channelId = document.getElementById('p4-channel-select')?.value || '';
  const month = document.getElementById('p4-month-select')?.value || p4MesActualISO();
  const mensual = p4ObtenerHorarioMensual(db, channelId, month, false);
  const bloque = mensual?.blocks.find((item) => item.id === id);
  if (!bloque) return;
  abrirConfirmacionGenerica(
    `¿Eliminar “${bloque.program}” de ${p4ObtenerCanal(db, channelId).name} para ${month}?`,
    (confirmado) => {
      if (!confirmado) return;
      mensual.blocks = mensual.blocks.filter((item) => item.id !== id);
      db.presentadores.forEach((presentador) => {
        presentador.scheduleRefs = (presentador.scheduleRefs || []).filter((ref) => ref.blockId !== id);
      });
      const guardada = p4GuardarDB(db);
      refrescarTodo();
      p4MostrarAviso('warning', `Se eliminó “${bloque.program}” del horario mensual.`);
    },
    { titulo: 'Eliminar bloque', textoConfirmar: 'Eliminar', claseConfirmar: 'btn--danger' }
  );
}

function p4CrearCanal(event) {
  event.preventDefault();
  const form = document.getElementById('form-add-channel');
  const nameInput = document.getElementById('p4-channel-name');
  const descriptionInput = document.getElementById('p4-channel-description');
  const name = nameInput.value.trim();
  const db = p4CargarDB();
  if (typeof p4cfConfigEstaCompletada === 'function' && !p4cfConfigEstaCompletada()) {
    mostrarModalBloqueoConfig();
    const cfgBtn = document.getElementById('p4cf-open-config');
    if (cfgBtn) { cfgBtn.focus(); cfgBtn.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
    return;
  }
  if (!name) {
    p4MostrarAviso('error', 'Escribe el nombre del canal.');
    nameInput.focus();
    return;
  }
  if (db.channels.some((canal) => canal.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
    p4MostrarAviso('error', 'Ya existe un canal con ese nombre.');
    nameInput.focus();
    return;
  }
  const slug = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const canal = {
    id: `canal-${slug || 'nuevo'}-${Date.now()}`,
    name,
    description: descriptionInput.value.trim(),
    months: {}
  };
  db.channels.push(canal);
  const guardada = p4GuardarDB(db);
  refrescarTodo();
  document.getElementById('form-add-channel').reset();
  form.hidden = true;
  p4MostrarAviso('success', `${name} está listo. Elige un mes y añade su programación.`);
}

function p4CambiarDiaSinTransmision() {
  const db = p4CargarDB();
  const channelId = document.getElementById('p4-channel-select')?.value || '';
  const month = document.getElementById('p4-month-select')?.value || p4MesActualISO();
  const mensual = p4ObtenerHorarioMensual(db, channelId, month);
  const nuevoDia = Number(document.getElementById('p4-off-day')?.value);
  if (!mensual || nuevoDia === mensual.offWeekday) return;
  if (mensual.blocks.length > 0) {
    abrirConfirmacionGenerica(
      `Cambiar el día sin emisión a ${p4NombreDia(nuevoDia)} dejará en blanco sus fechas y puede modificar las ocurrencias mensuales. ¿Continuar?`,
      (confirmado) => {
        if (!confirmado) {
          document.getElementById('p4-off-day').value = String(mensual.offWeekday);
          return;
        }
        mensual.offWeekday = nuevoDia;
        const guardada = p4GuardarDB(db);
        refrescarTodo();
      },
      { titulo: 'Cambiar día sin emisión', textoConfirmar: 'Continuar', claseConfirmar: 'btn--danger' }
    );
    return;
  }
  mensual.offWeekday = nuevoDia;
  const guardada = p4GuardarDB(db);
  refrescarTodo();
}

function p4ActualizarCalendarioMensual() {
  const db = p4CargarDB();
  const channelId = document.getElementById('p4-channel-select')?.value || '';
  const month = document.getElementById('p4-month-select')?.value || p4MesActualISO();
  p4ObtenerHorarioMensual(db, channelId, month);
  p4GuardarDB(db);
  refrescarTodo();
}

function p4InicializarFormularioCanal() {
  const addButton = document.getElementById('btn-add-channel');
  const cancelButton = document.getElementById('btn-cancel-channel');
  const form = document.getElementById('form-add-channel');
  addButton?.addEventListener('click', () => {
    form.hidden = !form.hidden;
    if (!form.hidden) document.getElementById('p4-channel-name')?.focus();
  });
  cancelButton?.addEventListener('click', () => {
    form.reset();
    form.hidden = true;
  });
  form?.addEventListener('submit', p4CrearCanal);
}

function p4InicializarFormularioPresentador() {
  [
    'presentador-canal',
    'presentador-mes',
    'presentador-patron',
    'presentador-dia-semana',
    'presentador-nombre',
    'presentador-programa',
    'presentador-inicio-hora',
    'presentador-inicio-minuto',
    'presentador-inicio-periodo',
    'presentador-fin-hora',
    'presentador-fin-minuto',
    'presentador-fin-periodo'
  ].forEach((id) => {
    const control = document.getElementById(id);
    control?.addEventListener('input', p4ActualizarFormularioPresentador);
    control?.addEventListener('change', p4ActualizarFormularioPresentador);
  });
  document.getElementById('presentador-calendario-dias')?.addEventListener('click', (event) => {
    const target = event.target.closest('[data-date]');
    if (target && !target.disabled) p4AlternarDiaSeleccionado('presentador-calendario-dias', target.dataset.date);
  });
}

function p4InicializarFormularioBloque() {
  const addButton = document.getElementById('btn-add-monthly-block');
  const cancelButton = document.getElementById('btn-cancel-monthly-block');
  const form = document.getElementById('form-monthly-block');
  addButton?.addEventListener('click', p4AbrirFormularioBloque);
  cancelButton?.addEventListener('click', p4CerrarFormularioBloque);
  form?.addEventListener('submit', p4GuardarBloqueMensual);
  [
    'p4-block-program',
    'p4-block-presenter',
    'p4-block-start',
    'p4-block-end',
    'p4-block-pattern',
    'p4-block-weekday'
  ].forEach((id) => {
    const control = document.getElementById(id);
    control?.addEventListener('input', p4ActualizarFormularioBloque);
    control?.addEventListener('change', p4ActualizarFormularioBloque);
  });
  document.getElementById('p4-block-day-picker')?.addEventListener('click', (event) => {
    const target = event.target.closest('[data-date]');
    if (target && !target.disabled) p4AlternarDiaSeleccionado('p4-block-day-picker', target.dataset.date);
  });
  document.getElementById('p4-month-calendar')?.addEventListener('click', (event) => {
    const target = event.target.closest('[data-action]');
    if (!target) return;
    if (target.dataset.action === 'edit-monthly-block') p4CargarBloqueMensual(target.dataset.blockId);
    if (target.dataset.action === 'delete-monthly-block') p4EliminarBloqueMensual(target.dataset.blockId);
    if (target.dataset.action === 'select-monthly-date') {
      p4AbrirFormularioBloque();
      document.getElementById('p4-block-pattern').value = 'dates';
      document.getElementById('p4-block-day-picker').dataset.selectedDates = JSON.stringify([target.dataset.date]);
      p4ActualizarFormularioBloque();
    }
  });
}

function p4InicializarParte4FranjaYNotas() {
  let db = p4CargarDB();
  p4SincronizarSelectoresFranja(db);
  const month = document.getElementById('p4-month-select');
  const channel = document.getElementById('p4-channel-select');
  const monitorTime = document.getElementById('p4-monitor-time');
  if (month && !month.value) month.value = p4MesActualISO();
  if (channel && !channel.value) channel.value = db.channels[0]?.id || '';
  if (monitorTime && !monitorTime.value) {
    const now = new Date();
    monitorTime.value = `${p4FechaAISO(now)}T${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
  }
  const monthKey = month?.value || p4MesActualISO();
  const channelId = channel?.value || '';
  p4ObtenerHorarioMensual(db, channelId, monthKey);
  db = p4GuardarDB(db);
  p4InicializarFormularioCanal();
  p4InicializarFormularioPresentador();
  p4InicializarFormularioBloque();
  month?.addEventListener('change', p4ActualizarCalendarioMensual);
  channel?.addEventListener('change', p4ActualizarCalendarioMensual);
  document.getElementById('p4-off-day')?.addEventListener('change', p4CambiarDiaSinTransmision);
  monitorTime?.addEventListener('input', p4ActualizarMonitores);
  monitorTime?.addEventListener('change', p4ActualizarMonitores);

  // Selector de semanas del panel mensual: sincroniza la pestana activa
  const weekSelectorMensual = document.getElementById('p4-week-selector');
  weekSelectorMensual?.addEventListener('click', (e) => {
    const btn = e.target.closest('.week-selector__btn');
    if (!btn) return;
    weekSelectorMensual.querySelectorAll('.week-selector__btn').forEach((b) => {
      b.classList.toggle('is-active', b === btn);
    });
  });

  // El cableado de los controles de notas vive en p4InicializarNotasEspeciales
  // para evitar manejadores duplicados (doble guardado).

  p4ActualizarFormularioPresentador();
  p4ActualizarFormularioBloque();
  p4RenderizarTablaOficial(db);
  p4RenderizarNotasEspeciales(db);
  if (p4MonitorTimerId) window.clearInterval(p4MonitorTimerId);
  p4MonitorTimerId = window.setInterval(p4ActualizarMonitores, 30000);
}

function p4ConfirmarYFijarFranja(event) {
  return p4GuardarBloqueMensual(event);
}

function p4ObtenerFranjaPorDia(fechaISO, channelId = '') {
  const db = p4CargarDB();
  if (!fechaISO) return null;
  const monthly = p4ObtenerHorarioMensual(db, channelId, fechaISO.slice(0, 7), false);
  const block = (monthly?.blocks || []).find((item) =>
    p4BloqueAplicaFecha(item, fechaISO, monthly.offWeekday)
  );
  return block
    ? { ...block, inicio: block.start, fin: block.end, titular: block.presenter, canalId: channelId }
    : null;
}

function p4ObtenerNotasPorFecha(fechaISO) {
  return (p4CargarDB().notasEspeciales || []).filter((nota) => nota.fecha === fechaISO);
}

// Notas y novedades de fechas especiales
function p4ResetearFormularioNota() {
  const form = document.getElementById('form-nota-especial');
  if (!form) return;
  form.reset();
  form.dataset.editingId = '';
  ['nota-fecha-error', 'nota-titulo-error', 'nota-detalle-error'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) {
      el.textContent = '';
      el.hidden = true;
    }
  });
  const cancel = document.getElementById('btn-cancelar-edicion-nota');
  if (cancel) cancel.hidden = true;
  const submit = document.getElementById('btn-guardar-nota-especial');
  if (submit) submit.textContent = 'Guardar nota especial';
}

function p4EditarNotaEspecial(id) {
  const nota = (p4CargarDB().notasEspeciales || []).find((item) => item.id === id);
  if (!nota) return;
  const manager = document.getElementById('p4-notes-manager');
  if (manager) manager.hidden = false;
  document.getElementById('btn-toggle-special-notes')?.setAttribute('aria-expanded', 'true');
  const form = document.getElementById('form-nota-especial');
  if (form) form.dataset.editingId = id;
  const fecha = document.getElementById('nota-fecha-especial');
  const titulo = document.getElementById('nota-titulo-especial');
  const detalle = document.getElementById('nota-detalle-especial');
  if (fecha) fecha.value = nota.fecha;
  if (titulo) titulo.value = nota.titulo;
  if (detalle) detalle.value = nota.detalle;
  const cancel = document.getElementById('btn-cancelar-edicion-nota');
  if (cancel) cancel.hidden = false;
  const submit = document.getElementById('btn-guardar-nota-especial');
  if (submit) submit.textContent = 'Guardar cambios';
  fecha?.focus();
}

function p4EliminarNotaEspecial(id) {
  const nota = (p4CargarDB().notasEspeciales || []).find((item) => item.id === id);
  if (!nota) return;
  abrirConfirmacion(
    `¿Deseas eliminar la nota "${nota.titulo}" del ${nota.fecha}?`,
    () => {
      const actual = p4CargarDB();
      actual.notasEspeciales = (actual.notasEspeciales || []).filter((item) => item.id !== id);
      const guardada = p4GuardarDB(actual);
      refrescarTodo();
      p4MostrarAviso('warning', 'Nota especial eliminada.');
    }
  );
}

function p4GuardarNotaEspecial(event) {
  event.preventDefault();
  const form = document.getElementById('form-nota-especial');
  const editingId = form?.dataset.editingId || '';
  const fecha = (document.getElementById('nota-fecha-especial')?.value || '').trim();
  const titulo = (document.getElementById('nota-titulo-especial')?.value || '').trim();
  const detalle = (document.getElementById('nota-detalle-especial')?.value || '').trim();

  ['nota-fecha-error', 'nota-titulo-error', 'nota-detalle-error'].forEach((id) => {
    const el = document.getElementById(id);
    if (el) {
      el.textContent = '';
      el.hidden = true;
    }
  });

  let valido = true;
  if (!fecha) {
    const err = document.getElementById('nota-fecha-error');
    if (err) { err.textContent = 'Selecciona la fecha especial.'; err.hidden = false; }
    valido = false;
  }
  if (!titulo) {
    const err = document.getElementById('nota-titulo-error');
    if (err) { err.textContent = 'Escribe un título o motivo.'; err.hidden = false; }
    valido = false;
  }
  if (!detalle) {
    const err = document.getElementById('nota-detalle-error');
    if (err) { err.textContent = 'Escribe el detalle de la nota.'; err.hidden = false; }
    valido = false;
  }
  if (!valido) return;

  const db = p4CargarDB();
  db.notasEspeciales = Array.isArray(db.notasEspeciales) ? db.notasEspeciales : [];
  if (editingId) {
    const nota = db.notasEspeciales.find((item) => item.id === editingId);
    if (nota) {
      nota.fecha = fecha;
      nota.titulo = titulo;
      nota.detalle = detalle;
    } else {
      db.notasEspeciales.push({ id: `nota-${Date.now()}-${Math.floor(Math.random() * 1000)}`, fecha, titulo, detalle });
    }
  } else {
    db.notasEspeciales.push({ id: `nota-${Date.now()}-${Math.floor(Math.random() * 1000)}`, fecha, titulo, detalle });
  }

  const guardada = p4GuardarDB(db);
  refrescarTodo();
  p4ResetearFormularioNota();
  const manager = document.getElementById('p4-notes-manager');
  if (manager) manager.hidden = true;
  document.getElementById('btn-toggle-special-notes')?.setAttribute('aria-expanded', 'false');
  p4MostrarAviso('success', editingId ? 'Nota especial actualizada.' : 'Nota especial guardada.');
}

function p4RenderizarNotasEspeciales(db = p4CargarDB()) {
  const list = document.getElementById('p4-notas-list');
  const countEl = document.getElementById('p4-notas-count');
  const emptyEl = document.getElementById('p4-notas-empty');
  const tpl = document.getElementById('template-special-note-card');
  if (!list) return;

  const notas = Array.isArray(db.notasEspeciales) ? db.notasEspeciales : [];
  notas.forEach((nota, i) => {
    if (!nota.id) nota.id = `nota-${Date.now()}-${i}`;
  });
  if (countEl) countEl.textContent = String(notas.length);
  list.querySelectorAll('.special-note-card').forEach((el) => el.remove());

  if (notas.length === 0) {
    if (emptyEl) emptyEl.hidden = false;
    return;
  }
  if (emptyEl) emptyEl.hidden = true;

  notas.forEach((nota) => {
    let card;
    if (tpl && tpl.content) {
      card = tpl.content.firstElementChild.cloneNode(true);
    } else {
      card = document.createElement('article');
      card.className = 'special-note-card';
      card.innerHTML = `
        <header class="special-note-card__header">
          <span class="special-note-card__date" data-field="fecha"></span>
          <h5 class="special-note-card__title" data-field="titulo"></h5>
        </header>
        <p class="special-note-card__body" data-field="detalle"></p>
        <footer class="special-note-card__actions">
          <button type="button" class="btn btn--secondary btn--sm" data-action="edit-note">Editar nota</button>
          <button type="button" class="btn btn--danger btn--sm" data-action="delete-note">Eliminar nota</button>
        </footer>`;
    }
    card.dataset.noteId = nota.id;
    card.dataset.noteDate = nota.fecha;
    const fechaEl = card.querySelector('[data-field="fecha"]');
    const tituloEl = card.querySelector('[data-field="titulo"]');
    const detalleEl = card.querySelector('[data-field="detalle"]');
    if (fechaEl) fechaEl.textContent = nota.fecha;
    if (tituloEl) tituloEl.textContent = nota.titulo;
    if (detalleEl) detalleEl.textContent = nota.detalle;

    card.querySelector('[data-action="edit-note"]')?.addEventListener('click', () => p4EditarNotaEspecial(nota.id));
    card.querySelector('[data-action="delete-note"]')?.addEventListener('click', () => p4EliminarNotaEspecial(nota.id));

    list.appendChild(card);
  });
}

function p4InicializarNotasEspeciales() {
  document.getElementById('form-nota-especial')?.addEventListener('submit', p4GuardarNotaEspecial);
  document.getElementById('btn-cancelar-edicion-nota')?.addEventListener('click', p4ResetearFormularioNota);
  document.getElementById('btn-toggle-special-notes')?.addEventListener('click', (event) => {
    const button = event.currentTarget;
    const manager = document.getElementById('p4-notes-manager');
    if (!manager) return;
    const open = manager.hidden;
    manager.hidden = !open;
    button.setAttribute('aria-expanded', String(open));
    button.textContent = open ? '- Cerrar notas' : 'Añadir nota';
  });
  p4RenderizarNotasEspeciales(p4CargarDB());
}
document.addEventListener('DOMContentLoaded', p4InicializarNotasEspeciales);

const P4_DIAS_SEMANA = [
  { key: 'lunes', label: 'Lunes' },
  { key: 'martes', label: 'Martes' },
  { key: 'miercoles', label: 'Miercoles' },
  { key: 'jueves', label: 'Jueves' },
  { key: 'viernes', label: 'Viernes' },
  { key: 'sabado', label: 'Sabado' },
  { key: 'domingo', label: 'Domingo' }
];

// Parte 4: Canales y Franja Horaria - grilla de horas por canal
const P4CF_DAYS = [
  { key: 'lunes', label: 'Lunes', numero: 1 },
  { key: 'martes', label: 'Martes', numero: 2 },
  { key: 'miercoles', label: 'Miercoles', numero: 3 },
  { key: 'jueves', label: 'Jueves', numero: 4 },
  { key: 'viernes', label: 'Viernes', numero: 5 },
  { key: 'sabado', label: 'Sabado', numero: 6 },
  { key: 'domingo', label: 'Domingo', numero: 0 }
];

let p4cfActiveChannelId = null;
let p4cfActiveWeek = 1;

function p4cfDb() {
  return appState.db;
}

function p4cfSave() {
  guardarDB();
  refrescarTodo();
}

function p4cfDiaLabel(numero) {
  return P4CF_DAYS.find((dia) => dia.numero === numero)?.label || '';
}

function p4cfConfigDefaults() {
  const db = p4cfDb();
  const cfg = db && db.configFranjaInicial ? db.configFranjaInicial : {};
  const divisiones = ['hora', 'media-hora', 'cuarto-hora', 'personalizado'];
  return {
    modality: cfg.modality || 'semanal',
    offWeekday: Number.isInteger(cfg.offWeekday) ? cfg.offWeekday : 0,
    weekdayStart: cfg.weekdayStart || '07:00',
    weekdayEnd: cfg.weekdayEnd || '17:00',
    weekendStart: cfg.weekendStart || '07:00',
    weekendEnd: cfg.weekendEnd || '12:00',
    divisionFranja: divisiones.includes(cfg.divisionFranja) ? cfg.divisionFranja : 'hora'
  };
}

function p4cfConfigEstaCompletada() {
  const cfg = p4cfDb()?.configFranjaInicial;
  return Boolean(
    cfg
    && cfg.completada === true
    && cfg.weekdayStart
    && cfg.weekdayEnd
    && cfg.weekendStart
    && cfg.weekendEnd
    && ['hora', 'media-hora', 'cuarto-hora', 'personalizado'].includes(cfg.divisionFranja)
  );
}

function p4cfSincronizarBotonConfigInicial() {
  // MANTENER AMBOS BOTONES VISIBLES
}

function p4cfNormalizeChannel(canal) {
  const def = p4cfConfigDefaults();
  if (typeof canal.modality !== 'string' || !['semanal', 'mensual'].includes(canal.modality)) {
    canal.modality = def.modality;
  }
  if (!['hora', 'media-hora', 'cuarto-hora', 'personalizado'].includes(canal.divisionFranja)) {
    canal.divisionFranja = def.divisionFranja;
  }
  if (!Number.isInteger(canal.offWeekday) || canal.offWeekday < 0 || canal.offWeekday > 6) {
    canal.offWeekday = def.offWeekday;
  }
  if (!canal.weekdayStart || !/^\d{2}:\d{2}$/.test(canal.weekdayStart)) {
    canal.weekdayStart = def.weekdayStart;
  }
  if (!canal.weekdayEnd || !/^\d{2}:\d{2}$/.test(canal.weekdayEnd)) {
    canal.weekdayEnd = def.weekdayEnd;
  }
  if (!canal.weekendStart || !/^\d{2}:\d{2}$/.test(canal.weekendStart)) {
    canal.weekendStart = def.weekendStart;
  }
  if (!canal.weekendEnd || !/^\d{2}:\d{2}$/.test(canal.weekendEnd)) {
    canal.weekendEnd = def.weekendEnd;
  }
  if (!canal.weeks || typeof canal.weeks !== 'object') {
    canal.weeks = {};
  }
  canal.customIntervals = Array.isArray(canal.customIntervals)
    ? canal.customIntervals
      .filter((intervalo) => intervalo && typeof intervalo.id === 'string' && intervalo.id)
      .map((intervalo) => ({
        id: intervalo.id,
        start: /^\d{2}:\d{2}$/.test(intervalo.start || '') ? intervalo.start : '',
        end: /^\d{2}:\d{2}$/.test(intervalo.end || '') ? intervalo.end : ''
      }))
      .sort((a, b) => {
        if (!a.start && !b.start) return 0;
        if (!a.start) return 1;
        if (!b.start) return -1;
        return a.start.localeCompare(b.start);
      })
    : [];
  if (!canal.weeks['1']) {
    canal.weeks['1'] = { cells: {} };
  }
  const diaBloqueado = P4CF_DAYS.find((dia) => dia.numero === canal.offWeekday)?.key;
  Object.values(canal.weeks).forEach((semana) => {
    if (!semana || typeof semana !== 'object') return;
    if (!semana.cells || typeof semana.cells !== 'object') semana.cells = {};
    if (!diaBloqueado) return;
    Object.keys(semana.cells).forEach((cellKey) => {
      if (cellKey.startsWith(`${diaBloqueado}-`)) delete semana.cells[cellKey];
    });
  });
  return canal;
}

function p4cfInicializarCanales() {
  const db = p4cfDb();
  if (!Array.isArray(db.channels)) db.channels = [];
  db.channels = db.channels.filter((canal) => canal && canal.id !== 'canal-principal');

  // CONFIG BASE POR DEFECTO
  if (!db.configFranjaInicial) {
    db.configFranjaInicial = {
      modality: 'semanal',
      offWeekday: 0,
      weekdayStart: '07:00',
      weekdayEnd: '17:00',
      weekendStart: '07:00',
      weekendEnd: '12:00',
      divisionFranja: 'hora'
    };
  }

  db.channels.forEach(p4cfNormalizeChannel);
  p4cfSave();
}

function p4cfHoras(startHour, endHour, intervalMinutes = 60) {
  const horas = [];
  const startMinutes = p4MinutosDesde24h(startHour);
  const endMin = p4MinutosDesde24h(endHour);
  const step = Number(intervalMinutes);
  if (startMinutes < 0 || endMin <= startMinutes || !Number.isInteger(step) || step <= 0) return horas;

  let cur = startMinutes;
  while (cur < endMin) {
    horas.push(`${String(Math.floor(cur / 60)).padStart(2, '0')}:${String(cur % 60).padStart(2, '0')}`);
    cur += step;
  }
  return horas;
}

function p4cfIntervalosDeCanal(canal) {
  if (canal.divisionFranja === 'personalizado') {
    return (canal.customIntervals || [])
      .filter((intervalo) => {
        const start = p4MinutosDesde24h(intervalo.start);
        const end = p4MinutosDesde24h(intervalo.end);
        return start >= 0
          && end > start
          && !p4cfValidarTramoPersonalizado(canal, intervalo.id, intervalo.start, intervalo.end);
      })
      .map((intervalo) => ({
        id: intervalo.id,
        start: intervalo.start,
        end: intervalo.end,
        cellKey: `custom-${intervalo.id}`
      }));
  }

  const intervalMinutes = {
    hora: 60,
    'media-hora': 30,
    'cuarto-hora': 15
  }[canal.divisionFranja] || 60;
  const horas = p4cfHoras(canal.weekdayStart, canal.weekdayEnd, intervalMinutes);
  return horas.map((start, index) => ({
    id: start,
    start,
    end: horas[index + 1] || canal.weekdayEnd,
    cellKey: start
  }));
}

function p4cfCrearCanal(name, description) {
  const db = p4cfDb();
  if (!name) return null;
  if (db.channels.some((canal) => canal.name.toLocaleLowerCase() === name.toLocaleLowerCase())) return null;
  const slug = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const def = p4cfConfigDefaults();
  const canal = {
    id: `canal-${slug || 'nuevo'}-${Date.now()}`,
    name,
    description: description || '',
    modality: def.modality,
    offWeekday: def.offWeekday,
    weekdayStart: def.weekdayStart,
    weekdayEnd: def.weekdayEnd,
    weekendStart: def.weekendStart,
    weekendEnd: def.weekendEnd,
    divisionFranja: def.divisionFranja,
    customIntervals: [],
    weeks: { '1': { cells: {} } }
  };
  db.channels.push(canal);
  p4cfSave();
  return canal;
}

function p4cfEliminarCanal(id) {
  const db = p4cfDb();
  db.channels = db.channels.filter((canal) => canal.id !== id);
  p4GuardarDB(db);
  refrescarTodo();
}

function p4cfRenderCanalesList() {
  const grid = document.getElementById('p4cf-canales-grid');
  if (!grid) return;
  const db = p4cfDb();
  grid.innerHTML = '';
  (db.channels || []).forEach((canal) => {
    const card = document.createElement('article');
    card.className = 'channel-card';
    card.dataset.channelId = canal.id;
    const weekdayRange = `${canal.weekdayStart} - ${canal.weekdayEnd}`;
    const weekendRange = `${canal.weekendStart} - ${canal.weekendEnd}`;
    card.innerHTML = `
      <header class="channel-card__header">
        <h4 class="channel-card__name">${canal.name}</h4>
        <span class="channel-card__modality">${canal.modality === 'mensual' ? 'Mensual' : 'Semanal'}</span>
      </header>
      <p class="channel-card__desc">${p4cfDiaLabel(canal.offWeekday)} sin transmision · L-V: ${weekdayRange} · S: ${weekendRange}${canal.description ? ' · ' + canal.description : ''}</p>
      <div class="channel-card__actions">
        <button type="button" class="btn btn--secondary btn--sm" data-action="open-channel">Entrar al canal</button>
        <button type="button" class="btn btn--danger btn--sm" data-action="delete-channel">Eliminar</button>
      </div>
    `;
    grid.appendChild(card);
  });

  const addCard = document.createElement('button');
  addCard.type = 'button';
  addCard.id = 'btn-add-canal';
  addCard.className = 'channel-card channel-card--add';
  addCard.setAttribute('aria-expanded', 'false');
  addCard.setAttribute('aria-controls', 'form-add-canal');
  addCard.innerHTML = '<span class="channel-card__add-icon" aria-hidden="true">+</span><span class="channel-card__name">Añadir canal</span>';
  grid.appendChild(addCard);
}

function p4cfAbrirCanal(channelId) {
  const db = p4cfDb();
  const canal = db.channels.find((c) => c.id === channelId);
  if (!canal) return;
  p4cfNormalizeChannel(canal);
  p4cfActiveChannelId = channelId;
  p4cfActiveWeek = 1;

  const title = document.getElementById('p4cf-canal-title');
  const metaModality = document.getElementById('p4cf-meta-modality');
  const metaOff = document.getElementById('p4cf-meta-offday');
  const metaRange = document.getElementById('p4cf-meta-range');
  const weekSelector = document.getElementById('p4cf-week-selector');

  if (title) title.textContent = canal.name;
  if (metaModality) metaModality.textContent = canal.modality === 'mensual' ? 'Mensual' : 'Semanal';
  if (metaOff) metaOff.textContent = p4cfDiaLabel(canal.offWeekday);
  if (metaRange) {
    const division = {
      hora: '1 hora',
      'media-hora': '30 min',
      'cuarto-hora': '15 min',
      personalizado: 'Personalizado'
    }[canal.divisionFranja] || '1 hora';
    metaRange.textContent = `L-V: ${canal.weekdayStart} - ${canal.weekdayEnd} · S: ${canal.weekendStart} - ${canal.weekendEnd} · ${division}`;
  }

  seleccionarSeccion('seccion-canal-detalle');

  if (weekSelector) {
    weekSelector.hidden = canal.modality !== 'mensual';
  }

  p4cfRenderGrilla();
  p4cfSincronizarControlesFijado(canal);
}

function p4cfVolverCanales() {
  p4cfActiveChannelId = null;
  p4cfActiveWeek = 1;
  const autocomplete = document.getElementById('p4cf-autocomplete');
  if (autocomplete) autocomplete.hidden = true;
  seleccionarSeccion('seccion-canales');
}

function p4cfMostrarErrorPersonalizado(mensaje) {
  const error = document.getElementById('p4cf-custom-error');
  if (!error) return;
  error.textContent = mensaje || '';
  error.hidden = !mensaje;
}

function p4cfValidarTramoPersonalizado(canal, intervalId, start, end) {
  const startMinutes = p4MinutosDesde24h(start);
  const endMinutes = p4MinutosDesde24h(end);
  const channelStart = p4MinutosDesde24h(canal.weekdayStart);
  const channelEnd = p4MinutosDesde24h(canal.weekdayEnd);
  if (startMinutes < 0 || endMinutes < 0) return 'Ingresa una hora de inicio y una hora de fin para el tramo.';
  if (startMinutes >= endMinutes) return 'La hora de inicio debe ser anterior a la hora de fin.';
  if (startMinutes < channelStart || endMinutes > channelEnd) {
    return `El tramo debe quedar dentro del horario ${canal.weekdayStart}–${canal.weekdayEnd}.`;
  }

  const otrosTramos = (canal.customIntervals || [])
    .filter((intervalo) => intervalo.id !== intervalId)
    .map((intervalo) => ({
      start: p4MinutosDesde24h(intervalo.start),
      end: p4MinutosDesde24h(intervalo.end)
    }))
    .filter((intervalo) => intervalo.start >= 0 && intervalo.end > intervalo.start);
  if (otrosTramos.some((intervalo) => startMinutes < intervalo.end && endMinutes > intervalo.start)) {
    return 'El tramo se solapa con otro. Ordena los horarios de arriba hacia abajo sin cruzarlos.';
  }
  return '';
}

function p4cfGuardarTramoPersonalizado(intervalId, start, end) {
  const canal = p4cfDb().channels.find((item) => item.id === p4cfActiveChannelId);
  if (!canal || canal.divisionFranja !== 'personalizado' || p4cfEstaFijado(canal)) return;
  const tramo = (canal.customIntervals || []).find((item) => item.id === intervalId);
  if (!tramo) return;

  const error = p4cfValidarTramoPersonalizado(canal, intervalId, start, end);
  if (error) {
    p4cfMostrarErrorPersonalizado(error);
    return;
  }

  tramo.start = start;
  tramo.end = end;
  canal.customIntervals.sort((a, b) => {
    if (!a.start) return 1;
    if (!b.start) return -1;
    return a.start.localeCompare(b.start);
  });
  p4cfMostrarErrorPersonalizado('');
  p4cfSave();
  p4cfRenderGrilla();
}

function p4cfAgregarTramoPersonalizado() {
  const canal = p4cfDb().channels.find((item) => item.id === p4cfActiveChannelId);
  if (!canal || canal.divisionFranja !== 'personalizado' || p4cfEstaFijado(canal)) return;
  canal.customIntervals = Array.isArray(canal.customIntervals) ? canal.customIntervals : [];
  const id = `tramo-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
  canal.customIntervals.push({ id, start: '', end: '' });
  p4cfSave();
  p4cfRenderGrilla();
  document.querySelector(`[data-custom-interval-id="${id}"][data-time-role="start"]`)?.focus();
}

function p4cfEliminarTramoPersonalizado(intervalId) {
  const canal = p4cfDb().channels.find((item) => item.id === p4cfActiveChannelId);
  if (!canal || canal.divisionFranja !== 'personalizado' || p4cfEstaFijado(canal)) return;
  const tieneProgramacion = Object.values(canal.weeks || {}).some((semana) =>
    Object.entries(semana?.cells || {}).some(([key, celda]) =>
      key.endsWith(`-custom-${intervalId}`) && Boolean(celda?.text)
    )
  );
  if (tieneProgramacion) {
    abrirConfirmacionGenerica(
      'Este tramo tiene programación asignada. ¿Deseas eliminar el tramo y esas asignaciones?',
      (confirmado) => {
        if (!confirmado) return;
        eliminarTramoConfirmado(canal, intervalId);
      },
      { titulo: 'Eliminar tramo personalizado', textoConfirmar: 'Eliminar', claseConfirmar: 'btn--danger' }
    );
    return;
  }
  eliminarTramoConfirmado(canal, intervalId);
}

function eliminarTramoConfirmado(canal, intervalId) {
  canal.customIntervals = (canal.customIntervals || []).filter((item) => item.id !== intervalId);
  Object.values(canal.weeks || {}).forEach((semana) => {
    Object.keys(semana?.cells || {}).forEach((key) => {
      if (key.endsWith(`-custom-${intervalId}`)) delete semana.cells[key];
    });
  });
  p4cfMostrarErrorPersonalizado('');
  p4cfSave();
  p4cfRenderGrilla();
}

function p4cfRenderGrilla() {
  const db = p4cfDb();
  const canal = db.channels.find((c) => c.id === p4cfActiveChannelId);
  if (!canal) return;
  p4cfNormalizeChannel(canal);
  p4cfMostrarErrorPersonalizado('');
  const body = document.getElementById('p4cf-grid-body');
  if (!body) return;
  body.innerHTML = '';
  const personalizado = canal.divisionFranja === 'personalizado';
  const toolbar = document.getElementById('p4cf-custom-toolbar');
  const addIntervalButton = document.getElementById('p4cf-add-custom-interval');
  const locked = p4cfEstaFijado(canal);
  if (toolbar) toolbar.hidden = !personalizado;
  if (addIntervalButton) addIntervalButton.hidden = locked;
  // Mantener sincronizada la visibilidad del botón de autorelleno aleatorio:
  // debe desaparecer cuando el horario del canal está fijado.
  p4cfSincronizarControlesFijado(canal);

  const weekKey = String(p4cfActiveWeek);
  if (!canal.weeks || !canal.weeks[weekKey]) {
    canal.weeks[weekKey] = { cells: {} };
  }
  const cells = canal.weeks[weekKey].cells || {};
  const intervalos = personalizado
    ? (canal.customIntervals || []).map((intervalo) => ({
      ...intervalo,
      cellKey: `custom-${intervalo.id}`
    }))
    : p4cfIntervalosDeCanal(canal);
  const blockedNumero = canal.offWeekday;
  const weekendEndMin = p4MinutosDesde24h(canal.weekendEnd);

  if (personalizado && intervalos.length === 0) {
    const row = document.createElement('tr');
    const empty = document.createElement('td');
    empty.colSpan = P4CF_DAYS.length + 1;
    empty.className = 'p4cf-grid-empty';
    empty.textContent = 'No hay tramos definidos. Usa “Añadir tramo manual” para ingresar sus horas.';
    row.appendChild(empty);
    body.appendChild(row);
    return;
  }

  intervalos.forEach((intervalo) => {
    const row = document.createElement('tr');
    const th = document.createElement('th');
    th.scope = 'row';
    if (personalizado) {
      const startInput = document.createElement('input');
      startInput.type = 'time';
      startInput.className = 'form-control p4cf-custom-time';
      startInput.value = intervalo.start || '';
      startInput.min = canal.weekdayStart;
      startInput.max = canal.weekdayEnd;
      startInput.disabled = locked;
      startInput.setAttribute('aria-label', 'Hora de inicio del tramo');
      startInput.dataset.customIntervalId = intervalo.id;
      startInput.dataset.timeRole = 'start';
      const separator = document.createElement('span');
      separator.textContent = '–';
      const endInput = document.createElement('input');
      endInput.type = 'time';
      endInput.className = 'form-control p4cf-custom-time';
      endInput.value = intervalo.end || '';
      endInput.min = canal.weekdayStart;
      endInput.max = canal.weekdayEnd;
      endInput.disabled = locked;
      endInput.setAttribute('aria-label', 'Hora de fin del tramo');
      endInput.dataset.customIntervalId = intervalo.id;
      endInput.dataset.timeRole = 'end';
      const removeButton = document.createElement('button');
      removeButton.type = 'button';
      removeButton.className = 'p4cf-custom-remove';
      removeButton.textContent = '×';
      removeButton.setAttribute('aria-label', 'Eliminar tramo personalizado');
      removeButton.dataset.action = 'remove-custom-interval';
      removeButton.dataset.intervalId = intervalo.id;
      removeButton.disabled = locked;
      [startInput, endInput].forEach((input) => {
        input.addEventListener('change', () => {
          const rowInputs = [...th.querySelectorAll('[data-custom-interval-id]')];
          const start = rowInputs.find((item) => item.dataset.timeRole === 'start')?.value || '';
          const end = rowInputs.find((item) => item.dataset.timeRole === 'end')?.value || '';
          p4cfGuardarTramoPersonalizado(intervalo.id, start, end);
        });
      });
      th.className = 'p4cf-custom-interval-cell';
      th.append(startInput, separator, endInput, removeButton);
    } else {
      th.textContent = `${intervalo.start}–${intervalo.end}`;
    }
    row.appendChild(th);

    const intervaloValido = !personalizado
      || !p4cfValidarTramoPersonalizado(canal, intervalo.id, intervalo.start, intervalo.end);
    const intervalEndMin = p4MinutosDesde24h(intervalo.end);
    P4CF_DAYS.forEach((dia) => {
      const td = document.createElement('td');
      td.dataset.day = dia.key;
      td.dataset.hour = intervalo.start || '';
      td.dataset.intervalId = intervalo.id;
      const cellKey = `${dia.key}-${intervalo.cellKey}`;
      td.dataset.cellKey = cellKey;
      const isBlocked = dia.numero === blockedNumero;
      const isSaturday = dia.numero === 6;
      const isOutOfWeekendSchedule = isSaturday && intervalEndMin > weekendEndMin;
      if (isBlocked) {
        td.className = 'is-blocked';
        td.setAttribute('aria-label', `${dia.label} ${intervalo.start}: sin transmisión`);
        td.textContent = 'Sin transmision';
      } else if (isOutOfWeekendSchedule) {
        td.className = 'is-out-of-schedule';
        td.setAttribute('aria-label', `${dia.label} ${intervalo.start}–${intervalo.end}: fuera de horario de fin de semana`);
        td.textContent = 'Fuera de horario';
      } else {
        if (!locked && intervaloValido) td.contentEditable = 'plaintext-only';
        td.setAttribute('aria-readonly', locked || !intervaloValido ? 'true' : 'false');
        td.setAttribute('aria-label', `${dia.label} ${intervalo.start}–${intervalo.end}${locked ? ': horario fijo, sin edición' : ''}`);
        if (!intervaloValido) td.classList.add('is-custom-interval-invalid');
        const guardado = cells[cellKey];
        td.textContent = guardado ? guardado.text : '';
      }
      if (locked) td.classList.add('is-locked');
      row.appendChild(td);
    });
    body.appendChild(row);
  });
}

function p4cfSugerencias(texto) {
  const t = (texto || '').toLowerCase().trim();
  const db = p4cfDb();
  const sugerencias = [];
  const add = (label, programa, presentador, tipo) => {
    if (!programa) return;
    const coincide = !t
      || programa.toLocaleLowerCase().includes(t)
      || (presentador && presentador.toLocaleLowerCase().includes(t));
    if (coincide) sugerencias.push({ label, programa, presentador: presentador || '', tipo });
  };
  (db.presentadores || []).forEach((presentador) => {
    const programas = typeof p3ObtenerProgramasPresentador === 'function'
      ? p3ObtenerProgramasPresentador(presentador)
      : [presentador.programa].filter(Boolean);
    programas.forEach((programa) => {
      add(`${presentador.nombre} — ${programa}`, programa, presentador.nombre, 'programa');
    });
  });
  (db.channels || []).forEach((canal) => add(`# ${canal.name}`, canal.name, '', 'canal'));
  const unicos = new Map();
  sugerencias.forEach((s) => { if (!unicos.has(s.programa.toLocaleLowerCase())) unicos.set(s.programa.toLocaleLowerCase(), s); });
  return [...unicos.values()].slice(0, 8);
}

function p4cfPosicionarAutocompletado(cell, box) {
  if (!box || !cell) return;
  const vpW = document.documentElement.clientWidth;
  const vpH = document.documentElement.clientHeight;
  box.style.position = 'fixed';
  box.style.zIndex = '1000';
  box.style.display = 'block';
  box.style.visibility = 'hidden';
  box.style.left = '-9999px';
  box.style.top = '0';
  box.style.width = 'auto';
  const natural = box.getBoundingClientRect();
  const boxW = Math.min(Math.max(cell.getBoundingClientRect().width, 260), vpW - 16);
  const boxH = Math.min(natural.height, vpH - 16);
  box.style.width = `${boxW}px`;

  const rect = cell.getBoundingClientRect();
  let top = rect.bottom + 6;
  let left = rect.left;

  if (top + boxH > vpH - 8) {
    top = rect.top - boxH - 6;
  }
  if (top < 8) top = 8;
  if (top + boxH > vpH - 8) top = vpH - boxH - 8;
  if (left + boxW > vpW - 8) left = vpW - boxW - 8;
  if (left < 8) left = 8;

  box.style.visibility = '';
  box.style.left = `${left}px`;
  box.style.top = `${top}px`;
}

function p4cfMostrarAutocompletado(cell, texto) {
  const box = document.getElementById('p4cf-autocomplete');
  if (!box) return;
  const sug = p4cfSugerencias(texto);
  if (!sug.length) {
    box.hidden = true;
    return;
  }
  box.innerHTML = '';
  sug.forEach((s) => {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'autocomplete-list__item';
    item.dataset.tipo = s.tipo;
    item.dataset.programa = s.programa;
    item.dataset.presentador = s.presentador;
    item.textContent = s.label;
    item.addEventListener('click', () => p4cfSeleccionarSugerencia(cell, s.programa, s.tipo, s.presentador));
    box.appendChild(item);
  });
  p4cfPosicionarAutocompletado(cell, box);
  box.hidden = false;
}

function p4cfOcultarAutocompletado() {
  const box = document.getElementById('p4cf-autocomplete');
  if (box) box.hidden = true;
}

function p4cfSeleccionarSugerencia(cell, valor, tipo, presentador) {
  const canal = p4cfDb().channels.find((c) => c.id === p4cfActiveChannelId);
  if (p4cfEstaFijado(canal)) return;
  cell.textContent = valor;
  cell.dataset.presentador = presentador || '';
  cell.dataset.canal = p4cfActiveChannelId || '';
  p4cfGuardarCelda(cell);
  p4cfOcultarAutocompletado();
  cell.focus();
}

function p4cfNavegarAutocompletado(direccion) {
  const box = document.getElementById('p4cf-autocomplete');
  if (!box || box.hidden) return;
  const items = [...box.querySelectorAll('.autocomplete-list__item')];
  if (!items.length) return;
  let idx = items.indexOf(box.querySelector('.autocomplete-list__item.is-active'));
  if (idx === -1) {
    idx = direccion > 0 ? 0 : items.length - 1;
  } else {
    idx = (idx + direccion + items.length) % items.length;
  }
  items.forEach((it, i) => it.classList.toggle('is-active', i === idx));
  items[idx]?.focus();
}

function p4cfNormalizarTexto(texto) {
  return (texto || '').trim().toLocaleLowerCase().replace(/\s+/g, ' ');
}

function p4cfObtenerIntervaloHora(canal, intervalId, cellKey) {
  if (canal.divisionFranja === 'personalizado') {
    const intervalo = (canal.customIntervals || []).find((item) => item.id === intervalId);
    return intervalo ? { start: intervalo.start, end: intervalo.end } : null;
  }
  const intervalos = p4cfIntervalosDeCanal(canal);
  const intervalo = intervalos.find((item) => item.cellKey === cellKey);
  return intervalo ? { start: intervalo.start, end: intervalo.end } : null;
}

function p4cfVerificarChoquePresentador(db, canalActualId, presentador, diaKey, intervalId, cellKey, programaNuevo, weekKey = '1') {
  if (!presentador) return null;

  const canalActual = db.channels.find((c) => c.id === canalActualId);
  if (!canalActual) return null;

  const horaIntervalo = p4cfObtenerIntervaloHora(canalActual, intervalId, cellKey);
  if (!horaIntervalo) return null;

  const inicioNuevo = p4MinutosDesde24h(horaIntervalo.start);
  const finNuevo = p4MinutosDesde24h(horaIntervalo.end);
  if (inicioNuevo < 0 || finNuevo <= inicioNuevo) return null;

  const presentadorNormalizado = p4cfNormalizarTexto(presentador);
  const programaNuevoNormalizado = p4cfNormalizarTexto(programaNuevo);

  for (const canal of db.channels || []) {
    if (canal.id === canalActualId) continue;
    if (canal.offWeekday !== undefined) {
      const diaSemana = P4CF_DAYS.find((d) => d.key === diaKey);
      if (diaSemana && diaSemana.numero === canal.offWeekday) continue;
    }

    // Para el canal a comparar: si es mensual se usa la misma semana que se
    // está editando; si es semanal, su única semana canónica es la '1'.
    const weekKeyOtroCanal = canal.modality === 'mensual' ? weekKey : '1';
    const cells = canal.weeks?.[weekKeyOtroCanal]?.cells || {};
    const intervalosCanal = p4cfIntervalosDeCanal(canal);

    for (const intervalo of intervalosCanal) {
      const cellKeyCanal = `${diaKey}-${intervalo.cellKey}`;
      const celda = cells[cellKeyCanal];
      if (!celda || !celda.presentador) continue;

      const presentadorExistente = p4cfNormalizarTexto(celda.presentador);
      if (presentadorExistente !== presentadorNormalizado) continue;

      const inicioExistente = p4MinutosDesde24h(intervalo.start);
      const finExistente = p4MinutosDesde24h(intervalo.end);
      if (inicioExistente < 0 || finExistente <= inicioExistente) continue;

      if (inicioNuevo < finExistente && finNuevo > inicioExistente) {
        const programaExistente = celda.text || '';
        const mismoPrograma = p4cfNormalizarTexto(programaExistente) === programaNuevoNormalizado;
        return {
          canal: canal.name,
          programaExistente,
          mismoPrograma,
          horaInicio: intervalo.start,
          horaFin: intervalo.end
        };
      }
    }
  }
  return null;
}

function p4cfGuardarCelda(cell) {
  const db = p4cfDb();
  const canal = db.channels.find((c) => c.id === p4cfActiveChannelId);
  if (!canal || !cell.dataset.cellKey) return;
  const dia = P4CF_DAYS.find((item) => item.key === cell.dataset.day);
  if (!dia || dia.numero === canal.offWeekday) return;
  if (canal.divisionFranja === 'personalizado') {
    const intervalo = (canal.customIntervals || []).find((item) => item.id === cell.dataset.intervalId);
    if (!intervalo || p4cfValidarTramoPersonalizado(canal, intervalo.id, intervalo.start, intervalo.end)) return;
  }
  const weekKey = String(p4cfActiveWeek);
  if (!canal.weeks || !canal.weeks[weekKey]) {
    canal.weeks[weekKey] = { cells: {} };
  }
  const valor = cell.textContent.trim();
  const presentador = cell.dataset.presentador || '';
  
  // Validar choque de presentador en otros canales (mismo día, hora superpuesta)
  if (presentador) {
    const choque = p4cfVerificarChoquePresentador(
      db,
      p4cfActiveChannelId,
      presentador,
      cell.dataset.day,
      cell.dataset.intervalId,
      cell.dataset.cellKey,
      valor,
      weekKey
    );
    if (choque) {
      if (!choque.mismoPrograma) {
        // Bloquear: presentador en otro canal a la misma hora con programa DIFERENTE
        const mensaje = `${presentador} está dando ${choque.programaExistente || valor} en ${choque.canal} a esta misma hora: si es el mismo programa se transmitirá en los 2 canales, de lo contrario no podrás poner al presentador en este horario.`;
        document.getElementById('conflicto-message').textContent = mensaje;
        abrirModal('modal-relevo-conflicto');
        // Restaurar valor original si había uno
        const celdaOriginal = canal.weeks[weekKey]?.cells[cell.dataset.cellKey];
        if (celdaOriginal) {
          cell.textContent = celdaOriginal.text;
          cell.dataset.presentador = celdaOriginal.presentador || '';
        } else {
          cell.textContent = '';
          cell.dataset.presentador = '';
        }
        return;
      }
      // Si ES el mismo programa: permitir guardar (se transmitirá en ambos canales)
      // Continuar con el guardado normal
    }
  }
  
  // Si no hay valor, solo eliminar la celda
  if (!valor) {
    delete canal.weeks[weekKey].cells[cell.dataset.cellKey];
    p4cfSave();
    return;
  }

  // Validar si el programa/canal existe en la BD (ignorando mayúsculas/minúsculas y espacios)
  const claveValor = p3ClaveNombre(valor);
  const programaExistente = (db.programas || []).find((p) => p3ClaveNombre(p.nombre) === claveValor);

  if (programaExistente) {
    // El programa existe, guardar normalmente
    cell.dataset.saved = 'true';
    _p4cfGuardarCeldaFinal(canal, weekKey, cell, valor, presentador);
    return;
  }

  // El programa NO existe: mostrar modal de confirmación
  // Guardar valor original para restaurar si se cancela
  const valorOriginal = cell.dataset.cellKey 
    ? (canal.weeks[weekKey]?.cells[cell.dataset.cellKey]?.text || '')
    : '';
  cell.dataset.valorOriginal = valorOriginal;
  cell.dataset.saved = 'false';
  _p4cfMostrarModalProgramaInexistente(valor, cell, canal, weekKey, presentador);
}

function _p4cfGuardarCeldaFinal(canal, weekKey, cell, valor, presentador) {
  canal.weeks[weekKey].cells[cell.dataset.cellKey] = {
    text: valor,
    tipo: 'programa',
    presentador,
    canalId: p4cfActiveChannelId || ''
  };
  p4cfSave();
}

function _p4cfMostrarModalProgramaInexistente(valor, cell, canal, weekKey, presentadorActual) {
  const modal = document.getElementById('modal-programa-inexistente');
  const msg = document.getElementById('programa-inexistente-message');
  const detalle = document.getElementById('programa-inexistente-detalle');
  const presentadorWrap = document.getElementById('programa-inexistente-presentador-wrap');
  const presentadorInput = document.getElementById('programa-inexistente-presentador');
  const presentadorError = document.getElementById('programa-inexistente-presentador-error');
  const canalWrap = document.getElementById('programa-inexistente-canal-wrap');
  const canalSelect = document.getElementById('programa-inexistente-canal');
  const btnCancel = document.getElementById('btn-programa-inexistente-cancel');
  const btnAgregar = document.getElementById('btn-programa-inexistente-agregar');
  const db = p4cfDb();

  // Configurar mensaje
  if (msg) msg.textContent = 'Canal inexistente, agrégalo a la base de datos; de lo contrario no podrás ponerlo.';
  if (detalle) {
    const esCanal = (db.channels || []).some((c) => p3ClaveNombre(c.name) === p3ClaveNombre(valor));
    detalle.textContent = esCanal
      ? 'Este nombre coincide con un canal, pero no hay un programa registrado con ese nombre.'
      : '¿Deseas agregarlo ahora como nuevo programa?';
  }

  // Resetear estado
  presentadorInput.value = '';
  presentadorError.hidden = true;
  presentadorWrap.hidden = true;
  canalWrap.hidden = true;
  if (canalSelect) {
    canalSelect.innerHTML = '<option value="">Sin canal específico</option>';
    (db.channels || []).forEach((c) => {
      canalSelect.add(new Option(c.name, c.id));
    });
  }

  // Primero mostrar confirmación simple
  const mostrarPasoConfirmacion = () => {
    presentadorWrap.hidden = true;
    canalWrap.hidden = true;
    btnAgregar.textContent = 'Agregar ahora';
    btnAgregar.onclick = () => {
      // Mostrar paso para ingresar presentador
      presentadorWrap.hidden = false;
      canalWrap.hidden = false;
      btnAgregar.textContent = 'Agregar y guardar';
      btnAgregar.onclick = () => _p4cfProcesarNuevoPrograma(valor, cell, canal, weekKey, presentadorActual);
      presentadorInput.focus();
    };
  };

  const cerrarModal = () => {
    modal.close();
    btnCancel.onclick = null;
    btnAgregar.onclick = null;
    // Restaurar valor original si se cancela
    if (cell.dataset.valorOriginal !== undefined) {
      if (cell.dataset.valorOriginal) {
        cell.textContent = cell.dataset.valorOriginal;
      } else {
        cell.textContent = '';
      }
      delete cell.dataset.valorOriginal;
    }
    delete cell.dataset.saved;
    cell.focus();
  };

  btnCancel.onclick = cerrarModal;
  modal.addEventListener('close', cerrarModal, { once: true });

  modal.showModal();
  mostrarPasoConfirmacion();
}

async function _p4cfProcesarNuevoPrograma(valor, cell, canal, weekKey, presentadorActual) {
  const presentadorInput = document.getElementById('programa-inexistente-presentador');
  const presentadorError = document.getElementById('programa-inexistente-presentador-error');
  const canalSelect = document.getElementById('programa-inexistente-canal');
  const modal = document.getElementById('modal-programa-inexistente');
  const db = p4cfDb();

  const nombrePresentador = presentadorInput.value.trim();
  if (!nombrePresentador) {
    presentadorError.textContent = 'El nombre del presentador es obligatorio.';
    presentadorError.hidden = false;
    presentadorInput.focus();
    return;
  }

  // Verificar si el presentador ya existe
  let presentadorObj = (db.presentadores || []).find((p) => p3ClaveNombre(p.nombre) === p3ClaveNombre(nombrePresentador));
  let presenterId = presentadorObj?.id;

  if (!presentadorObj) {
    // Crear nuevo presentador
    presentadorObj = {
      id: `pres-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      nombre: nombrePresentador,
      programa: valor,
      programas: [valor],
      franja: '',
      franjaHorario: null,
      horarios: [],
      avatar: p3NormalizarAvatar({ ...P3_AVATAR_DEFAULT }),
      disponible: true,
      esDefecto: false
    };
    db.presentadores = db.presentadores || [];
    db.presentadores.push(presentadorObj);
    presenterId = presentadorObj.id;
  }

  // Crear nuevo programa
  p3AsegurarPrograma(db, valor, presenterId);
  if (canalSelect && canalSelect.value) {
    const prog = db.programas.find((p) => p3ClaveNombre(p.nombre) === p3ClaveNombre(valor));
    if (prog) {
      prog.channelIds = [...new Set([...(prog.channelIds || []), canalSelect.value])];
    }
  }

  // Guardar en BD y sincronizar con Firestore
  guardarDB();
  
  // Actualizar UI
  p3RenderizarPresentadores();
  p3RenderizarProgramas();
  p4cfRenderGrilla();

  // Cerrar modal y guardar celda
  modal.close();
  _p4cfGuardarCeldaFinal(canal, weekKey, cell, valor, nombrePresentador);
}

function p4cfObtenerAsignacionesPresentador(nombrePresentador, db) {
  const objetivo = (nombrePresentador || '').trim().toLocaleLowerCase();
  const asignaciones = [];
  (db.channels || []).forEach((canal) => {
    const modalidad = canal.modality || 'semanal';
    Object.entries(canal.weeks || {}).forEach(([weekKey, semana]) => {
      const cells = (semana && semana.cells) || {};
      Object.entries(cells).forEach(([cellKey, celda]) => {
        if (!celda || ((celda.presentador || '').trim().toLocaleLowerCase() !== objetivo)) return;
        const partes = cellKey.split('-');
        const diaKey = partes[0];
        let hora = partes.slice(1).join('-');
        if (partes[1] === 'custom') {
          const intervalId = partes.slice(2).join('-');
          const intervalo = (canal.customIntervals || []).find((item) => item.id === intervalId);
          hora = intervalo ? `${intervalo.start}–${intervalo.end}` : 'Tramo personalizado';
        }
        asignaciones.push({
          canal: canal.name || 'Canal',
          modalidad,
          programa: celda.text || '',
          dia: diaKey,
          hora,
          semana: weekKey
        });
      });
    });
  });
  return asignaciones;
}

function p4cfAplicarConfigGlobal() {
  const db = p4cfDb();
  const modality = document.getElementById('p4cf-modality').value;
  const offDay = Number(document.getElementById('p4cf-off-day').value);
  const weekdayStart = document.getElementById('p4cf-weekday-start').value;
  const weekdayEnd = document.getElementById('p4cf-weekday-end').value;
  const weekendStart = document.getElementById('p4cf-weekend-start').value;
  const weekendEnd = document.getElementById('p4cf-weekend-end').value;
  const weekdayStartMin = p4MinutosDesde24h(weekdayStart);
  const weekdayEndMin = p4MinutosDesde24h(weekdayEnd);
  const weekendStartMin = p4MinutosDesde24h(weekendStart);
  const weekendEndMin = p4MinutosDesde24h(weekendEnd);
  const error = document.getElementById('p4cf-config-error');
  if (error) {
    error.hidden = true;
    error.textContent = '';
  }
  if (!['semanal', 'mensual'].includes(modality)
    || !Number.isInteger(offDay) || offDay < 0 || offDay > 6
    || !['hora', 'media-hora', 'cuarto-hora', 'personalizado'].includes(document.getElementById('p4cf-division').value)
    || weekdayStartMin < 0 || weekdayEndMin <= weekdayStartMin
    || weekendStartMin < 0 || weekendEndMin <= weekendStartMin) {
    if (error) {
      error.textContent = 'Selecciona una modalidad, una división, un día válido y rangos con fin posterior al inicio para entre semana y fin de semana.';
      error.hidden = false;
    }
    return;
  }
  const divisionFranja = document.getElementById('p4cf-division').value;

  // BLOQUEAR SI EL CANAL SELECCIONADO YA TIENE FRANJA FIJADA
  const canalActivo = p4cfActiveChannelId
    ? (db.channels || []).find((c) => c.id === p4cfActiveChannelId)
    : null;
  if (canalActivo && p4cfEstaFijado(canalActivo)) {
    if (error) {
      error.textContent = `El canal "${canalActivo.name}" ya cuenta con una franja horaria fijada. No se aplicó Nueva configuración.`;
      error.hidden = false;
    }
    return;
  }

  db.configFranjaInicial = {
    completada: true,
    modality,
    offWeekday: offDay,
    weekdayStart,
    weekdayEnd,
    weekendStart,
    weekendEnd,
    divisionFranja
  };
  // NO MODIFICAR CANALES YA CREADOS (SOLO PLANTILLA PARA NUEVOS)
  p4cfSave();
  p4cfSincronizarBotonConfigInicial();
  p4cfQuitarResaltadoConfigPendiente();
  cerrarModal('p4cf-config-dialog');
  p4cfRenderCanalesList();
  const box = document.getElementById('p4cf-feedback');
  const msg = document.getElementById('p4cf-feedback-message');
  if (box) {
    box.hidden = false;
    if (msg) msg.textContent = 'Nueva configuración guardada. Se aplicará a los canales nuevos; los ya creados no se modifican.';
    setTimeout(() => { box.hidden = true; }, 3000);
  }
}

// Fijar horario semanal
function p4cfEstaFijado(canal) {
  return Boolean(canal && canal.fijadoSemanal === true);
}

function p4cfFijarHorarioSemanal() {
  const db = p4cfDb();
  const canal = db.channels.find((c) => c.id === p4cfActiveChannelId);
  if (!canal) return;
  abrirConfirmacionGenerica('¿Estás seguro de que quieres dejar el horario semanal fijo? La parrilla dejará de ser editable de forma persistente.', (confirmado) => {
    if (!confirmado) return;
    canal.fijadoSemanal = true;
    p4cfSave();
    p4cfSincronizarControlesFijado(canal);
    p4cfRenderGrilla();
  });
}

function p4cfSincronizarControlesFijado(canal) {
  const btn = document.getElementById('p4cf-btn-fijar-horario');
  const btnGenerar = document.getElementById('p4cf-btn-generar-aleatorio');
  const sello = document.getElementById('p4cf-sello-horario-fijo');
  const tabla = document.querySelector('.franja-table');
  const locked = p4cfEstaFijado(canal);
  if (btn) btn.hidden = locked;
  if (btnGenerar) btnGenerar.hidden = locked;
  if (sello) sello.hidden = !locked;
  if (tabla) tabla.classList.toggle('is-locked', locked);
}

// MODO DE CONFIGURACION (POR DEFECTO / NUEVA)
function p4cfMarcarModoConfig(modo) {
  const defBtn = document.getElementById('p4cf-btn-default');
  const nueBtn = document.getElementById('p4cf-open-config');
  defBtn?.classList.toggle('is-active', modo === 'default');
  nueBtn?.classList.toggle('is-active', modo === 'nueva');
}

function p4cfAplicarConfigPorDefecto() {
  const db = p4cfDb();
  db.configFranjaInicial = {
    modality: 'semanal',
    offWeekday: 0,
    weekdayStart: '07:00',
    weekdayEnd: '17:00',
    weekendStart: '07:00',
    weekendEnd: '12:00',
    divisionFranja: 'hora'
  };
  p4cfSave();
  p4cfMarcarModoConfig('default');
  const box = document.getElementById('p4cf-feedback');
  const msg = document.getElementById('p4cf-feedback-message');
  if (box) {
    box.hidden = false;
    if (msg) msg.textContent = 'Configuración por defecto seleccionada: L-V 07:00-17:00 y Sábado 07:00-12:00 para canales nuevos.';
    setTimeout(() => { box.hidden = true; }, 3000);
  }
}

function p4cfAbrirConfigInicial() {
  p4cfMarcarModoConfig('nueva');

  // AVISO: LOS CANALES YA CREADOS NO SE MODIFICAN
  if ((p4cfDb().channels || []).length > 0) {
    const box = document.getElementById('p4cf-feedback');
    const msg = document.getElementById('p4cf-feedback-message');
    if (box) {
      box.hidden = false;
      if (msg) msg.textContent = 'Los canales ya creados no se modifican; Nueva configuración se aplica solo a canales nuevos.';
      setTimeout(() => { box.hidden = true; }, 3500);
    }
  }

  // BLOQUEAR SI EL CANAL SELECCIONADO YA TIENE FRANJA FIJADA
  const canalActivo = p4cfActiveChannelId
    ? p4cfDb().channels.find((c) => c.id === p4cfActiveChannelId)
    : null;
  if (canalActivo && p4cfEstaFijado(canalActivo)) {
    const box = document.getElementById('p4cf-feedback');
    const msg = document.getElementById('p4cf-feedback-message');
    if (box) {
      box.hidden = false;
      if (msg) msg.textContent = `El canal "${canalActivo.name}" ya cuenta con una franja horaria fijada.`;
      setTimeout(() => { box.hidden = true; }, 3000);
    }
    return;
  }

  const config = p4cfConfigDefaults();
  document.getElementById('p4cf-modality').value = config.modality;
  document.getElementById('p4cf-off-day').value = String(config.offWeekday);
  document.getElementById('p4cf-weekday-start').value = config.weekdayStart;
  document.getElementById('p4cf-weekday-end').value = config.weekdayEnd;
  document.getElementById('p4cf-weekend-start').value = config.weekendStart;
  document.getElementById('p4cf-weekend-end').value = config.weekendEnd;
  document.getElementById('p4cf-division').value = config.divisionFranja;
  const error = document.getElementById('p4cf-config-error');
  if (error) {
    error.hidden = true;
    error.textContent = '';
  }
  p4cfQuitarResaltadoConfigPendiente();
  abrirModal('p4cf-config-dialog');
}

function p4cfInicializarEventos() {
  const grid = document.getElementById('p4cf-canales-grid');
  const back = document.getElementById('p4cf-back-canales');
  const weekSelector = document.getElementById('p4cf-week-selector');
  const gridBody = document.getElementById('p4cf-grid-body');
  const apply = document.getElementById('p4cf-apply-config');
   const cancelCanal = document.getElementById('btn-cancel-canal');
   const formCanal = document.getElementById('form-add-canal');
   const autocomplete = document.getElementById('p4cf-autocomplete');
   const addCustomInterval = document.getElementById('p4cf-add-custom-interval');

   grid?.addEventListener('click', (e) => {
     const addButton = e.target.closest('#btn-add-canal');
     if (addButton) {
       formCanal.hidden = false;
       addButton.setAttribute('aria-expanded', 'true');
       document.getElementById('canal-nombre')?.focus();
       return;
     }
     const btn = e.target.closest('[data-action]');
     if (!btn) return;
    const card = btn.closest('.channel-card');
    if (!card) return;
    const id = card.dataset.channelId;
    if (btn.dataset.action === 'open-channel') {
      p4cfAbrirCanal(id);
    }
    if (btn.dataset.action === 'delete-channel') {
      const nombre = card.querySelector('.channel-card__name')?.textContent || 'el canal';
      abrirConfirmacionGenerica(`¿Eliminar el canal "${nombre}"?`, (confirmado) => {
        if (confirmado) {
          p4cfEliminarCanal(id);
        }
      });
    }
  });

  back?.addEventListener('click', p4cfVolverCanales);
  addCustomInterval?.addEventListener('click', p4cfAgregarTramoPersonalizado);

  gridBody?.addEventListener('click', (e) => {
    const removeButton = e.target.closest('[data-action="remove-custom-interval"]');
    if (removeButton) p4cfEliminarTramoPersonalizado(removeButton.dataset.intervalId);
  });

  document.getElementById('p4cf-btn-fijar-horario')?.addEventListener('click', p4cfFijarHorarioSemanal);

  weekSelector?.addEventListener('click', (e) => {
    const btn = e.target.closest('.week-selector__btn');
    if (!btn) return;
    p4cfActiveWeek = Number(btn.dataset.week);
    weekSelector.querySelectorAll('.week-selector__btn').forEach((b) => {
      b.classList.toggle('is-active', b === btn);
    });
    p4cfRenderGrilla();
  });

  gridBody?.addEventListener('input', (e) => {
    const canal = p4cfDb().channels.find((c) => c.id === p4cfActiveChannelId);
    if (p4cfEstaFijado(canal)) return;
    const cell = e.target.closest('td[contenteditable]');
    if (!cell) return;
    p4cfMostrarAutocompletado(cell, cell.textContent);
  });

  gridBody?.addEventListener('keydown', (e) => {
    const canal = p4cfDb().channels.find((c) => c.id === p4cfActiveChannelId);
    if (p4cfEstaFijado(canal)) return;
    const cell = e.target.closest('td[contenteditable]');
    if (!cell) return;
    if (e.key === 'Escape') {
      p4cfOcultarAutocompletado();
      cell.blur();
      return;
    }
    const box = document.getElementById('p4cf-autocomplete');
    if (box && !box.hidden && (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'Enter')) {
      e.preventDefault();
      if (e.key === 'Enter') {
        const activo = box.querySelector('.autocomplete-list__item.is-active');
        if (activo) {
          p4cfSeleccionarSugerencia(cell, activo.dataset.programa, activo.dataset.tipo, activo.dataset.presentador);
        }
      } else {
        p4cfNavegarAutocompletado(e.key === 'ArrowDown' ? 1 : -1);
      }
    }
  });

  gridBody?.addEventListener('blur', (e) => {
    const canal = p4cfDb().channels.find((c) => c.id === p4cfActiveChannelId);
    if (p4cfEstaFijado(canal)) return;
    const cell = e.target.closest('td[contenteditable]');
    if (!cell) return;
    p4cfOcultarAutocompletado();
    p4cfGuardarCelda(cell);
  }, true);

  autocomplete?.addEventListener('mousedown', (e) => {
    e.preventDefault();
  });

  document.getElementById('p4cf-open-config')?.addEventListener('click', p4cfAbrirConfigInicial);
  document.getElementById('p4cf-btn-default')?.addEventListener('click', p4cfAplicarConfigPorDefecto);
  p4cfMarcarModoConfig('default');
  document.getElementById('p4cf-close-config')?.addEventListener('click', () => cerrarModal('p4cf-config-dialog'));
  document.getElementById('p4cf-config-dialog')?.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) cerrarModal('p4cf-config-dialog');
  });
  apply?.addEventListener('click', p4cfAplicarConfigGlobal);

  cancelCanal?.addEventListener('click', () => {
    formCanal.reset();
    formCanal.hidden = true;
    document.getElementById('btn-add-canal')?.setAttribute('aria-expanded', 'false');
  });

  formCanal?.addEventListener('submit', (e) => {
    e.preventDefault();
    const name = document.getElementById('canal-nombre')?.value.trim() || '';
    const desc = document.getElementById('canal-frecuencia')?.value.trim() || '';
    const canal = p4cfCrearCanal(name, desc);
    if (!canal) {
      const err = document.getElementById('canal-nombre-error');
      if (err) { err.textContent = 'Ya existe un canal con ese nombre.'; err.hidden = false; }
      return;
    }
    document.getElementById('canal-nombre-error')?.classList.remove('is-invalid');
    document.getElementById('canal-nombre-error')?.setAttribute('hidden', '');
    formCanal.reset();
    formCanal.hidden = true;
    p4SincronizarSelectoresFranja();
    p2SincronizarCatalogos();
    p4cfRenderCanalesList();
  });
}

document.addEventListener('DOMContentLoaded', () => {
  p4cfInicializarCanales();
  p4cfSincronizarBotonConfigInicial();
  p4cfAplicarResaltadoConfigPendiente();
  p4cfInicializarEventos();
  if (appState.nav.seccion === 'seccion-canales') {
    p4cfRenderCanalesList();
  }
  p4ActualizarMonitores();
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    if (appState?.tour?.activo) terminarTour();
    const tourMenu = document.getElementById('tour-menu');
    const helpBtn = document.getElementById('btn-tour-help');
    const deepSubmenu = document.getElementById('tour-menu-deep');
    if (tourMenu && !tourMenu.hidden) {
      tourMenu.hidden = true;
      helpBtn?.setAttribute('aria-expanded', 'false');
      if (deepSubmenu) deepSubmenu.hidden = true;
    }
  }
});


const PASOS_INICIO = [
  { section: 'seccion-inicio', selector: '#seccion-inicio', titulo: 'Inicio', texto: 'Esta es nuestra página principal.' },
  { section: 'seccion-inicio', selector: '#home-live-monitor', titulo: 'Transmisión en vivo', texto: 'Acá podrás ver si Onda Viva está transmitiendo.' }
];

const PASOS_RECORRIDO = [
  { section: 'seccion-inicio', selector: '#seccion-inicio', titulo: 'Inicio', texto: 'Esta es nuestra página principal.' },
  { section: 'seccion-relevos', selector: '#seccion-relevos', titulo: 'Reemplazos', texto: 'Gestiona los reemplazos de programación de la emisora.' },
  { section: 'seccion-presentadores', selector: '#seccion-presentadores', titulo: 'Presentadores y Programas', texto: 'Administra presentadores y programa sus emisiones.' },
  { section: 'seccion-canales', selector: '#seccion-canales', titulo: 'Canales', texto: 'Crea y configura los canales de Onda Viva.' },
  { section: 'seccion-estadisticas', selector: '#seccion-estadisticas', titulo: 'Estadísticas', texto: 'Consulta reportes de reemplazos y equidad.' }
];

let PASOS_ACTUALES = PASOS_RECORRIDO;


// RECORRIDO GUIADO (15 PASOS)
const RECORRIDO_SUPERFICIAL = [
  { titulo: 'Qué es esta página', texto: 'Esta es la Bitácora de Relevos: sirve para ver y organizar quién reemplaza a quién en la emisora.' },
  { selector: '#navbar-menu', titulo: 'Tres botones principales', texto: 'Arriba tienes tres botones: Reemplazos, Locutores y Programas, y Canales y Horarios.' },
  { selector: '#btn-more-options', titulo: 'Más opciones', texto: 'Dentro de Más opciones están las secciones secundarias y herramientas adicionales.' },
  { section: 'seccion-relevos', selector: '#seccion-relevos', titulo: 'Pantalla de Reemplazos', texto: 'Aquí revisas los reemplazos y coberturas de la pantalla principal.' },
  { section: 'seccion-relevos', selector: '#btn-toggle-relevo-form', titulo: 'Cargar un reemplazo', texto: 'Con el botón Nuevo reemplazo puedes anotar un reemplazo nuevo paso a paso.' },
  { section: 'seccion-relevos', selector: '#seccion-relevos', titulo: 'Avisos y mensajes', texto: 'Cuando guardas algo, aparecen avisos o errores en pantalla que te dicen qué pasó.' },
  { section: 'seccion-presentadores', selector: '#seccion-presentadores', titulo: 'Locutores y Programas', texto: 'En Locutores y Programas consultas quién está a cargo de cada espacio y agregas o revisas un locutor y su programa.' },
  { section: 'seccion-presentadores', selector: '#btn-toggle-avatar-editor', avatar: true, titulo: 'Avatar del presentador', texto: 'Con Personalizar avatar puedes cambiar el personaje o avatar de un locutor. Es opcional y solo visual, no complica el trabajo diario.' },
  { section: 'seccion-canales', selector: '#seccion-canales', titulo: 'Canales y Horarios', texto: 'En Canales y Horarios ves los canales y sus horarios de transmisión.' },
  { section: 'seccion-canales', selector: '#p4cf-btn-default', titulo: 'Configuración por defecto', texto: 'Configuración por defecto trae el horario laboral base; Nueva configuración te deja definir otro.' },
  { section: 'seccion-canales', selector: '#p4cf-canales-grid', titulo: 'Crear un canal', texto: 'Al crear un canal, su configuración queda fija después de crearlo.' },
  { section: 'seccion-estadisticas', selector: '#seccion-estadisticas', titulo: 'Estadísticas', texto: 'Abre Estadísticas desde Más opciones para revisar los resúmenes y métricas de cobertura y reemplazos.' },
  { section: 'seccion-administracion', selector: '#seccion-administracion', titulo: 'Datos y respaldos', texto: 'Entra a Respaldo y datos desde Más opciones para guardar, exportar, recuperar o importar tu información sin miedo.' },
  { selector: '#btn-tour-help', titulo: 'Volver a abrir la guía', texto: 'Cierra o vuelve a abrir este recorrido con el botón ? cuando necesites refrescar los pasos.' }
];
const RECORRIDO_PROFUNDO = {};

let tourFormPresentadorAbierto = false;

function iniciarTour() {
  appState.tour = { activo: true, paso: 0, modo: 'superficial', seccionProfunda: null };
  const tooltip = document.getElementById('tour-tooltip');
  const highlight = document.getElementById('tour-highlight');
  if (tooltip) tooltip.hidden = false;
  if (highlight) highlight.style.display = '';
  pintarPasoTour();
}

function terminarTour() {
  if (appState.tour) appState.tour.activo = false;
  if (tourFormPresentadorAbierto) {
    try { p3CerrarModalPresentador(); } catch (e) {}
    tourFormPresentadorAbierto = false;
  }
  const tooltip = document.getElementById('tour-tooltip');
  const highlight = document.getElementById('tour-highlight');
  if (tooltip) tooltip.hidden = true;
  if (highlight) highlight.style.display = 'none';
}

function inicializarTourAyuda() {
  document.getElementById('btn-tour-help')?.addEventListener('click', (e) => {
    e.preventDefault();
    e.stopPropagation();
    iniciarTour();
  });
  document.getElementById('btn-tour-prev')?.addEventListener('click', () => {
    if (!appState.tour || appState.tour.paso <= 0) return;
    appState.tour.paso -= 1;
    pintarPasoTour();
  });
  document.getElementById('btn-tour-next')?.addEventListener('click', () => {
    if (!appState.tour) return;
    appState.tour.paso += 1;
    pintarPasoTour();
  });
  document.getElementById('btn-tour-finish')?.addEventListener('click', terminarTour);
  document.getElementById('btn-tour-close')?.addEventListener('click', terminarTour);
}

document.addEventListener('DOMContentLoaded', inicializarTourAyuda);

function mostrarModalBloqueoConfig() {
  const overlay = document.createElement('div');
  overlay.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.55);z-index:9999;display:flex;align-items:center;justify-content:center;';
  const box = document.createElement('div');
  box.style.cssText = 'background:#fff;border-radius:12px;padding:24px;max-width:360px;text-align:center;box-shadow:0 12px 32px rgba(0,0,0,.3);';
  const msg = document.createElement('p');
  msg.textContent = 'No puedes crear canales sin la configuración inicial.';
  msg.style.cssText = 'margin:0 0 16px;font-weight:700;';
  const btn = document.createElement('button');
  btn.textContent = 'Entendido';
  btn.style.cssText = 'padding:8px 16px;border:none;border-radius:8px;background:#e91e63;color:#fff;cursor:pointer;';
  
  const configBtn = document.getElementById('p4cf-open-config');
  const highlightBtn = () => {
    if (configBtn) {
      configBtn.classList.add('btn--config-highlight');
    }
  };
  const removeHighlight = () => {
    if (configBtn) {
      configBtn.classList.remove('btn--config-highlight');
    }
  };
  
  const close = () => {
    removeHighlight();
    overlay.remove();
    document.removeEventListener('keydown', esc);
  };
  const esc = (e) => { if (e.key === 'Escape') close(); };
  
  btn.addEventListener('click', close);
  overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
  document.addEventListener('keydown', esc);
  
  box.appendChild(msg);
  box.appendChild(btn);
  overlay.appendChild(box);
  document.body.appendChild(overlay);
  
  highlightBtn();
  
  if (configBtn) {
    configBtn.scrollIntoView({ behavior: 'smooth', block: 'center' });
  }
  
  btn.focus();
}

function p4cfAplicarResaltadoConfigPendiente() {
  const configBtn = document.getElementById('p4cf-open-config');
  if (configBtn && !p4cfDb()?.configFranjaInicial) {
    configBtn.classList.add('btn--config-highlight');
  }
}

function p4cfQuitarResaltadoConfigPendiente() {
  const configBtn = document.getElementById('p4cf-open-config');
  if (configBtn) {
    configBtn.classList.remove('btn--config-highlight');
  }
}


// ADMINISTRACIÓN DE DATOS Y PAPELERA
const PAPELERA_KEY = 'ondaVivaPapelera';
const PAPELERA_MENSAJE = 'Se moverá a Eliminados. ¿Seguro que deseas hacerlo?';
let admConfirmCallback = null;

function admLeerPapelera() {
  try {
    const raw = localStorage.getItem(PAPELERA_KEY);
    const arr = raw ? JSON.parse(raw) : [];
    return Array.isArray(arr) ? arr : [];
  } catch (err) {
    return [];
  }
}

function admGuardarPapelera(items) {
  localStorage.setItem(PAPELERA_KEY, JSON.stringify(items));
}

function admUsuarioActivo() {
  return 'Usuario';
}

function admFechaHoy() {
  const d = new Date();
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

function admHoraActual() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}



// CREACIÓN DE ÍTEMS DE PAPELERA
function admCrearItem(tipo, titulo, detalle, datosOriginales) {
  return {
    id: `${Date.now()}-${Math.floor(Math.random() * 100000)}`,
    tipo,
    titulo,
    detalle,
    datosOriginales: JSON.parse(JSON.stringify(datosOriginales)),
    borradoPor: admUsuarioActivo(),
    fechaBorrado: admFechaHoy(),
    horaBorrado: admHoraActual()
  };
}

function admAgregarItem(item) {
  const items = admLeerPapelera();
  items.unshift(item);
  admGuardarPapelera(items);
}



// CONFIRMACIÓN FLOTANTE
function admAbrirConfirmacion(callback) {
  admConfirmCallback = callback;
  const msg = document.getElementById('papelera-confirm-message');
  if (msg) msg.textContent = PAPELERA_MENSAJE;
  const btn = document.getElementById('btn-papelera-confirm');
  if (btn) btn.textContent = 'Sí, mover a Eliminados';
  const title = document.getElementById('papelera-confirm-title');
  if (title) title.textContent = 'Confirmar eliminación';
  abrirModal('modal-papelera-confirm');
}

function admCerrarConfirmacion() {
  admConfirmCallback = null;
  cerrarModal('modal-papelera-confirm');
}



// BORRADO SELECTIVO Y TOTAL
function admEliminarTodo() {
  const db = appState.db;
  const datos = {
    anios: db.anios,
    channels: db.channels,
    programas: db.programas,
    presentadores: db.presentadores,
    relevos: db.relevos,
    notasEspeciales: db.notasEspeciales,
    configFranjaInicial: db.configFranjaInicial || null
  };
  const item = admCrearItem('todo', 'Eliminación total', 'Se eliminaron todos los datos operativos de la bitácora.', datos);
  db.anios = [];
  db.channels = [];
  db.programas = [];
  db.presentadores = [];
  db.relevos = [];
  db.notasEspeciales = [];
  db.historialPresentadoresBorrado = true;
  delete db.configFranjaInicial;
  guardarDB();
  admAgregarItem(item);
  admRefrescarTodo();
}

function admEliminarAnio(anio) {
  const db = appState.db;
  const relevosAnio = (db.relevos || []).filter((r) => r.fecha.startsWith(`${anio}-`));
  const datos = { anio, relevos: relevosAnio };
  const item = admCrearItem('anio', `Almacenamiento año ${anio}`, `Se eliminaron ${relevosAnio.length} reemplazo(s) del año ${anio}.`, datos);
  db.anios = (db.anios || []).filter((y) => y !== anio);
  db.relevos = (db.relevos || []).filter((r) => !r.fecha.startsWith(`${anio}-`));
  if (db.anios.length === 0) db.anios = [];
  guardarDB();
  admAgregarItem(item);
  admRefrescarTodo();
}

function admEliminarPresentadores(ids = null) {
  const db = appState.db;
  const seleccion = Array.isArray(ids) && ids.length > 0
    ? (db.presentadores || []).filter((p) => ids.includes(p.id))
    : (db.presentadores || []);
  if (seleccion.length === 0) return;
  const datos = { presentadores: seleccion, programas: db.programas, channels: db.channels };
  const item = admCrearItem('presentadores', 'Presentadores', `Se eliminaron ${seleccion.length} presentador(es): ${seleccion.map((p) => p.nombre).join(', ')}.`, datos);
  const idsSet = new Set(seleccion.map((p) => p.id));
  const nombresSet = new Set(seleccion.map((p) => (p.nombre || '').trim().toLocaleLowerCase()));
  db.presentadores = (db.presentadores || []).filter((p) => !idsSet.has(p.id));
  (db.programas || []).forEach((p) => { p.presenterIds = (p.presenterIds || []).filter((id) => !idsSet.has(id)); });
  (db.channels || []).forEach((canal) => {
    Object.values(canal.months || {}).forEach((mensual) => {
      mensual.blocks = (mensual.blocks || []).filter((b) => !idsSet.has(b.presenterId) && !nombresSet.has((b.presenter || '').trim().toLocaleLowerCase()));
    });
  });
  if (db.presentadores.length === 0) db.historialPresentadoresBorrado = true;
  guardarDB();
  admAgregarItem(item);
  admRefrescarTodo();
}

function admEliminarFranja(canalId = null) {
  const db = appState.db;
  const canales = canalId
    ? (db.channels || []).filter((c) => c.id === canalId)
    : (db.channels || []);
  if (canales.length === 0) return;
  const datos = { channels: JSON.parse(JSON.stringify(canales)) };
  const item = admCrearItem('franja_horaria', 'Horario de transmisión', canalId ? `Se eliminó el horario de transmisión del canal ${canales[0].name}.` : 'Se eliminaron las asignaciones y grillas de horario de transmisión de los canales.', datos);
  canales.forEach((canal) => {
    canal.months = {};
    canal.weeks = { '1': { cells: {} } };
    canal.customIntervals = [];
    canal.fijadoSemanal = false;
  });
  if (!canalId) (db.presentadores || []).forEach((p) => { p.scheduleRefs = []; });
  guardarDB();
  admAgregarItem(item);
  admRefrescarTodo();
}

function admEliminarProgramas(ids) {
  const db = appState.db;
  const seleccion = (db.programas || []).filter((p) => ids.includes(p.id));
  if (seleccion.length === 0) return;
  const datos = { programas: seleccion, presentadores: db.presentadores, channels: db.channels };
  const item = admCrearItem('programas', 'Programas', `Se eliminaron ${seleccion.length} programa(s): ${seleccion.map((p) => p.nombre).join(', ')}.`, datos);
  const idsSet = new Set(seleccion.map((p) => p.id));
  const nombresSet = new Set(seleccion.map((p) => (p.nombre || '').trim().toLocaleLowerCase()));
  db.programas = (db.programas || []).filter((p) => !idsSet.has(p.id));
  (db.presentadores || []).forEach((presentador) => {
    presentador.programas = (presentador.programas || []).filter((n) => !nombresSet.has((n || '').trim().toLocaleLowerCase()));
    presentador.programa = presentador.programas.join(', ');
  });
  (db.channels || []).forEach((canal) => {
    Object.values(canal.months || {}).forEach((mensual) => {
      mensual.blocks = (mensual.blocks || []).filter((b) => !nombresSet.has((b.program || '').trim().toLocaleLowerCase()));
    });
  });
  guardarDB();
  admAgregarItem(item);
  admRefrescarTodo();
}

function admEliminarConfig() {
  const db = appState.db;
  const datos = { configFranjaInicial: db.configFranjaInicial || null };
  const item = admCrearItem('configuracion_inicial', 'Configuración inicial de horario de transmisión', 'Se eliminó la configuración inicial del horario de transmisión.', datos);
  delete db.configFranjaInicial;
  guardarDB();
  admAgregarItem(item);
  admRefrescarTodo();
}

function admConfirmarBorrarRelevo(rel) {
  admAbrirConfirmacion(() => {
    const db = appState.db;
    const item = admCrearItem('relevo', `Reemplazo del ${rel.fecha}`, `Reemplazo de ${rel.programa} (${rel.horaInicio}-${rel.horaFin}) el ${rel.fecha}.`, rel);
    db.relevos = (db.relevos || []).filter((r) => r.id !== rel.id);
    guardarDB();
    admAgregarItem(item);
    admRefrescarTodo();
  });
}

function admConfirmarBorrarAnio(anio) {
  admAbrirConfirmacion(() => admEliminarAnio(anio));
}



// RENDER DE PAPELERA Y BÚSQUEDA
function admNormalizar(texto) {
  return (texto || '').toString().toLocaleLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function admItemContiene(item, termino) {
  const t = admNormalizar(termino);
  if (!t) return true;
  const campos = [item.titulo, item.tipo, item.detalle, item.borradoPor, item.fechaBorrado, item.horaBorrado];
  if (campos.some((c) => admNormalizar(c).includes(t))) return true;
  return admNormalizar(JSON.stringify(item.datosOriginales || {})).includes(t);
}

function admCrearTarjetaPapelera(item) {
  const card = document.createElement('article');
  card.className = 'papelera-card';
  card.dataset.itemId = item.id;

  const titulo = document.createElement('h4');
  titulo.className = 'papelera-card__titulo';
  titulo.textContent = item.titulo;

  const tipo = document.createElement('span');
  tipo.className = 'badge';
  tipo.textContent = item.tipo;

  const detalle = document.createElement('p');
  detalle.className = 'papelera-card__detalle';
  detalle.textContent = item.detalle;

  const meta = document.createElement('p');
  meta.className = 'papelera-card__meta';
  meta.textContent = `Borrado por: ${item.borradoPor} el día ${item.fechaBorrado} a la hora ${item.horaBorrado}`;

  const acciones = document.createElement('div');
  acciones.className = 'papelera-card__acciones';
  const btnRestaurar = document.createElement('button');
  btnRestaurar.type = 'button';
  btnRestaurar.className = 'btn btn--secondary btn--sm';
  btnRestaurar.textContent = 'Restaurar';
  btnRestaurar.addEventListener('click', () => admRestaurarItem(item.id));
  acciones.appendChild(btnRestaurar);

  card.append(titulo, tipo, detalle, meta, acciones);
  return card;
}

function admRenderizarPapelera() {
  const cont = document.getElementById('papelera-lista');
  if (!cont) return;
  const termino = document.getElementById('papelera-buscar')?.value || '';
  const items = admLeerPapelera().filter((it) => admItemContiene(it, termino));
  cont.replaceChildren();
  if (items.length === 0) {
    const vacio = document.createElement('p');
    vacio.className = 'empty-state';
    vacio.textContent = termino ? 'No hay elementos que coincidan con la búsqueda.' : 'Eliminados está vacío.';
    cont.appendChild(vacio);
    return;
  }
  items.forEach((item) => cont.appendChild(admCrearTarjetaPapelera(item)));
}

function admRenderizarDetalleBorrado() {
  const cont = document.getElementById('admin-borrado-detalle');
  if (!cont) return;
  const tipo = document.getElementById('admin-tipo-borrado')?.value || 'anio';
  const db = appState.db;
  cont.replaceChildren();

  if (tipo === 'anio') {
    const sel = document.createElement('select');
    sel.id = 'admin-anio-select';
    sel.className = 'form-control';
    const anios = ordenarAniosAsc(db.anios || []);
    if (anios.length === 0) sel.add(new Option('Sin años registrados', ''));
    anios.forEach((anio) => {
      const count = (db.relevos || []).filter((r) => r.fecha.startsWith(`${anio}-`)).length;
      sel.add(new Option(`${anio} (${count} reemplazo${count === 1 ? '' : 's'})`, String(anio)));
    });
    cont.appendChild(sel);
  } else if (tipo === 'presentadores' || tipo === 'programas') {
    const esPresentador = tipo === 'presentadores';
    const lista = esPresentador ? (db.presentadores || []) : (db.programas || []);
    const sel = document.createElement('select');
    sel.id = esPresentador ? 'admin-presentadores-select' : 'admin-programas-select';
    sel.className = 'form-control';
    sel.multiple = true;
    sel.size = Math.min(6, Math.max(2, lista.length));
    if (lista.length === 0) sel.add(new Option(esPresentador ? 'Sin presentadores' : 'Sin programas', ''));
    lista.forEach((item) => sel.add(new Option(item.nombre, item.id)));
    cont.appendChild(sel);
    const help = document.createElement('p');
    help.className = 'form-help';
    help.textContent = 'Usa Ctrl/Cmd o Shift para seleccionar varios.';
    cont.appendChild(help);
  } else if (tipo === 'franja') {
    const sel = document.createElement('select');
    sel.id = 'admin-franja-canal-select';
    sel.className = 'form-control';
    sel.add(new Option('Todo el horario de transmisión', 'all'));
    (db.channels || []).forEach((c) => sel.add(new Option(c.name, c.id)));
    cont.appendChild(sel);
    const help = document.createElement('p');
    help.className = 'form-help';
    help.textContent = 'Elige un canal para borrar solo su horario, o "Todos" para todos.';
    cont.appendChild(help);
  } else {
    const help = document.createElement('p');
    help.className = 'form-help';
    help.textContent = 'Se eliminará la configuración inicial y se reactivará el bloqueo de canales.';
    cont.appendChild(help);
  }
}

function admBorrarSeleccion() {
  const tipo = document.getElementById('admin-tipo-borrado')?.value || 'anio';
  if (tipo === 'anio') {
    const anio = Number(document.getElementById('admin-anio-select')?.value);
    if (!Number.isInteger(anio) || anio <= 0) return;
    admAbrirConfirmacion(() => admEliminarAnio(anio));
  } else if (tipo === 'presentadores') {
    const ids = [...(document.getElementById('admin-presentadores-select')?.selectedOptions || [])].map((o) => o.value).filter(Boolean);
    if (ids.length === 0) return;
    admAbrirConfirmacion(() => admEliminarPresentadores(ids));
  } else if (tipo === 'programas') {
    const ids = [...(document.getElementById('admin-programas-select')?.selectedOptions || [])].map((o) => o.value).filter(Boolean);
    if (ids.length === 0) return;
    admAbrirConfirmacion(() => admEliminarProgramas(ids));
  } else if (tipo === 'franja') {
    const canalId = document.getElementById('admin-franja-canal-select')?.value || '';
    if (!canalId) return;
    admAbrirConfirmacion(() => admEliminarFranja(canalId === 'all' ? null : canalId));
  } else if (tipo === 'config') {
    admAbrirConfirmacion(() => admEliminarConfig());
  }
}



// RESTAURACIÓN Y VACIADO
function admFusionarPorId(destino, origen) {
  const ids = new Set(destino.map((x) => x.id));
  (origen || []).forEach((x) => {
    if (!ids.has(x.id)) {
      destino.push(x);
      ids.add(x.id);
    }
  });
}

function admRestaurarItem(id) {
  const items = admLeerPapelera();
  const item = items.find((it) => it.id === id);
  if (!item) return;
  const db = appState.db;
  const d = item.datosOriginales || {};

  if (item.tipo === 'relevo') {
    if (d.id && !db.relevos.some((r) => r.id === d.id)) db.relevos.push(d);
  } else if (item.tipo === 'canal') {
    if (d.id && !(db.channels || []).some((c) => c.id === d.id)) {
      db.channels = Array.isArray(db.channels) ? db.channels : [];
      db.channels.push(d);
    }
  } else if (item.tipo === 'anio') {
    if (d.anio && !db.anios.includes(d.anio)) db.anios = ordenarAniosAsc([...db.anios, d.anio]);
    admFusionarPorId(db.relevos, d.relevos);
  } else if (item.tipo === 'presentadores') {
    admFusionarPorId(db.presentadores, d.presentadores);
    (d.programas || []).forEach((p) => {
      const actual = (db.programas || []).find((x) => x.id === p.id);
      if (actual) actual.presenterIds = [...new Set([...(actual.presenterIds || []), ...(p.presenterIds || [])])];
    });
    (d.channels || []).forEach((c) => {
      const actual = (db.channels || []).find((x) => x.id === c.id);
      if (actual) {
        actual.months = c.months || actual.months;
        actual.weeks = c.weeks || actual.weeks;
      }
    });
    db.historialPresentadoresBorrado = (db.presentadores || []).length === 0;
  } else if (item.tipo === 'programas') {
    admFusionarPorId(db.programas, d.programas);
    (d.presentadores || []).forEach((p) => {
      const actual = (db.presentadores || []).find((x) => x.id === p.id);
      if (actual) {
        actual.programas = [...new Set([...(actual.programas || []), ...(p.programas || [])])];
        actual.programa = actual.programas.join(', ');
      }
    });
    (d.channels || []).forEach((c) => {
      const actual = (db.channels || []).find((x) => x.id === c.id);
      if (actual) {
        actual.months = c.months || actual.months;
        actual.weeks = c.weeks || actual.weeks;
      }
    });
  } else if (item.tipo === 'franja_horaria') {
    (d.channels || []).forEach((c) => {
      const actual = (db.channels || []).find((x) => x.id === c.id);
      if (actual) {
        actual.months = c.months || {};
        actual.weeks = c.weeks || actual.weeks;
        actual.customIntervals = c.customIntervals || [];
        actual.fijadoSemanal = !!c.fijadoSemanal;
      }
    });
  } else if (item.tipo === 'configuracion_inicial') {
    if (d.configFranjaInicial) db.configFranjaInicial = d.configFranjaInicial;
  } else if (item.tipo === 'todo') {
    db.anios = ordenarAniosAsc([...new Set([...(db.anios || []), ...(d.anios || [])])]);
    admFusionarPorId(db.channels, d.channels);
    admFusionarPorId(db.programas, d.programas);
    admFusionarPorId(db.presentadores, d.presentadores);
    admFusionarPorId(db.relevos, d.relevos);
    admFusionarPorId(db.notasEspeciales, d.notasEspeciales);
    if (d.configFranjaInicial) db.configFranjaInicial = d.configFranjaInicial;
  }

  admGuardarPapelera(items.filter((it) => it.id !== id));
  guardarDB();
  admRefrescarTodo();
}

function admVaciarPapelera() {
  if (admLeerPapelera().length === 0) return;
  admConfirmCallback = () => {
    admGuardarPapelera([]);
    admRenderizarPapelera();
    refrescarTodo();
  };
  const msg = document.getElementById('papelera-confirm-message');
  if (msg) msg.textContent = '¿Seguro que deseas vaciar y eliminar definitivamente todos los Eliminados? Esta acción no se puede deshacer.';
  const btn = document.getElementById('btn-papelera-confirm');
  if (btn) btn.textContent = 'Sí, vaciar Eliminados';
  const title = document.getElementById('papelera-confirm-title');
  if (title) title.textContent = 'Vaciar Eliminados';
  abrirModal('modal-papelera-confirm');
}



// REFRESCO GENERAL
function admRefrescarTodo() {
  refrescarTodo();
}



// INICIALIZACIÓN DE ADMINISTRACIÓN
function admInicializar() {
  document.getElementById('papelera-buscar')?.addEventListener('input', admRenderizarPapelera);
  document.getElementById('btn-admin-eliminar-todo')?.addEventListener('click', () => admAbrirConfirmacion(admEliminarTodo));
  document.getElementById('admin-tipo-borrado')?.addEventListener('change', admRenderizarDetalleBorrado);
  document.getElementById('btn-admin-borrar-seleccion')?.addEventListener('click', admBorrarSeleccion);
  document.getElementById('btn-vaciar-papelera')?.addEventListener('click', admVaciarPapelera);
  document.getElementById('btn-papelera-cancel')?.addEventListener('click', admCerrarConfirmacion);
  document.getElementById('btn-papelera-confirm')?.addEventListener('click', () => {
    const cb = admConfirmCallback;
    admCerrarConfirmacion();
    if (typeof cb === 'function') cb();
  });
  admRenderizarDetalleBorrado();
  admRenderizarPapelera();
}

document.addEventListener('DOMContentLoaded', admInicializar);



// REGISTRO RÁPIDO DE SUPLENTE NO REGISTRADO
let p2SuplenteFormActual = null;

function p2SuplenteRegistrado(db, nombre) {
  const clave = (nombre || '').trim().toLocaleLowerCase();
  if (!clave) return true;
  return (db.presentadores || []).some((p) => (p.nombre || '').trim().toLocaleLowerCase() === clave);
}

function p2RegistrarSuplente(nombre, canalId, programa) {
  const db = p2CargarDB();
  const limpio = (nombre || '').trim();
  if (!limpio) return null;
  const existente = (db.presentadores || []).find((p) => (p.nombre || '').trim().toLocaleLowerCase() === limpio.toLocaleLowerCase());
  if (existente) return existente;
  const nuevo = {
    id: `pres-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    nombre: limpio,
    programa: (programa || '').trim(),
    programas: programa ? [programa.trim()] : [],
    canalId: canalId || '',
    franja: '',
    franjaHorario: null,
    horarios: [],
    avatar: { ...P3_AVATAR_DEFAULT },
    disponible: true,
    esDefecto: false
  };
  db.presentadores = Array.isArray(db.presentadores) ? db.presentadores : [];
  db.presentadores.push(nuevo);
  db.historialPresentadoresBorrado = false;
  p2GuardarDB(db);
  refrescarTodo();
  return nuevo;
}



// MODAL DE REGISTRO DE SUPLENTE
function p2AbrirModalSuplente(nombre, programa, form) {
  const modal = document.getElementById('modal-registrar-suplente');
  if (!modal) return;
  const db = p2CargarDB();
  const select = document.getElementById('suplente-canal');
  const error = document.getElementById('suplente-error');
  const btnConfirm = document.getElementById('btn-suplente-confirm');
  const msg = document.getElementById('suplente-message');
  p2SuplenteFormActual = form || null;
  if (msg) msg.textContent = `El presentador "${nombre}" no está registrado. ¿Deseas registrarlo?`;
  if (error) {
    error.hidden = true;
    error.textContent = '';
  }
  if (select) {
    select.replaceChildren();
    (db.channels || []).forEach((canal) => select.add(new Option(canal.name, canal.id)));
  }
  const sinCanales = !db.channels || db.channels.length === 0;
  if (btnConfirm) btnConfirm.disabled = sinCanales;
  if (sinCanales && error) {
    error.textContent = 'No hay canales creados. Configura el horario de transmisión inicial en Canales y Franja Horaria antes de registrar un reemplazo.';
    error.hidden = false;
  }
  modal.dataset.nombre = nombre;
  modal.dataset.programa = programa || '';
  abrirModal('modal-registrar-suplente');
}

function p2ConfirmarRegistroSuplente() {
  const modal = document.getElementById('modal-registrar-suplente');
  const select = document.getElementById('suplente-canal');
  const error = document.getElementById('suplente-error');
  const canalId = select?.value || '';
  if (!canalId) {
    if (error) {
      error.textContent = 'Selecciona un canal.';
      error.hidden = false;
    }
    return;
  }
  const nombre = modal?.dataset.nombre || '';
  const programa = modal?.dataset.programa || '';
  p2RegistrarSuplente(nombre, canalId, programa);
  cerrarModal('modal-registrar-suplente');
  const form = p2SuplenteFormActual;
  p2SuplenteFormActual = null;
  if (form && typeof form.requestSubmit === 'function') form.requestSubmit();
  else if (form) form.dispatchEvent(new Event('submit', { cancelable: true }));
}

function p2CancelarRegistroSuplente() {
  cerrarModal('modal-registrar-suplente');
  p2SuplenteFormActual = null;
  document.getElementById('relevo-cubridor')?.focus();
}



// INICIALIZACIÓN DEL MODAL DE SUPLENTE
function p2InicializarModalSuplente() {
  document.getElementById('btn-suplente-confirm')?.addEventListener('click', p2ConfirmarRegistroSuplente);
  document.getElementById('btn-suplente-cancel')?.addEventListener('click', p2CancelarRegistroSuplente);
}

// INICIALIZACIÓN DEL MODAL EDICIÓN RELEVO
function p2InicializarModalEditarRelevo() {
  const btnClose = document.getElementById('btn-close-editar-relevo');
  const dialog = document.getElementById('modal-editar-relevo');
  const btnLimpiar = document.getElementById('btn-limpiar-editar-relevo');

  btnClose?.addEventListener('click', () => cerrarModal('modal-editar-relevo'));
  dialog?.addEventListener('click', (e) => { if (e.target === dialog) cerrarModal('modal-editar-relevo'); });
  btnLimpiar?.addEventListener('click', () => {
    document.getElementById('form-editar-relevo')?.reset();
    const fechaInput = document.getElementById('relevo-edit-fecha');
    const idInput = document.getElementById('relevo-edit-id');
    if (fechaInput && idInput) {
      fechaInput.value = '';
      idInput.value = '';
    }
  });
}

document.addEventListener('DOMContentLoaded', p2InicializarModalSuplente);
document.addEventListener('DOMContentLoaded', p2InicializarModalEditarRelevo);



// ASIGNACIÓN DE PROGRAMA (EXISTENTE O NUEVO)
let p3ProgramaModalSaltar = false;
let p3ProgramaCallback = null;

function p3PoblarSelectoresPrograma() {
  const db = p3CargarDB();
  const selExistente = document.getElementById('asignar-programa-existente');
  const selCanal = document.getElementById('asignar-programa-canal');
  if (selExistente) {
    const actual = selExistente.value;
    selExistente.replaceChildren(new Option('Selecciona un programa', ''));
    (db.programas || []).forEach((p) => selExistente.add(new Option(p.nombre, p.nombre)));
    if ([...selExistente.options].some((o) => o.value === actual)) selExistente.value = actual;
  }
  if (selCanal) {
    const actual = selCanal.value;
    selCanal.replaceChildren(new Option('Selecciona un canal', ''));
    (db.channels || []).forEach((c) => selCanal.add(new Option(c.name, c.id)));
    if ([...selCanal.options].some((o) => o.value === actual)) selCanal.value = actual;
  }
}

function p3AbrirModalPrograma(config) {
   const cb = config?.callback;
   if (typeof cb === 'function') cb(config?.programaActual || '', '');
   return;
}

function p3ConfirmarPrograma() {
  const selExistente = document.getElementById('asignar-programa-existente');
   const inputNuevo = document.getElementById('asignar-programa-nuevo');
   const err = document.getElementById('asignar-programa-error');
   const existente = (selExistente?.value || '').trim();
   const nuevo = (inputNuevo?.value || '').trim();
   let nombre = existente;
   if (!existente && nuevo) {
     nombre = nuevo;
   }
   if (!nombre) {
    if (err) {
      err.textContent = 'Selecciona un programa existente o escribe uno nuevo.';
      err.hidden = false;
    }
    return;
  }
  const cb = p3ProgramaCallback;
  p3ProgramaCallback = null;
  cerrarModal('modal-asignar-programa');
   if (typeof cb === 'function') cb(nombre, '');
}

function p3CancelarPrograma() {
  p3ProgramaCallback = null;
  cerrarModal('modal-asignar-programa');
}



// INICIALIZACIÓN DEL MODAL DE PROGRAMA
function p3InicializarModalPrograma() {
  document.getElementById('btn-asignar-programa-confirm')?.addEventListener('click', p3ConfirmarPrograma);
  document.getElementById('btn-asignar-programa-cancel')?.addEventListener('click', p3CancelarPrograma);
  document.getElementById('asignar-programa-nuevo')?.addEventListener('input', (e) => {
    const wrap = document.getElementById('asignar-programa-canal-wrap');
    if (wrap) wrap.hidden = !(e.target.value || '').trim();
  });
}

document.addEventListener('DOMContentLoaded', p3InicializarModalPrograma);

// INICIALIZACIÓN DE GUÍA DE BIENVENIDA (RELEVOS)
function inicializarGuiaBienvenidaRelevos() {
  const btnCerrar = document.getElementById('btn-cerrar-guiada-relevos');
  const guiada = document.getElementById('guiada-bienvenida-relevos');

  btnCerrar?.addEventListener('click', () => {
    if (guiada) guiada.hidden = true;
    localStorage.setItem('guiaBienvenidaRelevosMostrada', 'true');
  });
}

document.addEventListener('DOMContentLoaded', inicializarGuiaBienvenidaRelevos);

/* ---------- Anclar header de detalle de año justo debajo de la navbar ---------- */
function ajustarTopHeaderAnio() {
  const navbar = document.querySelector('.navbar');
  const headerAnio = document.getElementById('anio-detalle-header');
  if (!navbar || !headerAnio) return;
  const top = navbar.offsetHeight;
  headerAnio.style.top = top + 'px';
}

let headerAnioIniciado = false;

function iniciarHeaderAnio() {
  if (headerAnioIniciado) return;
  headerAnioIniciado = true;

  ajustarTopHeaderAnio();
  window.addEventListener('resize', ajustarTopHeaderAnio);

  const btnDesanclar = document.getElementById('btn-desanclar-anio');
  const headerAnio = document.getElementById('anio-detalle-header');
  let anclado = true;

  if (btnDesanclar && headerAnio) {
    btnDesanclar.addEventListener('click', () => {
      anclado = !anclado;
      headerAnio.classList.toggle('anio-detalle-header--desanclado', !anclado);
      btnDesanclar.textContent = anclado ? '×' : '?';
      btnDesanclar.setAttribute('aria-label', anclado ? 'Desanclar header' : 'Anclar header');
      if (!anclado) {
        headerAnio.style.top = '';
      } else {
        ajustarTopHeaderAnio();
      }
    });
  }
}

document.addEventListener('DOMContentLoaded', iniciarHeaderAnio);
window.addEventListener('load', iniciarHeaderAnio);

/* ============================================================
   NUEVAS FUNCIONALIDADES PARA 100/100 (Web Challenge 2026)
   ============================================================ */

// Poblar select de filtro por programa con los programas registrados
function poblarSelectProgramaFiltro() {
  const sel = document.getElementById('search-programa');
  if (!sel) return;
  const actual = sel.value;
  const programas = (appState.db && appState.db.programas) || [];
  // Mantener la opción por defecto
  while (sel.options.length > 1) sel.remove(1);
  programas.forEach((p) => {
    if (p && p.nombre) sel.add(new Option(p.nombre, p.nombre));
  });
  if ([...sel.options].some((o) => o.value === actual)) sel.value = actual;
}

// Listar TODOS los reemplazos ordenados del más reciente al más antiguo (Nivel 1)
function renderizarTodosLosRelevos() {
  const cont = document.getElementById('todos-relevos-list');
  const empty = document.getElementById('todos-relevos-empty');
  const container = document.getElementById('todos-relevos-container');
  const btnMostrar = document.getElementById('btn-ver-todos-relevos');
  const btnOcultar = document.getElementById('btn-ocultar-todos-relevos');

  if (!cont) return;

  const relevos = (appState.db && appState.db.relevos) || [];
  // Ordenar: más reciente primero (fecha desc, luego horaInicio desc)
  const ordenados = [...relevos].sort((a, b) => {
    if (b.fecha !== a.fecha) return b.fecha.localeCompare(a.fecha);
    return (b.horaInicio || '').localeCompare(a.horaInicio || '');
  });

  cont.replaceChildren();

  if (ordenados.length === 0) {
    if (empty) empty.hidden = false;
    cont.hidden = true;
    return;
  }
  if (empty) empty.hidden = true;
  cont.hidden = false;

  const tpl = document.getElementById('template-relevo-card');
  ordenados.forEach((rel) => {
    const card = crearTarjetaRelevo(rel, tpl);
    if (card) cont.appendChild(card);
  });

  // Alternar visibilidad del contenedor
  container.hidden = false;
  if (btnMostrar) btnMostrar.hidden = true;
  if (btnOcultar) btnOcultar.hidden = false;
}

function ocultarTodosLosRelevos() {
  const container = document.getElementById('todos-relevos-container');
  const btnMostrar = document.getElementById('btn-ver-todos-relevos');
  const btnOcultar = document.getElementById('btn-ocultar-todos-relevos');
  if (container) container.hidden = true;
  if (btnMostrar) btnMostrar.hidden = false;
  if (btnOcultar) btnOcultar.hidden = true;
}

// Alerta visible: pendientes de hoy y mañana (Nivel 2)
function mostrarAlertasPendientesHoyManana() {
  const panel = document.getElementById('alertas-pendientes');
  const lista = document.getElementById('lista-pendientes-hoy-manana');
  const vacio = document.getElementById('pendientes-hoy-manana-vacio');
  if (!panel || !lista) return;

  const hoy = new Date();
  hoy.setHours(0, 0, 0, 0);
  const manana = new Date(hoy);
  manana.setDate(manana.getDate() + 1);
  const hoyStr = hoy.toISOString().split('T')[0];
  const mananaStr = manana.toISOString().split('T')[0];

  const relevos = (appState.db && appState.db.relevos) || [];
  const pendientes = relevos.filter((rel) => {
    const f = rel.fecha;
    if (f !== hoyStr && f !== mananaStr) return false;
    const e = (rel.estado || '').toLowerCase();
    return e === 'pendiente' || e === 'sin cubrir';
  });

  lista.replaceChildren();
  if (pendientes.length === 0) {
    panel.hidden = true;
    if (vacio) vacio.hidden = false;
    return;
  }
  panel.hidden = false;
  if (vacio) vacio.hidden = true;

  pendientes.forEach((rel) => {
    const li = document.createElement('li');
    const etiqueta = rel.fecha === hoyStr ? 'HOY' : 'MAÑANA';
    li.textContent = `${etiqueta} · ${rel.fecha} ${rel.horaInicio || ''} - ${rel.programa || 'Sin programa'} (${rel.titular || 'Sin titular'}) · Estado: ${rel.estado}`;
    lista.appendChild(li);
  });
}

// Exportar a CSV (Nivel 2 - export real CSV, no .xls HTML)
function exportarCSV() {
  const periodo = p5ObtenerPeriodoSeleccionado();
  const db = appState.db;
  const relevos = periodo.seleccionado
    ? p5FiltrarRelevosPeriodo(db, periodo)
    : (db && db.relevos) || [];
  if (relevos.length === 0) {
    abrirAlertaGenerica('No hay datos para exportar.');
    return;
  }

  const encabezados = ['ID', 'Fecha', 'Hora Inicio', 'Hora Fin', 'Canal', 'Programa', 'Titular', 'Quien Cubre', 'Motivo', 'Estado', 'Observaciones'];
  const filas = relevos.map((r) => [
    r.id || '',
    r.fecha || '',
    r.horaInicio || '',
    r.horaFin || '',
    r.canal || '',
    r.programa || '',
    r.titular || '',
    r.relevo || '',
    r.motivo || '',
    r.estado || '',
    (r.observaciones || '').replace(/"/g, '""')
  ]);

  let csv = encabezados.join(',') + '\n';
  filas.forEach((fila) => {
    csv += fila.map((v) => {
      const s = String(v);
      if (s.includes(',') || s.includes('"') || s.includes('\n')) return `"${s.replace(/"/g, '""')}"`;
      return s;
    }).join(',') + '\n';
  });

  const sufijo = periodo.seleccionado ? `-${periodo.tipo}-${periodo.fechaInicio}` : `-todos`;
  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = `relevos-onda-viva${sufijo}.csv`;
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  URL.revokeObjectURL(url);
}

// Exportar resultados de búsqueda filtrados a CSV
function exportarResultadosBusquedaCSV() {
  const resBox = document.getElementById('search-results-container');
  const list = document.getElementById('search-results-list');
  if (!resBox || resBox.hidden || !list) {
    abrirAlertaGenerica('No hay resultados de búsqueda para exportar. Primero haz una búsqueda.');
    return;
  }

  const cards = list.querySelectorAll('.relevo-card[data-relevo-id]');
  if (!cards.length) {
    abrirAlertaGenerica('No hay resultados de búsqueda para exportar.');
    return;
  }

  const encabezados = ['ID', 'Fecha', 'Hora Inicio', 'Hora Fin', 'Canal', 'Programa', 'Titular', 'Quien Cubre', 'Motivo', 'Estado', 'Observaciones'];
  const filas = [];

  cards.forEach((card) => {
    const id = card.dataset.relevoId;
    const relevo = (appState.db && appState.db.relevos)?.find((r) => r.id === id);
    if (!relevo) return;
    filas.push([
      relevo.id || '',
      relevo.fecha || '',
      relevo.horaInicio || '',
      relevo.horaFin || '',
      relevo.canal || '',
      relevo.programa || '',
      relevo.titular || '',
      relevo.relevo || '',
      relevo.motivo || '',
      relevo.estado || '',
      (relevo.observaciones || '').replace(/"/g, '""')
    ]);
  });

  if (!filas.length) {
    abrirAlertaGenerica('No hay datos válidos para exportar.');
    return;
  }

  let csv = encabezados.join(',') + '\n';
  filas.forEach((fila) => {
    csv += fila.map((v) => {
      const s = String(v);
      if (s.includes(',') || s.includes('"') || s.includes('\n')) return `"${s.replace(/"/g, '""')}"`;
      return s;
    }).join(',') + '\n';
  });

  const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = `relevos-onda-viva-busqueda-${new Date().toISOString().split('T')[0]}.csv`;
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  URL.revokeObjectURL(url);
}

// Generar reporte PDF con jsPDF (Nivel 3)
function generarPDFReporte() {
  const { jsPDF } = window.jspdf || {};
  if (!jsPDF) {
    abrirAlertaGenerica('La librería de PDF no está disponible.');
    return;
  }

  const periodo = p5ObtenerPeriodoSeleccionado();
  const db = appState.db;
  const relevos = periodo.seleccionado
    ? p5FiltrarRelevosPeriodo(db, periodo)
    : (db && db.relevos) || [];
  const presentadores = (db && db.presentadores) || [];
  const programas = (db && db.programas) || [];

  const doc = new jsPDF();
  const fecha = new Date().toLocaleDateString('es-ES');

  doc.setFontSize(18);
  doc.text('Bitácora de Reemplazos - Onda Viva', 20, 20);
  doc.setFontSize(12);
  doc.text(`Reporte generado el: ${fecha}`, 20, 35);
  doc.text(`Periodo: ${periodo.seleccionado ? periodo.etiqueta : 'Todos los datos'}`, 20, 45);
  doc.text(`Total de reemplazos: ${relevos.length}`, 20, 55);
  doc.text(`Presentadores registrados: ${presentadores.length}`, 20, 65);
  doc.text(`Programas registrados: ${programas.length}`, 20, 75);

  let y = 90;
  doc.setFontSize(14);
  doc.text('Listado de Reemplazos', 20, y);
  y += 10;

  doc.setFontSize(10);
  const relevosOrdenados = [...relevos].sort((a, b) => b.fecha.localeCompare(a.fecha));
  relevosOrdenados.forEach((r, i) => {
    if (y > 280) {
      doc.addPage();
      y = 20;
    }
    doc.text(`${i + 1}. ${r.fecha} ${r.horaInicio || ''} - ${r.programa || 'Sin programa'}`, 20, y);
    doc.text(`   Titular: ${r.titular || '-'} | Quien cubre: ${r.relevo || '-'} | Estado: ${r.estado || '-'}`, 20, y + 6);
    y += 14;
  });

  const sufijo = periodo.seleccionado ? `-${periodo.tipo}-${periodo.fechaInicio}` : '-todos';
  doc.save(`reporte-relevos-onda-viva${sufijo}.pdf`);
}

// Descargar respaldo JSON (Nivel 3)
function descargarBackupJSON() {
  const db = appState.db;
  if (!db) {
    abrirAlertaGenerica('No hay datos para respaldar.');
    return;
  }
  const backup = {
    version: db.schemaVersion || 3,
    exportado: new Date().toISOString(),
    datos: {
      anios: db.anios || [],
      channels: db.channels || [],
      notasEspeciales: db.notasEspeciales || [],
      programas: db.programas || [],
      presentadores: db.presentadores || [],
      relevos: db.relevos || [],
      configFranjaInicial: db.configFranjaInicial || null
    }
  };
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = `backup-onda-viva-${new Date().toISOString().split('T')[0]}.json`;
  document.body.appendChild(enlace);
  enlace.click();
  enlace.remove();
  URL.revokeObjectURL(url);
  const msg = document.getElementById('mensaje-backup-json');
  if (msg) {
    msg.hidden = false;
    msg.textContent = 'Respaldo descargado correctamente.';
    setTimeout(() => { msg.hidden = true; }, 4000);
  }
}

// Restaurar desde JSON (Nivel 3)
function restaurarBackupJSON() {
  const input = document.getElementById('input-backup-json');
  if (!input) return;
  input.click();
  input.onchange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (ev) => {
      try {
        const backup = JSON.parse(ev.target.result);
        const datos = backup.datos || backup;
        const db = appState.db || {};
        db.anios = Array.isArray(datos.anios) ? datos.anios : [];
        db.channels = Array.isArray(datos.channels) ? datos.channels : [];
        db.notasEspeciales = Array.isArray(datos.notasEspeciales) ? datos.notasEspeciales : [];
        db.programas = Array.isArray(datos.programas) ? datos.programas : [];
        db.presentadores = Array.isArray(datos.presentadores) ? datos.presentadores : [];
        db.relevos = Array.isArray(datos.relevos) ? datos.relevos : [];
        db.configFranjaInicial = datos.configFranjaInicial || null;
        db.schemaVersion = backup.version || 3;
        appState.db = db;
        guardarDB();
        refrescarTodo();
        poblarSelectProgramaFiltro();
        mostrarAlertasPendientesHoyManana();
        const msg = document.getElementById('mensaje-backup-json');
        if (msg) {
          msg.hidden = false;
          msg.textContent = 'Respaldo restaurado correctamente.';
          setTimeout(() => { msg.hidden = true; }, 4000);
        }
      } catch (err) {
        abrirAlertaGenerica('Error al leer el archivo JSON: ' + err.message);
      }
    };
    reader.readAsText(file);
    input.value = '';
  };
}

// Inicializar nuevas funcionalidades (event listeners)
function inicializarNuevasFuncionalidades() {
  // Todos los relevos
  document.getElementById('btn-ver-todos-relevos')?.addEventListener('click', renderizarTodosLosRelevos);
  document.getElementById('btn-ocultar-todos-relevos')?.addEventListener('click', ocultarTodosLosRelevos);
  document.getElementById('btn-exportar-todos-csv')?.addEventListener('click', exportarCSV);

  // Búsqueda: exportar resultados filtrados
  document.getElementById('btn-exportar-busqueda-csv')?.addEventListener('click', exportarResultadosBusquedaCSV);

  // Exportación CSV y PDF (Estadísticas)
  document.getElementById('btn-exportar-estadisticas-csv')?.addEventListener('click', exportarCSV);
  document.getElementById('btn-exportar-estadisticas-pdf')?.addEventListener('click', generarPDFReporte);
  document.getElementById('btn-generar-reporte-mensual')?.addEventListener('click', generarPDFReporte);

  // Respaldo JSON + CSV + Reporte en Administración
  document.getElementById('btn-descargar-backup-json')?.addEventListener('click', descargarBackupJSON);
  document.getElementById('btn-subir-backup-json')?.addEventListener('click', restaurarBackupJSON);
  document.getElementById('btn-exportar-csv-admin')?.addEventListener('click', exportarCSV);
  document.getElementById('btn-generar-reporte-admin')?.addEventListener('click', generarPDFReporte);
}
// ============================================================
// GENERAR HORARIO ALEATORIO (usando presentadores y programas reales)
// ============================================================
function p4cfGenerarHorarioAleatorio() {
  const db = p4cfDb();
  const canal = db.channels.find((c) => c.id === p4cfActiveChannelId);
  if (!canal) return;

  if (p4cfEstaFijado(canal)) {
    abrirAlertaGenerica('El horario está fijado. Desfíjalo primero para regenerar.');
    return;
  }

  const programasCreados = db.programas || [];
  if (programasCreados.length === 0) {
    abrirAlertaGenerica('Primero debe haber programas creados.');
    return;
  }

  abrirConfirmacionGenerica('¿Rellenar franja horaria aleatoriamente? Se sobrescribirá la programación actual de esta semana.', (confirmado) => {
    if (!confirmado) return;

    const presentadorPorId = new Map((db.presentadores || []).map((p) => [p.id, p.nombre]));
    const combos = programasCreados.map((prog) => {
      let nombre = '';
      const pid = (prog.presenterIds || [])[0];
      if (pid && presentadorPorId.has(pid)) nombre = presentadorPorId.get(pid);
      if (!nombre) {
        const pres = (db.presentadores || []).find((p) => {
          const programas = typeof p3ObtenerProgramasPresentador === 'function'
            ? p3ObtenerProgramasPresentador(p)
            : (p.programas || []);
          return programas.some((n) => p3ClaveNombre(n) === p3ClaveNombre(prog.nombre));
        });
        if (pres) nombre = pres.nombre;
      }
      return { nombre, programa: prog.nombre };
    }).filter((c) => c.programa);

    if (combos.length === 0) {
      abrirAlertaGenerica('No hay programas válidos.');
      return;
    }

    p4cfNormalizeChannel(canal);
    const intervalos = p4cfIntervalosDeCanal(canal);
    if (intervalos.length === 0) {
      abrirAlertaGenerica('El canal no tiene franjas horarias configuradas.');
      return;
    }

    const weekKey = String(p4cfActiveWeek);
    if (!canal.weeks) canal.weeks = {};
    if (!canal.weeks[weekKey]) canal.weeks[weekKey] = { cells: {} };
    const cells = canal.weeks[weekKey].cells;

    const diasValidos = P4CF_DAYS.filter((d) => d.numero !== canal.offWeekday);

    const celdas = [];
    const weekendEndMin = p4MinutosDesde24h(canal.weekendEnd);
    intervalos.forEach((intervalo) => {
      const intervalEndMin = p4MinutosDesde24h(intervalo.end);
      const isSaturday = intervalo.end && intervalEndMin > weekendEndMin;
      diasValidos.forEach((dia) => {
        if (dia.numero === 6 && isSaturday) return;
        celdas.push({ dia, intervalo, key: `${dia.key}-${intervalo.cellKey}` });
      });
    });

    Object.keys(cells).forEach((key) => {
      if (diasValidos.some((d) => key.startsWith(d.key + '-'))) delete cells[key];
    });

    const N = celdas.length;
    const P = combos.length;
    if (N === 0) {
      abrirAlertaGenerica('No hay bloques disponibles.');
      return;
    }

    const base = Math.floor(N / P);
    const rem = N % P;
    const bag = [];
    combos.forEach((c) => {
      for (let j = 0; j < base; j++) bag.push({ nombre: c.nombre, programa: c.programa });
    });
    const indices = combos.map((_, i) => i);
    for (let i = indices.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [indices[i], indices[j]] = [indices[j], indices[i]];
    }
    for (let r = 0; r < rem; r++) bag.push({ nombre: combos[indices[r]].nombre, programa: combos[indices[r]].programa });

    for (let i = bag.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [bag[i], bag[j]] = [bag[j], bag[i]];
    }

    const asignacion = new Map();
    const hayChoque = (item, cell) => {
      const choque = p4cfVerificarChoquePresentador(db, canal.id, item.nombre, cell.dia.key, cell.intervalo.id, cell.intervalo.cellKey, item.programa, weekKey);
      return Boolean(choque && !choque.mismoPrograma);
    };

    let omitidos = 0;
    for (const item of bag) {
      let placed = false;
      for (const cell of celdas) {
        if (asignacion.has(cell.key)) continue;
        if (hayChoque(item, cell)) continue;
        asignacion.set(cell.key, item);
        placed = true;
        break;
      }
      if (placed) continue;

      let swapped = false;
      for (const cell of celdas) {
        if (!asignacion.has(cell.key)) continue;
        const other = asignacion.get(cell.key);
        asignacion.delete(cell.key);
        if (!hayChoque(item, cell)) {
          let otherPlaced = false;
          for (const cell2 of celdas) {
            if (asignacion.has(cell2.key) || cell2.key === cell.key) continue;
            if (hayChoque(other, cell2)) continue;
            asignacion.set(cell2.key, other);
            otherPlaced = true;
            break;
          }
          if (otherPlaced) {
            asignacion.set(cell.key, item);
            swapped = true;
            break;
          }
        }
        asignacion.set(cell.key, other);
      }
      if (!swapped) omitidos++;
    }

    for (const [key, item] of asignacion) {
      cells[key] = {
        tipo: 'programa',
        text: item.programa,
        presentador: item.nombre,
        programa: item.programa,
        canalId: canal.id
      };
    }

    p4cfSave();
    p4cfRenderGrilla();

    const msg = `Franja horaria rellenada equitativamente con todos los programas.${omitidos > 0 ? ' ' + omitidos + ' bloque(s) omitido(s) por choque de presentador.' : ''}`;
    abrirAlertaGenerica(msg, null, { titulo: 'Franja rellenada' });
  });
}
// Event listener para el nuevo botón
document.getElementById('p4cf-btn-generar-aleatorio')?.addEventListener('click', p4cfGenerarHorarioAleatorio);

document.addEventListener('DOMContentLoaded', inicializarNuevasFuncionalidades);

