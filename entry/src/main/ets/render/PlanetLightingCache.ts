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

const DEFAULT_RENDER_SIZE: number = 104;
const BOUND_R: number = PLANET_VOXEL_RADIUS + 0.9;
const SIN_LUT_SIZE: number = 64;
const SIN_LUT_MASK: number = SIN_LUT_SIZE - 1;
const SIN_LUT: Float32Array = new Float32Array(SIN_LUT_SIZE);
for (let i = 0; i < SIN_LUT_SIZE; i++) {
  SIN_LUT[i] = Math.sin((i / SIN_LUT_SIZE) * Math.PI * 2);
}

/**
 * Nyquist-safe adaptive 3D Voxel DDA Raycaster rendering a rotatable 64x64x64 planet
 * with sub-voxel face-coverage anti-aliasing, continuous world-space radial normals & depth,
 * four-channel vacuum clearing, and smooth GPU blitting (eliminating 1-3px rotation jumping).
 */
export class PlanetLightingCache {
  private readonly createCanvas: OffscreenCanvasFactory;
  private renderSize: number = DEFAULT_RENDER_SIZE;
  frameCanvas: IOffscreenCanvas;
  frameCtx: ICanvas2D;
  private frameImage: IImageData | null = null;

  private readonly paletteLut: Uint8Array = new Uint8Array(14 * 3);
  private lutPlanetId: string = '';

  private hasCachedFrame: boolean = false;
  private lastPlanetId: string = '';
  private lastDirtyVersion: number = -1;
  private lastRemainingHp: number = -1;
  private lastRaycastTime: number = -999;
  private readonly lastRotMat: Float32Array = new Float32Array(9);

  constructor(createCanvas: OffscreenCanvasFactory, initialRenderSize: number = DEFAULT_RENDER_SIZE) {
    this.createCanvas = createCanvas;
    this.renderSize = Math.max(48, Math.min(160, Math.round(initialRenderSize)));
    this.frameCanvas = this.createCanvas(this.renderSize, this.renderSize);
    this.frameCtx = this.frameCanvas.getContext2D();
    this.frameCtx.imageSmoothingEnabled = false;
  }

  getRenderSize(): number {
    return this.renderSize;
  }

  setRenderSize(size: number): void {
    const clamped: number = Math.max(48, Math.min(160, Math.round(size)));
    if (clamped === this.renderSize) {
      return;
    }
    this.renderSize = clamped;
    if (this.frameCanvas.dispose !== undefined) {
      this.frameCanvas.dispose();
    }
    this.frameCanvas = this.createCanvas(clamped, clamped);
    this.frameCtx = this.frameCanvas.getContext2D();
    this.frameCtx.imageSmoothingEnabled = false;
    this.frameImage = null;
    this.hasCachedFrame = false;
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
    instabilityRatio: number,
    minIntervalSec: number = 0.015
  ): void {
    const planetId: string = body.config.id;
    const m: Float32Array = body.rotMat;

    let needsRaycast: boolean =
      !this.hasCachedFrame ||
      planetId !== this.lastPlanetId ||
      body.dirtyVersion !== this.lastDirtyVersion ||
      body.remainingHp !== this.lastRemainingHp ||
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
      if (maxRotDiff > 0.0018 && elapsed >= minIntervalSec) {
        needsRaycast = true;
      }
    }

    if (needsRaycast) {
      if (this.frameImage === null) {
        this.frameImage = this.frameCtx.getImageData(0, 0, this.renderSize, this.renderSize);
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
      const corePulse: number = 0.85 + 0.15 * Math.sin(pulseTime * 4.2);
      const shimmer: number = 0.5 + 0.5 * Math.sin(pulseTime * 3.1);
      const waveTimePhase: number = pulseTime * 2.5 * (SIN_LUT_SIZE / (Math.PI * 2));

      const wCount: number = imgW === this.renderSize && imgH === this.renderSize ? this.renderSize : imgW;
      const hCount: number = imgW === this.renderSize && imgH === this.renderSize ? this.renderSize : imgH;
      const halfW: number = wCount * 0.5;
      const halfH: number = hCount * 0.5;
      const invScaleX: number = BOUND_R / halfW;
      const invScaleY: number = BOUND_R / halfH;

      // Precompute rotation matrix elements & face-normal light/view-Z projections (local -> world is R = m)
      const m0: number = m[0], m1: number = m[1], m2: number = m[2];
      const m3: number = m[3], m4: number = m[4], m5: number = m[5];
      const m6: number = m[6], m7: number = m[7], m8: number = m[8];

      const ndlFaceX: number = -stepX * (m0 * lx + m3 * ly + m6 * lz);
      const ndlFaceY: number = -stepY * (m1 * lx + m4 * ly + m7 * lz);
      const ndlFaceZ: number = -stepZ * (m2 * lx + m5 * ly + m8 * lz);
      const fnzFaceX: number = -stepX * m6;
      const fnzFaceY: number = -stepY * m7;
      const fnzFaceZ: number = -stepZ * m8;

      // Sub-voxel face-coverage AA half-width in local voxel units (scaled to pixel footprint)
      const aaHalf: number = Math.min(0.42, invScaleX * 0.50);
      const invTwoAa: number = 0.5 / aaHalf;
      const oneMinusAa: number = 1 - aaHalf;
      const stepYStride: number = stepY << 6;
      const stepZStride: number = stepZ << 12;

      for (let py = 0; py < hCount; py++) {
        const sy: number = (py - halfH + 0.5) * invScaleY;
        const sy2: number = sy * sy;
        const rowBase: number = py * wCount * 4;

        if (sy2 > rMax2) {
          for (let px = 0; px < wCount; px++) {
            const zOff: number = rowBase + px * 4;
            pixels[zOff] = 0;
            pixels[zOff + 1] = 0;
            pixels[zOff + 2] = 0;
            pixels[zOff + 3] = 0;
          }
          continue;
        }

        const rowOx: number = m3 * sy + VOXEL_HALF;
        const rowOy: number = m4 * sy + VOXEL_HALF;
        const rowOz: number = m5 * sy + VOXEL_HALF;
        const maxSx: number = Math.sqrt(rMax2 - sy2);
        const halfSpanPx: number = maxSx / invScaleX;
        const pxStart: number = Math.max(0, Math.floor(halfW - halfSpanPx));
        const pxEnd: number = Math.min(wCount - 1, Math.ceil(halfW + halfSpanPx));

        for (let px = 0; px < pxStart; px++) {
          const zOff: number = rowBase + px * 4;
          pixels[zOff] = 0;
          pixels[zOff + 1] = 0;
          pixels[zOff + 2] = 0;
          pixels[zOff + 3] = 0;
        }
        for (let px = pxEnd + 1; px < wCount; px++) {
          const zOff: number = rowBase + px * 4;
          pixels[zOff] = 0;
          pixels[zOff + 1] = 0;
          pixels[zOff + 2] = 0;
          pixels[zOff + 3] = 0;
        }

        for (let px = pxStart; px <= pxEnd; px++) {
          const off: number = rowBase + px * 4;
          const sx: number = (px - halfW + 0.5) * invScaleX;
          const xy2: number = sx * sx + sy2;
          if (xy2 > rMax2) {
            pixels[off] = 0;
            pixels[off + 1] = 0;
            pixels[off + 2] = 0;
            pixels[off + 3] = 0;
            continue;
          }

          const szStart: number = Math.sqrt(rMax2 - xy2);
          const ox: number = m0 * sx + rowOx + m6 * szStart;
          const oy: number = m1 * sx + rowOy + m7 * szStart;
          const oz: number = m2 * sx + rowOz + m8 * szStart;

          let vx: number = ox >= 0 ? (ox | 0) : Math.floor(ox);
          let vy: number = oy >= 0 ? (oy | 0) : Math.floor(oy);
          let vz: number = oz >= 0 ? (oz | 0) : Math.floor(oz);
          let tMaxX: number = rdx >= 0 ? (vx + 1 - ox) * tDeltaX : (ox - vx) * tDeltaX;
          let tMaxY: number = rdy >= 0 ? (vy + 1 - oy) * tDeltaY : (oy - vy) * tDeltaY;
          let tMaxZ: number = rdz >= 0 ? (vz + 1 - oz) * tDeltaZ : (oz - vz) * tDeltaZ;

          let tHit: number = 0;
          let hitAxis: number = -1;
          let hitMat: number = MAT_VACUUM;
          let hitIdx: number = -1;
          let entered: boolean = false;
          const maxSteps: number = Math.ceil(szStart * 2 * 1.75) + 3;

          for (let st = 0; st < maxSteps; st++) {
            if (((vx | vy | vz) & -VOXEL_DIM) === 0) {
              entered = true;
              const idx: number = (vz << 12) | (vy << 6) | vx;
              const mat: number = matGrid[idx];
              if (mat !== MAT_VACUUM) {
                hitMat = mat;
                hitIdx = idx;
                break;
              }
            } else if (entered) {
              break;
            }
            if (tMaxX < tMaxY) {
              if (tMaxX < tMaxZ) {
                tHit = tMaxX;
                hitAxis = 0;
                vx += stepX;
                tMaxX += tDeltaX;
              } else {
                tHit = tMaxZ;
                hitAxis = 2;
                vz += stepZ;
                tMaxZ += tDeltaZ;
              }
            } else {
              if (tMaxY < tMaxZ) {
                tHit = tMaxY;
                hitAxis = 1;
                vy += stepY;
                tMaxY += tDeltaY;
              } else {
                tHit = tMaxZ;
                hitAxis = 2;
                vz += stepZ;
                tMaxZ += tDeltaZ;
              }
            }
          }

          if (hitMat === MAT_VACUUM) {
            pixels[off] = 0;
            pixels[off + 1] = 0;
            pixels[off + 2] = 0;
            pixels[off + 3] = 0;
            continue;
          }

          const lutOff: number = hitMat * 3;
          let r: number = lut[lutOff];
          let g: number = lut[lutOff + 1];
          let b: number = lut[lutOff + 2];

          // Symmetric sub-voxel face-coverage AA (prioritizes exposed outward step-wall neighbor, then same-plane, then inward step-down)
          if (hitAxis >= 0) {
            let u: number = 0.5;
            let v: number = 0.5;
            let uCoord: number = 0;
            let vCoord: number = 0;
            let uStride: number = 1;
            let vStride: number = 64;
            let outwardValid: boolean = false;
            let inwardValid: boolean = false;
            let inwardStride: number = 0;

            if (hitAxis === 0) {
              u = Math.max(0, Math.min(1, oy + rdy * tHit - vy));
              v = Math.max(0, Math.min(1, oz + rdz * tHit - vz));
              uCoord = vy;
              vCoord = vz;
              uStride = 64;
              vStride = 4096;
              outwardValid = (vx - stepX) >= 0 && (vx - stepX) < VOXEL_DIM;
              inwardValid = (vx + stepX) >= 0 && (vx + stepX) < VOXEL_DIM;
              inwardStride = stepX;
            } else if (hitAxis === 1) {
              u = Math.max(0, Math.min(1, ox + rdx * tHit - vx));
              v = Math.max(0, Math.min(1, oz + rdz * tHit - vz));
              uCoord = vx;
              vCoord = vz;
              uStride = 1;
              vStride = 4096;
              outwardValid = (vy - stepY) >= 0 && (vy - stepY) < VOXEL_DIM;
              inwardValid = (vy + stepY) >= 0 && (vy + stepY) < VOXEL_DIM;
              inwardStride = stepYStride;
            } else {
              u = Math.max(0, Math.min(1, ox + rdx * tHit - vx));
              v = Math.max(0, Math.min(1, oy + rdy * tHit - vy));
              uCoord = vx;
              vCoord = vy;
              uStride = 1;
              vStride = 64;
              outwardValid = (vz - stepZ) >= 0 && (vz - stepZ) < VOXEL_DIM;
              inwardValid = (vz + stepZ) >= 0 && (vz + stepZ) < VOXEL_DIM;
              inwardStride = stepZStride;
            }

            if (u < aaHalf && uCoord > 0) {
              const baseN: number = hitIdx - uStride;
              let nMat: number = outwardValid ? matGrid[baseN - inwardStride] : MAT_VACUUM;
              if (nMat === MAT_VACUUM) {
                nMat = matGrid[baseN];
              }
              if (nMat === MAT_VACUUM && inwardValid) {
                nMat = matGrid[baseN + inwardStride];
              }
              if (nMat !== MAT_VACUUM && nMat !== hitMat) {
                const w: number = (aaHalf - u) * invTwoAa;
                const nOff: number = nMat * 3;
                r += (lut[nOff] - r) * w;
                g += (lut[nOff + 1] - g) * w;
                b += (lut[nOff + 2] - b) * w;
              }
            } else if (u > oneMinusAa && uCoord < VOXEL_DIM - 1) {
              const baseN: number = hitIdx + uStride;
              let nMat: number = outwardValid ? matGrid[baseN - inwardStride] : MAT_VACUUM;
              if (nMat === MAT_VACUUM) {
                nMat = matGrid[baseN];
              }
              if (nMat === MAT_VACUUM && inwardValid) {
                nMat = matGrid[baseN + inwardStride];
              }
              if (nMat !== MAT_VACUUM && nMat !== hitMat) {
                const w: number = (u - oneMinusAa) * invTwoAa;
                const nOff: number = nMat * 3;
                r += (lut[nOff] - r) * w;
                g += (lut[nOff + 1] - g) * w;
                b += (lut[nOff + 2] - b) * w;
              }
            }

            if (v < aaHalf && vCoord > 0) {
              const baseN: number = hitIdx - vStride;
              let nMat: number = outwardValid ? matGrid[baseN - inwardStride] : MAT_VACUUM;
              if (nMat === MAT_VACUUM) {
                nMat = matGrid[baseN];
              }
              if (nMat === MAT_VACUUM && inwardValid) {
                nMat = matGrid[baseN + inwardStride];
              }
              if (nMat !== MAT_VACUUM && nMat !== hitMat) {
                const w: number = (aaHalf - v) * invTwoAa;
                const nOff: number = nMat * 3;
                r += (lut[nOff] - r) * w;
                g += (lut[nOff + 1] - g) * w;
                b += (lut[nOff + 2] - b) * w;
              }
            } else if (v > oneMinusAa && vCoord < VOXEL_DIM - 1) {
              const baseN: number = hitIdx + vStride;
              let nMat: number = outwardValid ? matGrid[baseN - inwardStride] : MAT_VACUUM;
              if (nMat === MAT_VACUUM) {
                nMat = matGrid[baseN];
              }
              if (nMat === MAT_VACUUM && inwardValid) {
                nMat = matGrid[baseN + inwardStride];
              }
              if (nMat !== MAT_VACUUM && nMat !== hitMat) {
                const w: number = (v - oneMinusAa) * invTwoAa;
                const nOff: number = nMat * 3;
                r += (lut[nOff] - r) * w;
                g += (lut[nOff + 1] - g) * w;
                b += (lut[nOff + 2] - b) * w;
              }
            }
          }

          // Fast SIN_LUT ocean/fissure shimmer
          if (hitMat === MAT_OCEAN) {
            const lutIdx: number = Math.floor((vx * 4.6 + vy * 3.5 + vz * 4.1) + waveTimePhase) & SIN_LUT_MASK;
            const wave: number = SIN_LUT[lutIdx];
            if (wave > 0.25) {
              const k: number = (wave - 0.25) * 0.85;
              r += (oceanBR - r) * k;
              g += (oceanBG - g) * k;
              b += (oceanBB - b) * k;
            }
          }

          // Continuous world-space radial normal & depth at exact ray intersection (eliminates voxel-center stepping!)
          const szHit: number = szStart - tHit;
          const distC: number = Math.sqrt(xy2 + szHit * szHit) || 1;
          const invDistC: number = 1 / distC;
          const snx: number = sx * invDistC;
          const sny: number = sy * invDistC;
          const snz: number = szHit * invDistC;

          // Continuous cubic ramp: outer crust keeps crisp 0.18 bevel without binary popping,
          // carved 3D craters transition smoothly up to 0.80 voxel-face normals
          const rawDepth: number = Math.max(0, Math.min(1, (PLANET_VOXEL_RADIUS - 0.6 - distC) / 3.0));
          const craterDepth: number = rawDepth * rawDepth * (3 - 2 * rawDepth);
          const faceWeight: number = 0.18 + craterDepth * 0.62;
          const smoothWeight: number = 1 - faceWeight;

          const ndlSmooth: number = snx * lx + sny * ly + snz * lz;
          const ndlFace: number = hitAxis === 0 ? ndlFaceX : (hitAxis === 1 ? ndlFaceY : (hitAxis === 2 ? ndlFaceZ : ndlSmooth));
          const fnz: number = hitAxis === 0 ? fnzFaceX : (hitAxis === 1 ? fnzFaceY : (hitAxis === 2 ? fnzFaceZ : snz));

          let ndl: number = ndlFace * faceWeight + ndlSmooth * smoothWeight;
          if (ndl < 0) ndl = 0;
          const wnz: number = fnz * faceWeight + snz * smoothWeight;

          // Smooth depth-only AO (zero ray-step popping!) with rich crater occlusion
          const cavityAO: number = craterDepth * Math.min(0.44, (PLANET_VOXEL_RADIUS - distC) * 0.026);
          const shade: number = 0.24 + ndl * 0.90;

          const selfLitCore: boolean = isCoreMaterial(hitMat);
          const selfLitMantle: boolean = isMantleMaterial(hitMat);
          const selfLitGem: boolean = isGemMaterial(hitMat);
          const isLavaFissure: boolean = hitMat === MAT_OCEAN && isLavaBiome;

          if (selfLitCore) {
            const cBoost: number = 0.96 + corePulse * 0.22;
            r *= cBoost;
            g *= cBoost;
            b *= cBoost;
          } else if (selfLitMantle || isLavaFissure) {
            const glow: number = 0.80 + 0.26 * ndl + 0.12 * shimmer;
            r *= glow;
            g *= glow * 0.96;
            b *= glow * 0.90;
          } else {
            const shadowMix: number = Math.min(0.78, (1 - Math.min(1, shade)) * 0.84 + cavityAO * 0.76);
            r = r * (1 - shadowMix) + scorch.r * shadowMix;
            g = g * (1 - shadowMix) + scorch.g * shadowMix;
            b = b * (1 - shadowMix) + scorch.b * shadowMix;

            if (ndl > 0.58) {
              const isWater: boolean = hitMat === MAT_OCEAN && !isLavaBiome;
              const specPower: number = selfLitGem ? 0.95 : (hitMat === MAT_ICE_CAP ? 0.85 : (isWater ? 0.66 : 0.38));
              const hi: number = Math.min(0.62, (ndl - 0.58) * specPower);
              r += (255 - r) * hi;
              g += (248 - g) * hi;
              b += (226 - b) * hi;
            }

            if (selfLitGem) {
              const glint: number = ndl > 0.42 ? (ndl - 0.42) * 0.60 : 0;
              const spark: number = 0.14 + 0.16 * shimmer + glint;
              const gemMix: number = Math.min(0.42, spark * 0.52);
              r += (gemAR - r) * gemMix + 10 * spark;
              g += (gemAG - g) * gemMix + 12 * spark;
              b += (gemBB - b) * Math.min(0.42, spark * 0.42) + 12 * spark;
            }
          }

          if (craterDepth > 0.05 && !selfLitCore && distC < 19.5) {
            const innerHeat: number = (19.5 - distC) / 19.5;
            r += innerHeat * 46;
            g += innerHeat * 18;
          }

          // Dual-tone Atmospheric Fresnel Limb on outer silhouette edge (tRim clamped to [0, 1])
          if (wnz < 0.50 && craterDepth < 0.25) {
            const tRim: number = Math.min(1, (0.50 - wnz) / 0.50);
            const rimBase: number = tRim * tRim * (1 - craterDepth * 4);
            if (ndl > 0.22) {
              const rimLit: number = rimBase * Math.min(0.64, 0.38 + ndl * 0.36);
              const lr: number = gemAR * 0.72 + 255 * 0.28;
              const lg: number = gemAG * 0.72 + 248 * 0.28;
              const lb: number = gemAB * 0.72 + 232 * 0.28;
              r += (lr - r) * rimLit;
              g += (lg - g) * rimLit;
              b += (lb - b) * rimLit;
            } else {
              const rimNight: number = rimBase * 0.30;
              r += (88 - r) * rimNight;
              g += (118 - g) * rimNight;
              b += (186 - b) * rimNight;
            }
          }

          const maxHp: number = maxHpGrid[hitIdx];
          if (maxHp > 0 && hpGrid[hitIdx] < maxHp * 0.7) {
            const dRatio: number = 1 - hpGrid[hitIdx] / maxHp;
            r += dRatio * 48;
            g += dRatio * 18;
          }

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
      this.lastRaycastTime = pulseTime;
      for (let i = 0; i < 9; i++) {
        this.lastRotMat[i] = m[i];
      }
    }

    const drawSize: number = drawRadius * 2;
    const dx: number = Math.round(cx - drawRadius);
    const dy: number = Math.round(cy - drawRadius);
    const ds: number = Math.round(drawSize);
    const prevSmoothing: boolean = mainCtx.imageSmoothingEnabled;
    mainCtx.imageSmoothingEnabled = true;
    mainCtx.drawImage(this.frameCanvas.getSource(), dx, dy, ds, ds);
    mainCtx.imageSmoothingEnabled = prevSmoothing;

    // Lightweight 1-call hit-flash / instability glow overlay (avoids full re-raycast!)
    const flashMix: number = hitFlashAlpha > 0.01 ? Math.min(0.10, hitFlashAlpha * 0.10) : 0;
    const instabPulse: number = instabilityRatio > 0.01
      ? instabilityRatio * (0.30 + 0.22 * Math.sin(pulseTime * 28))
      : 0;
    const overlayAlpha: number = Math.max(flashMix, instabPulse);
    if (overlayAlpha > 0.01) {
      const prevAlpha: number = mainCtx.globalAlpha;
      mainCtx.globalAlpha = overlayAlpha;
      mainCtx.fillStyle = instabPulse > flashMix ? '#FFE8A6' : '#FFF8E0';
      mainCtx.beginPath();
      mainCtx.arc(cx, cy, drawRadius * 0.94, 0, Math.PI * 2);
      mainCtx.fill();
      mainCtx.globalAlpha = prevAlpha;
    }
  }
}
