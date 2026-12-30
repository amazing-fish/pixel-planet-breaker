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
  isMantleMaterial
} from '../core/model/PlanetPixelBody';
import { ICanvas2D, IImageData, IOffscreenCanvas, OffscreenCanvasFactory } from './RenderTypes';

const RENDER_SIZE: number = 104;
const BOUND_R: number = PLANET_VOXEL_RADIUS + 1.5;
const OUTER_CRUST_R2: number = (PLANET_VOXEL_RADIUS - 2.6) * (PLANET_VOXEL_RADIUS - 2.6);

/**
 * Real-time 3D Voxel DDA Raycaster rendering a true rotatable 64x64x64 planet
 * onto a crisp 104x104 offscreen buffer (blitted with nearest-neighbor scaling).
 *
 * Includes palette LUT lookup, smart frame caching (skips raycast when idle),
 * defensive ImageData stride handling, and 5-arg drawImage to stay consistent
 * across HTML5 Canvas and HarmonyOS NEXT vp/px canvas units.
 */
export class PlanetLightingCache {
  readonly frameCanvas: IOffscreenCanvas;
  readonly frameCtx: ICanvas2D;
  private frameImage: IImageData | null = null;

  private readonly paletteLut: Uint8Array = new Uint8Array(14 * 3);
  private lutPlanetId: string = '';

  private hasCachedFrame: boolean = false;
  private lastPlanetId: string = '';
  private lastDirtyVersion: number = -1;
  private lastRemainingHp: number = -1;
  private lastHitFlashQ: number = -1;
  private lastInstabQ: number = -1;
  private lastRaycastTime: number = -999;
  private readonly lastRotMat: Float32Array = new Float32Array(9);

  constructor(createCanvas: OffscreenCanvasFactory) {
    this.frameCanvas = createCanvas(RENDER_SIZE, RENDER_SIZE);
    this.frameCtx = this.frameCanvas.getContext2D();
    this.frameCtx.imageSmoothingEnabled = false;
  }

  private ensurePaletteLut(planetId: string, palette: PlanetPalette): void {
    if (this.lutPlanetId === planetId) {
      return;
    }
    this.lutPlanetId = planetId;
    for (let mat = 1; mat <= 12; mat++) {
      const c: RgbColor = getMaterialColor(mat, palette);
      const base: number = mat * 3;
      this.paletteLut[base] = c.r;
      this.paletteLut[base + 1] = c.g;
      this.paletteLut[base + 2] = c.b;
    }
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
    const planetId: string = body.config.id;
    const m: Float32Array = body.rotMat;
    const flashMix: number = hitFlashAlpha > 0.01 ? Math.min(0.55, hitFlashAlpha * 0.55) : 0;
    const hitFlashQ: number = Math.round(flashMix * 20);
    const instabQ: number = Math.round(Math.max(0, instabilityRatio) * 20);

    let needsRaycast: boolean =
      !this.hasCachedFrame ||
      planetId !== this.lastPlanetId ||
      body.dirtyVersion !== this.lastDirtyVersion ||
      body.remainingHp !== this.lastRemainingHp ||
      hitFlashQ !== this.lastHitFlashQ ||
      instabQ !== this.lastInstabQ ||
      pulseTime < this.lastRaycastTime;

    if (!needsRaycast) {
      let maxRotDiff: number = 0;
      for (let i = 0; i < 9; i++) {
        const d: number = Math.abs(m[i] - this.lastRotMat[i]);
        if (d > maxRotDiff) {
          maxRotDiff = d;
        }
      }
      const elapsed: number = pulseTime - this.lastRaycastTime;
      if ((maxRotDiff > 0.018 && elapsed >= 0.015) || (elapsed >= 0.032 && (maxRotDiff > 0.0025 || elapsed >= 0.14))) {
        needsRaycast = true;
      }
    }

    if (needsRaycast) {
      if (this.frameImage === null) {
        this.frameImage = this.frameCtx.getImageData(0, 0, RENDER_SIZE, RENDER_SIZE);
      }

      const palette: PlanetPalette = body.config.palette;
      this.ensurePaletteLut(planetId, palette);

      const pixels: Uint8ClampedArray = this.frameImage.data;
      const imgW: number = this.frameImage.width;
      const imgH: number = this.frameImage.height;
      const matGrid: Uint8Array = body.materialGrid;
      const hpGrid: Float32Array = body.hpGrid;
      const maxHpGrid: Float32Array = body.maxHpGrid;
      const lut: Uint8Array = this.paletteLut;
      const scorch: RgbColor = palette.scorchTarget;
      const oceanBR: number = palette.oceanB.r;
      const oceanBG: number = palette.oceanB.g;
      const oceanBB: number = palette.oceanB.b;
      const gemAR: number = palette.gemA.r;
      const gemAG: number = palette.gemA.g;
      const gemAB: number = palette.gemA.b;
      const gemBB: number = palette.gemB.b;
      const biomeIdx: number = body.config.index % 5;
      const isLavaBiome: boolean = biomeIdx === 1 || biomeIdx === 4;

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

      const rMax2: number = BOUND_R * BOUND_R;
      const invBoundR: number = 1 / BOUND_R;
      const corePulse: number = 0.85 + 0.15 * Math.sin(pulseTime * 4.2);
      const shimmer: number = 0.5 + 0.5 * Math.sin(pulseTime * 3.1);
      const instabPulse: number = instabilityRatio > 0.01
        ? instabilityRatio * (0.45 + 0.35 * Math.sin(pulseTime * 28))
        : 0;

      // Normal fast path matches RENDER_SIZE; defensive scaling guards any DPI-mismatched ImageData
      const wCount: number = imgW === RENDER_SIZE && imgH === RENDER_SIZE ? RENDER_SIZE : imgW;
      const hCount: number = imgW === RENDER_SIZE && imgH === RENDER_SIZE ? RENDER_SIZE : imgH;
      const halfW: number = wCount * 0.5;
      const halfH: number = hCount * 0.5;
      const invScaleX: number = BOUND_R / halfW;
      const invScaleY: number = BOUND_R / halfH;

      for (let py = 0; py < hCount; py++) {
        const sy: number = (py - halfH + 0.5) * invScaleY;
        const sy2: number = sy * sy;
        const rowBase: number = py * wCount * 4;

        if (sy2 > rMax2) {
          for (let px = 0; px < wCount; px++) {
            pixels[rowBase + px * 4 + 3] = 0;
          }
          continue;
        }

        for (let px = 0; px < wCount; px++) {
          const off: number = rowBase + px * 4;
          const sx: number = (px - halfW + 0.5) * invScaleX;
          const xy2: number = sx * sx + sy2;
          if (xy2 > rMax2) {
            pixels[off + 3] = 0;
            continue;
          }

          const szStart: number = Math.sqrt(rMax2 - xy2);
          const ox: number = m[0] * sx + m[3] * sy + m[6] * szStart + VOXEL_HALF;
          const oy: number = m[1] * sx + m[4] * sy + m[7] * szStart + VOXEL_HALF;
          const oz: number = m[2] * sx + m[5] * sy + m[8] * szStart + VOXEL_HALF;

          let vx: number = ox >= 0 ? (ox | 0) : Math.floor(ox);
          let vy: number = oy >= 0 ? (oy | 0) : Math.floor(oy);
          let vz: number = oz >= 0 ? (oz | 0) : Math.floor(oz);
          let tMaxX: number = rdx >= 0 ? (vx + 1 - ox) * tDeltaX : (ox - vx) * tDeltaX;
          let tMaxY: number = rdy >= 0 ? (vy + 1 - oy) * tDeltaY : (oy - vy) * tDeltaY;
          let tMaxZ: number = rdz >= 0 ? (vz + 1 - oz) * tDeltaZ : (oz - vz) * tDeltaZ;

          let nxLocal: number = 0;
          let nyLocal: number = 0;
          let nzLocal: number = 1;
          let hitMat: number = MAT_VACUUM;
          let hitIdx: number = -1;
          let hitSteps: number = 0;
          let entered: boolean = false;
          const maxSteps: number = Math.ceil(szStart * 2 * 1.75) + 4;

          for (let st = 0; st < maxSteps; st++) {
            if (((vx | vy | vz) & -VOXEL_DIM) === 0) {
              entered = true;
              const idx: number = (vz << 12) | (vy << 6) | vx;
              const mat: number = matGrid[idx];
              if (mat !== MAT_VACUUM) {
                hitMat = mat;
                hitIdx = idx;
                hitSteps = st;
                break;
              }
            } else if (entered) {
              break;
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

          // Base material color from pre-cached palette LUT
          const lutOff: number = hitMat * 3;
          let r: number = lut[lutOff];
          let g: number = lut[lutOff + 1];
          let b: number = lut[lutOff + 2];

          // Subtle animated ocean/fissure shimmer
          if (hitMat === MAT_OCEAN) {
            const wave: number = Math.sin(vx * 0.45 + vy * 0.35 + vz * 0.4 + pulseTime * 2.5);
            if (wave > 0.25) {
              const k: number = (wave - 0.25) * 0.9;
              r += (oceanBR - r) * k;
              g += (oceanBG - g) * k;
              b += (oceanBB - b) * k;
            }
          }

          // Distance squared from sphere center avoids sqrt on intact outer crust voxels
          const rx: number = vx - VOXEL_HALF + 0.5;
          const ry: number = vy - VOXEL_HALF + 0.5;
          const rz: number = vz - VOXEL_HALF + 0.5;
          const distC2: number = rx * rx + ry * ry + rz * rz;
          const isOuterCrust: boolean = distC2 > OUTER_CRUST_R2;
          const distC: number = isOuterCrust ? PLANET_VOXEL_RADIUS : (Math.sqrt(distC2) || 1);

          // Rotate discrete entered voxel face normal into world space
          const fnx: number = m[0] * nxLocal + m[1] * nyLocal + m[2] * nzLocal;
          const fny: number = m[3] * nxLocal + m[4] * nyLocal + m[5] * nzLocal;
          const fnz: number = m[6] * nxLocal + m[7] * nyLocal + m[8] * nzLocal;

          // Smooth sphere normal for outer crust, crisp voxel face normal inside 3D craters (reuse szStart/BOUND_R!)
          const snx: number = sx * invBoundR;
          const sny: number = sy * invBoundR;
          const snz: number = szStart * invBoundR;
          const blend: number = isOuterCrust ? 0.62 : 0.22;
          let wnx: number = fnx * (1 - blend) + snx * blend;
          let wny: number = fny * (1 - blend) + sny * blend;
          let wnz: number = fnz * (1 - blend) + snz * blend;
          const wnLen: number = Math.sqrt(wnx * wnx + wny * wny + wnz * wnz) || 1;
          wnx /= wnLen; wny /= wnLen; wnz /= wnLen;

          let ndl: number = wnx * lx + wny * ly + wnz * lz;
          if (ndl < 0) ndl = 0;

          const cavityAO: number = isOuterCrust ? 0 : Math.min(0.42, (PLANET_VOXEL_RADIUS - distC) * 0.025 + hitSteps * 0.008);
          const shade: number = 0.28 + ndl * 0.85;

          const selfLitCore: boolean = isCoreMaterial(hitMat);
          const selfLitMantle: boolean = isMantleMaterial(hitMat);
          const selfLitGem: boolean = isGemMaterial(hitMat);
          const isLavaFissure: boolean = hitMat === MAT_OCEAN && isLavaBiome;

          if (selfLitCore) {
            const cBoost: number = 0.95 + corePulse * 0.22;
            r *= cBoost;
            g *= cBoost;
            b *= cBoost;
          } else if (selfLitMantle || isLavaFissure) {
            const glow: number = 0.78 + 0.28 * ndl + 0.14 * shimmer;
            r *= glow;
            g *= glow * 0.96;
            b *= glow * 0.9;
          } else {
            const shadowMix: number = Math.min(0.76, (1 - Math.min(1, shade)) * 0.82 + cavityAO * 0.7);
            r = r * (1 - shadowMix) + scorch.r * shadowMix;
            g = g * (1 - shadowMix) + scorch.g * shadowMix;
            b = b * (1 - shadowMix) + scorch.b * shadowMix;

            if (ndl > 0.62) {
              const isWater: boolean = hitMat === MAT_OCEAN && !isLavaBiome;
              const specPower: number = selfLitGem ? 0.95 : (hitMat === MAT_ICE_CAP ? 0.85 : (isWater ? 0.65 : 0.36));
              const hi: number = Math.min(0.60, (ndl - 0.62) * specPower);
              r += (255 - r) * hi;
              g += (248 - g) * hi;
              b += (226 - b) * hi;
            }

            if (selfLitGem) {
              const glint: number = ndl > 0.42 ? (ndl - 0.42) * 0.65 : 0;
              const spark: number = 0.14 + 0.18 * shimmer + glint;
              const gemMix: number = Math.min(0.45, spark * 0.55);
              r += (gemAR - r) * gemMix + 10 * spark;
              g += (gemAG - g) * gemMix + 12 * spark;
              b += (gemBB - b) * Math.min(0.45, spark * 0.45) + 12 * spark;
            }
          }

          if (!isOuterCrust && !selfLitCore && distC < 18.5) {
            const innerHeat: number = (18.5 - distC) / 18.5;
            r += innerHeat * 42;
            g += innerHeat * 16;
          }

          // Dual-tone Atmospheric Fresnel Limb on outer silhouette edge (tRim^2 instead of Math.pow)
          if (wnz < 0.48 && isOuterCrust) {
            const tRim: number = (0.48 - wnz) / 0.48;
            const rimBase: number = tRim * tRim;
            if (ndl > 0.22) {
              const rimLit: number = rimBase * Math.min(0.62, 0.38 + ndl * 0.35);
              const lr: number = gemAR * 0.72 + 255 * 0.28;
              const lg: number = gemAG * 0.72 + 248 * 0.28;
              const lb: number = gemAB * 0.72 + 232 * 0.28;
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

          const maxHp: number = maxHpGrid[hitIdx];
          if (maxHp > 0 && hpGrid[hitIdx] < maxHp * 0.7) {
            const dRatio: number = 1 - hpGrid[hitIdx] / maxHp;
            r += dRatio * 52;
            g += dRatio * 20;
          }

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

          // Uint8ClampedArray clamps [0, 255] and rounds natively
          pixels[off] = r;
          pixels[off + 1] = g;
          pixels[off + 2] = b;
          pixels[off + 3] = 255;
        }
      }

      this.frameCtx.putImageData(this.frameImage, 0, 0);
      this.hasCachedFrame = true;
      this.lastPlanetId = planetId;
      this.lastDirtyVersion = body.dirtyVersion;
      this.lastRemainingHp = body.remainingHp;
      this.lastHitFlashQ = hitFlashQ;
      this.lastInstabQ = instabQ;
      this.lastRaycastTime = pulseTime;
      for (let i = 0; i < 9; i++) {
        this.lastRotMat[i] = m[i];
      }
    }

    const drawSize: number = drawRadius * 2;
    mainCtx.save();
    mainCtx.imageSmoothingEnabled = false;
    mainCtx.drawImage(
      this.frameCanvas.getSource(),
      Math.round(cx - drawRadius),
      Math.round(cy - drawRadius),
      Math.round(drawSize),
      Math.round(drawSize)
    );
    mainCtx.restore();
  }
}
