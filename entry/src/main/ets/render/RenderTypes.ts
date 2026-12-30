export interface IImageData {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray;
}

export interface IGradient {
  addColorStop(offset: number, color: string): void;
}

export interface ICanvas2D {
  fillStyle: string | IGradient;
  strokeStyle: string;
  lineWidth: number;
  globalAlpha: number;
  globalCompositeOperation: string;
  imageSmoothingEnabled: boolean;
  font: string;
  textAlign: string;
  textBaseline: string;

  save(): void;
  restore(): void;
  translate(x: number, y: number): void;
  rotate(angle: number): void;
  scale(x: number, y: number): void;
  clearRect(x: number, y: number, w: number, h: number): void;
  fillRect(x: number, y: number, w: number, h: number): void;
  strokeRect(x: number, y: number, w: number, h: number): void;
  beginPath(): void;
  closePath(): void;
  moveTo(x: number, y: number): void;
  lineTo(x: number, y: number): void;
  arc(x: number, y: number, r: number, startAngle: number, endAngle: number, counterclockwise?: boolean): void;
  ellipse(x: number, y: number, rx: number, ry: number, rotation: number, startAngle: number, endAngle: number): void;
  fill(): void;
  stroke(): void;
  fillText(text: string, x: number, y: number): void;
  createRadialGradient(x0: number, y0: number, r0: number, x1: number, y1: number, r1: number): IGradient;
  createLinearGradient(x0: number, y0: number, x1: number, y1: number): IGradient;
  drawImage(image: Object, sx: number, sy: number, sw: number, sh: number, dx: number, dy: number, dw: number, dh: number): void;
  drawImage(image: Object, dx: number, dy: number, dw: number, dh: number): void;
  getImageData(sx: number, sy: number, sw: number, sh: number): IImageData;
  putImageData(imagedata: IImageData, dx: number, dy: number): void;
}

export interface IOffscreenCanvas {
  width: number;
  height: number;
  getContext2D(): ICanvas2D;
  getSource(): Object;
  dispose?(): void;
}

export type OffscreenCanvasFactory = (width: number, height: number) => IOffscreenCanvas;

const RGB_OPAQUE_CACHE_LIMIT: number = 512;
const RGB_ALPHA_CACHE_LIMIT: number = 1024;
const RGB_OPAQUE_CSS_CACHE: Map<number, string> = new Map<number, string>();
const RGB_ALPHA_CSS_CACHE: Map<number, string> = new Map<number, string>();

export function rgbToCss(rgb: number, alpha: number = 1): string {
  const cleanRgb: number = rgb & 0xffffff;
  const aByte: number = alpha >= 0.999 ? 255 : Math.max(0, Math.min(255, Math.round(alpha * 255)));
  if (aByte === 255) {
    const cached: string | undefined = RGB_OPAQUE_CSS_CACHE.get(cleanRgb);
    if (cached !== undefined) {
      return cached;
    }
    if (RGB_OPAQUE_CSS_CACHE.size >= RGB_OPAQUE_CACHE_LIMIT) {
      RGB_OPAQUE_CSS_CACHE.clear();
    }
    const r: number = (cleanRgb >>> 16) & 0xff;
    const g: number = (cleanRgb >>> 8) & 0xff;
    const b: number = cleanRgb & 0xff;
    const css: string = `rgb(${r},${g},${b})`;
    RGB_OPAQUE_CSS_CACHE.set(cleanRgb, css);
    return css;
  }
  const key: number = cleanRgb * 256 + aByte;
  const cached: string | undefined = RGB_ALPHA_CSS_CACHE.get(key);
  if (cached !== undefined) {
    return cached;
  }
  if (RGB_ALPHA_CSS_CACHE.size >= RGB_ALPHA_CACHE_LIMIT) {
    RGB_ALPHA_CSS_CACHE.clear();
  }
  const r: number = (cleanRgb >>> 16) & 0xff;
  const g: number = (cleanRgb >>> 8) & 0xff;
  const b: number = cleanRgb & 0xff;
  const css: string = `rgba(${r},${g},${b},${(aByte / 255).toFixed(3)})`;
  RGB_ALPHA_CSS_CACHE.set(key, css);
  return css;
}
