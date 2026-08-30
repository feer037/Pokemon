import * as api from './api.js';
import * as store from './store.js';
import * as precios from './precios.js';
import * as prob from './probabilidad.js';

const VERSION = '1.1.0';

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
  mostrarMandosSet(true);
  $('#set-name').textContent = 'Cargando…';
  $('#set-sub').textContent = '';
  $('#set-logo').hidden = true;

  try {
    setActual = await api.getSet(store.get().lang, id);
    $('#set-loading').hidden = true;
    renderSetCabecera();
    renderSetGrid();
  } catch (e) {
    $('#set-loading').hidden = true;
    // Sin cartas, la barra de progreso y los filtros no dicen nada: estorban.
    mostrarMandosSet(false);
    $('#set-name').textContent = 'No se ha podido abrir';
    $('#set-sub').textContent = `${e.message} Vuelve atrás y prueba otra vez.`;
  }
}

/** Oculta progreso y filtros cuando no hay colección que enseñar. */
function mostrarMandosSet(visible) {
  $('.progreso').hidden = !visible;
  $('.set-mandos').hidden = !visible;
  if (!visible) $('#set-rapido-nota').hidden = true;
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
    ${img
      ? `<img src="${escape(img)}" alt="${escape(card.name)}" loading="lazy" decoding="async">`
      : `<span class="carta-blank">🎴<small>${escape(card.localId)}</small></span>`}
    ${n ? `<span class="carta-check">${n > 1 ? `×${n}` : '✓'}</span>` : ''}
    <button class="carta-info" aria-label="Ver ficha de ${escape(card.name)}">ⓘ</button>
    <figcaption>
      <span class="carta-num">${escape(card.localId)}</span>
      <span class="carta-name">${escape(card.name)}</span>
    </figcaption>`;

  fig.querySelector('.carta-info').addEventListener('click', (e) => {
    e.stopPropagation();
    abrirCarta(card.id);
  });

  fig.addEventListener('click', () => {
    if (!modoRapido) {
      abrirCarta(card.id);
      return;
    }
    const ahora = store.alternar({ ...card, setId: setActual.id, setName: setActual.name });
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
    fig.append(span);
  } else check?.remove();
}

/** Al marcar una carta suelta se pide su precio en segundo plano, sin ruido. */
function pedirPrecioSuelto(id) {
  if (!store.precioCaducado(id)) return;
  api.getCard(store.get().lang, id)
    .then((carta) => {
      store.setPrecio(id, carta?.pricing || null);
      actualizarProgresoSet();
    })
    .catch(() => { /* ya se pedirá al actualizar precios */ });
}

/* ─────────────────────────── ficha de la carta ────────────────────────── */

async function abrirCarta(id) {
  const sheet = $('#carta-sheet');
  const body = $('#carta-body');
  cartaAbierta = null;
  body.innerHTML = '<p class="placeholder"><span class="spinner"></span> Cargando carta…</p>';
  abrirHoja();

  try {
    const carta = await api.getCard(store.get().lang, id);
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

  const filasVariantes = variantesDe(carta).map((v) => {
    const precio = api.precioEuros(carta.pricing, v.key, referencia);
    const n = store.getCarta(carta.id)?.variantes?.[v.key] || 0;
    return `
      <div class="variante" data-variante="${v.key}">
        <div class="variante-info">
          <b>${v.label}${v.aprox && precio != null ? ' <span class="pill">aprox.</span>' : ''}</b>
          <span>${precio != null ? euros(precio) : 'sin precio'}</span>
        </div>
        <div class="stepper">
          <button class="menos" aria-label="Quitar una">−</button>
          <output>${n}</output>
          <button class="mas" aria-label="Añadir una">+</button>
        </div>
      </div>`;
  }).join('');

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
        <h2>${escape(carta.name)}</h2>
        <p class="note">
          ${escape(carta.set?.name || '')} · ${escape(carta.localId)}${carta.set?.cardCount?.official ? `/${carta.set.cardCount.official}` : ''}
          ${meta ? ` · ${escape(meta)}` : ''}
        </p>
        ${carta.illustrator ? `<p class="note">Ilustración de ${escape(carta.illustrator)}</p>` : ''}

        <h3>¿Cuántas tienes?</h3>
        <div class="variantes">${filasVariantes}</div>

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

  const lang = store.get().lang;
  let resultado;
  let mismaRareza = 0;
  let cardCount;

  try {
    const [set, cuantas] = await Promise.all([
      api.getSet(lang, carta.set.id),
      api.contarPorRareza(lang, carta.set.id, carta.rarity),
    ]);
    cardCount = set.cardCount;
    mismaRareza = cuantas;
    resultado = prob.calcular({
      rareza: carta.rarity,
      mismaRareza: cuantas,
      cardCount: set.cardCount,
      tieneReverse: Boolean(carta.variants?.reverse),
    });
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
