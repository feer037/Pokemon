import * as api from './api.js';
import * as store from './store.js';
import * as precios from './precios.js';
import * as prob from './probabilidad.js';

const VERSION = '1.2.0';

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

let setActual = null;        // la colección abierta, entera
let filtroSet = 'todas';
let modoRapido = false;
let cartaAbierta = null;     // la carta de la ficha, ya completa
let actualizando = false;

/* ─────────────────────────── utilidades de UI ─────────────────────────── */

let toastTimer;
function toast(mensaje) {
  const el = $('#toast');
  el.textContent = mensaje;
  el.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.hidden = true; }, 3200);
}

const escape = (str) => String(str ?? '').replace(/[&<>"']/g, (c) => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));

const euros = api.formatoEuros;

/** "1 carta" / "12 cartas": el "(s)" queda de formulario. */
const plural = (n, singular, plural_) => `${n} ${n === 1 ? singular : plural_}`;

function showView(name) {
  $$('#app > .view').forEach((v) => { v.hidden = v.id !== `view-${name}`; });
  // "Colecciones" y la colección abierta comparten pestaña.
  const tab = name === 'set' ? 'sets' : name;
  $$('.tab').forEach((t) => t.classList.toggle('is-active', t.dataset.view === tab));
  window.scrollTo(0, 0);

  if (name === 'mia') renderMia();
  if (name === 'ajustes') hydrateAjustes();
}

function updateCounts() {
  const n = store.cuantasDistintas();
  const el = $('#count-mia');
  el.textContent = n > 999 ? '999+' : n;
  el.hidden = n === 0;
}

/** Rellena un <select> a partir de una lista de opciones. */
function fillSelect(el, opciones, seleccionado) {
  el.innerHTML = '';
  for (const { value, label } of opciones) {
    const opt = document.createElement('option');
    opt.value = value;
    opt.textContent = label;
    opt.selected = value === seleccionado;
    el.append(opt);
  }
}

const opcionesIdioma = () => api.IDIOMAS.map((l) => ({ value: l.code, label: l.name }));
const nombreIdioma = (code) => api.IDIOMAS.find((l) => l.code === code)?.name || code;

/**
 * Idiomas de respaldo para cuando a una colección le faltan cartas en el
 * idioma activo, en el mismo orden que ya usa el selector: español y su
 * variante latinoamericana primero, luego los idiomas que TCGdex tiene más
 * completos.
 */
const idiomasRespaldo = (activo) => api.IDIOMAS.map((l) => l.code).filter((c) => c !== activo);

/* ─────────────────────────────── arranque ─────────────────────────────── */

async function init() {
  $('#app-version').textContent = VERSION;
  fillSelect($('#setup-lang'), opcionesIdioma(), store.get().lang);
  fillSelect($('#ajustes-lang'), opcionesIdioma(), store.get().lang);
  fillSelect(
    $('#ajustes-ref'),
    api.REFERENCIAS.map((r) => ({ value: r.key, label: r.label })),
    store.get().referencia,
  );

  wireEvents();
  updateCounts();

  if (store.get().onboarded) {
    $('#app').hidden = false;
    cargarSeries();
  } else {
    $('#view-setup').hidden = false;
  }

  registerServiceWorker();
}

function registerServiceWorker() {
  if (!('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', { scope: './' }).catch(() => {
      // Sin service worker la app funciona igual, solo pierde el modo offline.
    });
  });
}

/* ──────────────────────────── series y sets ───────────────────────────── */

async function cargarSeries(forzar = false) {
  const lista = $('#series-list');
  const cargando = $('#series-loading');
  const error = $('#series-error');

  error.hidden = true;
  if (forzar) {
    api.olvidarCache();
    lista.innerHTML = '';
  }
  if (lista.children.length) return;   // ya está pintado

  cargando.hidden = false;
  try {
    const series = await api.getSeries(store.get().lang);
    cargando.hidden = true;
    renderSeries(series);
  } catch (e) {
    cargando.hidden = true;
    error.textContent = `${e.message} Toca «Recargar» para intentarlo otra vez.`;
    error.hidden = false;
  }
}

/**
 * Las series se pintan cerradas: sus colecciones son otra petición cada una y
 * cargarlas todas de golpe serían quince peticiones para ver una lista.
 */
function renderSeries(series) {
  const lista = $('#series-list');
  lista.innerHTML = '';

  // TCGdex las devuelve de la más antigua a la más nueva; interesa lo de ahora.
  for (const serie of [...series].reverse()) {
    const bloque = document.createElement('section');
    bloque.className = 'serie';
    bloque.innerHTML = `
      <button class="serie-head" aria-expanded="false">
        <span class="serie-name">${escape(serie.name)}</span>
        <span class="serie-chevron">›</span>
      </button>
      <div class="serie-sets" hidden></div>`;

    const head = bloque.querySelector('.serie-head');
    const cajaSets = bloque.querySelector('.serie-sets');

    head.addEventListener('click', async () => {
      const abierto = !cajaSets.hidden;
      cajaSets.hidden = abierto;
      head.setAttribute('aria-expanded', String(!abierto));
      bloque.classList.toggle('is-open', !abierto);
      if (abierto || cajaSets.dataset.cargado) return;

      cajaSets.innerHTML = '<p class="placeholder small"><span class="spinner"></span> Cargando…</p>';
      try {
        const completa = await api.getSerie(store.get().lang, serie.id);
        cajaSets.dataset.cargado = '1';
        renderSets(cajaSets, completa.sets || []);
      } catch (e) {
        cajaSets.innerHTML = `<p class="placeholder small error">${escape(e.message)}</p>`;
      }
    });

    lista.append(bloque);
  }
}

function renderSets(contenedor, sets) {
  // Se guardan en el nodo para poder repintar los contadores al volver de una
  // colección sin tener que volver a pedir la serie entera.
  contenedor.__sets = sets;
  contenedor.innerHTML = '';
  if (!sets.length) {
    contenedor.innerHTML = '<p class="placeholder small">Esta serie no tiene colecciones en este idioma.</p>';
    return;
  }

  for (const set of [...sets].reverse()) {
    const total = set.cardCount?.total || 0;
    const tengo = store.tengoDeSet(set.id);
    const pct = total ? Math.round((tengo / total) * 100) : 0;
    const logo = api.imagenSet(set.logo) || api.imagenSet(set.symbol);

    const fila = document.createElement('button');
    fila.className = 'set-row';
    fila.innerHTML = `
      ${logo
        ? `<img class="set-row-logo" src="${escape(logo)}" alt="" loading="lazy">`
        : '<span class="set-row-logo blank">🎴</span>'}
      <span class="set-row-info">
        <span class="set-row-name">${escape(set.name)}</span>
        <span class="set-row-meta">${tengo} de ${total} cartas${tengo ? ` · ${pct}%` : ''}</span>
        <span class="mini-barra"><i style="width:${pct}%"></i></span>
      </span>
      <span class="serie-chevron">›</span>`;
    fila.addEventListener('click', () => abrirSet(set.id));
    contenedor.append(fila);
  }
}

/* ────────────────────────── una colección ─────────────────────────────── */

async function abrirSet(id) {
  showView('set');
  setActual = null;
  filtroSet = 'todas';
  $$('#set-filtro button').forEach((b) => b.classList.toggle('is-active', b.dataset.value === 'todas'));
  $('#set-grid').innerHTML = '';
  $('#set-vacio').hidden = true;
  $('#set-loading').hidden = false;
  $('#set-gap-nota').hidden = true;
  mostrarMandosSet(true);
  $('#set-name').textContent = 'Cargando…';
  $('#set-sub').textContent = '';
  $('#set-logo').hidden = true;

  try {
    setActual = await api.getSet(store.get().lang, id);
    $('#set-loading').hidden = true;
    renderSetCabecera();
    renderSetGrid();
    completarSetSiHaceFalta(id);
  } catch (e) {
    $('#set-loading').hidden = true;
    // Sin cartas, la barra de progreso y los filtros no dicen nada: estorban.
    mostrarMandosSet(false);
    $('#set-name').textContent = 'No se ha podido abrir';
    $('#set-sub').textContent = `${e.message} Vuelve atrás y prueba otra vez.`;
  }
}

/**
 * Compara números de carta ("1", "2"…) y también los que no lo son del todo
 * ("H1", "TG04", promos): orden natural, no alfabético a secas.
 */
const compararLocalId = (a, b) =>
  String(a).localeCompare(String(b), 'es', { numeric: true, sensitivity: 'base' });

/**
 * TCGdex traduce cada carta por separado y, si a un idioma le falta la de
 * alguna, la omite del todo del listado — no sale en blanco, directamente no
 * aparece. En sets antiguos (Base, Jungla, Fósil…) eso puede dejar sin foto ni
 * nombre buena parte de la colección. La carta existe igual, solo que en otro
 * idioma, así que se rellenan los huecos pidiéndola en los idiomas donde
 * TCGdex sí la tiene, hasta donde se pueda.
 */
async function completarCartasFaltantes(setId, activo, cardsActuales, official) {
  const presentes = new Set(cardsActuales.map((c) => c.localId));
  const cards = [...cardsActuales];
  const origenes = {};

  for (const lang of idiomasRespaldo(activo)) {
    if (presentes.size >= official) break;
    let set;
    try {
      set = await api.getSet(lang, setId);
    } catch {
      continue;
    }
    for (const card of set.cards || []) {
      if (presentes.has(card.localId)) continue;
      presentes.add(card.localId);
      cards.push({ ...card, _langOrigen: lang });
      origenes[lang] = (origenes[lang] || 0) + 1;
    }
  }

  cards.sort((a, b) => compararLocalId(a.localId, b.localId));
  return { cards, origenes };
}

/**
 * Si a la colección recién abierta le faltan cartas en el idioma activo, sale
 * a buscarlas en segundo plano y, si aparecen, rellena la rejilla. No bloquea
 * la primera pintada: mientras tanto se ve lo que sí hay.
 */
async function completarSetSiHaceFalta(setId) {
  const set = setActual;
  if (!set || set.id !== setId) return;

  const oficial = set.cardCount?.official || 0;
  const faltan = Math.max(0, oficial - (set.cards?.length || 0));
  if (!faltan) return;

  const nota = $('#set-gap-nota');
  nota.hidden = false;
  nota.textContent = `Buscando ${plural(faltan, 'carta', 'cartas')} que no están traducidas al español…`;

  const activo = store.get().lang;
  const { cards, origenes } = await completarCartasFaltantes(setId, activo, set.cards, oficial);
  if (setActual?.id !== setId) return; // se cambió de colección mientras se buscaba

  setActual.cards = cards;

  const fuentes = Object.entries(origenes)
    .map(([lang, n]) => `${plural(n, 'carta', 'cartas')} en ${nombreIdioma(lang)}`)
    .join(', ');
  const siguenFaltando = Math.max(0, oficial - cards.length);

  if (fuentes) {
    nota.textContent = `Se muestran ${fuentes} porque TCGdex aún no las tiene traducidas al español.`
      + (siguenFaltando ? ` Siguen faltando ${plural(siguenFaltando, 'carta', 'cartas')} en cualquier idioma.` : '');
    nota.hidden = false;
  } else if (siguenFaltando) {
    const verbo = siguenFaltando === 1 ? 'no está disponible' : 'no están disponibles';
    nota.textContent = `${plural(siguenFaltando, 'carta', 'cartas')} de esta colección ${verbo} en ningún idioma todavía.`;
    nota.hidden = false;
  } else {
    nota.hidden = true;
  }

  renderSetGrid();
  actualizarProgresoSet();
}

/** Oculta progreso y filtros cuando no hay colección que enseñar. */
function mostrarMandosSet(visible) {
  $('.progreso').hidden = !visible;
  $('.set-mandos').hidden = !visible;
  if (!visible) {
    $('#set-rapido-nota').hidden = true;
    $('#set-gap-nota').hidden = true;
  }
}

function renderSetCabecera() {
  const set = setActual;
  const logo = api.imagenSet(set.logo);
  const img = $('#set-logo');
  if (logo) {
    img.src = logo;
    img.hidden = false;
  } else {
    img.hidden = true;
  }

  $('#set-name').textContent = set.name;

  const partes = [];
  if (set.serie?.name) partes.push(set.serie.name);
  if (set.releaseDate) partes.push(new Date(set.releaseDate).getFullYear());
  // "official" es el número que va impreso abajo en la carta; "total" incluye
  // las secretas, que van por encima de esa cuenta. Merece la pena aclararlo.
  if (set.cardCount?.official && set.cardCount.official !== set.cardCount.total) {
    partes.push(`${set.cardCount.official} numeradas + ${set.cardCount.total - set.cardCount.official} secretas`);
  }
  $('#set-sub').textContent = partes.join(' · ');

  actualizarProgresoSet();
}

function actualizarProgresoSet() {
  if (!setActual) return;
  const total = setActual.cards?.length || 0;
  const mias = (setActual.cards || []).filter((c) => store.tengo(c.id));
  const pct = total ? Math.round((mias.length / total) * 100) : 0;

  $('#set-bar').style.width = `${pct}%`;
  $('#set-progreso').textContent = `${mias.length} de ${total} · ${pct}%`;

  const entradas = mias.map((c) => store.getCarta(c.id)).filter(Boolean);
  const { valor, faltan } = store.valorTotal(entradas);
  $('#set-valor').textContent = entradas.length
    ? `${euros(valor)}${faltan ? ' +' : ''}`
    : '—';
  $('#set-valor').title = faltan ? `${plural(faltan, 'carta', 'cartas')} sin precio conocido` : '';
}

function cartasFiltradas() {
  const cards = setActual?.cards || [];
  if (filtroSet === 'tengo') return cards.filter((c) => store.tengo(c.id));
  if (filtroSet === 'faltan') return cards.filter((c) => !store.tengo(c.id));
  return cards;
}

function renderSetGrid() {
  const grid = $('#set-grid');
  const cards = cartasFiltradas();
  grid.innerHTML = '';
  $('#set-vacio').hidden = cards.length > 0;

  for (const card of cards) {
    grid.append(tarjeta(card));
  }
}

/** Una carta dentro de la rejilla de la colección. */
function tarjeta(card) {
  const n = store.unidades(card.id);
  const img = api.imagenCarta(card.image, 'low');

  const fig = document.createElement('figure');
  fig.className = `carta${n ? ' is-mine' : ''}`;
  fig.dataset.id = card.id;
  fig.innerHTML = `
    <div class="carta-media">
      ${img
        ? `<img src="${escape(img)}" alt="${escape(card.name)}" loading="lazy" decoding="async">`
        : `<span class="carta-blank">🎴<small>${escape(card.localId)}</small></span>`}
      ${n ? `<span class="carta-check">${n > 1 ? `×${n}` : '✓'}</span>` : ''}
      ${card._langOrigen
        ? `<span class="carta-idioma" title="Sin traducir al español todavía: se muestra en ${escape(nombreIdioma(card._langOrigen))}">${escape(card._langOrigen.toUpperCase())}</span>`
        : ''}
      <button class="carta-info" aria-label="Ver ficha de ${escape(card.name)}">ⓘ</button>
    </div>
    <figcaption>
      <span class="carta-num">${escape(card.localId)}</span>
      <span class="carta-name">${escape(card.name)}</span>
    </figcaption>`;

  fig.querySelector('.carta-info').addEventListener('click', (e) => {
    e.stopPropagation();
    abrirCarta(card.id, card._langOrigen);
  });

  fig.addEventListener('click', () => {
    if (!modoRapido) {
      abrirCarta(card.id, card._langOrigen);
      return;
    }
    const ahora = store.alternar({
      ...card, setId: setActual.id, setName: setActual.name, lang: card._langOrigen || store.get().lang,
    });
    refrescarTarjeta(fig, card);
    updateCounts();
    actualizarProgresoSet();
    // Con el filtro puesto, la carta deja de pertenecer a la lista que se ve.
    if (filtroSet !== 'todas') fig.remove();
    if (ahora) pedirPrecioSuelto(card.id);
  });

  return fig;
}

function refrescarTarjeta(fig, card) {
  const n = store.unidades(card.id);
  fig.classList.toggle('is-mine', n > 0);
  const check = fig.querySelector('.carta-check');
  if (n && check) check.textContent = n > 1 ? `×${n}` : '✓';
  else if (n) {
    const span = document.createElement('span');
    span.className = 'carta-check';
    span.textContent = n > 1 ? `×${n}` : '✓';
    // Tiene que anclarse a la imagen (.carta-media), no a la figura entera:
    // esa es la que tiene position:relative.
    fig.querySelector('.carta-media').append(span);
  } else check?.remove();
}

/** Al marcar una carta suelta se pide su precio en segundo plano, sin ruido. */
function pedirPrecioSuelto(id) {
  if (!store.precioCaducado(id)) return;
  const lang = store.getCarta(id)?.lang || store.get().lang;
  api.getCard(lang, id)
    .then((carta) => {
      store.setPrecio(id, carta?.pricing || null);
      actualizarProgresoSet();
    })
    .catch(() => { /* ya se pedirá al actualizar precios */ });
}

/* ─────────────────────────── ficha de la carta ────────────────────────── */

/**
 * Abre la ficha de una carta.
 *
 * @param {string} id
 * @param {string} [langOverride] con qué idioma pedirla si no es el activo:
 *   para una carta ya en la colección se prueba primero con el suyo propio
 *   (una de un set con huecos puede vivir en otro idioma); si no, con este;
 *   si tampoco se da, con el idioma activo.
 */
async function abrirCarta(id, langOverride) {
  const sheet = $('#carta-sheet');
  const body = $('#carta-body');
  cartaAbierta = null;
  body.innerHTML = '<p class="placeholder"><span class="spinner"></span> Cargando carta…</p>';
  abrirHoja();

  const lang = store.getCarta(id)?.lang || langOverride || store.get().lang;
  try {
    const carta = await api.getCard(lang, id);
    carta._langMostrado = lang;
    cartaAbierta = carta;
    // La ficha completa trae precios frescos: aprovechamos y los guardamos.
    store.setPrecio(id, carta.pricing || null);
    renderCarta(carta);
  } catch (e) {
    body.innerHTML = `<p class="placeholder small error">${escape(e.message)}</p>`;
  }
}

/* La hoja de la ficha se puede cerrar de cinco maneras, porque en una ficha
   larga las de antes (el botón del final y la franja de fondo de arriba)
   quedaban fuera de la pantalla en cuanto empezabas a leer:
     · la ✕ de la barra superior, que va pegada y siempre se ve
     · arrastrando esa barra hacia abajo, como una hoja de iOS
     · tocando el fondo oscuro
     · el botón «Cerrar» del final de la ficha
     · el gesto de volver atrás del teléfono, y Escape con teclado */

let scrollFondo = 0;
let hojaEnHistorial = false;

/**
 * Cuántos `popstate` provocados por nosotros mismos están de camino. Al cerrar
 * la hoja consumimos con `history.back()` la entrada que añadimos al abrirla,
 * pero ese aviso llega un instante después: si mientras tanto se ha abierto
 * otra carta, sin este contador el aviso la cerraría de golpe.
 */
let popsPropios = 0;

/** Congela la página de detrás para que no se mueva bajo la hoja. */
function bloquearFondo() {
  scrollFondo = window.scrollY;
  document.body.style.position = 'fixed';
  document.body.style.top = `-${scrollFondo}px`;
  document.body.style.width = '100%';
}

function desbloquearFondo() {
  document.body.style.position = '';
  document.body.style.top = '';
  document.body.style.width = '';
  window.scrollTo(0, scrollFondo);
}

function abrirHoja() {
  const sheet = $('#carta-sheet');
  const cuerpo = sheet.querySelector('.sheet-body');
  cuerpo.style.transform = '';
  cuerpo.classList.remove('is-dragging');
  cuerpo.scrollTop = 0;
  sheet.hidden = false;
  bloquearFondo();

  // Una entrada de historial propia: así el gesto de volver atrás cierra la
  // ficha en vez de sacarte de la app.
  if (!hojaEnHistorial) {
    history.pushState({ hoja: 'carta' }, '');
    hojaEnHistorial = true;
  }
}

function cerrarCarta(desdeHistorial = false) {
  const sheet = $('#carta-sheet');
  if (sheet.hidden) return;

  const cuerpo = sheet.querySelector('.sheet-body');
  sheet.hidden = true;
  cuerpo.style.transform = '';
  cuerpo.classList.remove('is-dragging');
  cartaAbierta = null;
  desbloquearFondo();

  const habiaEntrada = hojaEnHistorial;
  hojaEnHistorial = false;
  // Si cerramos nosotros, hay que consumir la entrada que añadimos al abrir;
  // si venimos del propio historial, ya está consumida.
  if (habiaEntrada && !desdeHistorial) {
    popsPropios++;
    history.back();
  }
}

/** Arrastrar la barra superior hacia abajo cierra la hoja, como en iOS. */
function wireArrastreHoja() {
  const sheet = $('#carta-sheet');
  const cuerpo = sheet.querySelector('.sheet-body');
  const barra = sheet.querySelector('.sheet-grab');
  let inicioY = null;
  let recorrido = 0;

  barra.addEventListener('pointerdown', (e) => {
    if (e.button) return;
    // Si el toque empieza en la ✕, que sea un clic normal: capturar aquí el
    // puntero reenviaría también el "click" sintetizado a esta barra (así
    // funciona setPointerCapture con ratón/trackpad), y el botón dejaría de
    // responder.
    if (e.target.closest('[data-close-carta]')) return;
    inicioY = e.clientY;
    recorrido = 0;
    cuerpo.classList.add('is-dragging');
    barra.setPointerCapture(e.pointerId);
  });

  barra.addEventListener('pointermove', (e) => {
    if (inicioY === null) return;
    // Solo hacia abajo: tirar hacia arriba no debe despegar la hoja.
    recorrido = Math.max(0, e.clientY - inicioY);
    cuerpo.style.transform = `translateY(${recorrido}px)`;
  });

  const soltar = () => {
    if (inicioY === null) return;
    inicioY = null;
    cuerpo.classList.remove('is-dragging');
    // Un tercio de la hoja, o 110px: en una ficha corta no hay recorrido para
    // exigir una distancia fija grande.
    const umbral = Math.min(110, cuerpo.offsetHeight / 3);
    if (recorrido > umbral) cerrarCarta();
    else cuerpo.style.transform = '';
  };

  barra.addEventListener('pointerup', soltar);
  barra.addEventListener('pointercancel', soltar);
}

/** Variantes que tiene esta carta; si el dato falta, al menos la normal. */
/**
 * Un SVG pequeño con la evolución del precio, sin librerías: solo hacen falta
 * un par de líneas trazadas a mano. El área rellena es puro adorno para que
 * se lea de un vistazo si sube o baja.
 */
function sparkline(puntos, ancho = 160, alto = 40) {
  const pad = 3;
  const precios = puntos.map((p) => p.precio);
  const min = Math.min(...precios);
  const max = Math.max(...precios);
  const rango = max - min || 1;

  const coords = puntos.map((p, i) => {
    const x = puntos.length > 1 ? pad + (i / (puntos.length - 1)) * (ancho - pad * 2) : ancho / 2;
    const y = alto - pad - ((p.precio - min) / rango) * (alto - pad * 2);
    return [x, y];
  });

  const linea = coords.map(([x, y], i) => `${i === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const base = alto - pad;
  const area = `${linea} L${coords[coords.length - 1][0].toFixed(1)},${base} L${coords[0][0].toFixed(1)},${base} Z`;

  return `<svg class="sparkline" viewBox="0 0 ${ancho} ${alto}" preserveAspectRatio="none" aria-hidden="true">
    <path class="sparkline-area" d="${area}"></path>
    <path class="sparkline-linea" d="${linea}"></path>
  </svg>`;
}

/**
 * Bloque de histórico de una variante: el gráfico más una línea con el primer
 * y el último precio de la serie. Solo se pinta con dos puntos o más — con
 * uno solo no hay línea que trazar y no diría nada que el precio de arriba no
 * diga ya.
 */
function bloqueHistorial(id, variante) {
  const serie = store.serieVariante(id, variante);
  if (serie.length < 2) return '';

  const primero = serie[0];
  const ultimo = serie[serie.length - 1];
  const clase = ultimo.precio > primero.precio ? 'es-subida' : ultimo.precio < primero.precio ? 'es-bajada' : '';
  const fechaCorta = (f) => new Date(f).toLocaleDateString('es-ES', { day: 'numeric', month: 'short' });

  return `
    <div class="variante-historial ${clase}">
      ${sparkline(serie)}
      <span class="variante-historial-rango">
        ${euros(primero.precio)} (${fechaCorta(primero.fecha)}) → <b>${euros(ultimo.precio)}</b>
      </span>
    </div>`;
}

function variantesDe(carta) {
  const disponibles = api.VARIANTES.filter((v) => carta.variants?.[v.key]);
  if (disponibles.length) return disponibles;
  // Aunque no las declare, si el usuario ya tiene copias de una variante hay
  // que enseñarla: si no, no podría quitarlas.
  const guardadas = store.getCarta(carta.id)?.variantes || {};
  const usadas = api.VARIANTES.filter((v) => guardadas[v.key] > 0);
  return usadas.length ? usadas : [api.VARIANTES[0]];
}

function renderCarta(carta) {
  const body = $('#carta-body');
  const { referencia } = store.get();
  const img = api.imagenCarta(carta.image, 'high');
  const cm = carta.pricing?.cardmarket;
  const tp = carta.pricing?.tcgplayer;

  const meta = [carta.rarity, carta.category === 'Pokemon' ? null : carta.category]
    .filter(Boolean).join(' · ');

  const variantes = variantesDe(carta);
  const tieneAlgunHistorial = variantes.some((v) => store.serieVariante(carta.id, v.key).length >= 2);

  const filasVariantes = variantes.map((v) => {
    const precio = api.precioEuros(carta.pricing, v.key, referencia);
    const n = store.getCarta(carta.id)?.variantes?.[v.key] || 0;
    return `
      <div class="variante" data-variante="${v.key}">
        <div class="variante-top">
          <div class="variante-info">
            <b>${v.label}${v.aprox && precio != null ? ' <span class="pill">aprox.</span>' : ''}</b>
            <span>${precio != null ? euros(precio) : 'sin precio'}</span>
          </div>
          <div class="stepper">
            <button class="menos" aria-label="Quitar una">−</button>
            <output>${n}</output>
            <button class="mas" aria-label="Añadir una">+</button>
          </div>
        </div>
        ${bloqueHistorial(carta.id, v.key)}
      </div>`;
  }).join('');

  const notaHistorial = tieneAlgunHistorial ? '' : !store.tengo(carta.id)
    ? '<p class="note">El histórico de precio solo se guarda de las cartas de tu colección. Márcala y la app empezará a llevar la cuenta.</p>'
    : '<p class="note">Aún no hay histórico suficiente: cada vez que abras esta ficha o actualices precios se guarda el precio de ese día. Vuelve dentro de unos días.</p>';

  const cifras = cm ? api.REFERENCIAS.map((r) => {
    const valor = cm[r.key];
    if (typeof valor !== 'number') return '';
    return `<div class="cifra${r.key === referencia ? ' is-ref' : ''}">
        <b>${euros(valor)}</b><small>${escape(r.label)}</small></div>`;
  }).join('') : '';

  body.innerHTML = `
    <div class="ficha">
      ${img
        ? `<img class="ficha-img" src="${escape(img)}" alt="${escape(carta.name)}">`
        : '<div class="ficha-img blank">Sin imagen en este idioma</div>'}

      <div class="ficha-info">
        ${carta._langMostrado && carta._langMostrado !== store.get().lang
          ? `<p class="note aviso">Esta carta todavía no está traducida al español en TCGdex: se muestra en ${escape(nombreIdioma(carta._langMostrado))}.</p>`
          : ''}
        <h2>${escape(carta.name)}</h2>
        <p class="note">
          ${escape(carta.set?.name || '')} · ${escape(carta.localId)}${carta.set?.cardCount?.official ? `/${carta.set.cardCount.official}` : ''}
          ${meta ? ` · ${escape(meta)}` : ''}
        </p>
        ${carta.illustrator ? `<p class="note">Ilustración de ${escape(carta.illustrator)}</p>` : ''}

        <h3>¿Cuántas tienes?</h3>
        <div class="variantes">${filasVariantes}</div>
        ${notaHistorial}

        <h3>¿Sale en un sobre?</h3>
        <div class="probabilidad"><p class="note"><span class="spinner"></span> Calculando…</p></div>

        <h3>Precio en Cardmarket</h3>
        ${cm
          ? `<div class="cifras">${cifras}</div>
             <p class="note">${cm.updated ? `Actualizado el ${new Date(cm.updated).toLocaleDateString('es-ES')}.` : ''}
               Cardmarket no publica precio aparte del reverse ni de 1.ª edición: ahí se usa el de la carta normal.</p>`
          : '<p class="note">Esta carta no está listada en Cardmarket, así que no cuenta para el total.</p>'}
        ${tp ? `<p class="note">En TCGplayer (EE. UU.): ${escape(resumenTcgplayer(tp))}</p>` : ''}

        <div class="row-buttons">
          <a class="ghost small" href="${escape(api.enlaceCardmarket(carta.name))}" target="_blank" rel="noopener">Ver en Cardmarket</a>
          <button class="ghost small" data-close-carta>Cerrar</button>
        </div>
      </div>
    </div>`;

  pintarProbabilidad(carta);

  body.querySelectorAll('.variante').forEach((fila) => {
    const variante = fila.dataset.variante;
    const out = fila.querySelector('output');
    const cambiar = (delta) => {
      const actual = store.getCarta(carta.id)?.variantes?.[variante] || 0;
      store.setVariante(
        {
          id: carta.id,
          localId: carta.localId,
          name: carta.name,
          image: carta.image,
          rarity: carta.rarity,
          setId: carta.set?.id,
          setName: carta.set?.name,
          lang: carta._langMostrado,
        },
        variante,
        actual + delta,
      );
      out.textContent = store.getCarta(carta.id)?.variantes?.[variante] || 0;
      updateCounts();
      actualizarProgresoSet();
      sincronizarTarjeta(carta.id);
    };
    fila.querySelector('.mas').addEventListener('click', () => cambiar(1));
    fila.querySelector('.menos').addEventListener('click', () => cambiar(-1));
  });
}

/**
 * Rellena el bloque de probabilidad. Va aparte y en segundo plano porque
 * necesita dos datos más (la colección entera y cuántas cartas comparten
 * rareza) y no merece la pena retrasar la ficha por ellos.
 */
async function pintarProbabilidad(carta) {
  const caja = $('#carta-body .probabilidad');
  if (!caja || !carta.set?.id) return;

  // Una carta que se muestra en un idioma de respaldo hay que contarla en ese
  // mismo idioma: en el idioma activo puede que ni siquiera exista todavía.
  const lang = carta._langMostrado || store.get().lang;
  let resultado;
  let mismaRareza = 0;
  let cardCount;
  let corregido = false;

  try {
    // Si es la colección que ya está abierta, nos ahorramos pedirla otra vez.
    const set = (setActual?.id === carta.set.id && setActual.cards) ? setActual : await api.getSet(lang, carta.set.id);
    const cuantas = await api.contarPorRareza(lang, carta.set.id, carta.rarity);
    cardCount = set.cardCount;
    mismaRareza = cuantas;

    // TCGdex omite del listado, idioma por idioma, las cartas que aún no
    // tiene traducidas: en un set incompleto el recuento por rareza en ese
    // idioma también sale corto. Se corrige por la proporción que falta en
    // vez de dar una cifra que se sabe que es más baja que la real.
    const oficial = set.cardCount?.official || 0;
    const presentes = set.cards?.length || 0;
    if (oficial > 0 && presentes > 0 && presentes < oficial * 0.98) {
      mismaRareza = Math.round(cuantas * (oficial / presentes));
      corregido = true;
    }

    resultado = prob.calcular({
      rareza: carta.rarity,
      mismaRareza,
      cardCount: set.cardCount,
      tieneReverse: Boolean(carta.variants?.reverse),
    });
    if (resultado && corregido) {
      resultado.nota = `${resultado.nota ? `${resultado.nota} ` : ''}A esta colección le faltan cartas por traducir en este idioma: la cifra de rareza está corregida por proporción, no contada directamente.`;
    }
  } catch {
    // Mientras se esperaba puede haberse cerrado la ficha o abierto otra carta.
    if (cartaAbierta?.id === carta.id) {
      caja.innerHTML = '<p class="note">Ahora mismo no se ha podido calcular. Vuelve a abrir la ficha.</p>';
    }
    return;
  }

  if (cartaAbierta?.id !== carta.id) return;

  if (resultado?.fueraDeSobre) {
    caja.innerHTML = '<p class="note">Esta carta no sale de sobres: es una promo (regalo, torneo, caja especial…).</p>';
    return;
  }

  if (!resultado) {
    caja.innerHTML = '<p class="note">No hay forma honesta de estimarlo para esta rareza, así que mejor no inventar un número.</p>';
    return;
  }

  const nivel = prob.dificultad(resultado.unoDeCada);
  const vias = resultado.vias
    .map((v) => `<li><span>${escape(v.nombre)}</span><b>${prob.formatoPorcentaje(v.p)}</b></li>`)
    .join('');

  caja.innerHTML = `
    <div class="prob-cabecera">
      <b class="prob-cifra">${escape(prob.formatoUnoDeCada(resultado.unoDeCada))}</b>
      <span class="prob-nivel is-${nivel.clase}">${escape(nivel.texto)}</span>
    </div>
    <p class="note">
      ${prob.formatoPorcentaje(resultado.p)} por sobre. Para llegar a un 50 % de posibilidades
      de tenerla harían falta unos <b>${Math.ceil(resultado.sobresPara50)}</b> sobres.
    </p>
    <ul class="prob-vias">${vias}</ul>
    <p class="note">
      En esta colección hay <b>${mismaRareza}</b> ${mismaRareza === 1 ? 'carta' : 'cartas'} de rareza ${escape(carta.rarity)}${
        cardCount?.reverse ? ` y <b>${cardCount.reverse}</b> con versión reverse` : ''}.
      ${resultado.nota ? escape(resultado.nota) : ''}
    </p>
    <p class="note aviso">
      Es una estimación: The Pokémon Company no publica las probabilidades de los sobres.
      El reparto por rareza sale de recuentos de la comunidad (miles de sobres abiertos);
      cuántas cartas comparten rareza sí es un dato exacto.
    </p>`;
}

/** Deja la rejilla de la colección al día tras tocar cantidades en la ficha. */
function sincronizarTarjeta(id) {
  const fig = $(`#set-grid .carta[data-id="${CSS.escape(id)}"]`);
  const card = setActual?.cards?.find((c) => c.id === id);
  if (fig && card) refrescarTarjeta(fig, card);
}

function resumenTcgplayer(tp) {
  const variante = Object.entries(tp).find(([k, v]) => typeof v === 'object' && v && k !== 'updated');
  if (!variante) return 'sin datos';
  const [nombre, datos] = variante;
  const precio = datos.marketPrice ?? datos.midPrice ?? datos.lowPrice;
  return precio != null ? `${api.formatoDolares(precio)} (${nombre})` : 'sin datos';
}

/* ────────────────────────────── mi colección ──────────────────────────── */

function renderMia() {
  const cartas = store.listaCartas();
  const { valor, faltan } = store.valorTotal();

  $('#stat-valor').textContent = euros(valor);
  $('#stat-unidades').textContent = store.cuantasUnidades();
  $('#stat-distintas').textContent = store.cuantasDistintas();
  $('#stat-sets').textContent = store.setsConCartas().length;

  const aviso = $('#mia-aviso');
  const pendientes = precios.pendientes().length;
  if (faltan) {
    aviso.textContent = `${plural(faltan, 'carta', 'cartas')} sin precio conocido: no suman al total.`;
    aviso.hidden = false;
  } else if (pendientes) {
    aviso.textContent = `${plural(pendientes, 'carta', 'cartas')} con el precio sin comprobar hoy. Toca «Actualizar precios».`;
    aviso.hidden = false;
  } else {
    aviso.hidden = true;
  }

  $('#mia-empty').hidden = cartas.length > 0;
  const lista = $('#mia-list');
  lista.innerHTML = '';
  if (!cartas.length) return;

  const orden = $('#mia-orden').value;
  const ordenadas = [...cartas].sort((a, b) => {
    if (orden === 'nombre') return a.name.localeCompare(b.name, 'es');
    if (orden === 'set') return (a.setName || '').localeCompare(b.setName || '', 'es')
      || Number(a.localId) - Number(b.localId);
    if (orden === 'reciente') return b.at - a.at;
    return store.valorCarta(b).valor - store.valorCarta(a).valor;
  });

  for (const carta of ordenadas) {
    lista.append(filaColeccion(carta));
  }
}

function filaColeccion(carta) {
  const img = api.imagenCarta(carta.image, 'low');
  const n = store.total(carta);
  const { valor, faltan } = store.valorCarta(carta);
  const detalle = api.VARIANTES
    .filter((v) => carta.variantes?.[v.key])
    .map((v) => `${carta.variantes[v.key]} ${v.label.toLowerCase()}`)
    .join(' · ');

  const fila = document.createElement('button');
  fila.className = 'fila';
  fila.innerHTML = `
    ${img
      ? `<img src="${escape(img)}" alt="" loading="lazy">`
      : '<span class="fila-blank">🎴</span>'}
    <span class="fila-info">
      <span class="fila-title">${escape(carta.name)}</span>
      <span class="fila-meta">${escape(carta.setName || '')} · ${escape(carta.localId)}</span>
      <span class="fila-meta">${escape(detalle)}</span>
    </span>
    <span class="fila-valor">
      <b>${faltan && !valor ? '—' : euros(valor)}</b>
      <small>${n} ud.</small>
    </span>`;
  fila.addEventListener('click', () => abrirCarta(carta.id));
  return fila;
}

/* ───────────────────────── actualizar precios ─────────────────────────── */

async function actualizarPrecios(todos = false) {
  if (actualizando) return;

  const ids = todos
    ? store.listaCartas().map((c) => c.id)
    : precios.pendientes();

  if (!ids.length) {
    toast('Los precios ya están al día.');
    return;
  }

  actualizando = true;
  const caja = $('#mia-progreso');
  const barra = $('#precios-bar');
  const texto = $('#precios-texto');
  caja.hidden = false;
  barra.style.width = '0%';
  texto.textContent = `Actualizando 0 de ${ids.length}…`;

  try {
    const res = await precios.actualizar(store.get().lang, ids, (hechas, total) => {
      barra.style.width = `${Math.round((hechas / total) * 100)}%`;
      texto.textContent = `Actualizando ${hechas} de ${total}…`;
    });
    caja.hidden = true;
    renderMia();
    actualizarProgresoSet();
    if (res.cancelado) toast('Actualización parada.');
    else if (res.fallos) toast(`Precios listos. ${plural(res.fallos, 'carta', 'cartas')} no se pudieron consultar.`);
    else toast('Precios actualizados.');
  } catch (e) {
    caja.hidden = true;
    renderMia();
    toast(e.message);
  } finally {
    actualizando = false;
  }
}

/* ──────────────────────────────── buscar ─────────────────────────────── */

async function buscar(evento) {
  evento?.preventDefault();
  const texto = $('#buscar-input').value.trim();
  const resultados = $('#buscar-results');
  const vacio = $('#buscar-vacio');
  const cargando = $('#buscar-loading');

  vacio.hidden = true;
  if (texto.length < 2) {
    toast('Escribe al menos dos letras.');
    return;
  }

  resultados.innerHTML = '';
  cargando.hidden = false;
  $('#buscar-input').blur();

  try {
    const cartas = await api.buscarCartas(store.get().lang, texto);
    cargando.hidden = true;
    vacio.hidden = cartas.length > 0;
    for (const carta of cartas) resultados.append(filaBusqueda(carta));
  } catch (e) {
    cargando.hidden = true;
    toast(e.message);
  }
}

function filaBusqueda(carta) {
  const img = api.imagenCarta(carta.image, 'low');
  const n = store.unidades(carta.id);
  // El id de una carta es "set-numero": basta para saber de qué colección es
  // sin pedir la carta entera solo para pintar una fila.
  const setId = carta.id.slice(0, carta.id.lastIndexOf('-'));

  const fila = document.createElement('button');
  fila.className = `fila${n ? ' is-mine' : ''}`;
  fila.innerHTML = `
    ${img
      ? `<img src="${escape(img)}" alt="" loading="lazy">`
      : '<span class="fila-blank">🎴</span>'}
    <span class="fila-info">
      <span class="fila-title">${escape(carta.name)}</span>
      <span class="fila-meta">${escape(setId)} · ${escape(carta.localId)}</span>
    </span>
    ${n ? `<span class="fila-valor"><b>✓</b><small>${n} ud.</small></span>` : ''}`;
  fila.addEventListener('click', () => abrirCarta(carta.id));
  return fila;
}

/* ─────────────────────────────── ajustes ─────────────────────────────── */

function hydrateAjustes() {
  const { lang, referencia } = store.get();
  $('#ajustes-lang').value = lang;
  $('#ajustes-ref').value = referencia;
  $('#ref-nota').textContent = api.REFERENCIAS.find((r) => r.key === referencia)?.note || '';
}

function cambiarIdioma(lang) {
  store.set({ lang });
  api.olvidarCache();
  setActual = null;
  $('#series-list').innerHTML = '';
  cargarSeries(true);
  toast('Idioma cambiado. Tu colección sigue intacta.');
}

function copiarBackup() {
  const texto = store.exportar();
  navigator.clipboard?.writeText(texto)
    .then(() => toast('Copia copiada. Pégala donde quieras guardarla.'))
    .catch(() => {
      $('#backup-box').hidden = false;
      $('#backup-text').value = texto;
      toast('No se ha podido copiar sola: cópiala del cuadro de texto.');
    });
}

function restaurarBackup() {
  const texto = $('#backup-text').value.trim();
  if (!texto) {
    toast('Pega antes una copia en el cuadro.');
    return;
  }
  try {
    store.importar(texto);
    updateCounts();
    renderMia();
    $('#series-list').innerHTML = '';
    cargarSeries(true);
    toast('Colección restaurada.');
  } catch (e) {
    toast(e.message);
  }
}

/* ──────────────────────────────── eventos ────────────────────────────── */

function wireEvents() {
  $('#setup-go').addEventListener('click', () => {
    store.set({ lang: $('#setup-lang').value, onboarded: true });
    $('#view-setup').hidden = true;
    $('#app').hidden = false;
    cargarSeries();
  });

  $$('.tab').forEach((tab) => {
    tab.addEventListener('click', () => showView(tab.dataset.view));
  });

  $('#sets-refresh').addEventListener('click', () => cargarSeries(true));
  $('#set-back').addEventListener('click', () => {
    showView('sets');
    // Al volver, los contadores de cada colección pueden haber cambiado.
    $$('.serie-sets[data-cargado]').forEach((caja) => {
      const sets = caja.__sets;
      if (sets) renderSets(caja, sets);
    });
  });

  $$('#set-filtro button').forEach((boton) => {
    boton.addEventListener('click', () => {
      filtroSet = boton.dataset.value;
      $$('#set-filtro button').forEach((b) => b.classList.toggle('is-active', b === boton));
      renderSetGrid();
    });
  });

  $('#set-rapido').addEventListener('change', (e) => {
    modoRapido = e.target.checked;
    $('#set-rapido-nota').hidden = !modoRapido;
    $('#set-grid').classList.toggle('is-rapido', modoRapido);
  });

  $('#mia-orden').addEventListener('change', renderMia);
  $('#mia-precios').addEventListener('click', () => actualizarPrecios(false));
  $('#precios-cancelar').addEventListener('click', () => precios.cancelar());

  $('#buscar-form').addEventListener('submit', buscar);

  $('#ajustes-lang').addEventListener('change', (e) => cambiarIdioma(e.target.value));
  $('#ajustes-ref').addEventListener('change', (e) => {
    store.set({ referencia: e.target.value });
    hydrateAjustes();
    renderMia();
    actualizarProgresoSet();
  });
  $('#ajustes-precios').addEventListener('click', () => {
    showView('mia');
    actualizarPrecios(true);
  });
  $('#ajustes-olvidar').addEventListener('click', () => {
    store.olvidarPrecios();
    renderMia();
    toast('Precios olvidados. Se volverán a pedir cuando quieras.');
  });

  $('#backup-copy').addEventListener('click', copiarBackup);
  $('#backup-show').addEventListener('click', () => {
    const caja = $('#backup-box');
    caja.hidden = !caja.hidden;
    if (!caja.hidden) $('#backup-text').value = store.exportar();
  });
  $('#backup-restore').addEventListener('click', restaurarBackup);

  $('#reset-all').addEventListener('click', () => {
    if (!confirm('¿Seguro? Se borra tu colección entera de este teléfono.')) return;
    store.borrarTodo();
    updateCounts();
    location.reload();
  });

  // Cerrar la ficha: fondo, botones de cerrar, arrastre, Escape y volver atrás.
  document.addEventListener('click', (e) => {
    if (e.target.closest('[data-close-carta]')) cerrarCarta();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !$('#carta-sheet').hidden) cerrarCarta();
  });
  window.addEventListener('popstate', () => {
    // Un aviso que hemos provocado nosotros al cerrar ya está atendido.
    if (popsPropios > 0) {
      popsPropios--;
      return;
    }
    if (!$('#carta-sheet').hidden) cerrarCarta(true);
  });
  wireArrastreHoja();
}

init();
