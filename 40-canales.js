// [MODULO 40] CANALES Y HORARIOS (p4 + p4cf): canales, franja horaria, grilla semanal, choques, aleatorio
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

function p4BuscarConflictosProgramaPresentador(db, propuesto, excluirId = '') {
  if (!propuesto?.start || !propuesto?.end || !propuesto?.channelId) return [];
  const fechas = p4FechasBloque(db, propuesto);
  const inicio = p4MinutosDesde24h(propuesto.start);
  const fin = p4MinutosDesde24h(propuesto.end);
  if (inicio < 0 || fin <= inicio) return [];
  const programaNormalizado = p4NormalizarTextoParaComparar(propuesto.programa || '');
  const presentadorNormalizado = p4NormalizarTextoParaComparar(propuesto.presenterName || '');
  if (!programaNormalizado && !presentadorNormalizado) return [];
  const conflictos = [];

  fechas.forEach((fecha) => {
    (db.channels || []).forEach((canal) => {
      const mensual = p4ObtenerHorarioMensual(db, canal.id, fecha.slice(0, 7), false);
      (mensual?.blocks || []).forEach((bloque) => {
        if (bloque.id === excluirId || !p4BloqueAplicaFecha(bloque, fecha, mensual.offWeekday)) return;
        if (!p2RangosSeSolapan(propuesto.start, propuesto.end, bloque.start, bloque.end)) return;

        const bloqueProgramaNormalizado = p4NormalizarTextoParaComparar(bloque.program);
        const bloquePresentadorNormalizado = p4NormalizarTextoParaComparar(bloque.presenter);

        // 1) Mismo programa en OTRO canal a la misma hora (cruce horario)
        if (
          programaNormalizado
          && canal.id !== propuesto.channelId
          && bloqueProgramaNormalizado === programaNormalizado
        ) {
          conflictos.push({
            tipo: 'programa',
            nombre: bloque.presenter,
            programa: bloque.program,
            canal: canal.name,
            canalId: canal.id,
            fecha,
            inicio: bloque.start,
            fin: bloque.end
          });
        }
        // 2) Mismo presentador en OTRO canal con programa DISTINTO (o sin programa definido) a la misma hora
        if (
          presentadorNormalizado
          && canal.id !== propuesto.channelId
          && bloquePresentadorNormalizado === presentadorNormalizado
          && (!programaNormalizado || bloqueProgramaNormalizado !== programaNormalizado)
        ) {
          conflictos.push({
            tipo: 'presentador',
            nombre: bloque.presenter,
            programa: bloque.program,
            canal: canal.name,
            canalId: canal.id,
            fecha,
            inicio: bloque.start,
            fin: bloque.end
          });
        }
      });
    });
  });
  return conflictos;
}

function p4FormatearAvisoProgramaPresentador(conflictos) {
  if (conflictos.length === 0) return '';
  const porTipo = {};
  conflictos.forEach((c) => {
    if (!porTipo[c.tipo]) porTipo[c.tipo] = [];
    porTipo[c.tipo].push(c);
  });
  const lineas = [];
  if (porTipo.programa) {
    lineas.push('El programa ya se transmite en otro canal a esta misma hora:');
    porTipo.programa.forEach((c) => {
      lineas.push(`• "${c.programa}" en ${c.canal} (${c.fecha} ${c.inicio}–${c.fin}).`);
    });
  }
  if (porTipo.presentador) {
    lineas.push('El presentador ya está asignado a otro programa distinto en otro canal a esta misma hora:');
    porTipo.presentador.forEach((c) => {
      lineas.push(`• ${c.nombre} da "${c.programa}" en ${c.canal} (${c.fecha} ${c.inicio}–${c.fin}).`);
    });
  }
  lineas.push('Se recomienda elegir otro horario o presentador antes de guardar.');
  return `Advertencia de programación:\n${lineas.join('\n')}`;
}

function p4ActualizarAvisoCrucesBloque() {
  const notice = document.getElementById('p4-block-conflicts');
  if (!notice) return;
  const resultado = p4LeerBloqueMensualFormulario();
  const a = resultado.asignacion;

  // Solo se requieren datos mínimos para detectar cruces: canal, mes y horas válidas.
  // Programa y presentador son opcionales para la advertencia en tiempo real.
  const hayMinimo = a && a.start && a.end && a.channelId && /^\d{4}-\d{2}$/.test(a.month);
  if (!hayMinimo) {
    notice.hidden = true;
    notice.textContent = '';
    return;
  }

  const db = p4CargarDB();
  const bloque = p4CrearBloqueDesdeAsignacion(a, null, a.programa || '');
  bloque.source = 'channels';

  // Cruces en el MISMO canal (solapamiento de horario / presentador repetido)
  const crucesHorario = p4BuscarCrucesParaBloque(db, bloque, a.blockId);
  const crucesMismoCanal = crucesHorario.filter((cruce) => cruce.canalId === a.channelId);

  // Cruces en OTROS canales: mismo programa, o mismo presentador con programa distinto (o sin programa definido)
  const crucesProgramaPresenter = p4BuscarConflictosProgramaPresentador(db, a, a.blockId);

  const todos = [...crucesMismoCanal, ...crucesProgramaPresenter];
  notice.hidden = todos.length === 0;
  if (todos.length > 0) {
    const partes = [];
    if (crucesProgramaPresenter.length > 0) {
      partes.push(p4FormatearAvisoProgramaPresentador(crucesProgramaPresenter));
    }
    if (crucesMismoCanal.length > 0) {
      partes.push(p4FormatearAvisoCrucesBloque(resultado.asignacion, resultado.asignacion.presenterName, crucesMismoCanal));
    }
    notice.textContent = partes.join('\n\n');
  } else {
    notice.textContent = '';
  }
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
        td.dataset.presentador = guardado?.presentador || '';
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
  return (texto || '')
    .toString()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .replace(/\s+/g, ' ');
}

function p4cfObtenerIntervaloHora(canal, intervalId, cellKey) {
  if (canal.divisionFranja === 'personalizado') {
    const intervalo = (canal.customIntervals || []).find((item) => item.id === intervalId);
    return intervalo ? { start: intervalo.start, end: intervalo.end } : null;
  }
  const intervalos = p4cfIntervalosDeCanal(canal);
  const intervalo = intervalos.find((item) => item.cellKey === intervalId || item.id === intervalId);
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
  let presentador = cell.dataset.presentador || '';

  // Si no hay presentador en dataset, intentar inferirlo del programa escrito
  if (!presentador && valor) {
    const programaEncontrado = (db.programas || []).find(p =>
      p3ClaveNombre(p.nombre) === p3ClaveNombre(valor)
    );
    if (programaEncontrado) {
      const pres = (db.presentadores || []).find(p =>
        p.programas?.some(prog => p3ClaveNombre(prog) === p3ClaveNombre(valor)) ||
        p3ClaveNombre(p.programa) === p3ClaveNombre(valor)
      );
      if (pres) presentador = pres.nombre;
    }
  }
  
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
  { selector: '#sidebar', titulo: 'Menú lateral', texto: 'A la izquierda tienes el menú de navegación con todas las secciones: Inicio, Reemplazos, Locutores y Programas, Canales y Horarios, Estadísticas y Respaldo y datos.' },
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

