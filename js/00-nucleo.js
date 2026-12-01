// [MODULO 00] NUCLEO COMPARTIDO: estado, Firebase/Firestore, modales, navegacion, historial, breadcrumbs, refrescarTodo, cambiarNivel
// Estado y localStorage
const STORAGE_KEY = 'ondaVivaBitacoraRelevos_v3';
const LEGACY_STORAGE_KEY = 'ondaVivaBitacoraRelevos_v2';
const DATA_WIPE_KEY = 'ondaVivaDatosEliminados';

// CONFIGURACIÓN DE FIREBASE
// IMPORTANTE: Configura tus credenciales de Firebase en un archivo separado
// o define firebaseConfig antes de cargar este modulo. No hardcodees claves API.
const firebaseConfig = window.firebaseConfig || {
  apiKey: '',
  authDomain: '',
  projectId: '',
  storageBucket: '',
  messagingSenderId: '',
  appId: '',
  measurementId: ''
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
  mostrarAlertaFirebase('Firebase no disponible. Los datos se guardan localmente en este dispositivo.');
}

function mostrarAlertaFirebase(mensaje) {
  let banner = document.getElementById('firebase-estado-banner');
  if (!banner) {
    banner = document.createElement('div');
    banner.id = 'firebase-estado-banner';
    banner.className = 'alerta-firebase';
    banner.style.cssText = 'position:fixed;top:0;left:0;right:0;background:#ffebee;color:#b71c1c;padding:10px 16px;font-size:14px;z-index:10000;border-bottom:1px solid #ffcdd2;text-align:center;';
    document.body.insertBefore(banner, document.body.firstChild);
  }
  banner.innerHTML = `
    <span style="display:inline-flex;align-items:center;gap:8px;">
      <span style="width:8px;height:8px;border-radius:50%;background:#b71c1c;display:inline-block;"></span>
      ${mensaje}
    </span>
    <button id="btn-reintentar-firebase" style="margin-left:12px;padding:6px 12px;background:#b71c1c;color:#fff;border:none;border-radius:4px;cursor:pointer;font-size:13px;">
      Reintentar
    </button>
    <button id="btn-cerrar-firebase-alerta" style="margin-left:8px;padding:6px 12px;background:#fff;color:#b71c1c;border:1px solid #b71c1c;border-radius:4px;cursor:pointer;font-size:13px;">
      Cerrar
    </button>
  `;
  banner.hidden = false;

  const btnReintentar = document.getElementById('btn-reintentar-firebase');
  const btnCerrar = document.getElementById('btn-cerrar-firebase-alerta');
  btnReintentar?.addEventListener('click', () => {
    btnReintentar.disabled = true;
    btnReintentar.textContent = 'Reintentando...';
    try {
      if (typeof firebase === 'undefined') {
        throw new Error('SDK DE FIREBASE NO CARGADO');
      }
      firebase.initializeApp(firebaseConfig);
      const db = firebase.firestore();
      firebaseDbRef = db.collection('OndaViva').doc('OndaViva');
      firebaseListo = true;
      firebaseEscuchando = false;
      banner.hidden = true;
      btnReintentar.disabled = false;
      btnReintentar.textContent = 'Reintentar';
      refrescarTodo();
    } catch (e) {
      btnReintentar.disabled = false;
      btnReintentar.textContent = 'Reintentar';
      console.warn('Firebase reintento falló:', e);
    }
  });
  btnCerrar?.addEventListener('click', () => {
    banner.hidden = true;
  });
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
      mostrarAlertaFirebase('Firebase rechazó la lectura. Verifica las reglas de Cloud Firestore.');
    });
  } catch (err) {
    firebaseEscuchando = false;
    console.warn('[DB] Firebase no pudo escuchar la ruta compartida:', err);
    mostrarAlertaFirebase('Firebase no pudo escuchar la ruta compartida.');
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
      mostrarAlertaFirebase('Firebase no pudo guardar. Los cambios están solo en este dispositivo.');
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



let recargando = false;

function inicializarSincronizacionAlmacenamiento() {
  // CANAL DE SINCRONIZACIÓN MISMO ORIGEN (BroadcastChannel es preferible a storage event)
  let broadcastActivo = false;
  try {
    if ('BroadcastChannel' in window) {
      syncChannel = new BroadcastChannel(SYNC_CHANNEL_NAME);
      syncChannel.onmessage = () => {
        if (!recargando) {
          recargando = true;
          recargarDatosCompartidos('canal');
          setTimeout(() => { recargando = false; }, 1000);
        }
      };
      broadcastActivo = true;
    }
  } catch (e) { console.warn('BroadcastChannel no disponible:', e); }

  // STORAGE EVENT como fallback (solo si BroadcastChannel no está activo)
  if (!broadcastActivo) {
    window.addEventListener('storage', (event) => {
      if (event.key === STORAGE_KEY || event.key === DATA_WIPE_KEY) {
        if (!recargando) {
          recargando = true;
          recargarDatosCompartidos('storage');
          setTimeout(() => { recargando = false; }, 1000);
        }
      }
    });
  }

  // REVISIÓN AL ENFOCAR O ACTIVAR LA PESTAÑA
  window.addEventListener('focus', () => {
    if (!recargando) {
      recargando = true;
      recargarDatosCompartidos('focus');
      setTimeout(() => { recargando = false; }, 1000);
    }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      if (!recargando) {
        recargando = true;
        recargarDatosCompartidos('visible');
        setTimeout(() => { recargando = false; }, 1000);
      }
    }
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

// Sidebar / Drawer de la barra de navegación única (navbar como drawer en móvil)
function inicializarSidebar() {
  const navbar = document.getElementById('navbar');
  const navbarMenu = document.getElementById('navbar-menu');
  const backdrop = document.getElementById('navbar-backdrop');
  const toggleBtn = document.getElementById('btn-menu-toggle');
  const closeBtn = document.getElementById('navbar-close');

  if (navbar?.dataset.navbarBound === '1') return;

  // Función para abrir el drawer
  const abrirDrawer = () => {
    navbarMenu?.removeAttribute('inert');
    navbarMenu?.removeAttribute('aria-hidden');
    backdrop?.removeAttribute('inert');
    navbar.classList.add('is-open');
    backdrop.classList.add('is-visible');
    toggleBtn?.setAttribute('aria-expanded', 'true');
    closeBtn?.setAttribute('aria-expanded', 'true');
    document.body.style.overflow = 'hidden';
    closeBtn?.focus();
    // Asegurar que el submenú "Más opciones" arranque cerrado al abrir el drawer
    const moreBtn = document.querySelector('.navbar__more-toggle');
    const moreMenu = document.querySelector('.navbar__more-menu');
    if (moreBtn && moreMenu) {
      moreBtn.setAttribute('aria-expanded', 'false');
      moreMenu.hidden = true;
    }
  };

  // Función para cerrar el drawer
  const cerrarDrawer = () => {
    const estabaAbierto = navbar.classList.contains('is-open');
    const teniaFoco = navbar.contains(document.activeElement);
    navbar.classList.remove('is-open');
    backdrop.classList.remove('is-visible');
    toggleBtn?.setAttribute('aria-expanded', 'false');
    closeBtn?.setAttribute('aria-expanded', 'false');
    document.body.style.overflow = '';
    if (window.innerWidth < 1024) {
      navbarMenu?.setAttribute('inert', '');
      navbarMenu?.setAttribute('aria-hidden', 'true');
      backdrop?.setAttribute('inert', '');
    }
    // Resetear estado del dropdown "Más opciones" al cerrar el drawer
    const moreBtn = document.querySelector('.navbar__more-toggle');
    const moreMenu = document.querySelector('.navbar__more-menu');
    if (moreBtn && moreMenu) {
      moreBtn.setAttribute('aria-expanded', 'false');
      moreMenu.hidden = true;
    }
    if (window.innerWidth < 1024) {
      if (estabaAbierto && teniaFoco) toggleBtn?.focus();
    }
  };

  // Toggle del drawer desde el botón de la navbar
  toggleBtn?.addEventListener('click', () => {
    const abierto = toggleBtn.getAttribute('aria-expanded') === 'true';
    if (abierto) {
      cerrarDrawer();
    } else {
      abrirDrawer();
    }
  });

  // Cerrar desde el botón de cierre del drawer
  closeBtn?.addEventListener('click', cerrarDrawer);

  // Cerrar al hacer click en el backdrop
  backdrop?.addEventListener('click', cerrarDrawer);

  // Cerrar al presionar Escape
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && navbar.classList.contains('is-open')) {
      cerrarDrawer();
    }
  });

  // Manejar clicks en enlaces de navegación (navbar)
  const handleNavClick = (btn) => {
    const targetId = btn.getAttribute('data-section-target');
    if (targetId) {
      seleccionarSeccion(targetId);
      // Cerrar drawer en móvil después de navegar
      if (window.innerWidth < 1024) {
        cerrarDrawer();
      }
    }
  };

  // Delegación de eventos para todos los botones con data-section-target
  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-section-target]');
    if (btn) {
      handleNavClick(btn);
    }
  });

  // Cerrar drawer al redimensionar a escritorio
  let resizeTimer;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      if (window.innerWidth >= 1024) {
        if (navbar.classList.contains('is-open')) {
          cerrarDrawer();
        }
        // Al pasar a escritorio el menu es siempre interactivo: limpiar inert/aria-hidden
        navbarMenu?.removeAttribute('inert');
        navbarMenu?.removeAttribute('aria-hidden');
        backdrop?.removeAttribute('inert');
      }
    }, 100);
  });

  // Estado inicial: en móvil el drawer empieza cerrado
  if (window.innerWidth < 1024) {
    navbarMenu?.setAttribute('inert', '');
    navbarMenu?.setAttribute('aria-hidden', 'true');
    backdrop?.setAttribute('inert', '');
  }

  navbar.dataset.navbarBound = '1';
}

// Inicializar navbar: dropdown "Más opciones" y estado activo
function inicializarNavbar() {
  // Navbar dropdown "Más opciones" (escritorio)
  const moreBtn = document.querySelector('.navbar__more-toggle');
  const moreMenu = document.querySelector('.navbar__more-menu');
  if (moreBtn && moreMenu && !moreBtn.dataset.navbarBound) {
    moreBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      const isExpanded = moreBtn.getAttribute('aria-expanded') === 'true';
      moreBtn.setAttribute('aria-expanded', !isExpanded);
      moreMenu.hidden = isExpanded;
    });

    document.addEventListener('click', (e) => {
      if (!moreBtn.contains(e.target) && !moreMenu.contains(e.target)) {
        moreBtn.setAttribute('aria-expanded', 'false');
        moreMenu.hidden = true;
      }
    });

    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && !moreMenu.hidden) {
        moreBtn.setAttribute('aria-expanded', 'false');
        moreMenu.hidden = true;
        moreBtn.focus();
      }
    });
    moreBtn.dataset.navbarBound = '1';
  }

  // Actualizar estado activo inicial basado en la sección actual
  actualizarNavActivo(appState.nav.seccion);
}
window.inicializarNavbar = inicializarNavbar;

function actualizarNavActivo(seccionId) {
  // Navbar (única: escritorio + drawer móvil)
  const navbar = document.getElementById('navbar');
  if (navbar) {
    navbar.querySelectorAll('.navbar__link.is-active').forEach((link) => {
      link.classList.remove('is-active');
      link.removeAttribute('aria-current');
    });
    const activeNavbarLink = navbar.querySelector(`.navbar__link[data-section-target="${seccionId}"]`);
    if (activeNavbarLink) {
      activeNavbarLink.classList.add('is-active');
      activeNavbarLink.setAttribute('aria-current', 'page');
    }
  }

  document.querySelectorAll('.navbar__link[data-section-target], .navbar__more-link[data-section-target]').forEach((link) => {
    const isActive = link.getAttribute('data-section-target') === seccionId;
    link.classList.toggle('is-active', isActive);
    if (isActive) {
      link.setAttribute('aria-current', 'page');
    } else {
      link.removeAttribute('aria-current');
    }
  });

  const moreBtn = document.querySelector('.navbar__more-toggle');
  const moreMenu = document.querySelector('.navbar__more-menu');
  if (moreBtn && moreMenu) {
    const hasActiveInMore = moreMenu.querySelector('.navbar__more-link.is-active');
    moreBtn.classList.toggle('is-active', !!hasActiveInMore);
    if (hasActiveInMore) {
      moreBtn.setAttribute('aria-current', 'page');
    } else {
      moreBtn.removeAttribute('aria-current');
    }
  }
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

// ============================================================
// PERSISTENCIA DE NAVEGACION Y SCROLL (recarga/refresh)
// ============================================================
const NAV_STORAGE_KEY = 'ondaVivaNavegacion_v1';
const SCROLL_STORAGE_KEY = 'ondaVivaScroll_v1';
const NIVELES_VALIDOS = ['years', 'months', 'year-detail', 'day-detail'];
let restaurandoNavegacion = false;
let scrollGuardadoTimer = null;

function guardarEstadoNavegacion() {
  if (restaurandoNavegacion) return;
  try {
    localStorage.setItem(NAV_STORAGE_KEY, JSON.stringify(obtenerEstadoNavegacion()));
  } catch (e) { /* persistencia no disponible */ }
}

function guardarScroll() {
  try {
    const y = window.scrollY || window.pageYOffset || 0;
    localStorage.setItem(SCROLL_STORAGE_KEY, String(y));
  } catch (e) { /* persistencia no disponible */ }
}

function guardarScrollProgramado() {
  if (restaurandoNavegacion) return;
  clearTimeout(scrollGuardadoTimer);
  scrollGuardadoTimer = setTimeout(guardarScroll, 150);
}

function restaurarScroll() {
  let y = 0;
  try { y = parseInt(localStorage.getItem(SCROLL_STORAGE_KEY), 10); } catch (e) { y = 0; }
  if (!Number.isFinite(y) || y < 0) y = 0;
  const html = document.documentElement;
  const prevBehavior = html.style.scrollBehavior;
  html.style.scrollBehavior = 'auto';
  restaurandoNavegacion = true;
  try {
    window.scrollTo({ top: y, left: 0, behavior: 'instant' });
  } catch (e) {
    try { window.scrollTo(0, y); } catch (e2) { /* sin scroll */ }
  } finally {
    restaurandoNavegacion = false;
    requestAnimationFrame(() => { html.style.scrollBehavior = prevBehavior; });
  }
}

function inicializarPersistenciaNavegacion() {
  restaurandoNavegacion = true;
  let restaurado = false;
  try {
    const guardado = JSON.parse(localStorage.getItem(NAV_STORAGE_KEY) || 'null');
    if (guardado && typeof guardado === 'object') {
      const seccionesValidas = new Set(
        Array.from(document.querySelectorAll('.app-section')).map((s) => s.id)
      );
      if (seccionesValidas.has(guardado.seccion)) {
        const estado = {
          seccion: guardado.seccion,
          nivel: NIVELES_VALIDOS.includes(guardado.nivel) ? guardado.nivel : 'years',
          anio: guardado.anio ?? null,
          mes: guardado.mes ?? null,
          fecha: guardado.fecha ?? null
        };
        aplicarEstadoNavegacion(estado);
        restaurado = true;
      }
    }
  } catch (e) {
    console.warn('restaurar navegacion fallo:', e);
  }
  if (!restaurado) {
    try { seleccionarSeccion('seccion-inicio', { sinHistorial: true }); } catch (e) { /* sin inicio */ }
    try { cambiarNivel('years', { sinHistorial: true }); } catch (e) { /* sin nivel */ }
  }
  restaurandoNavegacion = false;

  window.addEventListener('scroll', guardarScrollProgramado, { passive: true });
  window.addEventListener('pagehide', guardarScroll);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') guardarScroll();
  });

  requestAnimationFrame(() => requestAnimationFrame(restaurarScroll));
  window.addEventListener('load', () => {
    if (window.scrollY === 0) restaurarScroll();
  }, { once: true });
}

// ============================================================
// NUCLEO DE NAVEGACION — FUENTE UNICA DE VERDAD
// Solo estas funciones deciden que seccion / subvista se ve.
// Ningun listener o render de una seccion modifica la visibilidad
// de otra: cada seccion solo toca sus propios elementos.
// ============================================================
function setVisibleSeccion(el, visible) {
  if (!el) return;
  el.hidden = !visible;
  el.classList.toggle('is-active', visible);
}

// Aplica la subvista interna de Reemplazos (base / dia / ano).
// SOLO debe llamarse cuando la seccion activa es seccion-relevos.
function aplicarSubvistaRelevos() {
  const nivel = appState.nav.nivel;
  const seccionRelevos = document.getElementById('seccion-relevos');
  const seccionDia = document.getElementById('seccion-dia-detalle');
  const seccionAnio = document.getElementById('seccion-anio-detalle');
  const bloqueAgregar = document.getElementById('bloque-agregar-relevo');
  const viewYears = document.getElementById('view-years');
  const viewMonths = document.getElementById('view-months');

  const esBase = nivel === 'years' || nivel === 'months';
  const esDia = nivel === 'day-detail';
  const esAnio = nivel === 'year-detail';

  setVisibleSeccion(seccionRelevos, esBase);
  setVisibleSeccion(seccionDia, esDia);
  setVisibleSeccion(seccionAnio, esAnio);
  // El bloque "+ Nuevo relevo" solo aparece en la vista base de Reemplazos.
  setVisibleSeccion(bloqueAgregar, esBase);

  if (viewYears) viewYears.hidden = !(esBase && nivel === 'years');
  if (viewMonths) viewMonths.hidden = !(esBase && nivel === 'months');
}

function seleccionarSeccion(seccionId, opciones = {}) {
  appState.nav.seccion = seccionId;

  // 1) Ocultar TODAS las secciones de nivel superior y mostrar solo la elegida.
  document.querySelectorAll('.app-section').forEach((sec) => {
    setVisibleSeccion(sec, sec.id === seccionId);
  });

  // 2) El bloque flotante "+ Nuevo relevo" NO es .app-section: se controla aparte
  //    para que no se cuele en Inicio, Canales, Locutores o Respaldo.
  const bloqueAgregar = document.getElementById('bloque-agregar-relevo');
  if (bloqueAgregar) bloqueAgregar.hidden = true;

  // 3) Aplicar la subvista interna que corresponda.
  if (seccionId === 'seccion-relevos') {
    aplicarSubvistaRelevos();
  } else {
    // Asegurar que ninguna subvista de Reemplazos quede visible en otra seccion,
    // pero NO ocultar seccion-dia-detalle ni seccion-anio-detalle si son el target.
    if (seccionId !== 'seccion-dia-detalle') {
      setVisibleSeccion(document.getElementById('seccion-dia-detalle'), false);
    }
    if (seccionId !== 'seccion-anio-detalle') {
      setVisibleSeccion(document.getElementById('seccion-anio-detalle'), false);
    }
  }

  // 4) Estado activo en la navbar (incluye "Mas opciones").
  document.querySelectorAll('[data-section-target]').forEach((btn) => {
    const activa = btn.getAttribute('data-section-target') === seccionId;
    btn.classList.toggle('is-active', activa);
    if (activa) {
      btn.setAttribute('aria-current', 'page');
    } else {
      btn.removeAttribute('aria-current');
    }
  });

  // 4b) Estado activo en sidebar y navbar
  actualizarNavActivo(seccionId);

  // 5) Render por seccion (aislado: cada bloque solo toca su propia seccion).
  if (seccionId === 'seccion-canales') {
    try { p4cfRenderCanalesList(); } catch (e) { console.warn('p4cfRenderCanalesList failed:', e); }
    try { p4cfAplicarResaltadoConfigPendiente(); } catch (e) { /* sin resaltado */ }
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
    try { ajustarTopHeaderAnio(); } catch (e) { /* sin ajuste */ }
  }

  // 6) Historial (pushState) salvo cuando se restaura desde popstate.
  if (!opciones.sinHistorial) registrarEstadoHistorial();
  guardarEstadoNavegacion();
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
  if (!grid) return;

  const aniosDerivados = new Set((appState.db.relevos || [])
    .map((r) => Number(String(r.fecha || '').slice(0, 4)))
    .filter((n) => Number.isInteger(n)));
  aniosDerivados.add(new Date().getFullYear());
  aniosDerivados.add(new Date().getFullYear() + 1);
  appState.db.anios = [...aniosDerivados].sort((a, b) => a - b);

  grid.innerHTML = '';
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
    `;
    grid.appendChild(card);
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
      if (!cell) return;
      const fechaISO = cell.dataset.date;
      const relevosDelDia = obtenerRelevosDelDia(fechaISO);

      if (relevosDelDia.length === 0) {
        const puedeAgregar = p2EstaFechaEnRango(fechaISO);
        if (!puedeAgregar) {
          abrirAlertaGenerica('No hay reemplazos en esta fecha, y es una fecha alejada de la actual, por lo que no podrás agregar un reemplazo.');
          return;
        }
        abrirConfirmacionGenerica(
          'No hay reemplazos en esta fecha. ¿Quieres crear uno?',
          (confirmado) => {
            if (confirmado) {
              try {
                const { minISO } = p2CalcularRangoFechas();
                p2AbrirModalRelevo(fechaISO, false, minISO, true);
              } catch (error) {
                console.error('Error al abrir modal de reemplazo:', error);
              }
            }
          },
          { titulo: 'Crear reemplazo', textoConfirmar: 'Crear', textoCancelar: 'Cancelar', claseConfirmar: 'btn--primary' }
        );
        return;
      }

      appState.nav.mes = mesNum;
      appState.nav.fecha = fechaISO;
      cambiarNivel('day-detail');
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
  if (!content) return;

  if (titleEl) titleEl.textContent = String(anio);
  content.innerHTML = '';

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
      </header>
      <p class="month-card__summary">${relevosMes.length} reemplazo${relevosMes.length === 1 ? '' : 's'} · ${diasConRelevos} día${diasConRelevos === 1 ? '' : 's'} con registros</p>
      <div class="mini-calendar__weekdays">
        ${DIAS_SEMANA_CORTOS.map((wd) => `<span class="mini-calendar__weekday">${wd}</span>`).join('')}
      </div>
      <div class="mini-calendar__grid">${celdas}</div>
    `;

    card.addEventListener('click', (e) => {
      const cell = e.target.closest('.mini-calendar__cell[data-date]');
      if (!cell) return;
      const fechaISO = cell.dataset.date;
      const relevosDelDia = obtenerRelevosDelDia(fechaISO);

      if (relevosDelDia.length === 0) {
        const puedeAgregar = p2EstaFechaEnRango(fechaISO);
        if (!puedeAgregar) {
          abrirAlertaGenerica('No hay reemplazos en esta fecha, y es una fecha alejada de la actual, por lo que no podrás agregar un reemplazo.');
          return;
        }
        abrirConfirmacionGenerica(
          'No hay reemplazos en esta fecha. ¿Quieres crear uno?',
          (confirmado) => {
            if (confirmado) {
              try {
                const { minISO } = p2CalcularRangoFechas();
                p2AbrirModalRelevo(fechaISO, false, minISO, true);
              } catch (error) {
                console.error('Error al abrir modal de reemplazo:', error);
              }
            }
          },
          { titulo: 'Crear reemplazo', textoConfirmar: 'Crear', textoCancelar: 'Cancelar', claseConfirmar: 'btn--primary' }
        );
        return;
      }

      appState.nav.mes = mesNum;
      appState.nav.fecha = fechaISO;
      seleccionarSeccion('seccion-dia-detalle');
      renderizarDetalleDiaNuevaSeccion(fechaISO);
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

  const items = obtenerRelevosOrdenados(obtenerRelevosDelDia(fechaISO));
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

  const items = obtenerRelevosOrdenados(obtenerRelevosDelDia(fechaISO));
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

  // Resaltado visual: reemplazo de la semana actual
  const estaSemana = obtenerClaveSemanaISO(relevo.fecha) === obtenerClaveSemanaISO(hoyISO());
  if (estaSemana) {
    card.classList.add('relevo-card--esta-semana');
    const programaInfo = card.querySelector('.relevo-card__program-info');
    if (programaInfo) {
      const badge = document.createElement('span');
      badge.className = 'relevo-card__badge-semana';
      badge.textContent = 'Esta semana';
      badge.title = 'Reemplazo de la semana actual';
      programaInfo.appendChild(badge);
    }
  }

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
  try { p2SincronizarCatalogos(); } catch (e) { console.warn('p2SincronizarCatalogos failed:', e); }
  try { p3SincronizarSelectoresParte2(p3CargarDB()); } catch (e) { console.warn('p3SincronizarSelectoresParte2 failed:', e); }
  try { p3RenderizarPresentadores(); } catch (e) { console.warn('p3RenderizarPresentadores failed:', e); }
  try { p4SincronizarSelectoresFranja(p4CargarDB()); } catch (e) { console.warn('p4SincronizarSelectoresFranja failed:', e); }
  try { p4RenderizarTablaOficial(p4CargarDB()); } catch (e) { console.warn('p4RenderizarTablaOficial failed:', e); }
  try { p4RenderizarNotasEspeciales(p4CargarDB()); } catch (e) { console.warn('p4RenderizarNotasEspeciales failed:', e); }
  try { p4cfRenderCanalesList(); } catch (e) { console.warn('p4cfRenderCanalesList failed:', e); }
  try { p4cfSincronizarBotonConfigInicial(); } catch (e) { console.warn('p4cfSincronizarBotonConfigInicial failed:', e); }
  try { p4ActualizarMonitores(); } catch (e) { console.warn('p4ActualizarMonitores failed:', e); }
  try { p5ActualizarEstadisticas(); } catch (e) { console.warn('p5ActualizarEstadisticas failed:', e); }
  try { renderizarVistaAnios(); } catch (e) { console.warn('renderizarVistaAnios failed:', e); }
  if (appState.nav.fecha && appState.nav.nivel === 'day-detail') {
    try { renderizarDetalleDiaNuevaSeccion(appState.nav.fecha); } catch (e) { console.warn('renderizarDetalleDiaNuevaSeccion failed:', e); }
  }
  if (appState.nav.anio && appState.nav.nivel === 'year-detail') {
    try { renderizarDetalleAnio(appState.nav.anio); } catch (e) { console.warn('renderizarDetalleAnio failed:', e); }
  }
  try { p2RenderizarRelevosSemana(); } catch (e) { console.warn('p2RenderizarRelevosSemana failed:', e); }
  try { p2RenderizarListadoRelevos(); } catch (e) { console.warn('p2RenderizarListadoRelevos failed:', e); }
  try {
    const resBox = document.getElementById('search-results-container');
    if (resBox && !resBox.hidden) ejecutarBusquedaMultifiltro();
  } catch (e) { console.warn('ejecutarBusquedaMultifiltro failed:', e); }
  try { admRenderizarDetalleBorrado(); } catch (e) { console.warn('admRenderizarDetalleBorrado failed:', e); }
  try { admRenderizarPapelera(); } catch (e) { console.warn('admRenderizarPapelera failed:', e); }
  try { p4cfRenderGrilla(); } catch (e) { console.warn('p4cfRenderGrilla failed:', e); }
  try { poblarSelectProgramaFiltro(); } catch (e) { console.warn('poblarSelectProgramaFiltro failed:', e); }
  try { mostrarAlertasPendientesHoyManana(); } catch (e) { console.warn('mostrarAlertasPendientesHoyManana failed:', e); }
  try { renderizarRelevosRecientes(); } catch (e) { console.warn('renderizarRelevosRecientes failed:', e); }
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
// cambiarNivel SOLO afecta la vista interna de Reemplazos.
// Si la seccion activa no es Reemplazos, no toca ninguna visibilidad.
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

  if (appState.nav.seccion === 'seccion-relevos') {
    aplicarSubvistaRelevos();
    if (nivel === 'years') renderizarVistaAnios();
    if (nivel === 'months' && appState.nav.anio) renderizarVistaMeses(appState.nav.anio);
    if (nivel === 'day-detail' && appState.nav.fecha) renderizarDetalleDiaNuevaSeccion(appState.nav.fecha);
    if (nivel === 'year-detail' && appState.nav.anio) renderizarDetalleAnio(appState.nav.anio);
    renderizarBreadcrumbs();
  }

  if (!opciones.sinHistorial) registrarEstadoHistorial();
  guardarEstadoNavegacion();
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

// Ordena relevos de forma descendente: primero por fecha (más reciente primero),
// y si dos relevos tienen la misma fecha, por hora de inicio descendente.
function ordenarRelevosDescendente(lista) {
  return [...lista].sort((a, b) => {
    if (b.fecha !== a.fecha) return b.fecha.localeCompare(a.fecha);
    return (b.horaInicio || '').localeCompare(a.horaInicio || '');
  });
}

// Ordena los relevos de un día de forma descendente (más reciente primero).
function obtenerRelevosOrdenados(lista) {
  return ordenarRelevosDescendente(lista);
}

// Renderiza solo los 2 relevos más recientes debajo de los años.
// Los relevos de la semana actual se resaltan con el texto "En esta semana · <día>".
function renderizarRelevosRecientes() {
  const contenedor = document.getElementById('relevos-recientes-list');
  const empty = document.getElementById('relevos-recientes-empty');
  if (!contenedor) return;

  const relevos = (appState.db && appState.db.relevos) || [];
  const ordenados = ordenarRelevosDescendente(relevos);
  const recientes = ordenados.slice(0, 2);

  contenedor.replaceChildren();

  if (recientes.length === 0) {
    contenedor.hidden = true;
    if (empty) empty.hidden = false;
    return;
  }
  contenedor.hidden = false;
  if (empty) empty.hidden = true;

  const hoyClave = obtenerClaveSemanaISO(hoyISO());

  recientes.forEach((relevo) => {
    const card = crearTarjetaRelevo(relevo, null);
    if (obtenerClaveSemanaISO(relevo.fecha) === hoyClave) {
      card.classList.add('relevo-reciente--esta-semana');
      const header = card.querySelector('.relevo-card__header');
      const dia = fechaDesdeISO(relevo.fecha).toLocaleDateString('es-ES', {
        weekday: 'long'
      });
      const badge = document.createElement('span');
      badge.className = 'relevo-reciente__badge';
      badge.textContent = `En esta semana · ${dia}`;
      if (header) header.appendChild(badge);
    }
    contenedor.appendChild(card);
  });
}

// Buscador multifiltro

// ============================================================
// INICIALIZACIÓN CENTRALIZADA — ELIMINA ACOPAMIENTO POR ORDEN defer
// Todas las inicializaciones de módulos se disparan desde aquí
// en el orden correcto de dependencias, dentro de un solo DOMContentLoaded.
// ============================================================
function inicializarApp() {
  // 1) NÚCLEO (00-nucleo.js)
  try { cargarDB(); } catch (e) { console.warn('cargarDB failed:', e); }
  try { inicializarModalesConfirmacion(); } catch (e) { console.warn('inicializarModalesConfirmacion failed:', e); }
  try { inicializarBorradoTotal(); } catch (e) { console.warn('inicializarBorradoTotal failed:', e); }
  try { inicializarNavbar(); } catch (e) { console.warn('inicializarNavbar failed:', e); }
  try { inicializarSidebar(); } catch (e) { console.warn('inicializarSidebar failed:', e); }
  try { inicializarSincronizacionAlmacenamiento(); } catch (e) { console.warn('inicializarSincronizacionAlmacenamiento failed:', e); }

  // 2) REEMPLAZOS (10-reemplazos.js)
  try { integrarFormularioEnSeccionRelevos(); } catch (e) { console.warn('integrarFormularioEnSeccionRelevos failed:', e); }
  try { inicializarControlAnios(); } catch (e) { console.warn('inicializarControlAnios failed:', e); }
  try { inicializarBuscador(); } catch (e) { console.warn('inicializarBuscador failed:', e); }
  try { inicializarDiaDetalle(); } catch (e) { console.warn('inicializarDiaDetalle failed:', e); }
  try { inicializarAnioDetalle(); } catch (e) { console.warn('inicializarAnioDetalle failed:', e); }
  try { renderizarVistaAnios(); } catch (e) { console.warn('renderizarVistaAnios failed:', e); }
  try { renderizarBreadcrumbs(); } catch (e) { console.warn('renderizarBreadcrumbs failed:', e); }
  try { inicializarParte2AgregarRelevo(); } catch (e) { console.warn('inicializarParte2AgregarRelevo failed:', e); }

  // 3) LOCUTORES (20-locutores.js)
  try { inicializarParte3Presentadores(); } catch (e) { console.warn('inicializarParte3Presentadores failed:', e); }

  // 4) CANALES (40-canales.js)
  try { p4InicializarNotasEspeciales(); } catch (e) { console.warn('p4InicializarNotasEspeciales failed:', e); }
  try { p4cfInicializarCanales(); } catch (e) { console.warn('p4cfInicializarCanales failed:', e); }
  try { p4cfSincronizarBotonConfigInicial(); } catch (e) { console.warn('p4cfSincronizarBotonConfigInicial failed:', e); }
  try { p4cfAplicarResaltadoConfigPendiente(); } catch (e) { console.warn('p4cfAplicarResaltadoConfigPendiente failed:', e); }
  try { p4cfInicializarEventos(); } catch (e) { console.warn('p4cfInicializarEventos failed:', e); }
  try { inicializarTourAyuda(); } catch (e) { console.warn('inicializarTourAyuda failed:', e); }
  if (appState.nav.seccion === 'seccion-canales') {
    try { p4cfRenderCanalesList(); } catch (e) { console.warn('p4cfRenderCanalesList failed:', e); }
  }
  try { p4ActualizarMonitores(); } catch (e) { console.warn('p4ActualizarMonitores failed:', e); }

  // 5) RESPALDO (50-respaldo.js)
  try { admInicializar(); } catch (e) { console.warn('admInicializar failed:', e); }

  // 6) ESTADÍSTICAS (30-estadisticas.js)
  try { inicializarParte5Estadisticas(); } catch (e) { console.warn('inicializarParte5Estadisticas failed:', e); }

  // 7) UTILIDADES (90-utilidades.js)
  try { p2InicializarModalSuplente(); } catch (e) { console.warn('p2InicializarModalSuplente failed:', e); }
  try { p2InicializarModalEditarRelevo(); } catch (e) { console.warn('p2InicializarModalEditarRelevo failed:', e); }
  try { p90InicializarModalPrograma(); } catch (e) { console.warn('p90InicializarModalPrograma failed:', e); }
  try { inicializarGuiaBienvenidaRelevos(); } catch (e) { console.warn('inicializarGuiaBienvenidaRelevos failed:', e); }
  try { iniciarHeaderAnio(); } catch (e) { console.warn('iniciarHeaderAnio failed:', e); }
  try { inicializarNuevasFuncionalidades(); } catch (e) { console.warn('inicializarNuevasFuncionalidades failed:', e); }

  // 8) ESTADO INICIAL DE NAVEGACIÓN (con restauración persistente)
  try { refrescarTodo(); } catch (e) { console.warn('refrescarTodo startup failed:', e); }
  try { inicializarPersistenciaNavegacion(); } catch (e) { console.warn('inicializarPersistenciaNavegacion failed:', e); }
  try {
    history.replaceState({ ondaViva: true, nav: obtenerEstadoNavegacion() }, '');
  } catch (e) { console.warn('history.replaceState startup failed:', e); }

  // Fallback: asegurar navbar inicializada
  setTimeout(() => {
    const navbar = document.getElementById('navbar');
    if (navbar && navbar.dataset.navbarBound !== '1') {
      try { inicializarSidebar(); } catch (e) { console.warn('inicializarSidebar fallback failed:', e); }
    }
  }, 0);
}

document.addEventListener('DOMContentLoaded', inicializarApp);
