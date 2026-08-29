// Persistencia local. Todo vive en localStorage: no hay servidor ni cuenta, la
// colección no sale del teléfono. Safari puede lanzar al escribir (modo
// privado, almacenamiento lleno), así que cada acceso va protegido.

import { VARIANTES, precioEuros } from './api.js';

const KEY = 'micoleccion.v1';

/** Cuánto vale un precio guardado antes de volver a preguntarlo. */
export const PRECIO_TTL = 24 * 60 * 60 * 1000;

const DEFAULTS = {
  lang: 'es',
  referencia: 'trend',
  onboarded: false,

  // cardId -> { id, localId, name, image, setId, setName, rarity,
  //             variantes: { normal, reverse, holo, firstEdition }, at }
  cartas: {},

  // cardId -> { pricing, at }  — copia de los precios, para poder ver el valor
  // de la colección sin conexión y sin repreguntar en cada arranque.
  precios: {},
};

const vaciasVariantes = () => ({ normal: 0, reverse: 0, holo: 0, firstEdition: 0 });

function read() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return structuredClone(DEFAULTS);
    return hydrate(JSON.parse(raw));
  } catch {
    return structuredClone(DEFAULTS);
  }
}

/** Completa lo guardado con los valores por defecto que le falten. */
function hydrate(parsed) {
  const base = structuredClone(DEFAULTS);
  const next = { ...base, ...parsed };
  next.cartas = parsed?.cartas && typeof parsed.cartas === 'object' ? parsed.cartas : {};
  next.precios = parsed?.precios && typeof parsed.precios === 'object' ? parsed.precios : {};
  for (const carta of Object.values(next.cartas)) {
    carta.variantes = { ...vaciasVariantes(), ...(carta.variantes || {}) };
  }
  return next;
}

let state = read();

function persist() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    // Sin almacenamiento la app sigue siendo usable durante la sesión.
  }
}

export const get = () => state;

export function set(patch) {
  state = { ...state, ...patch };
  persist();
  return state;
}

/* ─────────────────────────────── colección ────────────────────────────── */

export const getCarta = (id) => state.cartas[id] || null;

export const tengo = (id) => total(state.cartas[id]) > 0;

/** Unidades de una carta sumando todas sus variantes. */
export function total(entrada) {
  if (!entrada) return 0;
  return VARIANTES.reduce((suma, v) => suma + (entrada.variantes?.[v.key] || 0), 0);
}

export const unidades = (id) => total(state.cartas[id]);

/**
 * Cambia cuántas copias tienes de una variante. Al llegar a cero en todas, la
 * carta se borra del todo: una entrada a cero no es "tengo cero", es no tenerla,
 * y dejarla ensuciaría los recuentos y la copia de seguridad.
 */
export function setVariante(carta, variante, cantidad) {
  const n = Math.max(0, Math.min(999, Math.round(cantidad) || 0));
  const id = carta.id;
  const entrada = state.cartas[id] || {
    id,
    localId: carta.localId,
    name: carta.name,
    image: carta.image ?? null,
    setId: carta.setId ?? carta.set?.id ?? null,
    setName: carta.setName ?? carta.set?.name ?? '',
    rarity: carta.rarity ?? '',
    variantes: vaciasVariantes(),
    at: Date.now(),
  };

  entrada.variantes = { ...vaciasVariantes(), ...entrada.variantes, [variante]: n };
  entrada.at = Date.now();

  // Datos que quizá no teníamos cuando se guardó desde una rejilla.
  if (carta.rarity && !entrada.rarity) entrada.rarity = carta.rarity;
  if (carta.image && !entrada.image) entrada.image = carta.image;

  if (total(entrada) === 0) delete state.cartas[id];
  else state.cartas[id] = entrada;

  persist();
  return total(entrada);
}

/** Alterna "la tengo" con una copia normal. Es el gesto del modo rápido. */
export function alternar(carta) {
  if (tengo(carta.id)) {
    delete state.cartas[carta.id];
    persist();
    return false;
  }
  setVariante(carta, 'normal', 1);
  return true;
}

export const listaCartas = () => Object.values(state.cartas);

export const cuantasDistintas = () => Object.keys(state.cartas).length;

export const cuantasUnidades = () => listaCartas().reduce((s, c) => s + total(c), 0);

/** Cartas distintas que tienes de una colección concreta. */
export const tengoDeSet = (setId) =>
  listaCartas().filter((c) => c.setId === setId).length;

/** Colecciones en las que tienes algo, para no listar en Ajustes las vacías. */
export const setsConCartas = () => {
  const mapa = new Map();
  for (const carta of listaCartas()) {
    if (!carta.setId) continue;
    const previo = mapa.get(carta.setId) || { id: carta.setId, name: carta.setName, cartas: 0 };
    previo.cartas += 1;
    mapa.set(carta.setId, previo);
  }
  return [...mapa.values()];
};

export function borrarCarta(id) {
  delete state.cartas[id];
  persist();
}

/* ──────────────────────────────── precios ─────────────────────────────── */

export const getPrecio = (id) => state.precios[id] || null;

export function setPrecio(id, pricing) {
  state.precios[id] = { pricing: pricing || null, at: Date.now() };
  persist();
}

export const precioCaducado = (id) => {
  const guardado = state.precios[id];
  return !guardado || Date.now() - guardado.at > PRECIO_TTL;
};

/** Cartas de la colección cuyo precio conviene volver a pedir. */
export const cartasSinPrecioFresco = () =>
  listaCartas().filter((c) => precioCaducado(c.id)).map((c) => c.id);

/**
 * Valor de una carta: cada variante por su precio y por cuántas tengas.
 * Devuelve también si falta algún precio, para poder decirlo en vez de dar por
 * bueno un total incompleto.
 */
export function valorCarta(entrada, referencia = state.referencia) {
  const pricing = state.precios[entrada.id]?.pricing;
  let valor = 0;
  let faltan = 0;

  for (const v of VARIANTES) {
    const n = entrada.variantes?.[v.key] || 0;
    if (!n) continue;
    const precio = precioEuros(pricing, v.key, referencia);
    if (precio == null) faltan += n;
    else valor += precio * n;
  }

  return { valor, faltan };
}

/** Valor de toda la colección, o de las cartas que se le pasen. */
export function valorTotal(cartas = listaCartas()) {
  let valor = 0;
  let faltan = 0;
  for (const carta of cartas) {
    const r = valorCarta(carta);
    valor += r.valor;
    faltan += r.faltan;
  }
  return { valor, faltan };
}

/* ─────────────────────── copia de seguridad ─────────────────────── */

export const exportar = () =>
  JSON.stringify({ app: 'micoleccion', version: 1, data: state }, null, 2);

/**
 * Restaura una copia. Los precios no se restauran: ocupan mucho y caducan en un
 * día, así que se vuelven a pedir solos. Lo que importa es qué cartas tienes.
 */
export function importar(texto) {
  let payload;
  try {
    payload = JSON.parse(texto);
  } catch {
    throw new Error('Eso no es una copia válida: no se entiende el texto.');
  }

  const data = payload?.data ?? payload;
  if (!data || typeof data !== 'object') throw new Error('La copia está vacía o dañada.');
  if (!data.cartas) throw new Error('El archivo no parece una copia de Mi Colección.');

  state = hydrate({ ...state, ...data, precios: state.precios });
  persist();
  return state;
}

export function borrarTodo() {
  try {
    localStorage.removeItem(KEY);
  } catch { /* nada que borrar */ }
  state = structuredClone(DEFAULTS);
}

/** Tira los precios guardados sin tocar la colección. */
export function olvidarPrecios() {
  state.precios = {};
  persist();
}
