// Animaciones generadas por código. Cada función devuelve una lista de cuadros (Uint16Array de 400).
// Todas se acomodan a las filas visibles (VH): si ocultas filas de abajo, se dibujan más arriba.

import { W, H, N, packHsv, hueFromDegrees, blankFrame, scaleBrightness } from './color.js';
import { textColumns } from './font.js';

let VH = H; // filas visibles

export function setVisibleRows(n) {
  VH = Math.max(8, Math.min(H, Math.round(n)));
}

export function visibleRows() {
  return VH;
}

const set = (f, x, y, c) => {
  x = Math.round(x);
  y = Math.round(y);
  if (x >= 0 && x < W && y >= 0 && y < VH) f[y * W + x] = c;
};

// Números al azar repetibles (misma animación cada vez)
function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const RAINBOW = [0, 30, 55, 120, 200, 260, 300].map(hueFromDegrees);

// ---------- Transiciones de brillo ----------
const scaled = (f, k) => f.map((c) => scaleBrightness(c, k));

// Aparece de a poco
export function fadeIn(frame, steps = 6) {
  return Array.from({ length: steps }, (_, i) => scaled(frame, (i + 1) / steps));
}

// Se apaga de a poco
export function fadeOut(frame, steps = 6) {
  return Array.from({ length: steps }, (_, i) => scaled(frame, 1 - (i + 1) / steps));
}

// Respira: sube y baja el brillo
export function breathe(frame, { cycles = 2, steps = 6, low = 0.25 } = {}) {
  const out = [];
  for (let c = 0; c < cycles; c++) {
    for (let i = 0; i <= steps; i++) out.push(scaled(frame, 1 - ((1 - low) * i) / steps));
    for (let i = steps - 1; i > 0; i--) out.push(scaled(frame, 1 - ((1 - low) * i) / steps));
  }
  return out;
}

// ---------- Texto ----------
function textTop(scale) {
  return scale === 1 ? Math.max(3, Math.floor((VH - 7) / 2)) : Math.max(0, VH - 14);
}

// Texto que pasa de derecha a izquierda
export function scrollText(text, { color = packHsv(0, 15, 31), bg = 0, rainbow = false, scale = 1, bold = true } = {}) {
  const cols = textColumns(text, scale, textTop(scale), bold);
  const pad = Array(W).fill(null);
  const all = [...pad, ...cols, ...pad];
  const frames = [];
  for (let off = 0; off <= all.length - W; off += scale) {
    const f = blankFrame();
    for (let x = 0; x < W; x++) {
      for (let y = 0; y < VH; y++) f[y * W + x] = bg;
      const col = all[off + x];
      if (!col) continue;
      const c = rainbow ? packHsv(RAINBOW[col.ch % RAINBOW.length], 15, 31) : color;
      for (let y = 0; y < VH; y++) if (col.bits[y]) f[y * W + x] = c;
    }
    frames.push(f);
  }
  return frames;
}

// ---------- Corazón ----------
function heartFrame(r, color) {
  const f = blankFrame();
  const k = VH / H;
  const cy = VH / 2;
  for (let y = 0; y < VH; y++) {
    for (let x = 0; x < W; x++) {
      const X = (x - 9.5) / (r * Math.max(k, 0.8));
      const Y = -(y - cy) / (r * k) + 0.15;
      if ((X * X + Y * Y - 1) ** 3 - X * X * Y ** 3 <= 0) f[y * W + x] = color;
    }
  }
  return f;
}

// Corazón que late
export function heartbeat({ color = packHsv(0, 15, 31), beats = 3 } = {}) {
  const sizes = [6, 6.8, 8.4, 7.2, 8.4, 6.8, 6, 6];
  const frames = [];
  for (let b = 0; b < beats; b++) for (const r of sizes) frames.push(heartFrame(r, color));
  return frames;
}

// Corazón que aparece, late y se apaga
export function heartShow({ color = packHsv(0, 15, 31), beats = 2 } = {}) {
  const big = heartFrame(8.4, color);
  return [...fadeIn(heartFrame(6, color), 6), ...heartbeat({ color, beats }), ...fadeOut(big, 6)];
}

// ---------- Fuegos artificiales ----------
export function fireworks({ length = 48, seed = 7 } = {}) {
  const rand = rng(seed);
  const hues = [0, 50, 120, 200, 300, 30, 270].map(hueFromDegrees);
  const bursts = [];
  const maxY = Math.max(4, VH - 8);
  for (let t = 0; t < length - 8; t += 4 + Math.floor(rand() * 4)) {
    bursts.push({ t0: t, x: 4 + Math.floor(rand() * 12), y: 3 + Math.floor(rand() * (maxY - 2)), hue: hues[bursts.length % hues.length] });
  }
  const frames = [];
  for (let t = 0; t < length; t++) {
    const f = blankFrame();
    for (const b of bursts) {
      const dt = t - b.t0;
      if (dt < 0) continue;
      if (dt < 3) {
        const y = VH - 1 - ((VH - 1 - b.y) * (dt + 1)) / 3;
        set(f, b.x, y, packHsv(hueFromDegrees(40), 4, 20));
        set(f, b.x, y + 1, packHsv(hueFromDegrees(30), 10, 8));
        continue;
      }
      const e = dt - 3;
      if (e > 6) continue;
      const v = Math.max(3, 31 - e * 5);
      const c = packHsv(b.hue, e > 3 ? 10 : 15, v);
      const r = e * 1.3;
      if (e === 0) set(f, b.x, b.y, packHsv(0, 0, 31));
      for (let k = 0; k < 12; k++) {
        const a = (k * Math.PI) / 6;
        set(f, b.x + Math.cos(a) * r, b.y + Math.sin(a) * r + e * 0.3, c);
      }
    }
    frames.push(f);
  }
  return frames;
}

// ---------- Torta ----------
export function cake({ length = 14, seed = 3 } = {}) {
  const rand = rng(seed);
  const off = H - VH; // sube la torta si hay filas ocultas
  const s = (f, x, y, c) => set(f, x, y - off, c);
  const plate = packHsv(0, 0, 10);
  const body = packHsv(hueFromDegrees(330), 6, 26);
  const stripe = packHsv(hueFromDegrees(330), 15, 31);
  const frosting = packHsv(0, 0, 31);
  const candleColors = [200, 120, 50, 280].map((d) => packHsv(hueFromDegrees(d), 12, 28));
  const candles = [5, 8, 11, 14];
  const frames = [];
  for (let t = 0; t < length; t++) {
    const f = blankFrame();
    for (let x = 1; x < 19; x++) s(f, x, 19, plate);
    for (let y = 13; y < 19; y++) for (let x = 3; x < 17; x++) s(f, x, y, body);
    for (let x = 3; x < 17; x++) s(f, x, 16, stripe);
    for (let x = 3; x < 17; x++) s(f, x, 12, frosting);
    for (const x of [4, 7, 10, 13, 15]) s(f, x, 13, frosting);
    candles.forEach((x, i) => {
      for (let y = 8; y < 12; y++) s(f, x, y, candleColors[i]);
      const flick = rand();
      s(f, x, 7, packHsv(hueFromDegrees(48), 14, 31));
      if (flick > 0.25) s(f, x, 6, packHsv(hueFromDegrees(25), 15, flick > 0.6 ? 31 : 20));
      if (flick > 0.7) s(f, x, 5, packHsv(hueFromDegrees(15), 15, 14));
    });
    frames.push(f);
  }
  return frames;
}

// ---------- Confeti ----------
export function confetti({ length = 40, seed = 11, amount = 22 } = {}) {
  const rand = rng(seed);
  const hues = [0, 50, 120, 190, 280, 320].map(hueFromDegrees);
  const parts = Array.from({ length: amount }, () => ({
    x: Math.floor(rand() * W),
    y: Math.floor(rand() * VH),
    c: packHsv(hues[Math.floor(rand() * hues.length)], 15, 31),
    sway: rand() < 0.5 ? -1 : 1,
  }));
  const frames = [];
  for (let t = 0; t < length; t++) {
    const f = blankFrame();
    for (const p of parts) {
      const y = (p.y + t) % VH;
      const x = (p.x + W + (Math.floor((t + p.y) / 4) % 2 ? p.sway : 0)) % W;
      set(f, x, y, p.c);
    }
    frames.push(f);
  }
  return frames;
}

// ---------- Arcoíris ----------
export function rainbow({ loops = 2 } = {}) {
  const bands = RAINBOW.length;
  const frames = [];
  for (let t = 0; t < bands * 3 * loops; t++) {
    const f = blankFrame();
    for (let y = 0; y < VH; y++) {
      for (let x = 0; x < W; x++) {
        f[y * W + x] = packHsv(RAINBOW[Math.floor((x + y + t) / 3) % bands], 15, 31);
      }
    }
    frames.push(f);
  }
  return frames;
}

// ---------- Lluvia de corazones ----------
export function heartRain({ length = 40, seed = 5 } = {}) {
  const rand = rng(seed);
  const shape = [[1, 0], [3, 0], [0, 1], [1, 1], [2, 1], [3, 1], [4, 1], [1, 2], [2, 2], [3, 2], [2, 3]];
  const hues = [0, 330, 300].map(hueFromDegrees);
  const hearts = Array.from({ length: 5 }, (_, i) => ({
    x: Math.floor(rand() * 16),
    y: Math.floor(rand() * VH) - i * 3,
    c: packHsv(hues[i % hues.length], 13, 31),
  }));
  const span = VH + 4;
  const frames = [];
  for (let t = 0; t < length; t++) {
    const f = blankFrame();
    for (const h of hearts) {
      const y0 = (((h.y + t) % span) + span) % span - 4;
      for (const [dx, dy] of shape) set(f, h.x + dx, y0 + dy, h.c);
    }
    frames.push(f);
  }
  return frames;
}

// ---------- Todo junto, para la sorpresa ----------
export function birthdaySurprise(text = '¡FELIZ CUMPLEAÑOS MAMÁ!') {
  const cakeFrames = cake({ length: 16 });
  return [
    ...fadeIn(cakeFrames[0], 6),
    ...cakeFrames,
    ...fadeOut(cakeFrames[cakeFrames.length - 1], 5),
    ...scrollText(text, { rainbow: true, bold: true }),
    ...heartShow({ beats: 2 }),
    ...scrollText('TE QUIERO ♥', { color: packHsv(0, 15, 31), bold: true }),
    ...fireworks({ length: 40 }),
    ...heartRain({ length: 24 }),
  ];
}
