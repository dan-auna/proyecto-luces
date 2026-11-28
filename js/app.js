// Proyecto Luces: interfaz para diseñar y enviar animaciones a la cortina LED.

import { W, H, N, packHsv, hexToHsv16, hsv16ToRgb, hsv16ToHex, scaleBrightness, blankFrame } from './color.js';
import { Curtain } from './ble.js';
import * as FX from './effects.js';
import { fileToFrames } from './importer.js';

const $ = (id) => document.getElementById(id);
const STORE_KEY = 'proyecto-luces-v1';
const MAX_FRAMES = 2000;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const curtain = new Curtain();

const state = {
  frames: [blankFrame()],
  current: 0,
  frameMs: 250,
  loop: true,
  brightness: 0.8,
  tool: 'pen',
  color: hexToHsv16('#ff2d6f'),
  playing: false,
  override: null, // cuadro temporal (patrones de prueba)
  mapping: { order: 'cols', flipX: false, flipY: false, serpentine: false },
  hiddenRows: 0, // filas de abajo que no se ven
  intro: { on: false, id: 1, secs: 6 }, // efecto de la cortina antes de la animación
};

const visibleRows = () => H - state.hiddenRows;

const PALETTE = [
  '#ff0000', '#ff7a00', '#ffd400', '#00ff3c', '#00e5ff', '#0050ff', '#a020ff', '#ff2d9a',
  '#ffffff', '#ffb3c8', '#ff8080', '#80ff9a', '#80c8ff', '#c080ff', '#7a3b00', '#000000',
];

// ---------- Registro ----------
function log(msg) {
  const el = $('log');
  const t = new Date().toLocaleTimeString();
  el.textContent = `[${t}] ${msg}\n` + el.textContent.split('\n').slice(0, 60).join('\n');
}

// ---------- Guardado ----------
const frameToHex = (f) => Array.from(f, (v) => v.toString(16).padStart(4, '0')).join('');

function hexToFrame(s) {
  if (typeof s !== 'string' || s.length !== N * 4 || !/^[0-9a-f]+$/i.test(s)) return null;
  const f = new Uint16Array(N);
  for (let i = 0; i < N; i++) f[i] = parseInt(s.substr(i * 4, 4), 16);
  return f;
}

function serialize() {
  return {
    app: 'proyecto-luces',
    version: 1,
    frameMs: state.frameMs,
    loop: state.loop,
    brightness: state.brightness,
    mapping: state.mapping,
    hiddenRows: state.hiddenRows,
    intro: state.intro,
    frames: state.frames.map(frameToHex),
  };
}

function applyData(d) {
  if (!d || typeof d !== 'object' || !Array.isArray(d.frames)) throw new Error('Archivo no válido');
  const frames = d.frames.slice(0, MAX_FRAMES).map(hexToFrame).filter(Boolean);
  if (!frames.length) throw new Error('El archivo no tiene cuadros válidos');
  state.frames = frames;
  state.current = 0;
  if (Number.isFinite(d.frameMs)) state.frameMs = Math.min(1500, Math.max(80, d.frameMs));
  if (typeof d.loop === 'boolean') state.loop = d.loop;
  if (Number.isFinite(d.brightness)) state.brightness = Math.min(1, Math.max(0.05, d.brightness));
  if (Number.isFinite(d.hiddenRows)) state.hiddenRows = Math.min(10, Math.max(0, Math.round(d.hiddenRows)));
  if (d.intro && typeof d.intro === 'object') {
    state.intro = {
      on: !!d.intro.on,
      id: Math.min(100, Math.max(1, Math.round(Number(d.intro.id) || 1))),
      secs: Math.min(60, Math.max(1, Math.round(Number(d.intro.secs) || 6))),
    };
  }
  if (d.mapping && typeof d.mapping === 'object') {
    state.mapping = {
      order: d.mapping.order === 'cols' ? 'cols' : 'rows',
      flipX: !!d.mapping.flipX,
      flipY: !!d.mapping.flipY,
      serpentine: !!d.mapping.serpentine,
    };
  }
}

let saveTimer = null;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(serialize()));
    } catch (e) {
      log('No se pudo guardar en el teléfono (¿demasiados cuadros?)');
    }
  }, 400);
}

function load() {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (raw) applyData(JSON.parse(raw));
  } catch (e) {
    log('No se pudo cargar el proyecto guardado');
  }
}

// ---------- Vista de la cortina ----------
const canvas = $('curtain');
const ctx = canvas.getContext('2d');

function outFrame(frame) {
  const out = new Uint16Array(N);
  const limit = visibleRows() * W; // las filas ocultas siempre apagadas
  for (let i = 0; i < limit; i++) out[i] = scaleBrightness(frame[i], state.brightness);
  return out;
}

function render() {
  const frame = state.override || state.frames[state.current];
  const s = canvas.width;
  if (!s) return;
  const cell = s / W;
  ctx.globalCompositeOperation = 'source-over';
  ctx.fillStyle = '#050409';
  ctx.fillRect(0, 0, s, s);

  // barra superior y hilos de la cortina
  ctx.strokeStyle = 'rgba(255,255,255,0.13)';
  ctx.lineWidth = Math.max(1, cell * 0.12);
  ctx.beginPath();
  ctx.moveTo(0, cell * 0.12);
  ctx.lineTo(s, cell * 0.12);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.05)';
  ctx.lineWidth = Math.max(1, cell * 0.05);
  for (let x = 0; x < W; x++) {
    ctx.beginPath();
    ctx.moveTo((x + 0.5) * cell, cell * 0.12);
    ctx.lineTo((x + 0.5) * cell, s);
    ctx.stroke();
  }

  // brillo alrededor de cada luz
  ctx.globalCompositeOperation = 'lighter';
  for (let i = 0; i < N; i++) {
    const c = scaleBrightness(frame[i], state.brightness);
    if (!c) continue;
    const [r, g, b] = hsv16ToRgb(c);
    const cx = ((i % W) + 0.5) * cell;
    const cy = (Math.floor(i / W) + 0.5) * cell;
    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, cell * 0.85);
    grad.addColorStop(0, `rgba(${r},${g},${b},0.55)`);
    grad.addColorStop(1, `rgba(${r},${g},${b},0)`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(cx, cy, cell * 0.85, 0, Math.PI * 2);
    ctx.fill();
  }

  // el foquito
  ctx.globalCompositeOperation = 'source-over';
  for (let i = 0; i < N; i++) {
    const c = scaleBrightness(frame[i], state.brightness);
    const cx = ((i % W) + 0.5) * cell;
    const cy = (Math.floor(i / W) + 0.5) * cell;
    ctx.beginPath();
    if (!c) {
      ctx.fillStyle = '#1d1a27';
      ctx.arc(cx, cy, cell * 0.13, 0, Math.PI * 2);
    } else {
      const [r, g, b] = hsv16ToRgb(c);
      ctx.fillStyle = `rgb(${Math.round(r + (255 - r) * 0.35)},${Math.round(g + (255 - g) * 0.35)},${Math.round(b + (255 - b) * 0.35)})`;
      ctx.arc(cx, cy, cell * 0.2, 0, Math.PI * 2);
    }
    ctx.fill();
  }

  // filas ocultas
  if (state.hiddenRows) {
    const y = visibleRows() * cell;
    ctx.fillStyle = 'rgba(5,4,9,0.82)';
    ctx.fillRect(0, y, s, s - y);
    ctx.strokeStyle = 'rgba(255,79,163,0.7)';
    ctx.lineWidth = Math.max(1, cell * 0.06);
    ctx.setLineDash([cell * 0.3, cell * 0.2]);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(s, y);
    ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(255,255,255,0.45)';
    ctx.font = `${Math.round(cell * 0.6)}px system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(`${state.hiddenRows} fila${state.hiddenRows === 1 ? '' : 's'} apagada${state.hiddenRows === 1 ? '' : 's'}`, s / 2, y + (s - y) / 2 + cell * 0.2);
  }

  $('frameLabel').textContent = state.override ? 'prueba' : `${state.current + 1} / ${state.frames.length}`;
}

function resizeCanvas() {
  const rect = canvas.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
  const size = Math.round(rect.width * dpr);
  if (size && canvas.width !== size) {
    canvas.width = size;
    canvas.height = size;
  }
  render();
}

// ---------- Miniaturas ----------
function drawThumb(c, f) {
  const tctx = c.getContext('2d');
  const img = tctx.createImageData(W, H);
  for (let i = 0; i < N; i++) {
    const [r, g, b] = hsv16ToRgb(f[i]);
    img.data[i * 4] = r;
    img.data[i * 4 + 1] = g;
    img.data[i * 4 + 2] = b;
    img.data[i * 4 + 3] = 255;
  }
  tctx.putImageData(img, 0, 0);
}

function renderStrip() {
  const strip = $('strip');
  strip.textContent = '';
  state.frames.forEach((f, i) => {
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    c.className = 'thumb' + (i === state.current ? ' active' : '');
    c.title = `Cuadro ${i + 1}`;
    drawThumb(c, f);
    c.addEventListener('click', () => selectFrame(i));
    strip.append(c);
  });
  scrollThumbIntoView();
}

function setActiveThumb(i) {
  const kids = $('strip').children;
  for (const k of kids) k.classList.remove('active');
  if (kids[i]) kids[i].classList.add('active');
}

function scrollThumbIntoView() {
  const strip = $('strip');
  const el = strip.children[state.current];
  if (el) strip.scrollLeft = el.offsetLeft - strip.offsetLeft - strip.clientWidth / 2 + el.offsetWidth / 2;
}

function updateThumb(i) {
  const el = $('strip').children[i];
  if (el) drawThumb(el, state.frames[i]);
}

function selectFrame(i) {
  if (state.playing) stopPlayback();
  state.override = null;
  state.current = Math.max(0, Math.min(state.frames.length - 1, i));
  setActiveThumb(state.current);
  scrollThumbIntoView();
  render();
  liveSend();
}

// ---------- Envío a la cortina ----------
let sending = false;
let pendingSend = false;

async function liveSend() {
  if (!curtain.connected || state.playing) return;
  if (sending) { pendingSend = true; return; }
  sending = true;
  try {
    do {
      pendingSend = false;
      await curtain.showFrame(outFrame(state.override || state.frames[state.current]));
    } while (pendingSend && !state.playing);
  } catch (e) {
    log('Error al enviar: ' + e.message);
  } finally {
    sending = false;
  }
}

// ---------- Dibujo ----------
let painting = false;
let lastCell = null;

function cellFromEvent(e) {
  const r = canvas.getBoundingClientRect();
  return {
    x: Math.max(0, Math.min(W - 1, Math.floor(((e.clientX - r.left) / r.width) * W))),
    y: Math.max(0, Math.min(H - 1, Math.floor(((e.clientY - r.top) / r.height) * H))),
  };
}

function floodFill(f, x, y, color) {
  const target = f[y * W + x];
  if (target === color) return;
  const stack = [[x, y]];
  while (stack.length) {
    const [cx, cy] = stack.pop();
    if (cx < 0 || cy < 0 || cx >= W || cy >= H) continue;
    const i = cy * W + cx;
    if (f[i] !== target) continue;
    f[i] = color;
    stack.push([cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]);
  }
}

function paintLine(f, a, b, color) {
  let { x: x0, y: y0 } = a;
  const { x: x1, y: y1 } = b;
  const dx = Math.abs(x1 - x0);
  const dy = -Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx + dy;
  for (;;) {
    f[y0 * W + x0] = color;
    if (x0 === x1 && y0 === y1) break;
    const e2 = 2 * err;
    if (e2 >= dy) { err += dy; x0 += sx; }
    if (e2 <= dx) { err += dx; y0 += sy; }
  }
}

function applyTool(cell, first) {
  if (cell.y >= visibleRows()) return; // no se pinta en filas ocultas
  const f = state.frames[state.current];
  const i = cell.y * W + cell.x;
  if (state.tool === 'pen' || state.tool === 'erase') {
    const color = state.tool === 'pen' ? state.color : 0;
    if (lastCell && !first) paintLine(f, lastCell, cell, color);
    else f[i] = color;
  } else if (first && state.tool === 'fill') {
    floodFill(f, cell.x, cell.y, state.color);
  } else if (first && state.tool === 'pick') {
    if (f[i]) setColor(f[i]);
    setTool('pen');
  }
  lastCell = cell;
  render();
  liveSend();
}

canvas.addEventListener('pointerdown', (e) => {
  if (state.playing) stopPlayback();
  state.override = null;
  canvas.setPointerCapture(e.pointerId);
  painting = true;
  lastCell = null;
  applyTool(cellFromEvent(e), true);
});

canvas.addEventListener('pointermove', (e) => {
  if (!painting || (state.tool !== 'pen' && state.tool !== 'erase')) return;
  const cell = cellFromEvent(e);
  if (lastCell && cell.x === lastCell.x && cell.y === lastCell.y) return;
  applyTool(cell, false);
});

function endPaint() {
  if (!painting) return;
  painting = false;
  lastCell = null;
  updateThumb(state.current);
  save();
}
canvas.addEventListener('pointerup', endPaint);
canvas.addEventListener('pointercancel', endPaint);

function setTool(tool) {
  state.tool = tool;
  document.querySelectorAll('.tool').forEach((b) => b.classList.toggle('active', b.dataset.tool === tool));
}

function setColor(c) {
  state.color = c;
  $('colorPreview').style.background = hsv16ToHex(c);
  document.querySelectorAll('.swatch').forEach((s) => s.classList.toggle('active', Number(s.dataset.c) === c));
}

function buildPalette() {
  const pal = $('palette');
  for (const hex of PALETTE) {
    const b = document.createElement('button');
    b.className = 'swatch';
    b.style.background = hex;
    b.dataset.c = String(hexToHsv16(hex));
    b.setAttribute('aria-label', hex);
    b.addEventListener('click', () => {
      setColor(Number(b.dataset.c));
      setTool('pen');
    });
    pal.append(b);
  }
}

// ---------- Reproducción ----------
let playToken = 0;

function updatePlayBtn() {
  $('playBtn').textContent = state.playing ? '⏸' : '▶';
  $('playBtn').setAttribute('aria-label', state.playing ? 'Pausar' : 'Reproducir');
}

async function startPlayback(fromStart = false) {
  if (state.playing) return;
  state.override = null;
  if (fromStart) state.current = 0;
  state.playing = true;
  const token = ++playToken;
  updatePlayBtn();
  await requestWakeLock();
  while (state.playing && token === playToken) {
    if (state.current === 0 && state.intro.on && curtain.connected) {
      try {
        await curtain.builtinEffect(state.intro.id, 0x50, 0x64);
        $('fpsLabel').textContent = `Entrada: efecto de la cortina n.º ${state.intro.id} (${state.intro.secs} s)`;
        const end = performance.now() + state.intro.secs * 1000;
        while (performance.now() < end && state.playing && token === playToken) await sleep(100);
        curtain.shown = null;
      } catch (e) {
        log('Error en la entrada: ' + e.message);
      }
      if (!state.playing || token !== playToken) break;
    }
    const t0 = performance.now();
    setActiveThumb(state.current);
    render();
    if (curtain.connected) {
      try {
        await curtain.showFrame(outFrame(state.frames[state.current]));
      } catch (e) {
        log('Error al enviar: ' + e.message);
      }
    }
    const took = performance.now() - t0;
    $('fpsLabel').textContent = curtain.connected
      ? took > state.frameMs + 20
        ? `La cortina tarda ${Math.round(took)} ms por cuadro: va más lenta que la velocidad elegida.`
        : `Enviando en vivo · ${Math.round(took)} ms por cuadro`
      : 'Simulación (sin cortina conectada)';
    await sleep(Math.max(0, state.frameMs - took));
    if (!state.playing || token !== playToken) break;
    let next = state.current + 1;
    if (next >= state.frames.length) {
      if (!state.loop) break;
      next = 0;
    }
    state.current = next;
  }
  if (token === playToken) {
    state.playing = false;
    updatePlayBtn();
    scrollThumbIntoView();
    if (!scheduleAt) releaseWakeLock();
  }
}

function stopPlayback() {
  if (!state.playing) return;
  state.playing = false;
  playToken++;
  updatePlayBtn();
  setActiveThumb(state.current);
  scrollThumbIntoView();
  if (!scheduleAt) releaseWakeLock();
}

// ---------- Pantalla encendida ----------
let wakeLock = null;
async function requestWakeLock() {
  try {
    if ('wakeLock' in navigator && !wakeLock) {
      wakeLock = await navigator.wakeLock.request('screen');
      wakeLock.addEventListener('release', () => { wakeLock = null; });
    }
  } catch (e) {
    // no disponible: no pasa nada
  }
}
function releaseWakeLock() {
  if (wakeLock) wakeLock.release().catch(() => {});
  wakeLock = null;
}
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && (state.playing || scheduleAt)) requestWakeLock();
});

// ---------- Conexión ----------
function updateStatus(busy = false) {
  const dot = $('statusDot');
  dot.className = 'dot' + (busy ? ' busy' : curtain.connected ? ' on' : '');
  $('statusText').textContent = busy
    ? 'Conectando…'
    : curtain.connected
      ? `Conectada · ${curtain.name}`
      : curtain.device
        ? 'Desconectada · toca Conectar'
        : 'Sin conectar · modo simulador';
  $('connectBtn').textContent = curtain.connected ? 'Desconectar' : 'Conectar';
}
curtain.addEventListener('change', () => {
  updateStatus();
  if (!curtain.connected) log('Cortina desconectada');
});

$('connectBtn').addEventListener('click', async () => {
  if (!Curtain.supported()) {
    $('unsupported').classList.remove('hidden');
    return;
  }
  if (curtain.connected) {
    curtain.disconnect();
    return;
  }
  updateStatus(true);
  try {
    await curtain.connect();
    log('Conectada a ' + curtain.name);
    updateStatus();
    if (!state.playing) await liveSend();
  } catch (e) {
    if (e.name !== 'NotFoundError') log('No se pudo conectar: ' + e.message);
    updateStatus();
  }
});

// ---------- Cuadros ----------
function framesChanged(selectIndex) {
  if (typeof selectIndex === 'number') state.current = selectIndex;
  state.current = Math.max(0, Math.min(state.frames.length - 1, state.current));
  renderStrip();
  render();
  save();
  liveSend();
}

$('addFrameBtn').addEventListener('click', () => {
  if (state.frames.length >= MAX_FRAMES) return;
  stopPlayback();
  state.frames.splice(state.current + 1, 0, blankFrame());
  framesChanged(state.current + 1);
});
$('dupFrameBtn').addEventListener('click', () => {
  if (state.frames.length >= MAX_FRAMES) return;
  stopPlayback();
  state.frames.splice(state.current + 1, 0, Uint16Array.from(state.frames[state.current]));
  framesChanged(state.current + 1);
});
$('moveLeftBtn').addEventListener('click', () => {
  const i = state.current;
  if (i === 0) return;
  stopPlayback();
  [state.frames[i - 1], state.frames[i]] = [state.frames[i], state.frames[i - 1]];
  framesChanged(i - 1);
});
$('moveRightBtn').addEventListener('click', () => {
  const i = state.current;
  if (i >= state.frames.length - 1) return;
  stopPlayback();
  [state.frames[i + 1], state.frames[i]] = [state.frames[i], state.frames[i + 1]];
  framesChanged(i + 1);
});
$('clearFrameBtn').addEventListener('click', () => {
  stopPlayback();
  state.frames[state.current] = blankFrame();
  framesChanged();
});
$('delFrameBtn').addEventListener('click', () => {
  stopPlayback();
  if (state.frames.length === 1) state.frames[0] = blankFrame();
  else state.frames.splice(state.current, 1);
  framesChanged();
});

function addFrames(newFrames, label) {
  stopPlayback();
  state.override = null;
  const replace = $('addMode').value === 'replace' || (state.frames.length === 1 && state.frames[0].every((v) => v === 0));
  const room = MAX_FRAMES - (replace ? 0 : state.frames.length);
  const list = newFrames.slice(0, Math.max(0, room));
  if (!list.length) { log('Se alcanzó el máximo de cuadros'); return; }
  if (replace) {
    state.frames = list;
    framesChanged(0);
  } else {
    const start = state.frames.length;
    state.frames.push(...list);
    framesChanged(start);
  }
  log(`${label}: ${list.length} cuadros agregados`);
}

// ---------- Animaciones ----------
$('surpriseBtn').addEventListener('click', () => {
  const text = $('surpriseText').value.trim() || '¡FELIZ CUMPLEAÑOS!';
  addFrames(FX.birthdaySurprise(text), 'Sorpresa de cumpleaños');
  setSpeed(170);
  startPlayback(true);
});

$('addTextBtn').addEventListener('click', () => {
  const text = $('textInput').value.trim();
  if (!text) return;
  addFrames(
    FX.scrollText(text, {
      color: hexToHsv16($('textColor').value),
      rainbow: $('textRainbow').checked,
      scale: Number($('textSize').value),
      bold: $('textBold').checked,
    }),
    'Texto'
  );
});

const EFFECTS = {
  cake: ['Torta', () => FX.cake({ length: 20 })],
  heart: ['Corazón', () => FX.heartbeat({ beats: 3 })],
  heartShow: ['Corazón que aparece', () => FX.heartShow({ beats: 2 })],
  fadeIn: ['Aparecer', () => FX.fadeIn(state.frames[state.current], 8)],
  breathe: ['Respirar', () => FX.breathe(state.frames[state.current], { cycles: 2 })],
  fireworks: ['Fuegos artificiales', () => FX.fireworks({ length: 48 })],
  hearts: ['Lluvia de corazones', () => FX.heartRain({ length: 40 })],
  confetti: ['Confeti', () => FX.confetti({ length: 40 })],
  rainbow: ['Arcoíris', () => FX.rainbow({ loops: 2 })],
};
document.querySelectorAll('[data-effect]').forEach((b) => {
  b.addEventListener('click', () => {
    const [label, make] = EFFECTS[b.dataset.effect];
    addFrames(make(), label);
  });
});

// ---------- Imágenes ----------
$('colorsRange').addEventListener('input', (e) => { $('colorsLabel').textContent = e.target.value; });
$('holdRange').addEventListener('input', (e) => {
  $('holdLabel').textContent = `${e.target.value} cuadro${e.target.value === '1' ? '' : 's'}`;
});

$('fileInput').addEventListener('change', async (e) => {
  const files = [...e.target.files];
  if (!files.length) return;
  const status = $('importStatus');
  const opts = { fit: $('fitSelect').value, maxColors: Number($('colorsRange').value) };
  const hold = Number($('holdRange').value);
  const all = [];
  for (let k = 0; k < files.length; k++) {
    status.textContent = `Procesando ${k + 1} de ${files.length}…`;
    try {
      const frames = await fileToFrames(files[k], opts);
      if (frames.length === 1) for (let h = 0; h < hold; h++) all.push(Uint16Array.from(frames[0]));
      else all.push(...frames);
    } catch (err) {
      log(`No se pudo leer ${files[k].name}`);
    }
  }
  status.textContent = all.length ? `Listo: ${all.length} cuadros.` : 'No se pudo convertir ninguna imagen.';
  if (all.length) addFrames(all, 'Imágenes');
  e.target.value = '';
});

// ---------- Ajustes ----------
function setSpeed(ms) {
  state.frameMs = ms;
  $('speedRange').value = String(ms);
  $('speedLabel').textContent = `${ms} ms`;
  save();
}
$('speedRange').addEventListener('input', (e) => setSpeed(Number(e.target.value)));
$('loopChk').addEventListener('change', (e) => { state.loop = e.target.checked; save(); });

$('brightRange').addEventListener('input', (e) => {
  state.brightness = Number(e.target.value) / 100;
  $('brightLabel').textContent = `${e.target.value}%`;
  render();
  save();
  liveSend();
});

$('onBtn').addEventListener('click', async () => {
  try {
    await curtain.power(true);
    curtain.shown = null;
    liveSend();
  } catch (e) { log(e.message); }
});
$('offBtn').addEventListener('click', async () => {
  stopPlayback();
  try { await curtain.power(false); } catch (e) { log(e.message); }
});
$('resendBtn').addEventListener('click', () => { curtain.shown = null; liveSend(); });
$('forgetBtn').addEventListener('click', () => { stopPlayback(); curtain.forget(); log('Cortina olvidada'); });

function setHiddenRows(n) {
  state.hiddenRows = n;
  FX.setVisibleRows(visibleRows());
  $('hiddenRange').value = String(n);
  $('hiddenLabel').textContent = String(n);
  $('hiddenInfo').textContent = `Se usan ${visibleRows()} filas de 20 (${visibleRows() * W} luces). Vuelve a crear las animaciones para que se acomoden.`;
}
$('hiddenRange').addEventListener('input', (e) => {
  setHiddenRows(Number(e.target.value));
  render();
  save();
  liveSend();
});

function readIntro() {
  state.intro = {
    on: $('introChk').checked,
    id: Math.min(100, Math.max(1, Number($('introId').value) || 1)),
    secs: Math.min(60, Math.max(1, Number($('introSecs').value) || 6)),
  };
  save();
}
['introChk', 'introId', 'introSecs'].forEach((id) => $(id).addEventListener('change', readIntro));

function readMapping() {
  state.mapping = {
    order: $('orderSelect').value,
    flipX: $('flipXChk').checked,
    flipY: $('flipYChk').checked,
    serpentine: $('serpChk').checked,
  };
  curtain.setMapping(state.mapping);
  save();
  if (state.override) sendOverride(state.override);
  else liveSend();
}
['orderSelect', 'flipXChk', 'flipYChk', 'serpChk'].forEach((id) => $(id).addEventListener('change', readMapping));

async function sendOverride(f) {
  stopPlayback();
  state.override = f;
  render();
  if (curtain.connected) {
    try { await curtain.showFrame(outFrame(f)); } catch (e) { log(e.message); }
  }
}

$('testPatternBtn').addEventListener('click', () => {
  const f = blankFrame();
  for (let x = 1; x < W; x++) f[x] = 0x51ff; // verde: fila de arriba
  for (let y = 1; y < H; y++) f[y * W] = 0xa1ff; // azul: columna izquierda
  f[0] = 0x01ff; // rojo: esquina superior izquierda
  sendOverride(f);
  log('Patrón de prueba enviado. Toca un cuadro para volver.');
});

$('testColorsBtn').addEventListener('click', async () => {
  const colors = [[0x01ff, 'rojo'], [0x29ff, 'amarillo'], [0x51ff, 'verde'], [0xa1ff, 'azul'], [0xc9ff, 'rosa'], [0x001f, 'blanco']];
  for (const [c, name] of colors) {
    await sendOverride(new Uint16Array(N).fill(c));
    $('frameLabel').textContent = name;
    await sleep(1200);
  }
  state.override = null;
  render();
  liveSend();
});

$('builtinBtn').addEventListener('click', async () => {
  stopPlayback();
  const id = Math.max(1, Math.min(100, Number($('builtinId').value) || 1));
  try {
    await curtain.builtinEffect(id, 0x50, 0x50);
    log(`Efecto de la cortina n.º ${id} enviado`);
  } catch (e) { log(e.message); }
});

// ---------- Programar ----------
let scheduleAt = null;
let scheduleTimer = null;

function fmtRemaining(ms) {
  const s = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${h ? h + ' h ' : ''}${m} min ${s % 60} s`;
}

function cancelSchedule() {
  clearInterval(scheduleTimer);
  scheduleTimer = null;
  scheduleAt = null;
  $('cancelScheduleBtn').classList.add('hidden');
  $('scheduleLabel').textContent = '';
  if (!state.playing) releaseWakeLock();
}

$('scheduleBtn').addEventListener('click', () => {
  const v = $('scheduleTime').value;
  if (!v) return;
  const [hh, mm] = v.split(':').map(Number);
  const at = new Date();
  at.setHours(hh, mm, 0, 0);
  if (at <= new Date()) at.setDate(at.getDate() + 1);
  cancelSchedule();
  scheduleAt = at;
  requestWakeLock();
  $('cancelScheduleBtn').classList.remove('hidden');
  const tick = () => {
    const left = scheduleAt - new Date();
    if (left <= 0) {
      cancelSchedule();
      log('¡Hora de la sorpresa! Iniciando animación');
      state.loop = true;
      $('loopChk').checked = true;
      startPlayback(true);
      return;
    }
    $('scheduleLabel').textContent = `Empieza en ${fmtRemaining(left)}` + (curtain.connected ? '' : ' · ⚠️ la cortina no está conectada');
  };
  tick();
  scheduleTimer = setInterval(tick, 1000);
});
$('cancelScheduleBtn').addEventListener('click', cancelSchedule);

// ---------- Proyecto ----------
$('exportBtn').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(serialize())], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = 'proyecto-luces.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
});
$('importBtn').addEventListener('click', () => $('projectInput').click());
$('projectInput').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    applyData(JSON.parse(await file.text()));
    syncControls();
    framesChanged(0);
    log('Proyecto importado');
  } catch (err) {
    log('No se pudo importar: ' + err.message);
  }
  e.target.value = '';
});
$('resetBtn').addEventListener('click', () => {
  if (!confirm('¿Borrar todos los cuadros?')) return;
  stopPlayback();
  state.frames = [blankFrame()];
  framesChanged(0);
});

// ---------- Reproductor y pestañas ----------
$('playBtn').addEventListener('click', () => (state.playing ? stopPlayback() : startPlayback()));
$('prevBtn').addEventListener('click', () => selectFrame((state.current - 1 + state.frames.length) % state.frames.length));
$('nextBtn').addEventListener('click', () => selectFrame((state.current + 1) % state.frames.length));

document.querySelectorAll('.tab').forEach((t) => {
  t.addEventListener('click', () => {
    document.querySelectorAll('.tab').forEach((x) => x.classList.toggle('active', x === t));
    document.querySelectorAll('.panel').forEach((p) => p.classList.toggle('hidden', p.dataset.panel !== t.dataset.tab));
  });
});
document.querySelectorAll('.tool').forEach((b) => b.addEventListener('click', () => setTool(b.dataset.tool)));
$('colorInput').addEventListener('input', (e) => { setColor(hexToHsv16(e.target.value)); setTool('pen'); });

function syncControls() {
  $('speedRange').value = String(state.frameMs);
  $('speedLabel').textContent = `${state.frameMs} ms`;
  $('loopChk').checked = state.loop;
  const b = Math.round(state.brightness * 100);
  $('brightRange').value = String(b);
  $('brightLabel').textContent = `${b}%`;
  $('orderSelect').value = state.mapping.order;
  $('flipXChk').checked = state.mapping.flipX;
  $('flipYChk').checked = state.mapping.flipY;
  $('serpChk').checked = state.mapping.serpentine;
  curtain.setMapping(state.mapping);
  setHiddenRows(state.hiddenRows);
  $('introChk').checked = state.intro.on;
  $('introId').value = String(state.intro.id);
  $('introSecs').value = String(state.intro.secs);
}

// ---------- Inicio ----------
load();
buildPalette();
setColor(state.color);
syncControls();
renderStrip();
if (!Curtain.supported()) $('unsupported').classList.remove('hidden');
updateStatus();
new ResizeObserver(resizeCanvas).observe(canvas);
resizeCanvas();
