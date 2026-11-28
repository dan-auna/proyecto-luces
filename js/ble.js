// Conexión Bluetooth con la cortina Surplife (nombre "IOTBTxxx").
// Solo se comunica con el dispositivo que elijas en la ventana de Chrome.
// Formato de cada mensaje (escrito en la característica 0xFF01):
//   [secuencia u16 BE] 80 00 [largo u16 BE] [largo+1] 0A [comando...]

import { N, W } from './color.js';

const SERVICE = 0xffff;
const WRITE_CHAR = 0xff01;
const NOTIFY_CHAR = 0xff02;

export class Curtain extends EventTarget {
  constructor() {
    super();
    this.device = null;
    this.chr = null;
    this.seq = 0;
    this.chain = Promise.resolve();
    this.shown = null; // lo que creemos que la cortina muestra ahora
    this.poweredOn = false;
    this.mapping = { order: 'cols', flipX: false, flipY: false, serpentine: false };
  }

  static supported() {
    return typeof navigator !== 'undefined' && 'bluetooth' in navigator;
  }

  get connected() {
    return !!(this.device && this.device.gatt && this.device.gatt.connected && this.chr);
  }

  get name() {
    return this.device ? this.device.name : '';
  }

  _changed() {
    this.dispatchEvent(new Event('change'));
  }

  async connect() {
    if (!this.device) {
      this.device = await navigator.bluetooth.requestDevice({
        filters: [{ namePrefix: 'IOTBT' }],
        optionalServices: [SERVICE],
      });
      this.device.addEventListener('gattserverdisconnected', () => {
        this.chr = null;
        this.shown = null;
        this.poweredOn = false;
        this._changed();
      });
    }
    const server = await this.device.gatt.connect();
    const service = await server.getPrimaryService(SERVICE);
    this.chr = await service.getCharacteristic(WRITE_CHAR);
    try {
      const notify = await service.getCharacteristic(NOTIFY_CHAR);
      await notify.startNotifications();
    } catch (e) {
      // Las respuestas no son necesarias
    }
    this.shown = null;
    this.poweredOn = false;
    this._changed();
  }

  disconnect() {
    if (this.device && this.device.gatt.connected) this.device.gatt.disconnect();
  }

  forget() {
    this.disconnect();
    this.device = null;
    this.chr = null;
    this._changed();
  }

  buildPacket(payload) {
    this.seq = (this.seq + 1) & 0xffff;
    const len = payload.length;
    const out = new Uint8Array(8 + len);
    out.set([this.seq >> 8, this.seq & 255, 0x80, 0x00, (len >> 8) & 255, len & 255, (len + 1) & 255, 0x0a]);
    out.set(payload, 8);
    return out;
  }

  // Envía un comando. Los envíos se hacen en fila, uno detrás de otro.
  send(payload) {
    const job = this.chain.then(async () => {
      if (!this.connected) throw new Error('La cortina no está conectada');
      const pkt = this.buildPacket(Uint8Array.from(payload));
      if (this.chr.writeValueWithResponse) await this.chr.writeValueWithResponse(pkt);
      else await this.chr.writeValue(pkt);
    });
    this.chain = job.catch(() => {});
    return job;
  }

  async power(on) {
    await this.send([0x71, on ? 0x23 : 0x24]);
    this.poweredOn = on;
    if (!on) this.shown = null;
  }

  fill(color) {
    return this.send([0xe2, 0x0b, color >> 8, color & 255]);
  }

  mask(color, bits) {
    return this.send([0xe2, 0x0c, 0x90, color >> 8, color & 255, ...bits]);
  }

  // Efectos que trae la cortina (experimental: números de efecto sin documentar)
  builtinEffect(id, speed, brightness) {
    this.shown = null;
    return this.send([0xe0, 0x02, 0x00, id & 255, speed & 255, brightness & 255]);
  }

  setMapping(m) {
    this.mapping = { ...this.mapping, ...m };
    this.shown = null;
  }

  // Posición en pantalla (x,y) -> número de LED en la cortina
  ledIndex(x, y) {
    const m = this.mapping;
    if (m.flipX) x = W - 1 - x;
    if (m.flipY) y = W - 1 - y;
    if (m.order === 'rows') {
      if (m.serpentine && y % 2) x = W - 1 - x;
      return y * W + x;
    }
    if (m.serpentine && x % 2) y = W - 1 - y;
    return x * W + y;
  }

  maskFor(indices) {
    const bits = new Uint8Array(N / 8);
    for (const i of indices) {
      const k = this.ledIndex(i % W, Math.floor(i / W));
      bits[k >> 3] |= 0x80 >> (k & 7);
    }
    return bits;
  }

  // Muestra un cuadro completo (400 colores, fila por fila desde arriba a la izquierda).
  // Solo envía los LEDs que cambiaron, agrupados por color: un mensaje por color.
  async showFrame(frame) {
    const prev = this.shown;
    let changed = 0;
    for (let i = 0; i < N; i++) if (!prev || prev[i] !== frame[i]) changed++;
    if (prev && changed === 0) return 0;

    const groups = new Map();
    const add = (c, i) => {
      if (!groups.has(c)) groups.set(c, []);
      groups.get(c).push(i);
    };

    let sent = 0;
    try {
      if (!this.poweredOn) {
        await this.power(true);
        sent++;
      }
      if (!prev || changed > 300) {
        const count = new Map();
        for (const c of frame) count.set(c, (count.get(c) || 0) + 1);
        let bg = 0;
        let best = -1;
        for (const [c, n] of count) if (n > best) { best = n; bg = c; }
        await this.fill(bg);
        sent++;
        for (let i = 0; i < N; i++) if (frame[i] !== bg) add(frame[i], i);
      } else {
        for (let i = 0; i < N; i++) if (prev[i] !== frame[i]) add(frame[i], i);
      }
      for (const [c, list] of groups) {
        await this.mask(c, this.maskFor(list));
        sent++;
      }
      this.shown = Uint16Array.from(frame);
    } catch (e) {
      this.shown = null;
      throw e;
    }
    return sent;
  }
}
