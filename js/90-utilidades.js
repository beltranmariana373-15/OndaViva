// [MODULO 90] UTILIDADES Y MODALES: modales suplente/programa, tour, header anio, export CSV/PDF/JSON, nuevas funcionalidades
function p90SuplenteRegistrado(db, nombre) {
  const clave = (nombre || '').trim().toLocaleLowerCase();
  if (!clave) return true;
  return (db.presentadores || []).some((p) => (p.nombre || '').trim().toLocaleLowerCase() === clave);
}

function p90RegistrarSuplente(nombre, canalId, programa) {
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
function p90AbrirModalSuplente(nombre, programa, form) {
  const modal = document.getElementById('modal-registrar-suplente');
  if (!modal) return;
  const db = p2CargarDB();
  const select = document.getElementById('suplente-canal');
  const error = document.getElementById('suplente-error');
  const btnConfirm = document.getElementById('btn-suplente-confirm');
  const msg = document.getElementById('suplente-message');
  p90SuplenteFormActual = form || null;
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

function p90ConfirmarRegistroSuplente() {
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
  const form = p90SuplenteFormActual;
  p90SuplenteFormActual = null;
  if (form && typeof form.requestSubmit === 'function') form.requestSubmit();
  else if (form) form.dispatchEvent(new Event('submit', { cancelable: true }));
}

function p90CancelarRegistroSuplente() {
  cerrarModal('modal-registrar-suplente');
  p90SuplenteFormActual = null;
  document.getElementById('relevo-cubridor')?.focus();
}



// INICIALIZACIÓN DEL MODAL DE SUPLENTE
function p2InicializarModalSuplente() {
  document.getElementById('btn-suplente-confirm')?.addEventListener('click', p90ConfirmarRegistroSuplente);
  document.getElementById('btn-suplente-cancel')?.addEventListener('click', p90CancelarRegistroSuplente);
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

// (p2InicializarModalSuplente y p2InicializarModalEditarRelevo se llaman desde inicializarApp en 00-nucleo.js)



// ASIGNACIÓN DE PROGRAMA (EXISTENTE O NUEVO)
let p90ProgramaModalSaltar = false;
let p90ProgramaCallback = null;

function p90PoblarSelectoresPrograma() {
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

function p90AbrirModalPrograma(config) {
   const cb = config?.callback;
   if (typeof cb === 'function') cb(config?.programaActual || '', '');
   return;
}

function p90ConfirmarPrograma() {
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
  const cb = p90ProgramaCallback;
  p90ProgramaCallback = null;
  cerrarModal('modal-asignar-programa');
   if (typeof cb === 'function') cb(nombre, '');
}

function p90CancelarPrograma() {
  p90ProgramaCallback = null;
  cerrarModal('modal-asignar-programa');
}



// INICIALIZACIÓN DEL MODAL DE PROGRAMA
function p90InicializarModalPrograma() {
  document.getElementById('btn-asignar-programa-confirm')?.addEventListener('click', p90ConfirmarPrograma);
  document.getElementById('btn-asignar-programa-cancel')?.addEventListener('click', p90CancelarPrograma);
  document.getElementById('asignar-programa-nuevo')?.addEventListener('input', (e) => {
    const wrap = document.getElementById('asignar-programa-canal-wrap');
    if (wrap) wrap.hidden = !(e.target.value || '').trim();
  });
}

// (p90InicializarModalPrograma se llama desde inicializarApp en 00-nucleo.js)

// INICIALIZACIÓN DE GUÍA DE BIENVENIDA (RELEVOS)
function inicializarGuiaBienvenidaRelevos() {
  const btnCerrar = document.getElementById('btn-cerrar-guiada-relevos');
  const guiada = document.getElementById('guiada-bienvenida-relevos');

  btnCerrar?.addEventListener('click', () => {
    if (guiada) guiada.hidden = true;
    localStorage.setItem('guiaBienvenidaRelevosMostrada', 'true');
  });
}

// (inicializarGuiaBienvenidaRelevos se llama desde inicializarApp en 00-nucleo.js)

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

// (iniciarHeaderAnio se llama desde inicializarApp en 00-nucleo.js)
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



// Alerta flotante: relevos pendientes de hoy y mañana (Nivel 2)
// "No mostrar hoy" -> localStorage (hasta el día siguiente).
// "Recordar más tarde" / "×" -> ocultar en la sesión actual (sessionStorage).
const ALERTA_PENDIENTES_KEY = 'ondaVivaAlertaPendientes_v1';
// Ocultar en la sesión actual (Recordar más tarde / ×): en memoria, se reinicia al recargar.
let alertaPendientesOcultaEnSesion = false;

function leerDismissedAlertaPendientes() {
  try { return localStorage.getItem(ALERTA_PENDIENTES_KEY) || null; }
  catch (e) { return null; }
}

function guardarDismissedAlertaPendientes(fechaISO) {
  try { localStorage.setItem(ALERTA_PENDIENTES_KEY, fechaISO); }
  catch (e) { /* IGNORAR */ }
}

// Enlaza los botones una sola vez.
function asegurarListenersAlertaPendientes(panel) {
  if (panel.dataset.bound === '1') return;
  document.getElementById('btn-pendientes-recordar')?.addEventListener('click', () => {
    alertaPendientesOcultaEnSesion = true;
    panel.hidden = true;
  });
  document.getElementById('btn-pendientes-cerrar')?.addEventListener('click', () => {
    alertaPendientesOcultaEnSesion = true;
    panel.hidden = true;
  });
  document.getElementById('btn-pendientes-no-hoy')?.addEventListener('click', () => {
    guardarDismissedAlertaPendientes(hoyISO());
    panel.hidden = true;
  });
  panel.dataset.bound = '1';
}

function mostrarAlertasPendientesHoyManana() {
  const panel = document.getElementById('alertas-pendientes');
  const lista = document.getElementById('lista-pendientes-hoy-manana');
  const badge = document.getElementById('alerta-pendientes-badge');
  if (!panel || !lista) return;
  asegurarListenersAlertaPendientes(panel);

  const hoyStr = hoyISO();

  // "No mostrar hoy": oculto hasta el día siguiente (localStorage guarda la fecha).
  if (leerDismissedAlertaPendientes() === hoyStr) { panel.hidden = true; return; }
  // Oculta en la sesión actual (Recordar más tarde / ×). Se reinicia al recargar.
  if (alertaPendientesOcultaEnSesion) { panel.hidden = true; return; }

  // Fechas LOCALES YYYY-MM-DD (evita el desfase de toISOString/UTC)
  const dManana = fechaDesdeISO(hoyStr);
  dManana.setDate(dManana.getDate() + 1);
  const mananaStr = fechaAISO(dManana.getFullYear(), dManana.getMonth() + 1, dManana.getDate());

  // Solo pendientes: incluir 'pendiente' y 'sin cubrir'; excluir cubierto/completado/cancelado.
  const ESTADOS_ALERTA = ['pendiente', 'sin cubrir'];

  const pendientes = (appState.db?.relevos || []).filter((rel) => {
    if (rel.fecha !== hoyStr && rel.fecha !== mananaStr) return false;
    return ESTADOS_ALERTA.includes((rel.estado || '').trim().toLowerCase());
  });

  // Orden: primero HOY, luego MAÑANA; dentro de cada día, por hora de inicio.
  const pesoDia = { [hoyStr]: 0, [mananaStr]: 1 };
  pendientes.sort((a, b) =>
    (pesoDia[a.fecha] - pesoDia[b.fecha]) || (horaAMinutos(a.horaInicio) - horaAMinutos(b.horaInicio))
  );

  lista.replaceChildren();
  if (pendientes.length === 0) { panel.hidden = true; return; } // sin pendientes: no se muestra

  if (badge) {
    const n = pendientes.length;
    badge.textContent = `(${n} pendiente${n === 1 ? '' : 's'})`;
    badge.hidden = false;
  }
  panel.hidden = false;

  pendientes.forEach((rel) => {
    const esHoy = rel.fecha === hoyStr;

    const li = document.createElement('li');
    li.className = 'alerta-pendientes__item';

    const dia = document.createElement('span');
    dia.className = 'alerta-pendientes__dia ' + (esHoy ? 'alerta-pendientes__dia--hoy' : 'alerta-pendientes__dia--manana');
    dia.textContent = esHoy ? 'HOY' : 'MAÑANA';

    const info = document.createElement('span');
    info.className = 'alerta-pendientes__info';
    info.textContent = `${rel.horaInicio || '--:--'}–${rel.horaFin || '--:--'} · ${rel.programa || 'Sin programa'}`;

    const est = document.createElement('span');
    est.className = 'alerta-pendientes__estado';
    est.textContent = (rel.estado || 'Pendiente').toUpperCase();

    li.append(dia, info, est);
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

  // Incluir gráfica de relevos en el PDF (Nivel 3 - Gráficas Chart.js)
  try {
    const chartInstance = typeof P5_CHART_INSTANCES !== 'undefined'
      ? P5_CHART_INSTANCES.get('weekly-reliefs-chart')
      : null;
    if (chartInstance) {
      const imgData = chartInstance.toBase64Image();
      y += 10;
      if (y > 200) {
        doc.addPage();
        y = 20;
      }
      doc.setFontSize(14);
      doc.text('Gráfica de Reemplazos por Semana', 20, y);
      y += 8;
      doc.addImage(imgData, 'PNG', 20, y, 170, 80);
      y += 85;
    }
  } catch (e) {
    console.warn('No se pudo incluir la gráfica en el PDF:', e);
  }

  const sufijo = periodo.seleccionado ? `-${periodo.tipo}-${periodo.fechaInicio}` : '-todos';
  doc.save(`reporte-relevos-onda-viva${sufijo}.pdf`);
}

// Exportar gráfica individual a PNG (Nivel 3 - Gráficas Chart.js)
function exportarGraficaPNG(containerId) {
  const chartInstance = typeof P5_CHART_INSTANCES !== 'undefined'
    ? P5_CHART_INSTANCES.get(containerId)
    : null;
  if (!chartInstance) {
    abrirAlertaGenerica('No hay gráfica disponible para exportar.');
    return;
  }
  try {
    const imgData = chartInstance.toBase64Image();
    const enlace = document.createElement('a');
    enlace.download = `grafica-${containerId}-onda-viva.png`;
    enlace.href = imgData;
    document.body.appendChild(enlace);
    enlace.click();
    enlace.remove();
  } catch (e) {
    console.error('Error exportando gráfica a PNG:', e);
    abrirAlertaGenerica('Error al exportar la gráfica.');
  }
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
  // Todos los relevos (gestionado en js/10-reemplazos.js)
  document.getElementById('btn-exportar-todos-csv')?.addEventListener('click', exportarCSV);

  // Búsqueda: exportar resultados filtrados
  document.getElementById('btn-exportar-busqueda-csv')?.addEventListener('click', exportarResultadosBusquedaCSV);

  // Exportación CSV y PDF (Estadísticas)
  document.getElementById('btn-exportar-estadisticas-csv')?.addEventListener('click', exportarCSV);
  document.getElementById('btn-exportar-estadisticas-pdf')?.addEventListener('click', generarPDFReporte);
  document.getElementById('btn-generar-reporte-mensual')?.addEventListener('click', generarPDFReporte);
  document.getElementById('btn-exportar-grafica-png')?.addEventListener('click', () => exportarGraficaPNG('weekly-reliefs-chart'));

  // Respaldo JSON + CSV + Reporte en Administración
  document.getElementById('btn-descargar-backup-json')?.addEventListener('click', descargarBackupJSON);
  document.getElementById('btn-subir-backup-json')?.addEventListener('click', restaurarBackupJSON);
  document.getElementById('btn-exportar-csv-admin')?.addEventListener('click', exportarCSV);
  document.getElementById('btn-generar-reporte-admin')?.addEventListener('click', generarPDFReporte);
}
// ============================================================
// GENERAR HORARIO ALEATORIO (usando presentadores y programas reales)
// ============================================================
function p90cfGenerarHorarioAleatorio() {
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
document.getElementById('p4cf-btn-generar-aleatorio')?.addEventListener('click', p90cfGenerarHorarioAleatorio);

// (inicializarNuevasFuncionalidades se llama desde inicializarApp en 00-nucleo.js)

