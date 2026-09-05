// Actualización de precios en bloque.
//
// Los precios solo vienen en la carta completa, así que valorar una colección
// de 300 cartas son 300 peticiones. Lanzarlas todas de golpe es la forma más
// rápida de que TCGdex conteste 429 y de que la app parezca colgada, así que
// van por una cola con unas pocas en vuelo a la vez y avisando del progreso.

import * as api from './api.js';
import * as store from './store.js';

const EN_PARALELO = 4;

/** Espera con la que se reintenta tras un 429, doblándose en cada intento. */
const ESPERA_BASE = 1500;

const dormir = (ms) => new Promise((r) => setTimeout(r, ms));

let cancelado = false;

export const cancelar = () => { cancelado = true; };

/**
 * Pide y guarda el precio de una carta. Un fallo de una carta suelta no debe
 * tumbar la actualización entera: se marca como consultada sin precio y se
 * sigue, que es mejor que quedarse a medias.
 */
async function actualizarUna(langActivo, id) {
  // Una carta que se guardó desde un idioma de respaldo solo existe ahí:
  // pedirla en el idioma activo devolvería un 404.
  const lang = store.getCarta(id)?.lang || langActivo;
  for (let intento = 0; intento < 3; intento++) {
    try {
      const carta = await api.getCard(lang, id);
      store.setPrecio(id, carta?.pricing || null);
      return true;
    } catch (e) {
      if (e.status === 429 && intento < 2) {
        await dormir(ESPERA_BASE * 2 ** intento);
        continue;
      }
      // Sin conexión no tiene sentido seguir machacando: que lo note el que llama.
      if (e.status === 0) throw e;
      store.setPrecio(id, store.getPrecio(id)?.pricing || null);
      return false;
    }
  }
  return false;
}

/**
 * Actualiza los precios de las cartas indicadas.
 *
 * @param {string} lang idioma por defecto; una carta guardada desde un idioma
 *   de respaldo usa el suyo propio en vez de este
 * @param {Array<string>} ids cartas a consultar
 * @param {(hechas: number, total: number) => void} onProgreso
 * @returns {Promise<{hechas: number, fallos: number, cancelado: boolean}>}
 */
export async function actualizar(lang, ids, onProgreso) {
  cancelado = false;
  const cola = [...ids];
  const total = cola.length;
  let hechas = 0;
  let fallos = 0;
  let sinRed = null;

  async function trabajador() {
    while (cola.length && !cancelado && !sinRed) {
      const id = cola.shift();
      try {
        const ok = await actualizarUna(lang, id);
        if (!ok) fallos++;
      } catch (e) {
        sinRed = e;
        return;
      }
      hechas++;
      onProgreso?.(hechas, total);
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(EN_PARALELO, total) }, trabajador),
  );

  if (sinRed) throw sinRed;
  return { hechas, fallos, cancelado };
}

/** Las que tienes cuyo precio ya ha caducado (o nunca se pidió). */
export const pendientes = () => store.cartasSinPrecioFresco();
