// Genera los iconos PNG de la app sin depender de ninguna librería externa:
// escribe los chunks del PNG a mano (IHDR/IDAT/IEND) sobre zlib, que ya viene
// en Node. Ejecutar con:  node tools/make-icons.mjs
//
// El dibujo es una Poké Ball en blanco sobre el degradado rojo→dorado de la
// app, con supermuestreo 3x3 para que los círculos no queden dentados.

import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const OUT_DIR = join(dirname(fileURLToPath(import.meta.url)), '..', 'icons');

const FROM = [230, 57, 70];     // --accent
const TO = [247, 181, 0];       // --accent-2
const BLANCO = [255, 255, 255];
const SAMPLES = 3;

/* ── codificación PNG ── */

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buf) {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

function encodePng(size, pixels) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;    // profundidad de bits
  ihdr[9] = 6;    // RGBA
  // 10..12 quedan a cero: compresión, filtro e entrelazado estándar

  // Cada scanline lleva delante su byte de filtro (0 = sin filtro).
  const stride = size * 4;
  const raw = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (stride + 1)] = 0;
    pixels.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/* ── dibujo ── */

/**
 * Color de un punto concreto de la Poké Ball. Las capas se aplican en orden:
 * el disco blanco, la banda del ecuador recortada sobre él, y el botón central
 * (aro oscuro con el núcleo blanco dentro).
 */
function colorEn(px, py, size, scale, fondo) {
  const c = size / 2;
  const dx = px - c;
  const dy = py - c;
  const dist = Math.hypot(dx, dy);

  const radio = size * 0.36 * scale;
  const banda = size * 0.040 * scale;
  const botonFuera = size * 0.112 * scale;
  const botonDentro = size * 0.052 * scale;

  if (dist > radio) return fondo;
  if (dist <= botonDentro) return BLANCO;
  if (dist <= botonFuera) return fondo;
  if (Math.abs(dy) <= banda) return fondo;
  return BLANCO;
}

function render(size, scale) {
  const pixels = Buffer.alloc(size * size * 4);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const t = (x + y) / (2 * size);
      const fondo = [
        Math.round(FROM[0] + (TO[0] - FROM[0]) * t),
        Math.round(FROM[1] + (TO[1] - FROM[1]) * t),
        Math.round(FROM[2] + (TO[2] - FROM[2]) * t),
      ];

      // Media de las muestras: es lo que suaviza el borde de los círculos.
      let r = 0;
      let g = 0;
      let b = 0;
      for (let sy = 0; sy < SAMPLES; sy++) {
        for (let sx = 0; sx < SAMPLES; sx++) {
          const color = colorEn(
            x + (sx + 0.5) / SAMPLES,
            y + (sy + 0.5) / SAMPLES,
            size, scale, fondo,
          );
          r += color[0];
          g += color[1];
          b += color[2];
        }
      }

      const n = SAMPLES * SAMPLES;
      const i = (y * size + x) * 4;
      pixels[i] = Math.round(r / n);
      pixels[i + 1] = Math.round(g / n);
      pixels[i + 2] = Math.round(b / n);
      pixels[i + 3] = 255;
    }
  }

  return encodePng(size, pixels);
}

mkdirSync(OUT_DIR, { recursive: true });

const targets = [
  ['icon-180.png', 180, 1],
  ['icon-192.png', 192, 1],
  ['icon-512.png', 512, 1],
  // El icono enmascarable encoge el dibujo para que quepa en la zona segura
  // que respetan los recortes circulares de Android.
  ['icon-maskable-512.png', 512, 0.66],
];

for (const [name, size, scale] of targets) {
  writeFileSync(join(OUT_DIR, name), render(size, scale));
  console.log(`✓ icons/${name}`);
}
