// Acceso a la API de TCGdex (https://api.tcgdex.net/v2).
//
// Es la única API pública que devuelve las cartas *en español*: mismo id que en
// inglés, pero nombre, textos e imagen localizados. No pide clave, así que la
// app no necesita configuración ninguna para empezar.
//
// Los precios vienen dentro de la propia carta, en `pricing`: Cardmarket en
// euros (el mercado europeo, que es el que le sirve a quien colecciona aquí) y
// TCGplayer en dólares. Solo aparecen en la carta completa, no en los listados.

const BASE = 'https://api.tcgdex.net/v2';

/** Idiomas en los que TCGdex publica cartas, con su nombre en castellano. */
export const IDIOMAS = [
  { code: 'es', name: 'Español (España)' },
  { code: 'es-mx', name: 'Español (Latinoamérica)' },
  { code: 'en', name: 'Inglés' },
  { code: 'fr', name: 'Francés' },
  { code: 'it', name: 'Italiano' },
  { code: 'de', name: 'Alemán' },
  { code: 'pt', name: 'Portugués' },
  { code: 'pt-br', name: 'Portugués (Brasil)' },
  { code: 'nl', name: 'Neerlandés' },
  { code: 'pl', name: 'Polaco' },
  { code: 'ru', name: 'Ruso' },
  { code: 'ja', name: 'Japonés' },
  { code: 'ko', name: 'Coreano' },
  { code: 'zh-tw', name: 'Chino tradicional' },
  { code: 'zh-cn', name: 'Chino simplificado' },
  { code: 'id', name: 'Indonesio' },
  { code: 'th', name: 'Tailandés' },
];

export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}

/**
 * Caché en memoria de las respuestas. Series y colecciones no cambian de un
 * minuto para otro y el usuario entra y sale de ellas constantemente; sin esto
 * cada vuelta atrás sería otra petición.
 */
const memo = new Map();

async function get(lang, path, params = {}, cachear = true) {
  const url = new URL(`${BASE}/${lang}${path}`);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, v);
  }
  const key = url.toString();
  if (cachear && memo.has(key)) return memo.get(key);

  let res;
  try {
    res = await fetch(key, { headers: { accept: 'application/json' } });
  } catch {
    throw new ApiError('Sin conexión. Revisa tu internet.', 0);
  }

  if (res.status === 404) throw new ApiError('Eso no existe en TCGdex.', 404);
  if (res.status === 429) throw new ApiError('Demasiadas peticiones. Espera unos segundos.', 429);
  if (!res.ok) throw new ApiError(`TCGdex devolvió un error (${res.status}).`, res.status);

  const data = await res.json();
  if (cachear) memo.set(key, data);
  return data;
}

/** Olvida lo cacheado. Se usa al cambiar de idioma: cambia todo el catálogo. */
export const olvidarCache = () => memo.clear();

/* ─────────────────────────────── catálogo ─────────────────────────────── */

export const getSeries = (lang) => get(lang, '/series');

export const getSerie = (lang, id) => get(lang, `/series/${encodeURIComponent(id)}`);

export const getSet = (lang, id) => get(lang, `/sets/${encodeURIComponent(id)}`);

// Sin caché: esta es la única llamada que trae el precio, y el precio es
// justo lo que cambia. Cachearla dejaría "Actualizar precios" pidiendo
// siempre la misma respuesta del día en que se abrió la app, por mucho que
// el precio guardado hubiera caducado.
export const getCard = (lang, id) => get(lang, `/cards/${encodeURIComponent(id)}`, {}, false);

/**
 * Busca cartas por nombre. El filtro de TCGdex es "contiene", sin distinguir
 * mayúsculas, así que con teclear un trozo del nombre basta. Se pagina porque
 * un nombre común como "pikachu" devuelve cientos de resultados.
 */
export const buscarCartas = (lang, nombre, page = 1) =>
  get(lang, '/cards', {
    name: nombre,
    'pagination:page': page,
    'pagination:itemsPerPage': 60,
  });

/**
 * Cuántas cartas de una rareza concreta tiene una colección.
 *
 * Es la mitad exacta del cálculo de probabilidades: la tasa por rareza es una
 * estimación, pero "cuántas Raras Dobles hay en este set" es un dato duro. El
 * motor de filtros de TCGdex acepta claves anidadas (`set.id`) y combina varios
 * filtros, así que sale en una sola petición.
 */
export const contarPorRareza = (lang, setId, rareza) =>
  get(lang, '/cards', { 'set.id': `eq:${setId}`, rarity: `eq:${rareza}` })
    .then((cartas) => (Array.isArray(cartas) ? cartas.length : 0));

/* ──────────────────────────────── imágenes ────────────────────────────── */

// Las URLs de TCGdex vienen sin extensión a propósito: se elige al construirla.
// webp pesa bastante menos que png y mantiene el fondo transparente.

export const imagenCarta = (base, calidad = 'low', ext = 'webp') =>
  (base ? `${base}/${calidad}.${ext}` : null);

export const imagenSet = (base, ext = 'webp') => (base ? `${base}.${ext}` : null);

/* ──────────────────────────────── precios ─────────────────────────────── */

/**
 * Variantes de una carta. Cardmarket solo separa precio normal y holo: el
 * reverse y la primera edición no tienen precio propio ahí, así que heredan el
 * de la carta normal y la ficha lo advierte en vez de inventarse una cifra.
 */
export const VARIANTES = [
  { key: 'normal', label: 'Normal', cm: '' },
  { key: 'reverse', label: 'Reverse', cm: '', aprox: true },
  { key: 'holo', label: 'Holo', cm: '-holo' },
  { key: 'firstEdition', label: '1.ª edición', cm: '', aprox: true },
];

/** Cifras de Cardmarket que la app sabe usar como precio de referencia. */
export const REFERENCIAS = [
  { key: 'trend', label: 'Precio de tendencia', note: 'Lo que Cardmarket estima que vale hoy. Es la cifra habitual.' },
  { key: 'avg30', label: 'Media de 30 días', note: 'Más estable: suaviza los picos de una carta recién salida.' },
  { key: 'avg', label: 'Media histórica', note: 'La media de todas las ventas registradas.' },
  { key: 'low', label: 'Precio mínimo', note: 'La copia más barata a la venta. Una valoración conservadora.' },
];

/**
 * Precio en euros de una variante concreta.
 *
 * Cae en cascada porque no todas las cartas tienen todas las cifras: una
 * recién salida puede no tener aún media de 30 días, y una muy antigua puede
 * tener solo mínimo. Devolver null antes de tiempo dejaría a cero cartas que
 * sí valen algo.
 */
export function precioEuros(pricing, variante = 'normal', referencia = 'trend') {
  const cm = pricing?.cardmarket;
  if (!cm) return null;

  const sufijo = VARIANTES.find((v) => v.key === variante)?.cm ?? '';
  const orden = [referencia, 'trend', 'avg30', 'avg7', 'avg', 'low'];

  for (const campo of orden) {
    const valor = cm[`${campo}${sufijo}`];
    if (typeof valor === 'number' && valor > 0) return valor;
  }

  // Una holo sin precio de holo vale al menos lo que la normal.
  if (sufijo) return precioEuros(pricing, 'normal', referencia);
  return null;
}

export const formatoEuros = (n) => new Intl.NumberFormat('es-ES', {
  style: 'currency',
  currency: 'EUR',
}).format(n || 0);

export const formatoDolares = (n) => new Intl.NumberFormat('es-ES', {
  style: 'currency',
  currency: 'USD',
}).format(n || 0);

/** Enlace a la búsqueda de esa carta en Cardmarket, para comprar o contrastar. */
export const enlaceCardmarket = (nombre) =>
  `https://www.cardmarket.com/es/Pokemon/Products/Search?searchString=${encodeURIComponent(nombre)}`;
