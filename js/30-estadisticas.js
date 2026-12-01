// [MODULO 30] ESTADISTICAS (p5): metricas, graficas, exportacion Excel/PDF, impresión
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

function p5ConstruirBarras(containerId, filas, formatearEtiquetaValor, opciones = {}) {
  const chart = document.getElementById(containerId);
  if (!chart) return;
  
  const { filtrarCeros = true, mostrarMensajeVacio = true } = opciones;
  
  // Filtrar filas con valor > 0 si se solicita
  const filasFiltradas = filtrarCeros 
    ? filas.filter(f => Math.abs(Number(f.valor) || 0) > 0)
    : filas;
  
  // Si no hay filas con datos y se debe mostrar mensaje vacío
  if (filasFiltradas.length === 0 && mostrarMensajeVacio) {
    chart.className = 'hbar-chart hbar-chart--empty';
    chart.innerHTML = `
      <div class="hbar-empty">
        <span class="hbar-empty__icon" aria-hidden="true">📋</span>
        <p class="hbar-empty__text">No hay relevos</p>
      </div>
    `;
    return;
  }
  
  chart.className = 'hbar-chart';
  const maxAbs = Math.max(
    1,
    ...filasFiltradas.map((f) => Math.abs(Number(f.valor) || 0))
  );

  chart.innerHTML = filasFiltradas
    .map((f, i) => {
      const val = Number(f.valor) || 0;
      const pct = Math.min(100, Math.round((Math.abs(val) / maxAbs) * 100));
      const textoValor = formatearEtiquetaValor(val);
      const fecha = f.fecha || '';
      const corto = ['L', 'M', 'X', 'J', 'V', 'S', 'D'][i] || f.etiqueta.charAt(0);
      const btnAdd = fecha
        ? `<button type="button" class="chart-add-btn" data-action="add-relief" data-date="${fecha}" aria-label="Agregar reemplazo para ${f.etiqueta}">+</button>`
        : '';
      return `
        <div class="hbar-row" data-value="${val}">
          <span class="hbar-row__label"><span class="day-name-full">${f.etiqueta}</span><span class="day-name-short">${corto}</span></span>
          <div class="hbar-row__track">
            <div class="hbar-row__fill" style="width: ${pct}%;"></div>
          </div>
          <span class="hbar-row__value"><span class="day-count-full">${textoValor}</span><span class="day-count-short">${val} r</span> ${btnAdd}</span>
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
function p5ConstruirBarrasVerticales(containerId, filas, formatearEtiquetaValor, opciones = {}) {
  const chart = document.getElementById(containerId);
  if (!chart) return;
  
  const { filtrarCeros = true, mostrarMensajeVacio = true } = opciones;
  
  // Filtrar filas con valor > 0 si se solicita
  const filasFiltradas = filtrarCeros 
    ? filas.filter(f => Math.abs(Number(f.valor) || 0) > 0)
    : filas;
  
  // Si no hay filas con datos y se debe mostrar mensaje vacío
  if (filasFiltradas.length === 0 && mostrarMensajeVacio) {
    chart.className = 'chart-vertical chart-vertical--empty';
    chart.innerHTML = `
      <div class="hbar-empty" style="width: 100%; text-align: center; padding: 40px 20px;">
        <span class="hbar-empty__icon" aria-hidden="true">📋</span>
        <p class="hbar-empty__text">No hay relevos</p>
      </div>
    `;
    return;
  }
  
  const numBars = filasFiltradas.length;
  chart.className = 'chart-vertical' + (numBars > 10 ? ' has-many-bars' : '');
  const maxAbs = Math.max(1, ...filasFiltradas.map((f) => Math.abs(Number(f.valor) || 0)));
  chart.innerHTML = filasFiltradas
    .map((f, i) => {
      const val = Number(f.valor) || 0;
      const h = Math.min(100, Math.round((Math.abs(val) / maxAbs) * 100));
      const fecha = f.fecha || '';
      const corto = ['L', 'M', 'X', 'J', 'V', 'S', 'D'][i] || f.etiqueta.charAt(0);
      const btnAdd = fecha
        ? `<button type="button" class="chart-add-btn" data-action="add-relief" data-date="${fecha}" aria-label="Agregar reemplazo para ${f.etiqueta}">+</button>`
        : '';
      return `
        <div class="vbar">
          <span class="vbar__value"><span class="day-count-full">${formatearEtiquetaValor(val)}</span><span class="day-count-short">${val} r</span> ${btnAdd}</span>
          <div class="vbar__col"><div class="vbar__fill" style="height: ${h}%;"></div></div>
          <span class="vbar__label"><span class="day-name-full">${f.etiqueta}</span><span class="day-name-short">${corto}</span></span>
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
function p5ConstruirPastel(containerId, filas, formatearEtiquetaValor, opciones = {}) {
  const chart = document.getElementById(containerId);
  if (!chart) return;
  
  const { filtrarCeros = true, mostrarMensajeVacio = true } = opciones;
  
  // Filtrar filas con valor > 0 si se solicita
  const filasFiltradas = filtrarCeros 
    ? filas.filter(f => Math.abs(Number(f.valor) || 0) > 0)
    : filas;
  
  // Si no hay filas con datos y se debe mostrar mensaje vacío
  if (filasFiltradas.length === 0 && mostrarMensajeVacio) {
    chart.className = 'chart-pie chart-pie--empty';
    chart.innerHTML = `
      <div class="hbar-empty" style="width: 100%; text-align: center; padding: 40px 20px;">
        <span class="hbar-empty__icon" aria-hidden="true">📋</span>
        <p class="hbar-empty__text">No hay relevos</p>
      </div>
    `;
    return;
  }
  
  chart.className = 'chart-pie';
  const total = filasFiltradas.reduce((s, f) => s + Math.abs(Number(f.valor) || 0), 0) || 1;
  let acc = 0;
  const stops = filasFiltradas
    .map((f, i) => {
      const v = Math.abs(Number(f.valor) || 0);
      const start = (acc / total) * 100;
      acc += v;
      const end = (acc / total) * 100;
      return `${P5_COLORES[i % P5_COLORES.length]} ${start}% ${end}%`;
    })
    .join(',');
  const leyenda = filasFiltradas
    .map((f, i) => {
      const fecha = f.fecha || '';
      const btnAdd = fecha
        ? `<button type="button" class="chart-add-btn" data-action="add-relief" data-date="${fecha}" aria-label="Agregar reemplazo para ${f.etiqueta}">+</button>`
        : '';
      const corto = ['L', 'M', 'X', 'J', 'V', 'S', 'D'][i] || f.etiqueta.charAt(0);
      const valorPie = Number(f.valor) || 0;
      return `<li><span class="pie-dot" style="background:${P5_COLORES[i % P5_COLORES.length]}"></span><span class="legend-label"><span class="day-name-full">${f.etiqueta}</span><span class="day-name-short">${corto}</span></span>: <span class="legend-value day-count-full">${formatearEtiquetaValor(valorPie)}</span><span class="legend-value day-count-short">${valorPie} r</span> ${btnAdd}</li>`;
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
function p5ConstruirLineas(containerId, filas, formatearEtiquetaValor, opciones = {}) {
  const chart = document.getElementById(containerId);
  if (!chart) return;
  
  const { filtrarCeros = true, mostrarMensajeVacio = true } = opciones;
  
  // Filtrar filas con valor > 0 si se solicita
  const filasFiltradas = filtrarCeros 
    ? filas.filter(f => Math.abs(Number(f.valor) || 0) > 0)
    : filas;
  
  // Si no hay filas con datos y se debe mostrar mensaje vacío
  if (filasFiltradas.length === 0 && mostrarMensajeVacio) {
    chart.className = 'chart-line chart-line--empty';
    chart.innerHTML = `
      <div class="hbar-empty" style="width: 100%; text-align: center; padding: 40px 20px;">
        <span class="hbar-empty__icon" aria-hidden="true">📋</span>
        <p class="hbar-empty__text">No hay relevos</p>
      </div>
    `;
    return;
  }
  
  chart.className = 'chart-line';
  const W = 320;
  const H = 150;
  const pad = 22;
  const vals = filasFiltradas.map((f) => Number(f.valor) || 0);
  const max = Math.max(1, ...vals.map((v) => Math.abs(v)));
  const n = vals.length || 1;
  const puntos = vals
    .map((v, i) => {
      const x = pad + (n === 1 ? 0 : (i * (W - pad * 2)) / (n - 1));
      const y = H - pad - (Math.abs(v) / max) * (H - pad * 2);
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  const leyenda = filasFiltradas
    .map((f, i) => {
      const fecha = f.fecha || '';
      const btnAdd = fecha
        ? `<button type="button" class="chart-add-btn" data-action="add-relief" data-date="${fecha}" aria-label="Agregar reemplazo para ${f.etiqueta}">+</button>`
        : '';
      const corto = ['L', 'M', 'X', 'J', 'V', 'S', 'D'][i] || f.etiqueta.charAt(0);
      return `<li><span class="legend-dot" style="background:var(--color-rojo)"></span><span class="legend-label"><span class="day-name-full">${f.etiqueta}</span><span class="day-name-short">${corto}</span></span>: <span class="legend-value day-count-full">${formatearEtiquetaValor(Number(f.valor) || 0)}</span> ${btnAdd}</li>`;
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

  // Horas cubiertas por presentador: filtrar ceros
  fn('chart-horas-presentador', resumen.presentadores.map((p) => ({ etiqueta: p.nombre, valor: p.horasCubiertas })), (v) => `${Number(v).toFixed(1)}h`, { filtrarCeros: true, mostrarMensajeVacio: true });
  // Relevos por semana: NO filtrar ceros (mostrar todas las semanas)
  fn('chart-relevos-semana', resumen.semanas.map((s) => ({ etiqueta: s.etiqueta, valor: s.total })), (v) => `${v} reemplazo${Number(v) === 1 ? '' : 's'}`, { filtrarCeros: false, mostrarMensajeVacio: false });
  // Saldo de equidad: filtrar ceros
  fn('chart-saldo-equidad', resumen.presentadores.map((p) => ({ etiqueta: p.nombre, valor: p.saldoNeto })), (v) => (Number(v) > 0 ? `+${v}` : String(v)), { filtrarCeros: true, mostrarMensajeVacio: true });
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

