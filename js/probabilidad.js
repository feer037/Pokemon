// ¿Qué probabilidad hay de que una carta concreta salga en un sobre?
//
// AVISO IMPORTANTE, y por eso está escrito aquí arriba: The Pokémon Company
// **no publica** las probabilidades de los sobres físicos. No hay ningún dato
// oficial que consultar, ni TCGdex ni nadie lo tiene. Todo lo que circula son
// recuentos de la comunidad: gente y tiendas que abren miles de sobres y
// publican cuántas veces salió cada cosa.
//
// Así que esto es una *estimación*, y la app lo dice cada vez que enseña un
// número. Lo que sí es dato real y exacto es la otra mitad del cálculo: cuántas
// cartas de esa misma rareza tiene la colección, que se cuenta preguntándoselo
// a TCGdex.
//
// El método es el mismo que usan las propias tiendas cuando publican el dato de
// "una carta concreta":
//
//     P(esta carta) = P(que el sobre traiga esa rareza) / (cartas de esa rareza)
//
// Con los números de TCGplayer para Escarlata y Púrpura: una Ultra Rara sale en
// 1 de cada 15 sobres y el set tiene ~21, así que una en concreto sale 1 de cada
// 309 sobres. Es exactamente lo que da esta fórmula, que es la comprobación de
// que el modelo reproduce lo publicado.

import { canonica } from './rarezas.js';

/**
 * Probabilidad de que un sobre traiga *algo* de esa rareza.
 *
 * Fuentes: el muestreo de 1.728 sobres de TCGplayer para la era Escarlata y
 * Púrpura (Rara Ilustración 7,52 %, Rara Ilustración Especial 3,01 %, Rara
 * Híper 1,85 %), las cifras habituales de 1 de cada 7 para las Raras Dobles y
 * 1 de cada 15 para las Ultra Raras, y el clásico "1 de cada 3 sobres trae una
 * holo" de las series antiguas.
 *
 * Son medias de la era, no de cada colección: un set concreto puede ir algo
 * mejor o peor. Sirven para decidir si una carta es fácil o imposible, no para
 * apostar.
 */
const TASAS = {
  // La rara garantizada del sobre, repartida entre lo que puede tocar.
  'Rare': 0.63,
  'Rare Holo': 0.33,
  'Holo Rare': 0.33,
  'Holo Rare V': 0.13,
  'Holo Rare VMAX': 0.06,
  'Holo Rare VSTAR': 0.06,
  'Double rare': 0.143,
  'Ultra Rare': 0.067,
  'Illustration rare': 0.075,
  'Special illustration rare': 0.030,
  'Hyper rare': 0.0185,
  'Mega Hyper Rare': 0.0008,
  'Secret Rare': 0.02,
  'ACE SPEC Rare': 0.05,
  'Radiant Rare': 0.055,
  'Amazing Rare': 0.055,
  'Shiny rare': 0.03,
  'Shiny rare V': 0.02,
  'Shiny rare VMAX': 0.01,
  'Shiny Ultra Rare': 0.01,
  'Black White Rare': 0.005,
  'LEGEND': 0.015,
  'Rare PRIME': 0.03,
  'Rare Holo LV.X': 0.02,
  'Full Art Trainer': 0.03,
  'Classic Collection': 0.01,
};

/**
 * Rarezas que no salen de sobres: promos (regalos, torneos, cajas) y las de
 * Pokémon TCG Pocket, que es otro juego. Decirlo es más útil que dar un número.
 */
const FUERA_DE_SOBRE = new Set([
  'Promo', 'None',
  'One Star', 'Two Star', 'Three Star', 'Crown',
  'One Diamond', 'Two Diamond', 'Three Diamond', 'Four Diamond',
  'One Shiny', 'Two Shiny', 'Three Shiny',
]);

/**
 * Cómo es un sobre. El moderno son 10 cartas: 4 comunes, 3 infrecuentes, 1
 * reverse, 1 rara garantizada y una energía. Los de antes de que existiera el
 * reverse (2002) eran 11 cartas con 7 comunes y ninguna reverse.
 *
 * Que una colección tenga reverse o no se sabe de verdad, mirando su recuento
 * en TCGdex, en vez de suponerlo por la fecha.
 */
const SOBRE_MODERNO = { comunes: 4, infrecuentes: 3, reverse: 1, raras: 1 };
const SOBRE_CLASICO = { comunes: 7, infrecuentes: 3, reverse: 0, raras: 1 };

export const sobreDe = (cardCount) =>
  ((cardCount?.reverse || 0) > 0 ? SOBRE_MODERNO : SOBRE_CLASICO);

/** Une probabilidades independientes: la de que salga por alguna de las vías. */
const alMenosUna = (ps) => 1 - ps.reduce((resto, p) => resto * (1 - p), 1);

/**
 * Calcula la probabilidad de que una carta salga al abrir un sobre.
 *
 * @param {object} opciones
 * @param {string} opciones.rareza      rareza tal cual la da TCGdex (traducida)
 * @param {number} opciones.mismaRareza cuántas cartas de esa rareza hay en la colección
 * @param {object} opciones.cardCount   recuentos de la colección (total, reverse…)
 * @param {boolean} opciones.tieneReverse si esta carta existe en versión reverse
 * @returns {{p: number, unoDeCada: number, sobresPara50: number, vias: Array, nota: string|null}|null}
 *          null si no hay forma honesta de estimarlo
 */
export function calcular({ rareza, mismaRareza, cardCount, tieneReverse }) {
  const clave = canonica(rareza);

  if (clave && FUERA_DE_SOBRE.has(clave)) {
    return { fueraDeSobre: true };
  }

  const sobre = sobreDe(cardCount);
  const vias = [];

  // Vía 1: el hueco que le corresponde a su rareza.
  if (mismaRareza > 0) {
    if (clave === 'Common') {
      // Las cartas de un sobre no se repiten, así que salen tantas comunes
      // distintas como huecos: la probabilidad es huecos entre comunes.
      vias.push({ nombre: 'En los huecos de comunes', p: Math.min(1, sobre.comunes / mismaRareza) });
    } else if (clave === 'Uncommon') {
      vias.push({ nombre: 'En los huecos de infrecuentes', p: Math.min(1, sobre.infrecuentes / mismaRareza) });
    } else if (clave && TASAS[clave] !== undefined) {
      vias.push({
        nombre: `En el hueco de carta rara (${rareza})`,
        p: Math.min(1, (TASAS[clave] * sobre.raras) / mismaRareza),
      });
    }
  }

  // Vía 2: el hueco de reverse, que puede tocarle a casi cualquier carta.
  const conReverse = cardCount?.reverse || 0;
  if (tieneReverse && sobre.reverse && conReverse > 0) {
    vias.push({ nombre: 'En el hueco de reverse', p: Math.min(1, sobre.reverse / conReverse) });
  }

  if (!vias.length) return null;

  const p = alMenosUna(vias.map((v) => v.p));
  if (!(p > 0)) return null;

  return {
    p,
    unoDeCada: 1 / p,
    // Cuántos sobres hacen falta para que sea más probable tenerla que no.
    sobresPara50: Math.log(0.5) / Math.log(1 - p),
    vias,
    nota: clave ? null : 'Rareza no reconocida: solo se cuenta el hueco de reverse.',
  };
}

/** "1 de cada 87 sobres", redondeado a algo que se pueda leer. */
export function formatoUnoDeCada(n) {
  if (!Number.isFinite(n)) return '—';
  if (n < 1.5) return 'casi seguro en cada sobre';
  const redondeado = n < 10 ? Math.round(n * 10) / 10 : Math.round(n);
  return `1 de cada ${new Intl.NumberFormat('es-ES').format(redondeado)} sobres`;
}

export function formatoPorcentaje(p) {
  const pct = p * 100;
  const decimales = pct >= 10 ? 0 : pct >= 1 ? 1 : 2;
  return `${new Intl.NumberFormat('es-ES', {
    minimumFractionDigits: decimales,
    maximumFractionDigits: decimales,
  }).format(pct)} %`;
}

/** Etiqueta corta para pintar de un vistazo lo difícil que es. */
export function dificultad(unoDeCada) {
  if (unoDeCada <= 6) return { texto: 'Fácil', clase: 'facil' };
  if (unoDeCada <= 30) return { texto: 'Normal', clase: 'normal' };
  if (unoDeCada <= 150) return { texto: 'Difícil', clase: 'dificil' };
  return { texto: 'Muy difícil', clase: 'muy-dificil' };
}
