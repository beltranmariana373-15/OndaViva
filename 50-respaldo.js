// [MODULO 50] RESPALDO / MAS OPCIONES (adm): papelera, borrado total, confirmaciones de eliminacion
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

