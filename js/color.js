// Colores de la cortina.
// La cortina usa un color de 16 bits "HSV 7-4-5":
//   matiz (7 bits, 0..119 = grados/3) | saturación (4 bits, 0..15) | valor/brillo (5 bits, 0..31)
// Ejemplos conocidos: blanco 0x001f, rojo 0x01ff, amarillo 0x29ff, verde 0x51ff, azul 0xa1ff, rosa 0xc9ff.

export const W = 20;
export const H = 20;
export const N = W * H;

export function packHsv(h, s, v) {
  if (v <= 0) return 0;
  return ((h & 127) << 9) | ((s & 15) << 5) | (v & 31);
}

export function unpackHsv(c) {
  return { h: (c >> 9) & 127, s: (c >> 5) & 15, v: c & 31 };
}

// Grados (0..360) -> valor de matiz de la cortina (0..119)
export function hueFromDegrees(deg) {
  return Math.round((((deg % 360) + 360) % 360) / 3) % 120;
}

export function rgbToHsv16(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const d = max - min;
  let h = 0;
  if (d) {
    if (max === r) h = ((g - b) / d) % 6;
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  const s = max ? d / max : 0;
  return packHsv(hueFromDegrees(h), Math.round(s * 15), Math.round(max * 31));
}

export function hsv16ToRgb(c) {
  if (!c) return [0, 0, 0];
  const { h, s, v } = unpackHsv(c);
  const H6 = ((h * 3) % 360) / 60;
  const S = s / 15;
  const V = v / 31;
  const i = Math.floor(H6) % 6;
  const f = H6 - Math.floor(H6);
  const p = V * (1 - S);
  const q = V * (1 - f * S);
  const t = V * (1 - (1 - f) * S);
  const rgb = [[V, t, p], [q, V, p], [p, V, t], [p, q, V], [t, p, V], [V, p, q]][i];
  return rgb.map((x) => Math.round(x * 255));
}

export function hexToRgb(hex) {
  const n = parseInt(hex.replace('#', ''), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function rgbToHex([r, g, b]) {
  return '#' + [r, g, b].map((x) => x.toString(16).padStart(2, '0')).join('');
}

export function hexToHsv16(hex) {
  return rgbToHsv16(...hexToRgb(hex));
}

export function hsv16ToHex(c) {
  return rgbToHex(hsv16ToRgb(c));
}

// Aplica un brillo general (0..1) a un color
export function scaleBrightness(c, factor) {
  if (!c || factor <= 0) return 0;
  if (factor >= 1) return c;
  const u = unpackHsv(c);
  return packHsv(u.h, u.s, Math.max(1, Math.round(u.v * factor)));
}

export function rgbDistance(c1, c2) {
  const a = hsv16ToRgb(c1);
  const b = hsv16ToRgb(c2);
  return (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
}

export const blankFrame = () => new Uint16Array(N);
