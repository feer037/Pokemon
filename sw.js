// Service worker: hace la app instalable y utilizable sin conexión.
//
// Tres políticas:
//   · El armazón (HTML, CSS, JS, iconos) va contra caché primero, revalidando
//     en segundo plano, para que abra al instante.
//   · Las imágenes de las cartas se guardan en una caché aparte y limitada:
//     son muchas y no cambian nunca.
//   · La API va a la red primero, con la copia como red de seguridad. Al revés
//     enseñaría precios viejos teniendo conexión; así, sin conexión, al menos
//     se puede seguir mirando la colección.

const VERSION = 'v1.1.0';
const SHELL_CACHE = `pokecoleccion-shell-${VERSION}`;
const IMAGE_CACHE = 'pokecoleccion-images';
const API_CACHE = 'pokecoleccion-api';
const IMAGE_LIMIT = 600;
const API_LIMIT = 120;

const SHELL = [
  './',
  './index.html',
  './styles.css',
  './manifest.webmanifest',
  './js/app.js',
  './js/api.js',
  './js/store.js',
  './js/precios.js',
  './js/probabilidad.js',
  './js/rarezas.js',
  './icons/icon-180.png',
  './icons/icon-192.png',
  './icons/icon-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      // addAll es atómico: si un recurso falla, no se instala nada. Preferimos
      // instalar lo que sí esté disponible.
      .then((cache) => Promise.all(SHELL.map((url) => cache.add(url).catch(() => null))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(
        keys.filter((k) => k.startsWith('pokecoleccion-shell-') && k !== SHELL_CACHE)
          .map((k) => caches.delete(k)),
      ))
      .then(() => self.clients.claim()),
  );
});

async function trimCache(name, limit) {
  const cache = await caches.open(name);
  const keys = await cache.keys();
  if (keys.length <= limit) return;
  await Promise.all(keys.slice(0, keys.length - limit).map((k) => cache.delete(k)));
}

async function cacheFirst(request, cacheName, limit) {
  const cache = await caches.open(cacheName);
  const hit = await cache.match(request);
  if (hit) return hit;

  const response = await fetch(request);
  if (response.ok) {
    cache.put(request, response.clone());
    trimCache(cacheName, limit);
  }
  return response;
}

async function networkFirst(request, cacheName, limit) {
  const cache = await caches.open(cacheName);
  try {
    const response = await fetch(request);
    if (response.ok) {
      cache.put(request, response.clone());
      trimCache(cacheName, limit);
    }
    return response;
  } catch (error) {
    const hit = await cache.match(request);
    if (hit) return hit;
    throw error;
  }
}

async function shellStrategy(request) {
  const cache = await caches.open(SHELL_CACHE);
  const hit = await cache.match(request, { ignoreSearch: true });

  const network = fetch(request)
    .then((response) => {
      if (response.ok) cache.put(request, response.clone());
      return response;
    })
    .catch(() => null);

  if (hit) return hit;

  const fresh = await network;
  if (fresh) return fresh;

  // Navegación sin red y sin copia exacta: servimos el index cacheado.
  if (request.mode === 'navigate') {
    const fallback = await cache.match('./index.html');
    if (fallback) return fallback;
  }

  return new Response('Sin conexión', { status: 503, statusText: 'Sin conexión' });
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  if (url.hostname === 'assets.tcgdex.net') {
    event.respondWith(cacheFirst(request, IMAGE_CACHE, IMAGE_LIMIT).catch(() => Response.error()));
    return;
  }

  if (url.hostname === 'api.tcgdex.net') {
    event.respondWith(networkFirst(request, API_CACHE, API_LIMIT).catch(() => Response.error()));
    return;
  }

  if (url.origin !== self.location.origin) return;

  event.respondWith(shellStrategy(request));
});
