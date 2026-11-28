// Convierte imágenes (y GIFs animados) en cuadros de 20x20 para la cortina.
// Todo se procesa dentro del teléfono; las imágenes no se suben a ningún lado.

import { W, H, N, rgbToHsv16, unpackHsv, packHsv, rgbDistance } from './color.js';

const MAX_GIF_FRAMES = 80;

function drawFit(ctx, src, sw, sh, fit) {
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);
  const scale = fit === 'cover' ? Math.max(W / sw, H / sh) : Math.min(W / sw, H / sh);
  const dw = sw * scale;
  const dh = sh * scale;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(src, (W - dw) / 2, (H - dh) / 2, dw, dh);
}

// Redondea a menos tonos y deja como máximo `maxColors` colores (cada color = un mensaje Bluetooth)
export function quantize(frame, maxColors) {
  const out = new Uint16Array(N);
  for (let i = 0; i < N; i++) {
    const c = frame[i];
    const { h, s, v } = unpackHsv(c);
    if (v < 4) { out[i] = 0; continue; }
    const s2 = s < 3 ? 0 : Math.min(15, Math.round(s / 5) * 5);
    const h2 = s2 === 0 ? 0 : (Math.round(h / 4) * 4) % 120;
    const v2 = Math.min(31, Math.max(6, Math.round(v / 5) * 5 + 1));
    out[i] = packHsv(h2, s2, v2);
  }
  const count = new Map();
  for (const c of out) count.set(c, (count.get(c) || 0) + 1);
  if (count.size <= maxColors) return out;
  const keep = [...count.entries()].sort((a, b) => b[1] - a[1]).slice(0, maxColors).map(([c]) => c);
  const nearest = new Map();
  for (const [c] of count) {
    if (keep.includes(c)) { nearest.set(c, c); continue; }
    let best = keep[0];
    let bd = Infinity;
    for (const k of keep) {
      const d = rgbDistance(c, k);
      if (d < bd) { bd = d; best = k; }
    }
    nearest.set(c, best);
  }
  for (let i = 0; i < N; i++) out[i] = nearest.get(out[i]);
  return out;
}

function canvasToFrame(canvas) {
  const data = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data;
  const f = new Uint16Array(N);
  for (let i = 0; i < N; i++) f[i] = rgbToHsv16(data[i * 4], data[i * 4 + 1], data[i * 4 + 2]);
  return f;
}

function makeCanvas() {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  return c;
}

// Devuelve una lista de cuadros por archivo (varios si es un GIF animado)
export async function fileToFrames(file, { fit = 'contain', maxColors = 8 } = {}) {
  const canvas = makeCanvas();
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const frames = [];

  if (file.type === 'image/gif' && 'ImageDecoder' in window) {
    const decoder = new ImageDecoder({ data: await file.arrayBuffer(), type: file.type });
    await decoder.tracks.ready;
    const total = Math.min(decoder.tracks.selectedTrack.frameCount, MAX_GIF_FRAMES);
    for (let i = 0; i < total; i++) {
      const { image } = await decoder.decode({ frameIndex: i });
      drawFit(ctx, image, image.displayWidth, image.displayHeight, fit);
      image.close();
      frames.push(quantize(canvasToFrame(canvas), maxColors));
    }
    decoder.close();
    return frames;
  }

  const bmp = await createImageBitmap(file);
  drawFit(ctx, bmp, bmp.width, bmp.height, fit);
  bmp.close();
  frames.push(quantize(canvasToFrame(canvas), maxColors));
  return frames;
}
