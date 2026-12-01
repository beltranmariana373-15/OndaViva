// [MODULO 20] LOCUTORES Y PROGRAMAS (p3): presentadores, programas, avatares, franja, metricas, eliminacion

// ---- Declaraciones de estado del modulo de Locutores (reubicadas desde 10-reemplazos.js) ----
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
let p3UltimoIdContador = 0;
function p3NuevoId(prefijo) {
  return `${prefijo}-${Date.now()}-${++p3UltimoIdContador}`;
}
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
      id: p3NuevoId('pres'),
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
    id: actual?.id || p3NuevoId('prog'),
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

  const aplicarYGuardar = () => {
    if (actual && asignacion) p4AsignarProgramacion(db, actual, asignacion);
    p3AsegurarPrograma(db, programaNombre, actual?.id);
    p3SincronizarProgramasDesdePresentadores(db);
    p3GuardarDB(db);
    refrescarTodo();
    p3RestablecerFormularioPresentador(true);
    p3MostrarMensaje('success', `Se agregó a ${nombreFinal} con el programa "${programaNombre}".`);
    return true;
  };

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
          const programasActuales = p3ObtenerProgramasPresentador(actual);
          if (!programasActuales.some((item) => item.toLocaleLowerCase() === programaNombre.toLocaleLowerCase())) {
            programasActuales.push(programaNombre);
            actual.programas = programasActuales;
            actual.programa = programasActuales.join(', ');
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
          aplicarYGuardar();
        }
      );
      return;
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
    return aplicarYGuardar();
  }

  actual = {
    id: p3NuevoId('pres'),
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
  return aplicarYGuardar();
}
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
      id: p3NuevoId('pres'),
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
    p3AsegurarPrograma(db, programa, nuevo.id);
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
    id: p3NuevoId('pres'),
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
    id: p3NuevoId('prog'),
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
