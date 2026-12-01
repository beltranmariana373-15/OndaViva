// [MODULO 30] ESTADISTICAS (p5): metricas generales, saldo de equidad, exportacion Excel, impresion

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

function p5ObtenerCanalNombre(db, canalId) {
  if (!canalId) return 'Todos los canales';
  const canal = (db.channels || []).find((c) => c.id === canalId);
  return canal ? canal.name : 'Canal no identificado';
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

// Saldo de equidad: relevos hechos vs recibidos
function p5CalcularMetricasPresentadores(db, relevosPeriodo) {
  const nombres = p5ObtenerListaPresentadores(db, relevosPeriodo);

  return nombres.map((nombre) => {
    const objetivo = nombre.toLowerCase();

    const relevosHechosTotal = relevosPeriodo.filter(
      (r) => (r.relevo || '').trim().toLowerCase() === objetivo
    );

    const cubiertosCount = relevosHechosTotal.filter((r) => p5EsEstadoCubierto(r.estado)).length;

    const vecesRelevado = relevosPeriodo.filter(
      (r) => (r.titular || '').trim().toLowerCase() === objetivo
    ).length;

    const horasCubiertas = relevosHechosTotal
      .filter((r) => p5EsEstadoCubierto(r.estado))
      .reduce((acc, r) => acc + p5CalcularHoras(r.horaInicio, r.horaFin), 0);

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

// Resumen general del periodo
function p5CalcularResumenPeriodo(db, periodo) {
  const relevosPeriodo = p5FiltrarRelevosPeriodo(db, periodo);
  const cubiertos = relevosPeriodo.filter((relevo) => p5EsEstadoCubierto(relevo.estado));
  const pendientes = relevosPeriodo.filter((relevo) => p5EsEstadoPendienteOSinCubrir(relevo.estado));
  const sinCubrir = relevosPeriodo.filter((relevo) => {
    const e = p2ObtenerEstadoValido(relevo.estado);
    return e === 'Sin cubrir';
  });
  const horasTotales = cubiertos.reduce(
    (acc, relevo) => acc + p5CalcularHoras(relevo.horaInicio, relevo.horaFin),
    0
  );

  const noEmitidos = relevosPeriodo.filter((relevo) => {
    const e = p2ObtenerEstadoValido(relevo.estado);
    return e === 'Sin cubrir';
  });

  const conteoPorCanal = new Map();
  const conteoPorPrograma = new Map();
  const conteoPorDia = new Map();

  relevosPeriodo.forEach((relevo) => {
    const canalNombre = relevo.canalId
      ? ((db.channels || []).find((c) => c.id === relevo.canalId)?.name || 'Canal no identificado')
      : 'Canal no identificado';
    conteoPorCanal.set(canalNombre, (conteoPorCanal.get(canalNombre) || 0) + 1);

    const programa = relevo.programa || 'Sin programa';
    conteoPorPrograma.set(programa, (conteoPorPrograma.get(programa) || 0) + 1);

    conteoPorDia.set(relevo.fecha, (conteoPorDia.get(relevo.fecha) || 0) + 1);
  });

  const topCanal = [...conteoPorCanal.entries()].sort((a, b) => b[1] - a[1])[0];
  const topPrograma = [...conteoPorPrograma.entries()].sort((a, b) => b[1] - a[1])[0];
  const topDia = [...conteoPorDia.entries()].sort((a, b) => b[1] - a[1])[0];

  const presentadores = p5CalcularMetricasPresentadores(db, relevosPeriodo);

  return {
    ...periodo,
    canalNombre: p5ObtenerCanalNombre(db, periodo.canalId),
    totalRelevos: relevosPeriodo.length,
    totalCubiertos: cubiertos.length,
    totalPendientes: pendientes.length,
    totalSinCubrir: sinCubrir.length,
    horasTotales: Number(horasTotales.toFixed(1)),
    noEmitidosDetalle: noEmitidos,
    topCanal: topCanal ? { nombre: topCanal[0], total: topCanal[1] } : null,
    topPrograma: topPrograma ? { nombre: topPrograma[0], total: topPrograma[1] } : null,
    topDia: topDia ? { fecha: topDia[0], total: topDia[1] } : null,
    detalleRelevos: relevosPeriodo,
    presentadores
  };
}

// ---------- Renderizado ----------

function p5RenderizarResumenGeneral(resumen) {
  const heading = document.getElementById('heading-informacion-general');
  const kpiTotal = document.getElementById('kpi-total-relevos');
  const kpiHoras = document.getElementById('kpi-horas-totales');
  const kpiCubierto = document.getElementById('kpi-estado-cubierto');
  const kpiPendiente = document.getElementById('kpi-estado-pendiente');
  const kpiSinCubrir = document.getElementById('kpi-estado-sin-cubrir');

  if (heading) heading.textContent = `Datos generales · ${resumen.etiqueta}`;
  if (kpiTotal) kpiTotal.textContent = String(resumen.totalRelevos);
  if (kpiHoras) kpiHoras.textContent = `${resumen.horasTotales.toFixed(1)}h`;
  if (kpiCubierto) kpiCubierto.textContent = String(resumen.totalCubiertos);
  if (kpiPendiente) kpiPendiente.textContent = String(resumen.totalPendientes);
  if (kpiSinCubrir) kpiSinCubrir.textContent = String(resumen.totalSinCubrir);
}

function p5RenderizarProgramasNoEmitidos(resumen) {
  const totalEl = document.getElementById('total-programas-no-emitidos');
  const listaEl = document.getElementById('lista-programas-no-emitidos');
  const emptyEl = document.getElementById('mensaje-sin-programas-no-emitidos');

  if (!totalEl || !listaEl || !emptyEl) return;

  const items = resumen.noEmitidosDetalle || [];
  totalEl.textContent = `Total: ${items.length} programas sin emisi\u00f3n`;
  listaEl.innerHTML = '';

  if (items.length === 0) {
    emptyEl.hidden = false;
    return;
  }
  emptyEl.hidden = true;

  items.forEach((item) => {
    const div = document.createElement('div');
    div.className = 'detalle-item';
    div.innerHTML = `
      <strong>${item.programa || 'Programa sin nombre'}</strong>
      <span class="detalle-meta">${item.fecha} · ${item.horaInicio} - ${item.horaFin}</span>
      <span class="detalle-meta">Canal: ${item.canalId || '—'}</span>
      <span class="detalle-meta">Titular: ${item.titular || 'No asignado'}</span>
    `;
    listaEl.appendChild(div);
  });
}

function p5RenderizarTopResultado(containerId, top, nombreMetrico) {
  const container = document.getElementById(containerId);
  if (!container) return;
  container.innerHTML = '';

  if (!top) {
    const p = document.createElement('p');
    p.className = 'empty-state';
    p.textContent = `No hay datos de ${nombreMetrico} en el periodo seleccionado.`;
    container.appendChild(p);
    return;
  }

  const div = document.createElement('div');
  div.className = 'top-result__card';
  div.innerHTML = `
    <strong class="top-result__valor">${top.total}</strong>
    <span class="top-result__etiqueta">${top.nombre}</span>
  `;
  container.appendChild(div);
}

function p5RenderizarListaMapa(containerId, mapa, formatoFila, vacioMensaje) {
  const container = document.getElementById(containerId);
  if (!container) return;
  container.innerHTML = '';

  const entradas = [...mapa.entries()].sort((a, b) => b[1] - a[1]);
  if (entradas.length === 0) {
    const p = document.createElement('p');
    p.className = 'empty-state';
    p.textContent = vacioMensaje;
    container.appendChild(p);
    return;
  }

  entradas.forEach(([clave, valor]) => {
    const div = document.createElement('div');
    div.className = 'detalle-item';
    div.textContent = formatoFila(clave, valor);
    container.appendChild(div);
  });
}

function p5RenderizarCanalTop(resumen, db) {
  const detalleEl = document.getElementById('detalle-canales');
  const emptyEl = document.getElementById('mensaje-sin-canales');

  if (!detalleEl || !emptyEl) return;

  p5RenderizarTopResultado('resultado-canal-top', resumen.topCanal, 'canales');

  const mapa = new Map();
  (resumen.detalleRelevos || []).forEach((relevo) => {
    const nombre = relevo.canalId
      ? ((db.channels || []).find((c) => c.id === relevo.canalId)?.name || 'Canal no identificado')
      : 'Canal no identificado';
    mapa.set(nombre, (mapa.get(nombre) || 0) + 1);
  });

  p5RenderizarListaMapa('detalle-canales', mapa, (canal, total) => `${canal} — ${total} relev${total === 1 ? 'o' : 'os'}`, 'No hay datos de canales en el periodo seleccionado.');
  emptyEl.hidden = mapa.size > 0;
}

function p5RenderizarProgramaTop(resumen) {
  const detalleEl = document.getElementById('detalle-programas');
  const emptyEl = document.getElementById('mensaje-sin-programas');

  if (!detalleEl || !emptyEl) return;

  p5RenderizarTopResultado('resultado-programa-top', resumen.topPrograma, 'programas');

  const mapa = new Map();
  (resumen.detalleRelevos || []).forEach((relevo) => {
    const programa = relevo.programa || 'Sin programa';
    mapa.set(programa, (mapa.get(programa) || 0) + 1);
  });

  p5RenderizarListaMapa('detalle-programas', mapa, (programa, total) => `${programa} — ${total} relev${total === 1 ? 'o' : 'os'}`, 'No hay datos de programas en el periodo seleccionado.');
  emptyEl.hidden = mapa.size > 0;
}

function p5RenderizarDiaTop(resumen) {
  const detalleEl = document.getElementById('detalle-dias');
  const emptyEl = document.getElementById('mensaje-sin-dias');

  if (!detalleEl || !emptyEl) return;

  p5RenderizarTopResultado('resultado-dia-top', resumen.topDia, 'días');

  const mapa = new Map();
  (resumen.detalleRelevos || []).forEach((relevo) => {
    mapa.set(relevo.fecha, (mapa.get(relevo.fecha) || 0) + 1);
  });

  const formatter = new Intl.DateTimeFormat('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });

  p5RenderizarListaMapa('detalle-dias', mapa, (fecha, total) => {
    const fechaObj = p5ParsearFecha(fecha);
    return `${formatter.format(fechaObj)} — ${total} relev${total === 1 ? 'o' : 'os'}`;
  }, 'No hay datos de días en el periodo seleccionado.');
  emptyEl.hidden = mapa.size > 0;
}

function p5RenderizarDetalleRelevos(resumen, db) {
  const tbody = document.getElementById('tbody-detalle-relevos');
  const emptyEl = document.getElementById('mensaje-sin-detalle-relevos');

  if (!tbody || !emptyEl) return;
  tbody.innerHTML = '';

  const items = resumen.detalleRelevos || [];
  if (items.length === 0) {
    emptyEl.hidden = false;
    return;
  }
  emptyEl.hidden = true;

  items.forEach((relevo) => {
    const canalNombre = relevo.canalId
      ? ((db.channels || []).find((c) => c.id === relevo.canalId)?.name || 'Canal no identificado')
      : 'Canal no identificado';
    const estado = p2ObtenerEstadoValido(relevo.estado) || 'Pendiente';
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>${relevo.fecha}</td>
      <td>${canalNombre}</td>
      <td>${relevo.programa || '—'}</td>
      <td>${relevo.horaInicio} - ${relevo.horaFin}</td>
      <td>${relevo.titular || '—'}</td>
      <td>${relevo.relevo || '—'}</td>
      <td><span class="estado-badge estado--${estado.toLowerCase().replace(' ', '-')}">${estado}</span></td>
    `;
    tbody.appendChild(tr);
  });
}

function p5RenderizarAgrupacionEquidad(presentadores) {
  const contenedor = document.getElementById('contenedor-agrupacion');
  const alertaEl = document.getElementById('alerta-sobre-equidad');

  if (!contenedor) return;
  contenedor.innerHTML = '';

  const grupos = {
    '0 relevos': [],
    '1-2 relevos': [],
    '3-5 relevos': [],
    '6 o más relevos': []
  };

  presentadores.forEach((p) => {
    const c = p.relevosHechos;
    if (c === 0) grupos['0 relevos'].push(p);
    else if (c <= 2) grupos['1-2 relevos'].push(p);
    else if (c <= 5) grupos['3-5 relevos'].push(p);
    else grupos['6 o más relevos'].push(p);
  });

  let hayDatos = false;
  Object.entries(grupos).forEach(([etiqueta, miembros]) => {
    if (miembros.length === 0) return;
    hayDatos = true;

    const grupoEl = document.createElement('div');
    grupoEl.className = 'agrupacion-grupo';

    const tituloEl = document.createElement('h4');
    tituloEl.className = 'agrupacion-grupo__titulo';
    tituloEl.textContent = `${etiqueta} (${miembros.length})`;
    grupoEl.appendChild(tituloEl);

    const listaEl = document.createElement('div');
    listaEl.className = 'agrupacion-lista';
    miembros.forEach((p) => {
      const item = document.createElement('span');
      item.className = 'agrupacion-item';
      item.textContent = `${p.nombre} (${p.relevosHechos})`;
      listaEl.appendChild(item);
    });
    grupoEl.appendChild(listaEl);
    contenedor.appendChild(grupoEl);
  });

  if (alertaEl) {
    if (!hayDatos) {
      alertaEl.hidden = true;
      return;
    }
    const desbalanceados = presentadores.filter((p) => Math.abs(p.saldoNeto) >= 2);
    if (desbalanceados.length > 0) {
      alertaEl.hidden = false;
      alertaEl.textContent = `Atenci\u00f3n: ${desbalanceados.length} presentador${desbalanceados.length === 1 ? '' : 'es'} con saldo de equidad desigual (diferencia de 2 o m\u00e1s entre relevos hechos y recibidos).`;
    } else {
      alertaEl.hidden = true;
    }
  }
}

function p5RenderizarSaldoEquidad(presentadores) {
  const tbody = document.getElementById('tbody-saldo-equidad');
  const emptyEl = document.getElementById('mensaje-sin-saldo-equidad');

  if (!tbody || !emptyEl) return;
  tbody.innerHTML = '';

  if (presentadores.length === 0) {
    emptyEl.hidden = false;
    return;
  }
  emptyEl.hidden = true;

  presentadores.forEach((p) => {
    const signo = p.saldoNeto > 0 ? `+${p.saldoNeto}` : String(p.saldoNeto);
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <th scope="row">${p.nombre}</th>
      <td>${p.relevosHechos}</td>
      <td>${p.vecesRelevado}</td>
      <td class="saldo-${p.saldoNeto > 0 ? 'positivo' : p.saldoNeto < 0 ? 'negativo' : 'neutro'}">${signo}</td>
    `;
    tbody.appendChild(tr);
  });
}

function p5RenderizarHistorialPresentadores(presentadores, relevosPeriodo) {
  const contenedor = document.getElementById('contenedor-historial-presentadores');
  const emptyEl = document.getElementById('mensaje-sin-historial');

  if (!contenedor || !emptyEl) return;
  contenedor.innerHTML = '';

  if (presentadores.length === 0) {
    emptyEl.hidden = false;
    return;
  }
  emptyEl.hidden = true;

  presentadores.forEach((p) => {
    const hechos = relevosPeriodo.filter((r) => (r.relevo || '').trim().toLowerCase() === p.nombre.toLowerCase());
    const recibidos = relevosPeriodo.filter((r) => (r.titular || '').trim().toLowerCase() === p.nombre.toLowerCase());

    const card = document.createElement('div');
    card.className = 'historial-presentador';

    const header = document.createElement('div');
    header.className = 'historial-presentador__header';
    header.innerHTML = `
      <strong>${p.nombre}</strong>
      <span class="historial-meta">Hechos: ${hechos.length} · Recibidos: ${recibidos.length}</span>
    `;
    card.appendChild(header);

    const cuerpo = document.createElement('div');
    cuerpo.className = 'historial-cuerpo';

    const seccionHechos = document.createElement('div');
    seccionHechos.className = 'historial-seccion';
    seccionHechos.innerHTML = `<h5 class="historial-seccion__titulo">Hechos (cubri\u00f3 a otros)</h5>`;
    const listaHechos = document.createElement('div');
    listaHechos.className = 'historial-lista';
    if (hechos.length === 0) {
      listaHechos.innerHTML = '<p class="empty-historial">Ninguno</p>';
    } else {
      hechos.forEach((r) => {
        const item = document.createElement('div');
        item.className = 'historial-item';
        item.textContent = `${r.fecha} · ${r.programa || '—'} · ${r.titular || '—'}`;
        listaHechos.appendChild(item);
      });
    }
    seccionHechos.appendChild(listaHechos);
    cuerpo.appendChild(seccionHechos);

    const seccionRecibidos = document.createElement('div');
    seccionRecibidos.className = 'historial-seccion';
    seccionRecibidos.innerHTML = `<h5 class="historial-seccion__titulo">Recibidos (lo relevaron a \u00e9l)</h5>`;
    const listaRecibidos = document.createElement('div');
    listaRecibidos.className = 'historial-lista';
    if (recibidos.length === 0) {
      listaRecibidos.innerHTML = '<p class="empty-historial">Ninguno</p>';
    } else {
      recibidos.forEach((r) => {
        const item = document.createElement('div');
        item.className = 'historial-item';
        item.textContent = `${r.fecha} · ${r.programa || '—'} · Cubridor: ${r.relevo || '—'}`;
        listaRecibidos.appendChild(item);
      });
    }
    seccionRecibidos.appendChild(listaRecibidos);
    cuerpo.appendChild(seccionRecibidos);

    card.appendChild(cuerpo);
    contenedor.appendChild(card);
  });
}

// ---------- Renderizado principal ----------

function p5RenderizarTodo(resumen, db) {
  p5RenderizarResumenGeneral(resumen);
  p5RenderizarProgramasNoEmitidos(resumen);
  p5RenderizarCanalTop(resumen, db);
  p5RenderizarProgramaTop(resumen);
  p5RenderizarDiaTop(resumen);
  p5RenderizarDetalleRelevos(resumen, db);

  const analytics = document.getElementById('p5-analytics');
  if (analytics && !analytics.hidden) {
    p5RenderizarAgrupacionEquidad(resumen.presentadores);
    p5RenderizarSaldoEquidad(resumen.presentadores);
    p5RenderizarHistorialPresentadores(resumen.presentadores, resumen.detalleRelevos);
  }
}

// ---------- Excel ----------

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

function p5ConstruirContenidoExcel(resumen) {
  const general = p5CrearTablaExcel('Datos generales', ['Indicador', 'Resultado'], [
    ['Periodo', resumen.etiqueta],
    ['Canal', resumen.canalNombre],
    ['Total de relevos', resumen.totalRelevos],
    ['Relevos cubiertos', resumen.totalCubiertos],
    ['Relevos pendientes', resumen.totalPendientes],
    ['Sin cubrir / no emitidos', resumen.totalSinCubrir],
    ['Horas totales cubiertas', `${resumen.horasTotales.toFixed(1)}h`]
  ]);

  const noEmitidos = p5CrearTablaExcel('Programas que no salieron al aire', ['Programa', 'Fecha', 'Horario', 'Titular'], (resumen.noEmitidosDetalle || []).map((item) => [
    item.programa || 'Programa sin nombre',
    item.fecha,
    `${item.horaInicio} - ${item.horaFin}`,
    item.titular || 'No asignado'
  ]));

  const detalle = p5CrearTablaExcel('Detalle de relevos', ['Fecha', 'Canal', 'Programa', 'Horario', 'Titular', 'Quien cubre', 'Estado'], (resumen.detalleRelevos || []).map((item) => [
    item.fecha,
    p5ObtenerCanalNombre({}, item.canalId) || '—',
    item.programa || '—',
    `${item.horaInicio} - ${item.horaFin}`,
    item.titular || '—',
    item.relevo || '—',
    p2ObtenerEstadoValido(item.estado) || 'Pendiente'
  ]));

  const equidad = p5CrearTablaExcel('Saldo de equidad', ['Presentador', 'Relevos hechos', 'Relevos recibidos', 'Saldo neto'], resumen.presentadores.map((p) => [
    p.nombre,
    p.relevosHechos,
    p.vecesRelevado,
    p.saldoNeto > 0 ? `+${p.saldoNeto}` : String(p.saldoNeto)
  ]));

  return `<!doctype html><html><head><meta charset="utf-8"><style>
    body{font-family:Arial,sans-serif}table{border-collapse:collapse;margin:0 0 20px;width:100%}
    caption{text-align:left;font-size:16px;font-weight:bold;padding:8px 0}
    th,td{border:1px solid #777;padding:6px;text-align:left}th{background:#eee}
  </style></head><body><h1>Estadisticas de Onda Viva</h1>
    <p>${p5EscaparExcelHtml(resumen.etiqueta)} · ${p5EscaparExcelHtml(resumen.canalNombre)}</p>
    ${general}${noEmitidos}${detalle}${equidad}
  </body></html>`;
}

function p5ExportarExcel() {
  const periodo = p5ObtenerPeriodoSeleccionado();
  if (!periodo.seleccionado) return;
  const resumen = p5CalcularResumenPeriodo(p5CargarDB(), periodo);
  const contenido = p5ConstruirContenidoExcel(resumen);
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
  const statsSection = document.getElementById('seccion-estadisticas');
  if (!statsSection) return;
  document.body.classList.add('imprimiendo-estadisticas');
  window.print();
  window.onafterprint = () => {
    document.body.classList.remove('imprimiendo-estadisticas');
    window.onafterprint = null;
  };
}

function p5ActualizarEstadisticas() {
  const periodo = p5ObtenerPeriodoSeleccionado();
  const resumenGeneral = document.getElementById('stats-summary');
  const mensajeSinPeriodo = document.getElementById('stats-period-empty');
  const botonMasInfo = document.getElementById('btn-p5-analytics');
  const analytics = document.getElementById('p5-analytics');
  const botonImprimir = document.getElementById('btn-imprimir-estadisticas');
  const botonExcel = document.getElementById('btn-exportar-estadisticas-excel');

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
    return;
  }

  const db = p5CargarDB();
  const resumen = p5CalcularResumenPeriodo(db, periodo);
  p5RenderizarTodo(resumen, db);

  if (resumenGeneral) resumenGeneral.hidden = false;
  if (mensajeSinPeriodo) mensajeSinPeriodo.hidden = true;
  if (analytics) analytics.hidden = !p5InformacionExpandida;
  if (botonMasInfo) {
    botonMasInfo.hidden = false;
    botonMasInfo.setAttribute('aria-expanded', String(p5InformacionExpandida));
    botonMasInfo.textContent = p5InformacionExpandida ? 'Ocultar información' : 'Más información';
  }
  if (botonImprimir) botonImprimir.hidden = false;
  if (botonExcel) botonExcel.hidden = false;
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

  btnMasInfo?.addEventListener('click', () => {
    p5InformacionExpandida = !p5InformacionExpandida;
    if (analytics) analytics.hidden = !p5InformacionExpandida;
    btnMasInfo.setAttribute('aria-expanded', String(p5InformacionExpandida));
    btnMasInfo.textContent = p5InformacionExpandida ? 'Ocultar información' : 'Más información';
    if (p5InformacionExpandida) analytics?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    if (p5InformacionExpandida) {
      const resumen = p5CalcularResumenPeriodo(p5CargarDB(), p5ObtenerPeriodoSeleccionado());
      p5RenderizarAgrupacionEquidad(resumen.presentadores);
      p5RenderizarSaldoEquidad(resumen.presentadores);
      p5RenderizarHistorialPresentadores(resumen.presentadores, resumen.detalleRelevos);
    }
  });
  document.getElementById('btn-imprimir-estadisticas')?.addEventListener('click', p5ImprimirEstadisticas);
  document.getElementById('btn-exportar-estadisticas-excel')?.addEventListener('click', p5ExportarExcel);

  document.querySelectorAll('[data-section-target="seccion-estadisticas"]').forEach((btn) => {
    btn.addEventListener('click', p5ActualizarEstadisticas);
  });

  // Mes actual por defecto (hora local, sin desfase UTC)
  const ahora = new Date();
  const mesActualISO = `${ahora.getFullYear()}-${String(ahora.getMonth() + 1).padStart(2, '0')}`;
  const tipoEl = document.getElementById('stats-period-type');
  if (tipoEl && !tipoEl.value) {
    tipoEl.value = 'mes';
    if (mesEl) mesEl.value = mesActualISO;
    p5ActualizarControlesPeriodo();
  }
  p5ActualizarEstadisticas();
}

document.addEventListener('DOMContentLoaded', inicializarParte5Estadisticas);

// ============================================================
// FUNCIONES DE GRÁFICAS (usadas por 10-reemplazos.js)
// ============================================================

const P5_COLORES = ['#FF5555', '#FF937E', '#C1E59F', '#A3D78A', '#7FB2FF', '#FFD37E'];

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
