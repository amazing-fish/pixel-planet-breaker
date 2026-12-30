import { LengthMetricsUnit } from '@kit.ArkUI';
import { ICanvas2D, IGradient, IImageData, IOffscreenCanvas, OffscreenCanvasFactory } from '../render/RenderTypes';

class ArkGradientAdapter implements IGradient {
  private grad: CanvasGradient;

  constructor(grad: CanvasGradient) {
    this.grad = grad;
  }

  addColorStop(offset: number, color: string): void {
    this.grad.addColorStop(offset, color);
  }

  raw(): CanvasGradient {
    return this.grad;
  }
}

class ArkCanvas2DAdapter implements ICanvas2D {
  private ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
  private onMutate: (() => void) | null;
  private shadowFill: string | null = null;
  private shadowStroke: string | null = null;
  private shadowLineWidth: number = -1;
  private shadowAlpha: number = -1;
  private shadowFont: string | null = null;
  private shadowSmooth: boolean | null = null;

  constructor(
    ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D,
    onMutate: (() => void) | null = null
  ) {
    this.ctx = ctx;
    this.onMutate = onMutate;
  }

  private markDirty(): void {
    if (this.onMutate !== null) {
      this.onMutate();
    }
  }

  private resetShadowState(): void {
    this.shadowFill = null;
    this.shadowStroke = null;
    this.shadowLineWidth = -1;
    this.shadowAlpha = -1;
    this.shadowFont = null;
    this.shadowSmooth = null;
  }

  get fillStyle(): string | IGradient {
    return this.ctx.fillStyle as string;
  }
  set fillStyle(val: string | IGradient) {
    if (val instanceof ArkGradientAdapter) {
      this.shadowFill = null;
      this.ctx.fillStyle = val.raw();
    } else {
      const s: string = val as string;
      if (s === this.shadowFill) {
        return;
      }
      this.shadowFill = s;
      this.ctx.fillStyle = s;
    }
  }

  get strokeStyle(): string { return this.ctx.strokeStyle as string; }
  set strokeStyle(val: string) {
    if (val === this.shadowStroke) {
      return;
    }
    this.shadowStroke = val;
    this.ctx.strokeStyle = val;
  }

  get lineWidth(): number { return this.ctx.lineWidth; }
  set lineWidth(val: number) {
    if (val === this.shadowLineWidth) {
      return;
    }
    this.shadowLineWidth = val;
    this.ctx.lineWidth = val;
  }

  get globalAlpha(): number { return this.ctx.globalAlpha; }
  set globalAlpha(val: number) {
    if (val === this.shadowAlpha) {
      return;
    }
    this.shadowAlpha = val;
    this.ctx.globalAlpha = val;
  }

  get globalCompositeOperation(): string { return this.ctx.globalCompositeOperation; }
  set globalCompositeOperation(val: string) { this.ctx.globalCompositeOperation = val; }

  get imageSmoothingEnabled(): boolean { return this.ctx.imageSmoothingEnabled; }
  set imageSmoothingEnabled(val: boolean) {
    if (val === this.shadowSmooth) {
      return;
    }
    this.shadowSmooth = val;
    this.ctx.imageSmoothingEnabled = val;
  }

  get font(): string { return this.ctx.font; }
  set font(val: string) {
    if (val === this.shadowFont) {
      return;
    }
    this.shadowFont = val;
    this.ctx.font = val;
  }

  get textAlign(): string { return this.ctx.textAlign; }
  set textAlign(val: string) { this.ctx.textAlign = val as CanvasTextAlign; }

  get textBaseline(): string { return this.ctx.textBaseline; }
  set textBaseline(val: string) { this.ctx.textBaseline = val as CanvasTextBaseline; }

  save(): void {
    this.resetShadowState();
    this.ctx.save();
  }
  restore(): void {
    this.resetShadowState();
    this.ctx.restore();
  }
  translate(x: number, y: number): void { this.ctx.translate(x, y); }
  rotate(angle: number): void { this.ctx.rotate(angle); }
  scale(x: number, y: number): void { this.ctx.scale(x, y); }
  clearRect(x: number, y: number, w: number, h: number): void {
    this.ctx.clearRect(x, y, w, h);
    this.markDirty();
  }
  fillRect(x: number, y: number, w: number, h: number): void {
    this.ctx.fillRect(x, y, w, h);
    this.markDirty();
  }
  strokeRect(x: number, y: number, w: number, h: number): void {
    this.ctx.strokeRect(x, y, w, h);
  }
  beginPath(): void { this.ctx.beginPath(); }
  closePath(): void { this.ctx.closePath(); }
  moveTo(x: number, y: number): void { this.ctx.moveTo(x, y); }
  lineTo(x: number, y: number): void { this.ctx.lineTo(x, y); }
  arc(x: number, y: number, r: number, startAngle: number, endAngle: number, counterclockwise: boolean = false): void {
    this.ctx.arc(x, y, r, startAngle, endAngle, counterclockwise);
  }
  ellipse(x: number, y: number, rx: number, ry: number, rotation: number, startAngle: number, endAngle: number): void {
    this.ctx.ellipse(x, y, rx, ry, rotation, startAngle, endAngle);
  }
  fill(): void {
    this.ctx.fill();
    this.markDirty();
  }
  stroke(): void {
    this.ctx.stroke();
    this.markDirty();
  }
  fillText(text: string, x: number, y: number): void { this.ctx.fillText(text, x, y); }
  createRadialGradient(x0: number, y0: number, r0: number, x1: number, y1: number, r1: number): IGradient {
    return new ArkGradientAdapter(this.ctx.createRadialGradient(x0, y0, r0, x1, y1, r1));
  }
  createLinearGradient(x0: number, y0: number, x1: number, y1: number): IGradient {
    return new ArkGradientAdapter(this.ctx.createLinearGradient(x0, y0, x1, y1));
  }
  drawImage(image: Object, a: number, b: number, c: number, d: number, e?: number, f?: number, g?: number, h?: number): void {
    const src: ImageBitmap = image as ImageBitmap;
    if (e !== undefined && f !== undefined && g !== undefined && h !== undefined) {
      this.ctx.drawImage(src, a, b, c, d, e, f, g, h);
    } else {
      this.ctx.drawImage(src, a, b, c, d);
    }
    this.markDirty();
  }
  getImageData(sx: number, sy: number, sw: number, sh: number): IImageData {
    return this.ctx.getImageData(sx, sy, sw, sh) as IImageData;
  }
  putImageData(imagedata: IImageData, dx: number, dy: number): void {
    this.ctx.putImageData(imagedata as ImageData, dx, dy);
    this.markDirty();
  }
}

class ArkOffscreenCanvasAdapter implements IOffscreenCanvas {
  width: number;
  height: number;
  private canvas: OffscreenCanvas;
  private ctxAdapter: ArkCanvas2DAdapter;
  private cachedBitmap: ImageBitmap | null = null;
  private dirty: boolean = true;

  constructor(width: number, height: number) {
    this.width = width;
    this.height = height;
    this.canvas = new OffscreenCanvas(width, height, LengthMetricsUnit.PX);
    const offCtx: OffscreenCanvasRenderingContext2D = this.canvas.getContext('2d');
    offCtx.imageSmoothingEnabled = false;
    this.ctxAdapter = new ArkCanvas2DAdapter(offCtx, () => {
      this.dirty = true;
    });
  }

  getContext2D(): ICanvas2D {
    return this.ctxAdapter;
  }

  getSource(): Object {
    if (this.dirty || this.cachedBitmap === null) {
      if (this.cachedBitmap !== null) {
        this.cachedBitmap.close();
      }
      this.cachedBitmap = this.canvas.transferToImageBitmap();
      this.dirty = false;
    }
    return this.cachedBitmap;
  }

  dispose(): void {
    if (this.cachedBitmap !== null) {
      this.cachedBitmap.close();
      this.cachedBitmap = null;
    }
    this.dirty = true;
  }
}

export function wrapArkCanvasContext(ctx: CanvasRenderingContext2D): ICanvas2D {
  return new ArkCanvas2DAdapter(ctx);
}

export const createArkOffscreenCanvas: OffscreenCanvasFactory = (width: number, height: number): IOffscreenCanvas => {
  return new ArkOffscreenCanvasAdapter(width, height);
};
