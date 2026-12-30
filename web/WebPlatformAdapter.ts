import { AudioCueId } from '@core/events/EventBus';
import { GameSaveData, validateAndMigrateSave } from '@core/model/GameState';
import { ICanvas2D, IGradient, IImageData, IOffscreenCanvas, OffscreenCanvasFactory } from '@render/RenderTypes';

const STORAGE_PRIMARY = 'ppb_v2_save_primary';
const STORAGE_BACKUP = 'ppb_v2_save_backup';
const AUDIO_COOLDOWN_MS = 40;

class WebGradientAdapter implements IGradient {
  constructor(private readonly grad: CanvasGradient) {}
  addColorStop(offset: number, color: string): void {
    this.grad.addColorStop(offset, color);
  }
  raw(): CanvasGradient {
    return this.grad;
  }
}

class WebCanvas2DAdapter implements ICanvas2D {
  constructor(private readonly ctx: CanvasRenderingContext2D) {}

  get fillStyle(): string | IGradient {
    return this.ctx.fillStyle as string;
  }
  set fillStyle(val: string | IGradient) {
    if (val instanceof WebGradientAdapter) {
      this.ctx.fillStyle = val.raw();
    } else {
      this.ctx.fillStyle = val as string;
    }
  }

  get strokeStyle(): string { return this.ctx.strokeStyle as string; }
  set strokeStyle(val: string) { this.ctx.strokeStyle = val; }

  get lineWidth(): number { return this.ctx.lineWidth; }
  set lineWidth(val: number) { this.ctx.lineWidth = val; }

  get globalAlpha(): number { return this.ctx.globalAlpha; }
  set globalAlpha(val: number) { this.ctx.globalAlpha = val; }

  get globalCompositeOperation(): string { return this.ctx.globalCompositeOperation; }
  set globalCompositeOperation(val: string) { this.ctx.globalCompositeOperation = val as GlobalCompositeOperation; }

  get imageSmoothingEnabled(): boolean { return this.ctx.imageSmoothingEnabled; }
  set imageSmoothingEnabled(val: boolean) { this.ctx.imageSmoothingEnabled = val; }

  get font(): string { return this.ctx.font; }
  set font(val: string) { this.ctx.font = val; }

  get textAlign(): string { return this.ctx.textAlign; }
  set textAlign(val: string) { this.ctx.textAlign = val as CanvasTextAlign; }

  get textBaseline(): string { return this.ctx.textBaseline; }
  set textBaseline(val: string) { this.ctx.textBaseline = val as CanvasTextBaseline; }

  save(): void { this.ctx.save(); }
  restore(): void { this.ctx.restore(); }
  translate(x: number, y: number): void { this.ctx.translate(x, y); }
  rotate(angle: number): void { this.ctx.rotate(angle); }
  scale(x: number, y: number): void { this.ctx.scale(x, y); }
  clearRect(x: number, y: number, w: number, h: number): void { this.ctx.clearRect(x, y, w, h); }
  fillRect(x: number, y: number, w: number, h: number): void { this.ctx.fillRect(x, y, w, h); }
  strokeRect(x: number, y: number, w: number, h: number): void { this.ctx.strokeRect(x, y, w, h); }
  beginPath(): void { this.ctx.beginPath(); }
  closePath(): void { this.ctx.closePath(); }
  moveTo(x: number, y: number): void { this.ctx.moveTo(x, y); }
  lineTo(x: number, y: number): void { this.ctx.lineTo(x, y); }
  arc(x: number, y: number, r: number, startAngle: number, endAngle: number, counterclockwise = false): void {
    this.ctx.arc(x, y, r, startAngle, endAngle, counterclockwise);
  }
  ellipse(x: number, y: number, rx: number, ry: number, rotation: number, startAngle: number, endAngle: number): void {
    this.ctx.ellipse(x, y, rx, ry, rotation, startAngle, endAngle);
  }
  fill(): void { this.ctx.fill(); }
  stroke(): void { this.ctx.stroke(); }
  fillText(text: string, x: number, y: number): void { this.ctx.fillText(text, x, y); }
  createRadialGradient(x0: number, y0: number, r0: number, x1: number, y1: number, r1: number): IGradient {
    return new WebGradientAdapter(this.ctx.createRadialGradient(x0, y0, r0, x1, y1, r1));
  }
  createLinearGradient(x0: number, y0: number, x1: number, y1: number): IGradient {
    return new WebGradientAdapter(this.ctx.createLinearGradient(x0, y0, x1, y1));
  }
  drawImage(image: Object, a: number, b: number, c: number, d: number, e?: number, f?: number, g?: number, h?: number): void {
    const src = image as CanvasImageSource;
    if (e !== undefined && f !== undefined && g !== undefined && h !== undefined) {
      this.ctx.drawImage(src, a, b, c, d, e, f, g, h);
    } else {
      this.ctx.drawImage(src, a, b, c, d);
    }
  }
  getImageData(sx: number, sy: number, sw: number, sh: number): IImageData {
    return this.ctx.getImageData(sx, sy, sw, sh);
  }
  putImageData(imagedata: IImageData, dx: number, dy: number): void {
    this.ctx.putImageData(imagedata as ImageData, dx, dy);
  }
}

class WebOffscreenCanvasAdapter implements IOffscreenCanvas {
  width: number;
  height: number;
  private canvas: HTMLCanvasElement;
  private adapter: WebCanvas2DAdapter;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.canvas = document.createElement('canvas');
    this.canvas.width = width;
    this.canvas.height = height;
    const ctx = this.canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Failed to acquire 2D context for offscreen canvas');
    }
    this.adapter = new WebCanvas2DAdapter(ctx);
  }

  getContext2D(): ICanvas2D {
    return this.adapter;
  }

  getSource(): Object {
    return this.canvas;
  }
}

export function wrapWebCanvasContext(ctx: CanvasRenderingContext2D): ICanvas2D {
  return new WebCanvas2DAdapter(ctx);
}

export const createWebOffscreenCanvas: OffscreenCanvasFactory = (width: number, height: number): IOffscreenCanvas => {
  return new WebOffscreenCanvasAdapter(width, height);
};

export class WebAudioSynth {
  private ctx: AudioContext | null = null;
  private enabled = true;
  private lastPlay = new Map<AudioCueId, number>();

  unlock(): void {
    if (!this.ctx && typeof AudioContext !== 'undefined') {
      try {
        this.ctx = new AudioContext();
      } catch (_err) {
        this.ctx = null;
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  play(cue: AudioCueId, gain = 0.7): void {
    if (!this.enabled || !this.ctx || this.ctx.state !== 'running') {
      return;
    }
    const nowMs = performance.now();
    const prev = this.lastPlay.get(cue) ?? 0;
    if (nowMs - prev < AUDIO_COOLDOWN_MS) {
      return;
    }
    this.lastPlay.set(cue, nowMs);

    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const amp = this.ctx.createGain();
    osc.connect(amp);
    amp.connect(this.ctx.destination);

    let dur = 0.09;
    let vol = Math.min(0.18, gain * 0.14);
    switch (cue) {
      case 'launch':
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(220, t);
        osc.frequency.exponentialRampToValueAtTime(520, t + 0.06);
        dur = 0.065;
        vol = 0.08;
        break;
      case 'weakpoint':
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(660, t);
        osc.frequency.setValueAtTime(990, t + 0.045);
        osc.frequency.exponentialRampToValueAtTime(1480, t + 0.14);
        dur = 0.16;
        vol = 0.17;
        break;
      case 'layer_break':
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(260, t);
        osc.frequency.setValueAtTime(390, t + 0.06);
        osc.frequency.setValueAtTime(520, t + 0.12);
        dur = 0.28;
        vol = 0.16;
        break;
      case 'overdrive':
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(180, t);
        osc.frequency.exponentialRampToValueAtTime(880, t + 0.28);
        dur = 0.34;
        vol = 0.2;
        break;
      case 'fire_gravel':
        osc.type = 'square';
        osc.frequency.setValueAtTime(340, t);
        osc.frequency.exponentialRampToValueAtTime(95, t + 0.07);
        dur = 0.075;
        break;
      case 'fire_cluster':
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(240, t);
        osc.frequency.exponentialRampToValueAtTime(65, t + 0.12);
        dur = 0.13;
        break;
      case 'fire_drill':
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(180, t);
        osc.frequency.linearRampToValueAtTime(420, t + 0.06);
        osc.frequency.exponentialRampToValueAtTime(80, t + 0.16);
        dur = 0.16;
        break;
      case 'fire_meteor':
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(160, t);
        osc.frequency.exponentialRampToValueAtTime(38, t + 0.24);
        dur = 0.25;
        vol = 0.22;
        break;
      case 'fire_singularity':
        osc.type = 'sine';
        osc.frequency.setValueAtTime(520, t);
        osc.frequency.exponentialRampToValueAtTime(48, t + 0.34);
        dur = 0.35;
        vol = 0.22;
        break;
      case 'crit':
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(720, t);
        osc.frequency.exponentialRampToValueAtTime(1240, t + 0.09);
        dur = 0.1;
        vol = 0.12;
        break;
      case 'upgrade':
        osc.type = 'square';
        osc.frequency.setValueAtTime(440, t);
        osc.frequency.setValueAtTime(660, t + 0.05);
        dur = 0.12;
        vol = 0.1;
        break;
      case 'milestone':
      case 'prestige':
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(440, t);
        osc.frequency.setValueAtTime(554, t + 0.07);
        osc.frequency.setValueAtTime(659, t + 0.14);
        osc.frequency.setValueAtTime(880, t + 0.21);
        dur = 0.36;
        vol = 0.16;
        break;
      case 'core_shatter':
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(220, t);
        osc.frequency.exponentialRampToValueAtTime(32, t + 0.55);
        dur = 0.58;
        vol = 0.24;
        break;
      case 'event_spawn':
      case 'event_hit':
        osc.type = 'sine';
        osc.frequency.setValueAtTime(620, t);
        osc.frequency.exponentialRampToValueAtTime(980, t + 0.11);
        dur = 0.12;
        vol = 0.12;
        break;
      default:
        osc.type = 'sine';
        osc.frequency.setValueAtTime(540, t);
        dur = 0.06;
        vol = 0.08;
    }

    amp.gain.setValueAtTime(vol, t);
    amp.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.start(t);
    osc.stop(t + dur + 0.01);
  }
}

export class WebSaveStorage {
  load(): GameSaveData | null {
    try {
      const primary = localStorage.getItem(STORAGE_PRIMARY);
      if (primary) {
        const valid = validateAndMigrateSave(primary);
        if (valid) {
          return valid;
        }
      }
      const backup = localStorage.getItem(STORAGE_BACKUP);
      if (backup) {
        return validateAndMigrateSave(backup);
      }
    } catch (_err) {
      return null;
    }
    return null;
  }

  save(data: GameSaveData): void {
    try {
      const raw = JSON.stringify(data);
      const prev = localStorage.getItem(STORAGE_PRIMARY);
      if (prev && validateAndMigrateSave(prev)) {
        localStorage.setItem(STORAGE_BACKUP, prev);
      }
      localStorage.setItem(STORAGE_PRIMARY, raw);
    } catch (_err) {
      // Ignore storage quota errors inside sandboxed viewers
    }
  }
}
