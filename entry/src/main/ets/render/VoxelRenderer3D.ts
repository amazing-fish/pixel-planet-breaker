import { RgbColor } from '../core/config/PlanetsConfig';
import { ICanvas2D } from './RenderTypes';

// Shared stellar sunlight vector matching PlanetLightingCache.ts
export const LIGHT_X: number = -0.56;
export const LIGHT_Y: number = -0.52;
export const LIGHT_Z: number = 0.646;

export type Mat3 = Float32Array;

export interface VoxelBox {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  color: RgbColor;
  emissive?: boolean;
}

export function createMat3(): Mat3 {
  const m: Mat3 = new Float32Array(9);
  m[0] = 1;
  m[4] = 1;
  m[8] = 1;
  return m;
}

export function mat3Identity(out: Mat3): void {
  out[0] = 1; out[1] = 0; out[2] = 0;
  out[3] = 0; out[4] = 1; out[5] = 0;
  out[6] = 0; out[7] = 0; out[8] = 1;
}

export function mat3Copy(out: Mat3, src: Float32Array): void {
  for (let i = 0; i < 9; i++) {
    out[i] = src[i];
  }
}

export function mat3FromEuler(out: Mat3, rx: number, ry: number, rz: number): void {
  const cx: number = Math.cos(rx);
  const sx: number = Math.sin(rx);
  const cy: number = Math.cos(ry);
  const sy: number = Math.sin(ry);
  const cz: number = Math.cos(rz);
  const sz: number = Math.sin(rz);

  // R = Rz * Ry * Rx
  out[0] = cz * cy;
  out[1] = cz * sy * sx - sz * cx;
  out[2] = cz * sy * cx + sz * sx;
  out[3] = sz * cy;
  out[4] = sz * sy * sx + cz * cx;
  out[5] = sz * sy * cx - cz * sx;
  out[6] = -sy;
  out[7] = cy * sx;
  out[8] = cy * cx;
}

export function mat3Mul(out: Mat3, a: Float32Array, b: Float32Array): void {
  const a00: number = a[0], a01: number = a[1], a02: number = a[2];
  const a10: number = a[3], a11: number = a[4], a12: number = a[5];
  const a20: number = a[6], a21: number = a[7], a22: number = a[8];
  const b00: number = b[0], b01: number = b[1], b02: number = b[2];
  const b10: number = b[3], b11: number = b[4], b12: number = b[5];
  const b20: number = b[6], b21: number = b[7], b22: number = b[8];

  out[0] = a00 * b00 + a01 * b10 + a02 * b20;
  out[1] = a00 * b01 + a01 * b11 + a02 * b21;
  out[2] = a00 * b02 + a01 * b12 + a02 * b22;
  out[3] = a10 * b00 + a11 * b10 + a12 * b20;
  out[4] = a10 * b01 + a11 * b11 + a12 * b21;
  out[5] = a10 * b02 + a11 * b12 + a12 * b22;
  out[6] = a20 * b00 + a21 * b10 + a22 * b20;
  out[7] = a20 * b01 + a21 * b11 + a22 * b21;
  out[8] = a20 * b02 + a21 * b12 + a22 * b22;
}

/**
 * Right-handed basis aligning local +Z along (fx, fy, fz).
 * Columns are (xAxis, yAxis, zAxis) with det = +1.
 */
export function mat3LookAt(
  out: Mat3,
  fx: number,
  fy: number,
  fz: number,
  upX: number = 0,
  upY: number = 1,
  upZ: number = 0
): void {
  const fLen: number = Math.sqrt(fx * fx + fy * fy + fz * fz);
  let zx: number = 0, zy: number = 0, zz: number = 1;
  if (fLen > 1e-6) {
    zx = fx / fLen;
    zy = fy / fLen;
    zz = fz / fLen;
  }

  let ux: number = upX;
  let uy: number = upY;
  let uz: number = upZ;
  const dot: number = Math.abs(zx * ux + zy * uy + zz * uz);
  if (dot > 0.96) {
    ux = 0;
    uy = 0;
    uz = 1;
    if (Math.abs(zz) > 0.96) {
      ux = 1;
      uy = 0;
      uz = 0;
    }
  }

  // xAxis = normalize(up × zAxis)
  let xx: number = uy * zz - uz * zy;
  let xy: number = uz * zx - ux * zz;
  let xz: number = ux * zy - uy * zx;
  const xLen: number = Math.sqrt(xx * xx + xy * xy + xz * xz) || 1;
  xx /= xLen; xy /= xLen; xz /= xLen;

  // yAxis = zAxis × xAxis
  const yx: number = zy * xz - zz * xy;
  const yy: number = zz * xx - zx * xz;
  const yz: number = zx * xy - zy * xx;

  out[0] = xx; out[1] = yx; out[2] = zx;
  out[3] = xy; out[4] = yy; out[5] = zy;
  out[6] = xz; out[7] = yz; out[8] = zz;
}

const MAX_BOXES: number = 40;

// 6 faces of a unit box: [normalX, normalY, normalZ, c0, c1, c2, c3]
// Corner indices: x=(i&1)?+1:-1, y=(i&2)?+1:-1, z=(i&4)?+1:-1
const FACE_NORMALS: number[] = [
  1, 0, 0,   // +X
  -1, 0, 0,  // -X
  0, 1, 0,   // +Y
  0, -1, 0,  // -Y
  0, 0, 1,   // +Z
  0, 0, -1   // -Z
];

const FACE_CORNERS: number[] = [
  1, 3, 7, 5, // +X
  0, 4, 6, 2, // -X
  2, 6, 7, 3, // +Y
  0, 1, 5, 4, // -Y
  4, 5, 7, 6, // +Z
  0, 2, 3, 1  // -Z
];

const SHADE_CSS_CACHE_LIMIT: number = 1024;
const SHADE_CSS_CACHE: Map<number, string> = new Map<number, string>();

function cachedRgbCss(r: number, g: number, b: number): string {
  const cr: number = Math.max(0, Math.min(255, Math.round(r)));
  const cg: number = Math.max(0, Math.min(255, Math.round(g)));
  const cb: number = Math.max(0, Math.min(255, Math.round(b)));
  const key: number = (cr << 16) | (cg << 8) | cb;
  const hit: string | undefined = SHADE_CSS_CACHE.get(key);
  if (hit !== undefined) {
    return hit;
  }
  if (SHADE_CSS_CACHE.size >= SHADE_CSS_CACHE_LIMIT) {
    SHADE_CSS_CACHE.clear();
  }
  const css: string = `rgb(${cr},${cg},${cb})`;
  SHADE_CSS_CACHE.set(key, css);
  return css;
}

function shadeRgbToCss(base: RgbColor, ndl: number, scorch: RgbColor, emissive: boolean): string {
  if (emissive) {
    const boost: number = 1.04 + Math.max(0, ndl) * 0.14;
    return cachedRgbCss(base.r * boost, base.g * boost, base.b * boost);
  }
  const clampedNdl: number = Math.max(0, ndl);
  const shade: number = 0.28 + clampedNdl * 0.85;
  const shadowMix: number = Math.min(0.74, (1 - Math.min(1, shade)) * 0.82);
  let r: number = base.r * (1 - shadowMix) + scorch.r * shadowMix;
  let g: number = base.g * (1 - shadowMix) + scorch.g * shadowMix;
  let b: number = base.b * (1 - shadowMix) + scorch.b * shadowMix;

  if (clampedNdl > 0.62) {
    const hi: number = Math.min(0.55, (clampedNdl - 0.62) * 0.5);
    r += (255 - r) * hi;
    g += (246 - g) * hi;
    b += (214 - b) * hi;
  }
  return cachedRgbCss(r, g, b);
}

/**
 * Software 3D voxel-box renderer outputting pixel-stepped quads aligned to the
 * exact nearest-neighbor pixel grid of the 104x104 3D voxel planet.
 * Pure strict ArkTS with zero per-frame allocations.
 */
export class VoxelRenderer3D {
  private readonly orderIdx: Int32Array = new Int32Array(MAX_BOXES);
  private readonly boxDepth: Float32Array = new Float32Array(MAX_BOXES);
  private readonly cornerX: Float32Array = new Float32Array(8);
  private readonly cornerY: Float32Array = new Float32Array(8);
  private readonly qx: Float32Array = new Float32Array(4);
  private readonly qy: Float32Array = new Float32Array(4);

  drawModel(
    ctx: ICanvas2D,
    boxes: VoxelBox[],
    screenX: number,
    screenY: number,
    unitPx: number,
    rot: Float32Array,
    scorch: RgbColor,
    pxStep: number
  ): void {
    const count: number = Math.min(MAX_BOXES, boxes.length);
    if (count === 0) return;

    const m0: number = rot[0], m1: number = rot[1], m2: number = rot[2];
    const m3: number = rot[3], m4: number = rot[4], m5: number = rot[5];
    const m6: number = rot[6], m7: number = rot[7], m8: number = rot[8];
    const step: number = Math.max(1, Math.round(pxStep));

    for (let i = 0; i < count; i++) {
      const b: VoxelBox = boxes[i];
      this.orderIdx[i] = i;
      this.boxDepth[i] = m6 * b.x + m7 * b.y + m8 * b.z;
    }

    // Back-to-front painter's insertion sort
    for (let i = 1; i < count; i++) {
      const idx: number = this.orderIdx[i];
      const depth: number = this.boxDepth[i];
      let j: number = i - 1;
      while (j >= 0 && this.boxDepth[j] > depth) {
        this.orderIdx[j + 1] = this.orderIdx[j];
        this.boxDepth[j + 1] = this.boxDepth[j];
        j -= 1;
      }
      this.orderIdx[j + 1] = idx;
      this.boxDepth[j + 1] = depth;
    }

    for (let bi = 0; bi < count; bi++) {
      const box: VoxelBox = boxes[this.orderIdx[bi]];
      const hx: number = box.sx * 0.5;
      const hy: number = box.sy * 0.5;
      const hz: number = box.sz * 0.5;

      for (let c = 0; c < 8; c++) {
        const lx: number = box.x + ((c & 1) !== 0 ? hx : -hx);
        const ly: number = box.y + ((c & 2) !== 0 ? hy : -hy);
        const lz: number = box.z + ((c & 4) !== 0 ? hz : -hz);
        this.cornerX[c] = screenX + (m0 * lx + m1 * ly + m2 * lz) * unitPx;
        this.cornerY[c] = screenY + (m3 * lx + m4 * ly + m5 * lz) * unitPx;
      }

      const emissive: boolean = box.emissive === true;
      for (let f = 0; f < 6; f++) {
        const fnOff: number = f * 3;
        const lnx: number = FACE_NORMALS[fnOff];
        const lny: number = FACE_NORMALS[fnOff + 1];
        const lnz: number = FACE_NORMALS[fnOff + 2];
        const wnz: number = m6 * lnx + m7 * lny + m8 * lnz;
        if (wnz <= 0.02) continue;

        const wnx: number = m0 * lnx + m1 * lny + m2 * lnz;
        const wny: number = m3 * lnx + m4 * lny + m5 * lnz;
        const ndl: number = wnx * LIGHT_X + wny * LIGHT_Y + wnz * LIGHT_Z;

        const fcOff: number = f * 4;
        for (let k = 0; k < 4; k++) {
          const ci: number = FACE_CORNERS[fcOff + k];
          this.qx[k] = this.cornerX[ci];
          this.qy[k] = this.cornerY[ci];
        }

        ctx.fillStyle = shadeRgbToCss(box.color, ndl, scorch, emissive);
        this.drawPixelQuad(ctx, step);
      }
    }
  }

  private drawPixelQuad(ctx: ICanvas2D, step: number): void {
    let minY: number = this.qy[0];
    let maxY: number = this.qy[0];
    for (let i = 1; i < 4; i++) {
      if (this.qy[i] < minY) minY = this.qy[i];
      if (this.qy[i] > maxY) maxY = this.qy[i];
    }

    const startY: number = Math.floor(minY / step) * step;
    const endY: number = Math.ceil(maxY / step) * step;

    if (endY - startY <= step) {
      let minX: number = this.qx[0];
      let maxX: number = this.qx[0];
      for (let i = 1; i < 4; i++) {
        if (this.qx[i] < minX) minX = this.qx[i];
        if (this.qx[i] > maxX) maxX = this.qx[i];
      }
      const sx: number = Math.floor(minX / step) * step;
      const ex: number = Math.ceil(maxX / step) * step;
      ctx.fillRect(sx, startY, Math.max(step, ex - sx), step);
      return;
    }

    // Merge vertically contiguous scanlines sharing identical (sx, w) to cut fillRect calls
    let runActive: boolean = false;
    let runSx: number = 0;
    let runW: number = 0;
    let runStartY: number = 0;
    let runH: number = 0;

    for (let y = startY; y < endY; y += step) {
      const scanY: number = y + step * 0.5;
      let hitMin: number = 1e9;
      let hitMax: number = -1e9;
      let hits: number = 0;

      for (let e = 0; e < 4; e++) {
        const next: number = (e + 1) & 3;
        const y0: number = this.qy[e];
        const y1: number = this.qy[next];
        if ((y0 <= scanY && y1 > scanY) || (y1 <= scanY && y0 > scanY)) {
          const t: number = (scanY - y0) / (y1 - y0);
          const ix: number = this.qx[e] + (this.qx[next] - this.qx[e]) * t;
          if (ix < hitMin) hitMin = ix;
          if (ix > hitMax) hitMax = ix;
          hits += 1;
        }
      }
      if (hits >= 2) {
        const sx: number = Math.floor(hitMin / step) * step;
        const ex: number = Math.ceil(hitMax / step) * step;
        const w: number = Math.max(step, ex - sx);
        if (runActive && sx === runSx && w === runW && runStartY + runH === y) {
          runH += step;
        } else {
          if (runActive) {
            ctx.fillRect(runSx, runStartY, runW, runH);
          }
          runActive = true;
          runSx = sx;
          runW = w;
          runStartY = y;
          runH = step;
        }
      }
    }
    if (runActive) {
      ctx.fillRect(runSx, runStartY, runW, runH);
    }
  }
}

// ===== Pixel-Stepped VFX Primitives (matching the 3D voxel planet aesthetic) =====

export function drawPixelRing(
  ctx: ICanvas2D,
  cx: number,
  cy: number,
  radius: number,
  thickness: number,
  pxStep: number,
  color: string,
  alpha: number = 1
): void {
  if (radius <= 0.5) return;
  const step: number = Math.max(1, Math.round(pxStep));
  const block: number = Math.max(step, Math.round(thickness / step) * step);
  const segs: number = Math.max(12, Math.min(72, Math.ceil((Math.PI * 2 * radius) / Math.max(2, step * 1.15))));
  const prevAlpha: number = ctx.globalAlpha;
  ctx.globalAlpha = alpha;
  ctx.fillStyle = color;
  for (let i = 0; i < segs; i++) {
    const a: number = (i / segs) * Math.PI * 2;
    const px: number = Math.round((cx + Math.cos(a) * radius) / step) * step;
    const py: number = Math.round((cy + Math.sin(a) * radius) / step) * step;
    ctx.fillRect(px - block * 0.5, py - block * 0.5, block, block);
  }
  ctx.globalAlpha = prevAlpha;
}

export function drawPixelArc(
  ctx: ICanvas2D,
  cx: number,
  cy: number,
  radius: number,
  startAng: number,
  endAng: number,
  thickness: number,
  pxStep: number,
  color: string
): void {
  const span: number = endAng - startAng;
  if (span <= 0.02 || radius <= 0.5) return;
  const step: number = Math.max(1, Math.round(pxStep));
  const block: number = Math.max(step, Math.round(thickness / step) * step);
  const segs: number = Math.max(3, Math.ceil((span * radius) / Math.max(2, step)));
  ctx.fillStyle = color;
  for (let i = 0; i <= segs; i++) {
    const a: number = startAng + (i / segs) * span;
    const px: number = Math.round((cx + Math.cos(a) * radius) / step) * step;
    const py: number = Math.round((cy + Math.sin(a) * radius) / step) * step;
    ctx.fillRect(px - block * 0.5, py - block * 0.5, block, block);
  }
}

export function drawPixelBeam(
  ctx: ICanvas2D,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  width: number,
  pxStep: number,
  outerColor: string,
  coreColor: string,
  alpha: number = 1
): void {
  const step: number = Math.max(2, Math.round(pxStep));
  const dx: number = x1 - x0;
  const dy: number = y1 - y0;
  const dist: number = Math.sqrt(dx * dx + dy * dy);
  if (dist < 1) return;

  const steps: number = Math.max(2, Math.ceil(dist / step));
  const outerSize: number = Math.max(step, Math.round(width / step) * step);
  const coreSize: number = Math.max(1, Math.floor(outerSize * 0.5));

  const prevAlpha: number = ctx.globalAlpha;
  ctx.globalAlpha = alpha;
  ctx.fillStyle = outerColor;
  for (let i = 0; i <= steps; i++) {
    const t: number = i / steps;
    const px: number = Math.round((x0 + dx * t) / step) * step;
    const py: number = Math.round((y0 + dy * t) / step) * step;
    ctx.fillRect(px - outerSize * 0.5, py - outerSize * 0.5, outerSize, outerSize);
  }
  ctx.fillStyle = coreColor;
  for (let i = 0; i <= steps; i++) {
    const t: number = i / steps;
    const px: number = Math.round((x0 + dx * t) / step) * step;
    const py: number = Math.round((y0 + dy * t) / step) * step;
    ctx.fillRect(px - coreSize * 0.5, py - coreSize * 0.5, coreSize, coreSize);
  }
  ctx.globalAlpha = prevAlpha;
}

export function drawPixelBracket(
  ctx: ICanvas2D,
  cx: number,
  cy: number,
  halfSize: number,
  armLen: number,
  pxStep: number,
  color: string
): void {
  const step: number = Math.max(1, Math.round(pxStep));
  const hs: number = Math.round(halfSize / step) * step;
  const al: number = Math.max(step * 2, Math.round(armLen / step) * step);
  const x: number = Math.round(cx / step) * step;
  const y: number = Math.round(cy / step) * step;

  ctx.fillStyle = color;
  // Top-left
  ctx.fillRect(x - hs, y - hs, al, step);
  ctx.fillRect(x - hs, y - hs, step, al);
  // Top-right
  ctx.fillRect(x + hs - al + step, y - hs, al, step);
  ctx.fillRect(x + hs, y - hs, step, al);
  // Bottom-left
  ctx.fillRect(x - hs, y + hs, al, step);
  ctx.fillRect(x - hs, y + hs - al + step, step, al);
  // Bottom-right
  ctx.fillRect(x + hs - al + step, y + hs, al, step);
  ctx.fillRect(x + hs, y + hs - al + step, step, al);
}
