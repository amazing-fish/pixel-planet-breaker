import { PlanetPalette, RgbColor } from '../core/config/PlanetsConfig';
import {
  MAT_ICE_CAP,
  MAT_OCEAN,
  MAT_VACUUM,
  PLANET_VOXEL_RADIUS,
  PlanetPixelBody,
  VOXEL_DIM,
  VOXEL_HALF,
  getMaterialColor,
  isCoreMaterial,
  isGemMaterial,
  isMantleMaterial,
  voxelIndex
} from '../core/model/PlanetPixelBody';
import { ICanvas2D, IImageData, IOffscreenCanvas, OffscreenCanvasFactory } from './RenderTypes';

const RENDER_SIZE: number = 160;
const HALF_RENDER: number = RENDER_SIZE * 0.5;
const BOUND_R: number = PLANET_VOXEL_RADIUS + 1.5;

/**
 * Real-time 3D Voxel DDA Raycaster rendering a true rotatable 64x64x64 planet
 * onto a crisp 160x160 offscreen buffer (blitted with nearest-neighbor scaling).
 *
 * Because rays march directly through the carved 3D voxel grid, deep holes and
 * tunnels reveal interior rock, gem pockets, magma mantle, pulsing core, and
 * open deep space with ZERO ghost shadows by construction.
 */
export class PlanetLightingCache {
  readonly frameCanvas: IOffscreenCanvas;
  readonly frameCtx: ICanvas2D;
  private frameImage: IImageData | null = null;

  constructor(createCanvas: OffscreenCanvasFactory) {
    this.frameCanvas = createCanvas(RENDER_SIZE, RENDER_SIZE);
    this.frameCtx = this.frameCanvas.getContext2D();
    this.frameCtx.imageSmoothingEnabled = false;
  }

  renderLitRotatedPlanet(
    mainCtx: ICanvas2D,
    body: PlanetPixelBody,
    cx: number,
    cy: number,
    drawRadius: number,
    pulseTime: number,
    hitFlashAlpha: number,
    instabilityRatio: number
  ): void {
    if (this.frameImage === null) {
      this.frameImage = this.frameCtx.getImageData(0, 0, RENDER_SIZE, RENDER_SIZE);
    }

    const pixels: Uint8ClampedArray = this.frameImage.data;
    const matGrid: Uint8Array = body.materialGrid;
    const hpGrid: Float32Array = body.hpGrid;
    const maxHpGrid: Float32Array = body.maxHpGrid;
    const palette: PlanetPalette = body.config.palette;
    const scorch: RgbColor = palette.scorchTarget;
    const m: Float32Array = body.rotMat;
    const biomeIdx: number = body.config.index % 5;

    // World-space stellar light vector (upper-left-front)
    const lx: number = -0.56;
    const ly: number = -0.52;
    const lz: number = 0.646;

    // Ray direction (0, 0, -1) transformed into local voxel space by R^T
    const rdx: number = -m[6];
    const rdy: number = -m[7];
    const rdz: number = -m[8];
    const stepX: number = rdx >= 0 ? 1 : -1;
    const stepY: number = rdy >= 0 ? 1 : -1;
    const stepZ: number = rdz >= 0 ? 1 : -1;
    const tDeltaX: number = Math.abs(rdx) > 1e-6 ? Math.abs(1 / rdx) : 1e9;
    const tDeltaY: number = Math.abs(rdy) > 1e-6 ? Math.abs(1 / rdy) : 1e9;
    const tDeltaZ: number = Math.abs(rdz) > 1e-6 ? Math.abs(1 / rdz) : 1e9;

    const invScale: number = BOUND_R / HALF_RENDER;
    const rMax2: number = BOUND_R * BOUND_R;
    const corePulse: number = 0.85 + 0.15 * Math.sin(pulseTime * 4.2);
    const shimmer: number = 0.5 + 0.5 * Math.sin(pulseTime * 3.1);
    const instabPulse: number = instabilityRatio > 0.01
      ? instabilityRatio * (0.45 + 0.35 * Math.sin(pulseTime * 28))
      : 0;
    const flashMix: number = hitFlashAlpha > 0.01 ? Math.min(0.55, hitFlashAlpha * 0.55) : 0;

    for (let py = 0; py < RENDER_SIZE; py++) {
      const sy: number = (py - HALF_RENDER + 0.5) * invScale;
      const sy2: number = sy * sy;
      const rowBase: number = py * RENDER_SIZE * 4;

      if (sy2 > rMax2) {
        for (let px = 0; px < RENDER_SIZE; px++) {
          pixels[rowBase + px * 4 + 3] = 0;
        }
        continue;
      }

      for (let px = 0; px < RENDER_SIZE; px++) {
        const off: number = rowBase + px * 4;
        const sx: number = (px - HALF_RENDER + 0.5) * invScale;
        const xy2: number = sx * sx + sy2;
        if (xy2 > rMax2) {
          pixels[off + 3] = 0;
          continue;
        }

        const szStart: number = Math.sqrt(rMax2 - xy2);
        const ox: number = m[0] * sx + m[3] * sy + m[6] * szStart + VOXEL_HALF;
        const oy: number = m[1] * sx + m[4] * sy + m[7] * szStart + VOXEL_HALF;
        const oz: number = m[2] * sx + m[5] * sy + m[8] * szStart + VOXEL_HALF;

        let vx: number = Math.floor(ox);
        let vy: number = Math.floor(oy);
        let vz: number = Math.floor(oz);
        let tMaxX: number = rdx >= 0 ? (vx + 1 - ox) * tDeltaX : (ox - vx) * tDeltaX;
        let tMaxY: number = rdy >= 0 ? (vy + 1 - oy) * tDeltaY : (oy - vy) * tDeltaY;
        let tMaxZ: number = rdz >= 0 ? (vz + 1 - oz) * tDeltaZ : (oz - vz) * tDeltaZ;

        let nxLocal: number = 0;
        let nyLocal: number = 0;
        let nzLocal: number = 1;
        let hitMat: number = MAT_VACUUM;
        let hitIdx: number = -1;
        let hitSteps: number = 0;
        const maxSteps: number = Math.ceil(szStart * 2 * 1.75) + 4;

        for (let st = 0; st < maxSteps; st++) {
          if (vx >= 0 && vx < VOXEL_DIM && vy >= 0 && vy < VOXEL_DIM && vz >= 0 && vz < VOXEL_DIM) {
            const idx: number = voxelIndex(vx, vy, vz);
            const mat: number = matGrid[idx];
            if (mat !== MAT_VACUUM) {
              hitMat = mat;
              hitIdx = idx;
              hitSteps = st;
              break;
            }
          }
          if (tMaxX < tMaxY) {
            if (tMaxX < tMaxZ) {
              vx += stepX;
              tMaxX += tDeltaX;
              nxLocal = -stepX; nyLocal = 0; nzLocal = 0;
            } else {
              vz += stepZ;
              tMaxZ += tDeltaZ;
              nxLocal = 0; nyLocal = 0; nzLocal = -stepZ;
            }
          } else {
            if (tMaxY < tMaxZ) {
              vy += stepY;
              tMaxY += tDeltaY;
              nxLocal = 0; nyLocal = -stepY; nzLocal = 0;
            } else {
              vz += stepZ;
              tMaxZ += tDeltaZ;
              nxLocal = 0; nyLocal = 0; nzLocal = -stepZ;
            }
          }
        }

        if (hitMat === MAT_VACUUM) {
          pixels[off + 3] = 0;
          continue;
        }

        // Base material color
        const base: RgbColor = getMaterialColor(hitMat, palette);
        let r: number = base.r;
        let g: number = base.g;
        let b: number = base.b;

        // Subtle animated ocean/fissure shimmer
        if (hitMat === MAT_OCEAN) {
          const wave: number = Math.sin(vx * 0.45 + vy * 0.35 + vz * 0.4 + pulseTime * 2.5);
          if (wave > 0.25) {
            const oB: RgbColor = palette.oceanB;
            const k: number = (wave - 0.25) * 0.9;
            r = r + (oB.r - r) * k;
            g = g + (oB.g - g) * k;
            b = b + (oB.b - b) * k;
          }
        }

        // Compute distance from sphere center for crater cavity depth & blending normal
        const rx: number = vx - VOXEL_HALF + 0.5;
        const ry: number = vy - VOXEL_HALF + 0.5;
        const rz: number = vz - VOXEL_HALF + 0.5;
        const distC: number = Math.sqrt(rx * rx + ry * ry + rz * rz) || 1;
        const isOuterCrust: boolean = distC > PLANET_VOXEL_RADIUS - 2.6;

        // Rotate discrete entered voxel face normal into world space
        const fnx: number = m[0] * nxLocal + m[1] * nyLocal + m[2] * nzLocal;
        const fny: number = m[3] * nxLocal + m[4] * nyLocal + m[5] * nzLocal;
        const fnz: number = m[6] * nxLocal + m[7] * nyLocal + m[8] * nzLocal;

        // Smooth sphere normal for outer crust, crisp voxel face normal inside 3D craters!
        const snx: number = sx / BOUND_R;
        const sny: number = sy / BOUND_R;
        const snz: number = Math.sqrt(Math.max(0, 1 - snx * snx - sny * sny));
        const blend: number = isOuterCrust ? 0.62 : 0.22;
        let wnx: number = fnx * (1 - blend) + snx * blend;
        let wny: number = fny * (1 - blend) + sny * blend;
        let wnz: number = fnz * (1 - blend) + snz * blend;
        const wnLen: number = Math.sqrt(wnx * wnx + wny * wny + wnz * wnz) || 1;
        wnx /= wnLen; wny /= wnLen; wnz /= wnLen;

        // Diffuse + stepped Hi-Bit toon lighting
        let ndl: number = wnx * lx + wny * ly + wnz * lz;
        if (ndl < 0) ndl = 0;

        // Deep voxel crater cavity darkening + scorch tint (cool purple/indigo, NEVER pure black)
        const cavityAO: number = isOuterCrust ? 0 : Math.min(0.42, (PLANET_VOXEL_RADIUS - distC) * 0.025 + hitSteps * 0.008);
        const shade: number = 0.28 + ndl * 0.85;

        const selfLitCore: boolean = isCoreMaterial(hitMat);
        const selfLitMantle: boolean = isMantleMaterial(hitMat);
        const selfLitGem: boolean = isGemMaterial(hitMat);
        const isLavaFissure: boolean = hitMat === MAT_OCEAN && (biomeIdx === 1 || biomeIdx === 4);

        if (selfLitCore) {
          r = r * (0.95 + corePulse * 0.22);
          g = g * (0.95 + corePulse * 0.22);
          b = b * (0.95 + corePulse * 0.22);
        } else if (selfLitMantle || isLavaFissure) {
          const glow: number = 0.78 + 0.28 * ndl + 0.14 * shimmer;
          r *= glow;
          g *= glow * 0.96;
          b *= glow * 0.9;
        } else {
          // Shift shadow side toward cool purple/indigo scorchTarget
          const shadowMix: number = Math.min(0.76, (1 - Math.min(1, shade)) * 0.82 + cavityAO * 0.7);
          r = r * (1 - shadowMix) + scorch.r * shadowMix;
          g = g * (1 - shadowMix) + scorch.g * shadowMix;
          b = b * (1 - shadowMix) + scorch.b * shadowMix;

          // Warm specular highlight on lit side / glossy ocean / ice
          if (ndl > 0.62) {
            const isWater: boolean = hitMat === MAT_OCEAN && biomeIdx !== 1 && biomeIdx !== 4;
            const specPower: number = selfLitGem ? 0.95 : (hitMat === MAT_ICE_CAP ? 0.85 : (isWater ? 0.65 : 0.36));
            const hi: number = (ndl - 0.62) * specPower;
            r += (255 - r) * Math.min(0.60, hi);
            g += (248 - g) * Math.min(0.60, hi);
            b += (226 - b) * Math.min(0.60, hi);
          }

          if (selfLitGem) {
            // Faceted jewel luminescence: preserve deep crystal saturation instead of washed-out additive glow
            const glint: number = ndl > 0.42 ? (ndl - 0.42) * 0.65 : 0;
            const spark: number = 0.14 + 0.18 * shimmer + glint;
            r += (palette.gemA.r - r) * Math.min(0.45, spark * 0.55) + 10 * spark;
            g += (palette.gemA.g - g) * Math.min(0.45, spark * 0.55) + 12 * spark;
            b += (palette.gemB.b - b) * Math.min(0.45, spark * 0.45) + 12 * spark;
          }
        }

        // Subtle heat glow along crater walls close to the molten core
        if (!isOuterCrust && !selfLitCore && distC < 18.5) {
          const innerHeat: number = (18.5 - distC) / 18.5;
          r += innerHeat * 42;
          g += innerHeat * 16;
        }

        // Dual-tone Atmospheric Fresnel Limb on outer silhouette edge
        if (wnz < 0.48 && isOuterCrust) {
          const rimBase: number = Math.pow((0.48 - wnz) / 0.48, 2.2);
          if (ndl > 0.22) {
            const rimLit: number = rimBase * Math.min(0.62, 0.38 + ndl * 0.35);
            const lr: number = palette.gemA.r * 0.72 + 255 * 0.28;
            const lg: number = palette.gemA.g * 0.72 + 248 * 0.28;
            const lb: number = palette.gemA.b * 0.72 + 232 * 0.28;
            r += (lr - r) * rimLit;
            g += (lg - g) * rimLit;
            b += (lb - b) * rimLit;
          } else {
            const rimNight: number = rimBase * 0.28;
            r += (88 - r) * rimNight;
            g += (118 - g) * rimNight;
            b += (186 - b) * rimNight;
          }
        }

        // Damaged voxel subtle ember crack
        const maxHp: number = maxHpGrid[hitIdx];
        if (maxHp > 0 && hpGrid[hitIdx] < maxHp * 0.7) {
          const dRatio: number = 1 - hpGrid[hitIdx] / maxHp;
          r += dRatio * 52;
          g += dRatio * 20;
        }

        // Hit flash & supernova instability energy bloom
        if (flashMix > 0) {
          r += (255 - r) * flashMix;
          g += (250 - g) * flashMix;
          b += (230 - b) * flashMix;
        }
        if (instabPulse > 0) {
          r += (255 - r) * instabPulse;
          g += (236 - g) * instabPulse;
          b += (170 - b) * instabPulse;
        }

        pixels[off] = Math.max(0, Math.min(255, Math.round(r)));
        pixels[off + 1] = Math.max(0, Math.min(255, Math.round(g)));
        pixels[off + 2] = Math.max(0, Math.min(255, Math.round(b)));
        pixels[off + 3] = 255;
      }
    }

    this.frameCtx.putImageData(this.frameImage, 0, 0);

    const drawSize: number = drawRadius * 2;
    mainCtx.save();
    mainCtx.imageSmoothingEnabled = false;
    mainCtx.drawImage(
      this.frameCanvas.getSource(),
      0,
      0,
      RENDER_SIZE,
      RENDER_SIZE,
      Math.round(cx - drawRadius),
      Math.round(cy - drawRadius),
      Math.round(drawSize),
      Math.round(drawSize)
    );
    mainCtx.restore();
  }
}
