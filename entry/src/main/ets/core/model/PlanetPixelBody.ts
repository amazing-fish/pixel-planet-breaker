import { PlanetConfig, PlanetPalette, RgbColor, packRgb } from '../config/PlanetsConfig';
import { WeaponConfig } from '../config/WeaponsConfig';

export const VOXEL_DIM: number = 64;
export const VOXEL_HALF: number = 32;
export const PLANET_VOXEL_RADIUS: number = 29;
export const CORE_VOXEL_RADIUS: number = 8;
export const MANTLE_VOXEL_RADIUS: number = 16;
export const CRUST_INNER_RADIUS: number = 24;
export const VOXEL_COUNT: number = VOXEL_DIM * VOXEL_DIM * VOXEL_DIM;

// Backward-compatible aliases
export const PLANET_DIAMETER: number = VOXEL_DIM;
export const PLANET_RADIUS: number = PLANET_VOXEL_RADIUS;

export const MAT_VACUUM: number = 0;
export const MAT_TOPSOIL_A: number = 1;
export const MAT_TOPSOIL_B: number = 2;
export const MAT_ROCK_A: number = 3;
export const MAT_ROCK_B: number = 4;
export const MAT_GEM_A: number = 5;
export const MAT_GEM_B: number = 6;
export const MAT_MANTLE_A: number = 7;
export const MAT_MANTLE_B: number = 8;
export const MAT_CORE_A: number = 9;
export const MAT_CORE_B: number = 10;
export const MAT_OCEAN: number = 11;
export const MAT_ICE_CAP: number = 12;

export interface Point3D {
  x: number;
  y: number;
  z: number;
}

export interface ProjectedPoint3D {
  x: number;
  y: number;
  z: number;
  visibleFront: boolean;
}

export interface VoxelRayHit {
  vx: number;
  vy: number;
  vz: number;
  normalX: number;
  normalY: number;
  normalZ: number;
  material: number;
  depthFromSurface: number;
}

export interface Weakpoint3D {
  id: number;
  vx: number;
  vy: number;
  vz: number;
  radius: number;
  pulsePhase: number;
}

export interface DetachedVoxel {
  localX: number;
  localY: number;
  localZ: number;
  material: number;
  colorRgb: number;
  goldValue: number;
}

export interface CarveResult3D {
  voxelsRemoved: number;
  voxelsDamaged: number;
  hpRemoved: number;
  goldValue: number;
  rockGoldValue: number;
  mineralGoldValue: number;
  rockVoxelsRemoved: number;
  mineralVoxelsRemoved: number;
  sampleColorRgb: number;
  hitCore: boolean;
  hitMantle: boolean;
  hitRock: boolean;
  hitGem: boolean;
  newlyExposedLayers: ('rock' | 'mantle' | 'core')[];
  detached: DetachedVoxel[];
}

export interface CoreShatterResult {
  trigger: 'core_80' | 'total_75';
  remainingGold: number;
  coreBonusGold: number;
  samples: DetachedVoxel[];
}

export function getMaterialColor(material: number, palette: PlanetPalette): RgbColor {
  switch (material) {
    case MAT_TOPSOIL_A: return palette.topsoilA;
    case MAT_TOPSOIL_B: return palette.topsoilB;
    case MAT_ROCK_A: return palette.rockA;
    case MAT_ROCK_B: return palette.rockB;
    case MAT_GEM_A: return palette.gemA;
    case MAT_GEM_B: return palette.gemB;
    case MAT_MANTLE_A: return palette.mantleA;
    case MAT_MANTLE_B: return palette.mantleB;
    case MAT_CORE_A: return palette.coreA;
    case MAT_CORE_B: return palette.coreB;
    case MAT_OCEAN: return palette.oceanA;
    case MAT_ICE_CAP: return palette.iceCap;
    default: return palette.rockA;
  }
}

export function isGemMaterial(material: number): boolean {
  return material === MAT_GEM_A || material === MAT_GEM_B;
}

export function isCoreMaterial(material: number): boolean {
  return material === MAT_CORE_A || material === MAT_CORE_B;
}

export function isMantleMaterial(material: number): boolean {
  return material === MAT_MANTLE_A || material === MAT_MANTLE_B;
}

export function isRockMaterial(material: number): boolean {
  return material === MAT_ROCK_A || material === MAT_ROCK_B;
}

/**
 * Classifies whether a voxel belongs to high-value Mineral/Ore veins vs common Host Rock/Crust.
 * Used to split payout between `rockRefining` and `mineralValue` upgrades.
 */
export function isMineralClass(material: number, biomeIdx: number): boolean {
  if (
    material === MAT_GEM_A ||
    material === MAT_GEM_B ||
    material === MAT_MANTLE_A ||
    material === MAT_MANTLE_B ||
    material === MAT_CORE_A ||
    material === MAT_CORE_B
  ) {
    return true;
  }
  return material === MAT_OCEAN && (biomeIdx === 1 || biomeIdx === 4);
}

export function voxelIndex(x: number, y: number, z: number): number {
  return (z * VOXEL_DIM + y) * VOXEL_DIM + x;
}

function hash3d(x: number, y: number, z: number, seed: number): number {
  let n: number = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(z, 2147483647) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  n = (n ^ (n >>> 16)) >>> 0;
  return n / 4294967296;
}

function smooth(t: number): number {
  return t * t * (3 - 2 * t);
}

const NOISE_DIM: number = 16;
const NOISE_MASK: number = NOISE_DIM - 1;
const NOISE_SIZE: number = NOISE_DIM * NOISE_DIM * NOISE_DIM;

function buildNoiseGrid(seed: number): Float32Array {
  const grid: Float32Array = new Float32Array(NOISE_SIZE);
  for (let z = 0; z < NOISE_DIM; z++) {
    const zOff: number = z << 8;
    for (let y = 0; y < NOISE_DIM; y++) {
      const zyOff: number = zOff | (y << 4);
      for (let x = 0; x < NOISE_DIM; x++) {
        grid[zyOff | x] = hash3d(x, y, z, seed);
      }
    }
  }
  return grid;
}

function sampleNoise3d(grid: Float32Array, x: number, y: number, z: number): number {
  const xfRaw: number = x + 64;
  const yfRaw: number = y + 64;
  const zfRaw: number = z + 64;
  const x0: number = xfRaw >= 0 ? (xfRaw | 0) : Math.floor(xfRaw);
  const y0: number = yfRaw >= 0 ? (yfRaw | 0) : Math.floor(yfRaw);
  const z0: number = zfRaw >= 0 ? (zfRaw | 0) : Math.floor(zfRaw);
  const xi0: number = x0 & NOISE_MASK;
  const yi0: number = y0 & NOISE_MASK;
  const zi0: number = z0 & NOISE_MASK;
  const xi1: number = (xi0 + 1) & NOISE_MASK;
  const yi1: number = (yi0 + 1) & NOISE_MASK;
  const zi1: number = (zi0 + 1) & NOISE_MASK;
  const fx: number = smooth(xfRaw - x0);
  const fy: number = smooth(yfRaw - y0);
  const fz: number = smooth(zfRaw - z0);

  const z0Off: number = zi0 << 8;
  const z1Off: number = zi1 << 8;
  const y0Off: number = yi0 << 4;
  const y1Off: number = yi1 << 4;

  const c000: number = grid[z0Off | y0Off | xi0];
  const c100: number = grid[z0Off | y0Off | xi1];
  const c010: number = grid[z0Off | y1Off | xi0];
  const c110: number = grid[z0Off | y1Off | xi1];
  const c001: number = grid[z1Off | y0Off | xi0];
  const c101: number = grid[z1Off | y0Off | xi1];
  const c011: number = grid[z1Off | y1Off | xi0];
  const c111: number = grid[z1Off | y1Off | xi1];

  const x00: number = c000 + (c100 - c000) * fx;
  const x10: number = c010 + (c110 - c010) * fx;
  const x01: number = c001 + (c101 - c001) * fx;
  const x11: number = c011 + (c111 - c011) * fx;
  const y0v: number = x00 + (x10 - x00) * fy;
  const y1v: number = x01 + (x11 - x01) * fy;
  return y0v + (y1v - y0v) * fz;
}

function fastFbm(grid: Float32Array, x: number, y: number, z: number, ox: number, oy: number, oz: number): number {
  const n1: number = sampleNoise3d(grid, x + ox, y + oy, z + oz);
  const n2: number = sampleNoise3d(grid, x * 2.05 + ox + 5.7, y * 2.05 + oy - 3.3, z * 2.05 + oz + 9.1);
  return n1 * 0.68 + n2 * 0.32;
}

const B64_CHARS: string = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function encodeUint8Base64(bytes: number[]): string {
  let out: string = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0: number = bytes[i];
    const has1: boolean = i + 1 < bytes.length;
    const has2: boolean = i + 2 < bytes.length;
    const b1: number = has1 ? bytes[i + 1] : 0;
    const b2: number = has2 ? bytes[i + 2] : 0;
    const triple: number = (b0 << 16) | (b1 << 8) | b2;
    out += B64_CHARS.charAt((triple >>> 18) & 63);
    out += B64_CHARS.charAt((triple >>> 12) & 63);
    out += has1 ? B64_CHARS.charAt((triple >>> 6) & 63) : '=';
    out += has2 ? B64_CHARS.charAt(triple & 63) : '=';
  }
  return out;
}

function decodeBase64ToUint8(b64: string): number[] {
  const bytes: number[] = [];
  const clean: string = b64.replace(/[^A-Za-z0-9+/=]/g, '');
  for (let i = 0; i < clean.length; i += 4) {
    const c0: number = B64_CHARS.indexOf(clean.charAt(i));
    const c1: number = B64_CHARS.indexOf(clean.charAt(i + 1));
    const ch2: string = clean.charAt(i + 2);
    const ch3: string = clean.charAt(i + 3);
    if (c0 < 0 || c1 < 0) break;
    const c2: number = ch2 === '=' ? 0 : B64_CHARS.indexOf(ch2);
    const c3: number = ch3 === '=' ? 0 : B64_CHARS.indexOf(ch3);
    const triple: number = (c0 << 18) | (c1 << 12) | ((c2 & 63) << 6) | (c3 & 63);
    bytes.push((triple >>> 16) & 0xff);
    if (ch2 !== '=' && ch2 !== '') bytes.push((triple >>> 8) & 0xff);
    if (ch3 !== '=' && ch3 !== '') bytes.push(triple & 0xff);
  }
  return bytes;
}

/**
 * True 3D voxel planet (64x64x64) with intact biome exterior hiding geological layers underneath,
 * quaternion trackball rotation, exact 3D DDA raycasting, volumetric crater carving,
 * 3D floating voxel detachment, surface weakpoints, and compact RLE persistence.
 */
export class PlanetPixelBody {
  readonly dim: number = VOXEL_DIM;
  readonly half: number = VOXEL_HALF;
  readonly radius: number = PLANET_VOXEL_RADIUS;
  readonly config: PlanetConfig;
  readonly mineralDensityLevel: number;

  readonly materialGrid: Uint8Array = new Uint8Array(VOXEL_COUNT);
  readonly brickOccupancy: Uint8Array = new Uint8Array(16 * 16 * 16);
  initialSolidIndices: Int32Array = new Int32Array(0);
  readonly hpGrid: Float32Array = new Float32Array(VOXEL_COUNT);
  readonly maxHpGrid: Float32Array = new Float32Array(VOXEL_COUNT);
  readonly goldWeightGrid: Float32Array = new Float32Array(VOXEL_COUNT);

  // Unit quaternion representing 3D planet orientation + cached 3x3 rotation matrix
  qx: number = 0.14;
  qy: number = 0.25;
  qz: number = 0;
  qw: number = 0.958;
  angVelX: number = 0;
  angVelY: number = 0;
  angVelZ: number = 0;
  readonly rotMat: Float32Array = new Float32Array(9);

  // Convenience yaw alias for callers that inspect scalar spin angle
  get angle(): number {
    return 2 * Math.atan2(this.qy, this.qw);
  }

  initialTotalVoxels: number = 0;
  aliveTotalVoxels: number = 0;
  initialCoreVoxels: number = 0;
  aliveCoreVoxels: number = 0;
  remainingHp: number = 0;
  remainingPixelGold: number = 0;
  totalPixelGoldPool: number = 0;
  coreBonusGold: number = 0;

  exposedRock: boolean = false;
  exposedMantle: boolean = false;
  exposedCore: boolean = false;

  readonly weakpoints: Weakpoint3D[] = [];
  dirtyVersion: number = 1;

  private rngState: number;
  private candidateIndices: Int32Array = new Int32Array(32768);
  private candidateDists: Float32Array = new Float32Array(32768);

  // Incremental generation scratch state
  private genNoiseGrid: Float32Array | null = null;
  private genSolidBuf: Int32Array | null = null;
  private genSolidCount: number = 0;
  private genRawHpSum: number = 0;
  private genRawGoldSum: number = 0;
  private genNextZ: number = 2;
  private genDone: boolean = false;

  constructor(config: PlanetConfig, mineralDensityLevel: number = 0, deferGenerate: boolean = false) {
    this.config = config;
    this.mineralDensityLevel = Math.min(15, Math.max(0, Math.floor(mineralDensityLevel)));
    this.rngState = (config.seed >>> 0) || 1234567;
    this.normalizeQuaternion();
    this.updateRotationMatrix();
    this.angVelY = config.baseSpinSpeed;
    this.initGenerationState();
    if (!deferGenerate) {
      this.stepGeneration(VOXEL_DIM);
    }
  }

  private initGenerationState(): void {
    const seed: number = this.config.seed & 0xffff;
    this.genNoiseGrid = buildNoiseGrid(seed + 13);
    this.genSolidBuf = new Int32Array(112000);
    this.genSolidCount = 0;
    this.genRawHpSum = 0;
    this.genRawGoldSum = 0;
    this.initialTotalVoxels = 0;
    this.initialCoreVoxels = 0;
    this.genNextZ = 2;
    this.genDone = false;
  }

  isGenerationComplete(): boolean {
    return this.genDone;
  }

  getGenerationProgress(): number {
    if (this.genDone) {
      return 1;
    }
    const span: number = 60; // z = 2..61
    return Math.max(0, Math.min(1, (this.genNextZ - 2) / span));
  }

  stepGeneration(zSlices: number): boolean {
    if (this.genDone) {
      return true;
    }
    const grid: Float32Array = this.genNoiseGrid!;
    const solidBuf: Int32Array = this.genSolidBuf!;
    const biomeIdx: number = this.config.index % 5;
    const dLv: number = this.mineralDensityLevel;

    const deepThresh: number = 0.695 - 0.0065 * dLv;
    const midThresh: number = 0.675 - 0.0065 * dLv;
    const surfThresh: number = 0.742 - 0.0045 * dLv;
    const maxZ: number = Math.min(62, this.genNextZ + Math.max(1, Math.floor(zSlices)));

    for (let z = this.genNextZ; z < maxZ; z++) {
      const dz: number = z - VOXEL_HALF + 0.5;
      const dz2: number = dz * dz;
      const zOff: number = z << 12;
      for (let y = 2; y < 62; y++) {
        const dy: number = y - VOXEL_HALF + 0.5;
        const dyz2: number = dy * dy + dz2;
        if (dyz2 > 905) {
          continue;
        }
        const zyOff: number = zOff | (y << 6);
        for (let x = 2; x < 62; x++) {
          const dx: number = x - VOXEL_HALF + 0.5;
          const r2: number = dx * dx + dyz2;
          if (r2 > 905) {
            continue;
          }
          const r: number = Math.sqrt(r2);
          const idx: number = zyOff | x;

          // Compute surface noise ONLY in the thin outer shell (r > 27.5)
          const outerR: number = r2 > 756
            ? PLANET_VOXEL_RADIUS + (fastFbm(grid, dx * 0.14, dy * 0.14, dz * 0.14, 0, 0, 0) - 0.5) * 1.4
            : PLANET_VOXEL_RADIUS;

          if (r > outerR) {
            continue;
          }

          let mat: number = MAT_ROCK_A;
          let hpWeight: number = 1.0;
          let goldWeight: number = 1.0;

          if (r <= CORE_VOXEL_RADIUS) {
            const cn: number = sampleNoise3d(grid, dx * 0.25 + 3.1, dy * 0.25 + 7.4, dz * 0.25 + 1.9);
            mat = r < 4.5 || cn > 0.52 ? MAT_CORE_A : MAT_CORE_B;
            hpWeight = 2.20;
            goldWeight = 4.50;
            this.initialCoreVoxels += 1;
          } else if (r <= MANTLE_VOXEL_RADIUS) {
            const mn: number = fastFbm(grid, dx * 0.2, dy * 0.2, dz * 0.2, 11.3, 2.7, 5.1);
            const deepVein: number = sampleNoise3d(grid, dx * 0.21 - 4.2, dy * 0.21 + 2.9, dz * 0.21 - 1.3);
            if (deepVein > deepThresh) {
              mat = MAT_GEM_B;
              hpWeight = 1.60;
              goldWeight = 4.60;
            } else {
              mat = Math.sin(r * 0.7 + mn * 4.0) > 0.1 ? MAT_MANTLE_A : MAT_MANTLE_B;
              hpWeight = 1.65;
              goldWeight = 1.95;
            }
          } else if (r <= CRUST_INNER_RADIUS) {
            const rockN: number = fastFbm(grid, dx * 0.18, dy * 0.18, dz * 0.18, 6.4, -3.2, 8.8);
            const pocketN: number = sampleNoise3d(grid, dx * 0.19 + 3.1, dy * 0.19 - 2.4, dz * 0.19 + 1.7);
            if (pocketN > midThresh) {
              mat = rockN > 0.48 ? MAT_GEM_B : MAT_GEM_A;
              hpWeight = 1.25;
              goldWeight = 3.40;
            } else {
              const strata: number = Math.floor((r + rockN * 3.2) / 3.0) % 2;
              mat = strata === 0 ? MAT_ROCK_A : MAT_ROCK_B;
              hpWeight = 1.15;
              goldWeight = 0.62;
            }
          } else {
            const latAbs: number = Math.abs(dy) / Math.max(0.01, r);
            const contN: number = fastFbm(grid, dx * 0.115, dy * 0.115, dz * 0.115, 2.2, 5.9, -4.1);
            const detailN: number = sampleNoise3d(grid, dx * 0.27 - 7.3, dy * 0.27 + 1.4, dz * 0.27 + 6.6);

            if (biomeIdx === 0) {
              if (latAbs > 0.8 + (contN - 0.5) * 0.18) {
                mat = MAT_ICE_CAP;
              } else if (contN < 0.45) {
                mat = MAT_OCEAN;
              } else {
                mat = detailN > 0.49 ? MAT_TOPSOIL_B : MAT_TOPSOIL_A;
              }
            } else if (biomeIdx === 1) {
              if (Math.abs(contN - 0.5) < 0.065 || (detailN > 0.72 && r > 27.5)) {
                mat = MAT_OCEAN;
              } else if (latAbs > 0.86) {
                mat = MAT_ICE_CAP;
              } else {
                mat = detailN > 0.5 ? MAT_TOPSOIL_B : MAT_TOPSOIL_A;
              }
            } else if (biomeIdx === 2) {
              if (latAbs > 0.72) {
                mat = MAT_ICE_CAP;
              } else if (contN < 0.42) {
                mat = MAT_OCEAN;
              } else {
                mat = detailN > 0.52 ? MAT_TOPSOIL_B : MAT_TOPSOIL_A;
              }
            } else if (biomeIdx === 3) {
              const seam: boolean =
                Math.abs((Math.round(dx) + 64) % 9) === 0 ||
                Math.abs((Math.round(dy) + 64) % 9) === 0 ||
                Math.abs((Math.round(dz) + 64) % 9) === 0;
              if (seam) {
                mat = detailN > 0.56 ? MAT_OCEAN : MAT_ICE_CAP;
              } else {
                mat = contN > 0.5 ? MAT_TOPSOIL_B : MAT_TOPSOIL_A;
              }
            } else {
              if (Math.abs(contN - 0.48) < 0.055) {
                mat = MAT_OCEAN;
              } else if (detailN > 0.78) {
                mat = MAT_ICE_CAP;
              } else {
                mat = contN > 0.52 ? MAT_TOPSOIL_B : MAT_TOPSOIL_A;
              }
            }

            const isLand: boolean = mat === MAT_TOPSOIL_A || mat === MAT_TOPSOIL_B;
            if (isLand && r > CRUST_INNER_RADIUS + 1.4) {
              const outcropN: number = fastFbm(grid, dx * 0.175, dy * 0.175, dz * 0.175, -5.4, 3.8, 2.1);
              if (outcropN > surfThresh) {
                mat = detailN > 0.52 ? MAT_GEM_A : MAT_GEM_B;
                hpWeight = 0.95;
                goldWeight = 2.90;
              } else {
                hpWeight = 0.72;
                goldWeight = 0.56;
              }
            } else if (mat === MAT_OCEAN) {
              hpWeight = (biomeIdx === 1 || biomeIdx === 4) ? 0.85 : 0.65;
              goldWeight = (biomeIdx === 1 || biomeIdx === 4) ? 1.45 : 0.40;
            } else if (mat === MAT_ICE_CAP) {
              hpWeight = 0.78;
              goldWeight = 0.60;
            } else {
              hpWeight = 0.72;
              goldWeight = 0.56;
            }
          }

          this.materialGrid[idx] = mat;
          this.brickOccupancy[((z >>> 2) << 8) | ((y >>> 2) << 4) | (x >>> 2)] += 1;
          this.hpGrid[idx] = hpWeight;
          this.goldWeightGrid[idx] = goldWeight;
          this.genRawHpSum += hpWeight;
          this.genRawGoldSum += goldWeight;
          if (this.genSolidCount < solidBuf.length) {
            solidBuf[this.genSolidCount] = idx;
          }
          this.genSolidCount += 1;
          this.initialTotalVoxels += 1;
        }
      }
    }

    this.genNextZ = maxZ;
    if (this.genNextZ >= 62) {
      this.finalizeGeneration();
      return true;
    }
    return false;
  }

  private finalizeGeneration(): void {
    const solidBuf: Int32Array = this.genSolidBuf!;
    const count: number = Math.min(this.genSolidCount, solidBuf.length);
    this.initialSolidIndices = solidBuf.slice(0, count);

    const coreRatio: number = this.config.coreBonusRatio;
    this.totalPixelGoldPool = this.config.totalGold / (1 + coreRatio);
    this.coreBonusGold = this.config.totalGold - this.totalPixelGoldPool;

    const hpScale: number = this.genRawHpSum > 0 ? this.config.totalHp / this.genRawHpSum : 1;
    const goldScale: number = this.genRawGoldSum > 0 ? this.totalPixelGoldPool / this.genRawGoldSum : 1;

    this.remainingHp = 0;
    this.remainingPixelGold = 0;
    for (let i = 0; i < count; i++) {
      const idx: number = this.initialSolidIndices[i];
      const hp: number = this.hpGrid[idx] * hpScale;
      this.hpGrid[idx] = hp;
      this.maxHpGrid[idx] = hp;
      this.remainingHp += hp;
      const g: number = this.goldWeightGrid[idx] * goldScale;
      this.goldWeightGrid[idx] = g;
      this.remainingPixelGold += g;
    }

    this.aliveTotalVoxels = this.initialTotalVoxels;
    this.aliveCoreVoxels = this.initialCoreVoxels;
    this.genNoiseGrid = null;
    this.genSolidBuf = null;
    this.genDone = true;
    this.dirtyVersion += 1;
    this.initWeakpoints();
  }

  private nextRand(): number {
    let x: number = this.rngState | 0;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.rngState = x >>> 0;
    return this.rngState / 4294967296;
  }

  /**
   * Immediately prospects 1-2 compact subsurface mineral vein clusters inside the active planet
   * when upgrading `veinProspecting` (keeps the exterior clean, only seeding a small land outcrop every 3rd level).
   */
  prospectSubsurfaceVein(newLevel: number): number {
    let converted: number = 0;
    const clusters: number = newLevel % 3 === 1 ? 2 : 1;
    for (let c = 0; c < clusters; c++) {
      const allowSurface: boolean = (c === 1 && newLevel % 3 === 1);
      let seedX: number = VOXEL_HALF;
      let seedY: number = VOXEL_HALF;
      let seedZ: number = VOXEL_HALF;
      let found: boolean = false;
      for (let attempt = 0; attempt < 24; attempt++) {
        const theta: number = this.nextRand() * Math.PI * 2;
        const cosPhi: number = this.nextRand() * 2 - 1;
        const sinPhi: number = Math.sqrt(Math.max(0, 1 - cosPhi * cosPhi));
        const targetR: number = allowSurface
          ? (CRUST_INNER_RADIUS + 2.2 + this.nextRand() * 2.2)
          : (MANTLE_VOXEL_RADIUS - 4.0 + this.nextRand() * 11.0);
        const cx: number = Math.round(VOXEL_HALF - 0.5 + sinPhi * Math.cos(theta) * targetR);
        const cy: number = Math.round(VOXEL_HALF - 0.5 + cosPhi * targetR);
        const cz: number = Math.round(VOXEL_HALF - 0.5 + sinPhi * Math.sin(theta) * targetR);
        if (cx < 3 || cx >= VOXEL_DIM - 3 || cy < 3 || cy >= VOXEL_DIM - 3 || cz < 3 || cz >= VOXEL_DIM - 3) {
          continue;
        }
        const sMat: number = this.materialGrid[voxelIndex(cx, cy, cz)];
        const validSub: boolean = sMat === MAT_ROCK_A || sMat === MAT_ROCK_B || sMat === MAT_MANTLE_A || sMat === MAT_MANTLE_B;
        const validSurf: boolean = allowSurface && (sMat === MAT_TOPSOIL_A || sMat === MAT_TOPSOIL_B);
        if (validSub || validSurf) {
          seedX = cx; seedY = cy; seedZ = cz;
          found = true;
          break;
        }
      }
      if (!found) continue;

      const rad: number = allowSurface ? 1 : 2;
      const targetMat: number = allowSurface ? MAT_GEM_A : MAT_GEM_B;
      for (let dz = -rad; dz <= rad; dz++) {
        for (let dy = -rad; dy <= rad; dy++) {
          for (let dx = -rad; dx <= rad; dx++) {
            if (dx * dx + dy * dy + dz * dz > rad * rad + 0.5) continue;
            const vx: number = seedX + dx;
            const vy: number = seedY + dy;
            const vz: number = seedZ + dz;
            if (vx < 0 || vx >= VOXEL_DIM || vy < 0 || vy >= VOXEL_DIM || vz < 0 || vz >= VOXEL_DIM) continue;
            const idx: number = voxelIndex(vx, vy, vz);
            const cur: number = this.materialGrid[idx];
            const isHost: boolean = cur === MAT_ROCK_A || cur === MAT_ROCK_B || cur === MAT_MANTLE_A || cur === MAT_MANTLE_B;
            const isLand: boolean = allowSurface && (cur === MAT_TOPSOIL_A || cur === MAT_TOPSOIL_B);
            if (!isHost && !isLand) continue;
            this.materialGrid[idx] = targetMat;
            const oldG: number = this.goldWeightGrid[idx];
            const newG: number = oldG * 2.2;
            this.goldWeightGrid[idx] = newG;
            this.remainingPixelGold += (newG - oldG);
            this.totalPixelGoldPool += (newG - oldG);
            converted += 1;
          }
        }
      }
    }
    if (converted > 0) {
      this.dirtyVersion += 1;
    }
    return converted;
  }

  // ===== Quaternion Trackball 3D Orientation =====

  normalizeQuaternion(): void {
    const len: number = Math.sqrt(this.qx * this.qx + this.qy * this.qy + this.qz * this.qz + this.qw * this.qw);
    if (len < 1e-8) {
      this.qx = 0; this.qy = 0; this.qz = 0; this.qw = 1;
      return;
    }
    this.qx /= len;
    this.qy /= len;
    this.qz /= len;
    this.qw /= len;
  }

  rotateByAxisAngle(ax: number, ay: number, az: number, angleRad: number): void {
    const len: number = Math.sqrt(ax * ax + ay * ay + az * az);
    if (len < 1e-7 || Math.abs(angleRad) < 1e-7) {
      return;
    }
    const nx: number = ax / len;
    const ny: number = ay / len;
    const nz: number = az / len;
    const half: number = angleRad * 0.5;
    const s: number = Math.sin(half);
    const dqX: number = nx * s;
    const dqY: number = ny * s;
    const dqZ: number = nz * s;
    const dqW: number = Math.cos(half);

    // Pre-multiply: q' = dq * q (world-space rotation!)
    const nqX: number = dqW * this.qx + dqX * this.qw + dqY * this.qz - dqZ * this.qy;
    const nqY: number = dqW * this.qy - dqX * this.qz + dqY * this.qw + dqZ * this.qx;
    const nqZ: number = dqW * this.qz + dqX * this.qy - dqY * this.qx + dqZ * this.qw;
    const nqW: number = dqW * this.qw - dqX * this.qx - dqY * this.qy - dqZ * this.qz;

    this.qx = nqX;
    this.qy = nqY;
    this.qz = nqZ;
    this.qw = nqW;
    this.normalizeQuaternion();
    this.updateRotationMatrix();
  }

  updateRotationMatrix(): void {
    const x: number = this.qx;
    const y: number = this.qy;
    const z: number = this.qz;
    const w: number = this.qw;
    const xx: number = x * x;
    const yy: number = y * y;
    const zz: number = z * z;
    const xy: number = x * y;
    const xz: number = x * z;
    const yz: number = y * z;
    const wx: number = w * x;
    const wy: number = w * y;
    const wz: number = w * z;

    this.rotMat[0] = 1 - 2 * (yy + zz);
    this.rotMat[1] = 2 * (xy - wz);
    this.rotMat[2] = 2 * (xz + wy);
    this.rotMat[3] = 2 * (xy + wz);
    this.rotMat[4] = 1 - 2 * (xx + zz);
    this.rotMat[5] = 2 * (yz - wx);
    this.rotMat[6] = 2 * (xz - wy);
    this.rotMat[7] = 2 * (yz + wx);
    this.rotMat[8] = 1 - 2 * (xx + yy);
  }

  applyTrackballDrag(dxPx: number, dyPx: number, drawRadius: number): void {
    const scale: number = 0.95 / Math.max(60, drawRadius);
    const rotY: number = dxPx * scale;
    const rotX: number = -dyPx * scale;
    if (Math.abs(rotY) > 1e-5) {
      this.rotateByAxisAngle(0, 1, 0, rotY);
    }
    if (Math.abs(rotX) > 1e-5) {
      this.rotateByAxisAngle(1, 0, 0, rotX);
    }
  }

  applyImpactTorque3D(localX: number, localY: number, localZ: number, strength: number): void {
    const m = this.rotMat;
    const lx: number = localX - VOXEL_HALF + 0.5;
    const ly: number = localY - VOXEL_HALF + 0.5;
    const lz: number = localZ - VOXEL_HALF + 0.5;
    const wx: number = (m[0] * lx + m[1] * ly + m[2] * lz) / PLANET_VOXEL_RADIUS;
    const wy: number = (m[3] * lx + m[4] * ly + m[5] * lz) / PLANET_VOXEL_RADIUS;
    // Calmer damped recoil impulse along tangent
    this.angVelX = Math.max(-1.4, Math.min(1.4, this.angVelX - wy * strength * 0.42));
    this.angVelY = Math.max(-1.4, Math.min(1.4, this.angVelY + wx * strength * 0.42));
  }

  stepRotation(dt: number, isDragging: boolean): void {
    if (isDragging) {
      return;
    }
    const baseY: number = this.config.baseSpinSpeed;
    this.angVelX += (0 - this.angVelX) * Math.min(1, dt * 3.2);
    this.angVelY += (baseY - this.angVelY) * Math.min(1, dt * 3.2);
    this.angVelZ += (0 - this.angVelZ) * Math.min(1, dt * 3.6);

    const speed: number = Math.sqrt(
      this.angVelX * this.angVelX + this.angVelY * this.angVelY + this.angVelZ * this.angVelZ
    );
    if (speed > 1e-4) {
      this.rotateByAxisAngle(this.angVelX, this.angVelY, this.angVelZ, speed * dt);
    }
  }

  // ===== 3D Projection & Exact DDA Raycasting =====

  localToWorld3D(lx: number, ly: number, lz: number, cx: number, cy: number, drawRadius: number): ProjectedPoint3D {
    const m = this.rotMat;
    const px: number = lx - VOXEL_HALF + 0.5;
    const py: number = ly - VOXEL_HALF + 0.5;
    const pz: number = lz - VOXEL_HALF + 0.5;
    const rx: number = m[0] * px + m[1] * py + m[2] * pz;
    const ry: number = m[3] * px + m[4] * py + m[5] * pz;
    const rz: number = m[6] * px + m[7] * py + m[8] * pz;
    const scale: number = drawRadius / (PLANET_VOXEL_RADIUS + 1.5);
    return {
      x: cx + rx * scale,
      y: cy + ry * scale,
      z: rz,
      visibleFront: rz >= -2.5
    };
  }

  raycastScreen(wx: number, wy: number, cx: number, cy: number, drawRadius: number): VoxelRayHit | null {
    const boundR: number = PLANET_VOXEL_RADIUS + 1.5;
    const scale: number = boundR / Math.max(1, drawRadius);
    const sx: number = (wx - cx) * scale;
    const sy: number = (wy - cy) * scale;
    const xy2: number = sx * sx + sy * sy;
    const rMax2: number = boundR * boundR;
    if (xy2 > rMax2) {
      return null;
    }

    const m = this.rotMat;
    const szStart: number = Math.sqrt(rMax2 - xy2);
    // Transform ray origin (sx, sy, szStart) and ray dir (0, 0, -1) into local voxel space via R^T
    const ox: number = m[0] * sx + m[3] * sy + m[6] * szStart + VOXEL_HALF;
    const oy: number = m[1] * sx + m[4] * sy + m[7] * szStart + VOXEL_HALF;
    const oz: number = m[2] * sx + m[5] * sy + m[8] * szStart + VOXEL_HALF;
    const rdx: number = -m[6];
    const rdy: number = -m[7];
    const rdz: number = -m[8];

    const stepX: number = rdx >= 0 ? 1 : -1;
    const stepY: number = rdy >= 0 ? 1 : -1;
    const stepZ: number = rdz >= 0 ? 1 : -1;
    const tDeltaX: number = Math.abs(rdx) > 1e-6 ? Math.abs(1 / rdx) : 1e9;
    const tDeltaY: number = Math.abs(rdy) > 1e-6 ? Math.abs(1 / rdy) : 1e9;
    const tDeltaZ: number = Math.abs(rdz) > 1e-6 ? Math.abs(1 / rdz) : 1e9;

    let vx: number = Math.floor(ox);
    let vy: number = Math.floor(oy);
    let vz: number = Math.floor(oz);
    let tMaxX: number = rdx >= 0 ? (vx + 1 - ox) * tDeltaX : (ox - vx) * tDeltaX;
    let tMaxY: number = rdy >= 0 ? (vy + 1 - oy) * tDeltaY : (oy - vy) * tDeltaY;
    let tMaxZ: number = rdz >= 0 ? (vz + 1 - oz) * tDeltaZ : (oz - vz) * tDeltaZ;

    let nx: number = 0;
    let ny: number = 0;
    let nz: number = 1;
    const maxSteps: number = Math.ceil(szStart * 2 * 1.8) + 6;

    for (let st = 0; st < maxSteps; st++) {
      if (vx >= 0 && vx < VOXEL_DIM && vy >= 0 && vy < VOXEL_DIM && vz >= 0 && vz < VOXEL_DIM) {
        const mat: number = this.materialGrid[voxelIndex(vx, vy, vz)];
        if (mat !== MAT_VACUUM) {
          const rx: number = vx - VOXEL_HALF + 0.5;
          const ry: number = vy - VOXEL_HALF + 0.5;
          const rz: number = vz - VOXEL_HALF + 0.5;
          const distFromCenter: number = Math.sqrt(rx * rx + ry * ry + rz * rz);
          return {
            vx,
            vy,
            vz,
            normalX: nx,
            normalY: ny,
            normalZ: nz,
            material: mat,
            depthFromSurface: Math.max(0, PLANET_VOXEL_RADIUS - distFromCenter)
          };
        }
      }
      if (tMaxX < tMaxY) {
        if (tMaxX < tMaxZ) {
          vx += stepX;
          tMaxX += tDeltaX;
          nx = -stepX; ny = 0; nz = 0;
        } else {
          vz += stepZ;
          tMaxZ += tDeltaZ;
          nx = 0; ny = 0; nz = -stepZ;
        }
      } else {
        if (tMaxY < tMaxZ) {
          vy += stepY;
          tMaxY += tDeltaY;
          nx = 0; ny = -stepY; nz = 0;
        } else {
          vz += stepZ;
          tMaxZ += tDeltaZ;
          nx = 0; ny = 0; nz = -stepZ;
        }
      }
    }
    return null;
  }

  getMaterialAt(x: number, y: number, z: number): number {
    if (x < 0 || y < 0 || z < 0 || x >= VOXEL_DIM || y >= VOXEL_DIM || z >= VOXEL_DIM) {
      return MAT_VACUUM;
    }
    return this.materialGrid[voxelIndex(x, y, z)];
  }

  findRandomSurfaceVoxel(): Point3D | null {
    for (let attempt = 0; attempt < 36; attempt++) {
      const u: number = this.nextRand() * 2 - 1;
      const theta: number = this.nextRand() * Math.PI * 2;
      const sinT: number = Math.sqrt(Math.max(0, 1 - u * u));
      const dx: number = sinT * Math.cos(theta);
      const dy: number = u;
      const dz: number = sinT * Math.sin(theta);
      for (let r = PLANET_VOXEL_RADIUS; r >= 2; r -= 1) {
        const vx: number = Math.round(VOXEL_HALF - 0.5 + dx * r);
        const vy: number = Math.round(VOXEL_HALF - 0.5 + dy * r);
        const vz: number = Math.round(VOXEL_HALF - 0.5 + dz * r);
        if (this.getMaterialAt(vx, vy, vz) !== MAT_VACUUM) {
          return { x: vx, y: vy, z: vz };
        }
      }
    }
    return { x: VOXEL_HALF, y: VOXEL_HALF, z: VOXEL_HALF };
  }

  findNearestAlive3D(tx: number, ty: number, tz: number): Point3D | null {
    const ix: number = Math.round(tx);
    const iy: number = Math.round(ty);
    const iz: number = Math.round(tz);
    if (this.getMaterialAt(ix, iy, iz) !== MAT_VACUUM) {
      return { x: ix, y: iy, z: iz };
    }
    // March inward toward planet center
    const dx: number = VOXEL_HALF - 0.5 - tx;
    const dy: number = VOXEL_HALF - 0.5 - ty;
    const dz: number = VOXEL_HALF - 0.5 - tz;
    const dist: number = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (dist > 0.5) {
      const ux: number = dx / dist;
      const uy: number = dy / dist;
      const uz: number = dz / dist;
      for (let s = 1; s <= Math.ceil(dist + 8); s++) {
        const px: number = Math.round(tx + ux * s);
        const py: number = Math.round(ty + uy * s);
        const pz: number = Math.round(tz + uz * s);
        if (this.getMaterialAt(px, py, pz) !== MAT_VACUUM) {
          return { x: px, y: py, z: pz };
        }
      }
    }
    return this.findRandomSurfaceVoxel();
  }

  worldDirToLocal(wx: number, wy: number, wz: number): Point3D {
    const len: number = Math.sqrt(wx * wx + wy * wy + wz * wz) || 1;
    const dx: number = wx / len;
    const dy: number = wy / len;
    const dz: number = wz / len;
    const m = this.rotMat;
    // Transform world direction into local voxel space by R^T
    return {
      x: m[0] * dx + m[3] * dy + m[6] * dz,
      y: m[1] * dx + m[4] * dy + m[7] * dz,
      z: m[2] * dx + m[5] * dy + m[8] * dz
    };
  }

  raycastInwardLocal(dirX: number, dirY: number, dirZ: number): Point3D | null {
    const len: number = Math.sqrt(dirX * dirX + dirY * dirY + dirZ * dirZ) || 1;
    const ux: number = dirX / len;
    const uy: number = dirY / len;
    const uz: number = dirZ / len;
    const c: number = VOXEL_HALF - 0.5;

    for (let r = PLANET_VOXEL_RADIUS + 1.5; r >= 0; r -= 0.5) {
      const vx: number = Math.round(c + ux * r);
      const vy: number = Math.round(c + uy * r);
      const vz: number = Math.round(c + uz * r);
      if (this.getMaterialAt(vx, vy, vz) !== MAT_VACUUM) {
        return { x: vx, y: vy, z: vz };
      }
    }

    // Small tangent offset fallback (±2 voxels) before searching from center
    const refX: number = Math.abs(uy) < 0.85 ? 0 : 1;
    const refY: number = Math.abs(uy) < 0.85 ? 1 : 0;
    let tx1: number = -uz * refY;
    let ty1: number = uz * refX;
    let tz1: number = ux * refY - uy * refX;
    const tLen: number = Math.sqrt(tx1 * tx1 + ty1 * ty1 + tz1 * tz1) || 1;
    tx1 /= tLen; ty1 /= tLen; tz1 /= tLen;
    const tx2: number = uy * tz1 - uz * ty1;
    const ty2: number = uz * tx1 - ux * tz1;
    const tz2: number = ux * ty1 - uy * tx1;

    const offsetsX: number[] = [2, -2, 0, 0];
    const offsetsY: number[] = [0, 0, 2, -2];
    for (let o = 0; o < 4; o++) {
      const ox: number = (tx1 * offsetsX[o] + tx2 * offsetsY[o]);
      const oy: number = (ty1 * offsetsX[o] + ty2 * offsetsY[o]);
      const oz: number = (tz1 * offsetsX[o] + tz2 * offsetsY[o]);
      for (let r = PLANET_VOXEL_RADIUS; r >= 0; r -= 1) {
        const vx: number = Math.round(c + ux * r + ox);
        const vy: number = Math.round(c + uy * r + oy);
        const vz: number = Math.round(c + uz * r + oz);
        if (this.getMaterialAt(vx, vy, vz) !== MAT_VACUUM) {
          return { x: vx, y: vy, z: vz };
        }
      }
    }

    return this.findNearestAlive3D(c + ux * 10, c + uy * 10, c + uz * 10);
  }

  findDeepestFacingVoxelLocal(dirX: number, dirY: number, dirZ: number): Point3D | null {
    const len: number = Math.sqrt(dirX * dirX + dirY * dirY + dirZ * dirZ) || 1;
    const ux: number = dirX / len;
    const uy: number = dirY / len;
    const uz: number = dirZ / len;
    const c: number = VOXEL_HALF - 0.5;

    // March outward from center along facing hemisphere to siphon innermost exposed core/mantle
    for (let r = 0; r <= PLANET_VOXEL_RADIUS; r += 0.5) {
      const vx: number = Math.round(c + ux * r);
      const vy: number = Math.round(c + uy * r);
      const vz: number = Math.round(c + uz * r);
      if (this.getMaterialAt(vx, vy, vz) !== MAT_VACUUM) {
        return { x: vx, y: vy, z: vz };
      }
    }
    return this.raycastInwardLocal(ux, uy, uz);
  }

  getSurfaceRadiusAtLocalDir(dirX: number, dirY: number, dirZ: number): number {
    const len: number = Math.sqrt(dirX * dirX + dirY * dirY + dirZ * dirZ) || 1;
    const ux: number = dirX / len;
    const uy: number = dirY / len;
    const uz: number = dirZ / len;
    const c: number = VOXEL_HALF - 0.5;
    for (let r = PLANET_VOXEL_RADIUS + 1.5; r >= 5; r -= 0.5) {
      const vx: number = Math.round(c + ux * r);
      const vy: number = Math.round(c + uy * r);
      const vz: number = Math.round(c + uz * r);
      if (this.getMaterialAt(vx, vy, vz) !== MAT_VACUUM) {
        return Math.max(5, Math.min(PLANET_VOXEL_RADIUS + 0.5, r));
      }
    }
    return 5;
  }

  // ===== 3D Surface Weakpoints =====

  private initWeakpoints(): void {
    this.weakpoints.length = 0;
    for (let i = 0; i < 2; i++) {
      this.spawnWeakpoint(i + 1, i === 0);
    }
  }

  private spawnWeakpoint(id: number, biasFront: boolean): void {
    let chosen: Point3D | null = null;
    for (let attempt = 0; attempt < 28; attempt++) {
      const candidate: Point3D | null = this.findRandomSurfaceVoxel();
      if (!candidate) continue;
      if (biasFront) {
        const p = this.localToWorld3D(candidate.x, candidate.y, candidate.z, 0, 0, 100);
        if (p.z < 10) continue;
      }
      let tooClose: boolean = false;
      for (let i = 0; i < this.weakpoints.length; i++) {
        const w = this.weakpoints[i];
        if (w.id === id) continue;
        const ddx: number = w.vx - candidate.x;
        const ddy: number = w.vy - candidate.y;
        const ddz: number = w.vz - candidate.z;
        if (ddx * ddx + ddy * ddy + ddz * ddz < 22 * 22) {
          tooClose = true;
          break;
        }
      }
      if (!tooClose) {
        chosen = candidate;
        break;
      }
    }
    if (!chosen) {
      chosen = this.findRandomSurfaceVoxel() ?? { x: VOXEL_HALF, y: VOXEL_HALF, z: VOXEL_HALF + 25 };
    }
    let existingIdx: number = -1;
    for (let i = 0; i < this.weakpoints.length; i++) {
      if (this.weakpoints[i].id === id) {
        existingIdx = i;
        break;
      }
    }
    const wp: Weakpoint3D = {
      id,
      vx: chosen.x,
      vy: chosen.y,
      vz: chosen.z,
      radius: 4.2,
      pulsePhase: this.nextRand() * Math.PI * 2
    };
    if (existingIdx >= 0) {
      this.weakpoints[existingIdx] = wp;
    } else {
      this.weakpoints.push(wp);
    }
  }

  refreshInvalidWeakpoints(): void {
    for (let i = 0; i < this.weakpoints.length; i++) {
      const wp: Weakpoint3D = this.weakpoints[i];
      if (this.getMaterialAt(Math.round(wp.vx), Math.round(wp.vy), Math.round(wp.vz)) === MAT_VACUUM) {
        this.spawnWeakpoint(wp.id, false);
      }
    }
  }

  checkWeakpointHit(vx: number, vy: number, vz: number, extraRadius: number = 0): boolean {
    for (let i = 0; i < this.weakpoints.length; i++) {
      const wp: Weakpoint3D = this.weakpoints[i];
      const dx: number = wp.vx - vx;
      const dy: number = wp.vy - vy;
      const dz: number = wp.vz - vz;
      const hitR: number = wp.radius + 1.8 + extraRadius;
      if (dx * dx + dy * dy + dz * dz <= hitR * hitR) {
        this.spawnWeakpoint(wp.id, false);
        return true;
      }
    }
    return false;
  }

  // ===== 3D Volumetric Crater Carving =====

  private getWeaponVoxelRadius(weapon: WeaponConfig): number {
    switch (weapon.shape) {
      case 'circle': return 3.2;
      case 'cluster': return 5.0;
      case 'drill': return 2.6;
      case 'meteor': return 8.2;
      case 'singularity': return 10.5;
    }
  }

  carveWeapon3D(
    tx: number,
    ty: number,
    tz: number,
    weapon: WeaponConfig,
    damage: number
  ): CarveResult3D {
    const result: CarveResult3D = {
      voxelsRemoved: 0,
      voxelsDamaged: 0,
      hpRemoved: 0,
      goldValue: 0,
      rockGoldValue: 0,
      mineralGoldValue: 0,
      rockVoxelsRemoved: 0,
      mineralVoxelsRemoved: 0,
      sampleColorRgb: packRgb(this.config.palette.rockA),
      hitCore: false,
      hitMantle: false,
      hitRock: false,
      hitGem: false,
      newlyExposedLayers: [],
      detached: []
    };

    if (damage <= 0 || this.aliveTotalVoxels <= 0) {
      return result;
    }
    const impact: Point3D | null = this.findNearestAlive3D(tx, ty, tz);
    if (!impact) {
      return result;
    }

    const rMain: number = this.getWeaponVoxelRadius(weapon);
    let remaining: number = damage;

    if (weapon.shape === 'cluster') {
      remaining -= this.carveSphere(impact.x, impact.y, impact.z, rMain, damage * 0.62, result);
      // 3 tangential satellite blasts
      const cx: number = impact.x - (VOXEL_HALF - 0.5);
      const cy: number = impact.y - (VOXEL_HALF - 0.5);
      const cz: number = impact.z - (VOXEL_HALF - 0.5);
      const len: number = Math.sqrt(cx * cx + cy * cy + cz * cz) || 1;
      const nx: number = cx / len;
      const ny: number = cy / len;
      const nz: number = cz / len;
      // Tangent basis
      const refX: number = Math.abs(ny) < 0.85 ? 0 : 1;
      const refY: number = Math.abs(ny) < 0.85 ? 1 : 0;
      let tx1: number = ny * 0 - nz * refY;
      let ty1: number = nz * refX - nx * 0;
      let tz1: number = nx * refY - ny * refX;
      const tLen: number = Math.sqrt(tx1 * tx1 + ty1 * ty1 + tz1 * tz1) || 1;
      tx1 /= tLen; ty1 /= tLen; tz1 /= tLen;
      const tx2: number = ny * tz1 - nz * ty1;
      const ty2: number = nz * tx1 - nx * tz1;
      const tz2: number = nx * ty1 - ny * tx1;

      const angles: number[] = [0.2, 2.3, 4.4];
      for (let i = 0; i < 3; i++) {
        const a: number = angles[i] + this.nextRand() * 0.35;
        const spread: number = 5.2;
        const sx: number = impact.x + (tx1 * Math.cos(a) + tx2 * Math.sin(a)) * spread;
        const sy: number = impact.y + (ty1 * Math.cos(a) + ty2 * Math.sin(a)) * spread;
        const sz: number = impact.z + (tz1 * Math.cos(a) + tz2 * Math.sin(a)) * spread;
        const sub: number = Math.min(remaining, damage * 0.14);
        if (sub > 0) {
          remaining -= this.carveSphere(sx, sy, sz, 2.8, sub, result);
        }
      }
      if (remaining > 0) {
        this.carveSphere(impact.x, impact.y, impact.z, rMain + 1.5, remaining, result);
      }
    } else if (weapon.shape === 'drill') {
      this.carveDrillTunnel3D(impact.x, impact.y, impact.z, rMain, 12.5, damage, result);
    } else {
      this.carveSphere(impact.x, impact.y, impact.z, rMain, damage, result);
    }

    if (result.voxelsRemoved > 0) {
      const avgVoxHp: number = Math.max(1e-5, this.config.totalHp / Math.max(1, this.initialTotalVoxels));
      const cleanR: number = Math.min(12, Math.max(rMain, Math.cbrt(((damage / avgVoxHp) * 1.2) * 3 / (2 * Math.PI))));
      this.cleanupFloatingVoxels3D(
        impact.x - cleanR - 3,
        impact.y - cleanR - 3,
        impact.z - cleanR - 3,
        impact.x + cleanR + 3,
        impact.y + cleanR + 3,
        impact.z + cleanR + 3,
        result
      );
      this.checkExposedLayers(result);
      this.refreshInvalidWeakpoints();
      this.dirtyVersion += 1;
    }

    return result;
  }

  carveAutoDamage3D(tx: number, ty: number, tz: number, radius: number, damage: number): CarveResult3D {
    const result: CarveResult3D = {
      voxelsRemoved: 0,
      voxelsDamaged: 0,
      hpRemoved: 0,
      goldValue: 0,
      rockGoldValue: 0,
      mineralGoldValue: 0,
      rockVoxelsRemoved: 0,
      mineralVoxelsRemoved: 0,
      sampleColorRgb: packRgb(this.config.palette.rockA),
      hitCore: false,
      hitMantle: false,
      hitRock: false,
      hitGem: false,
      newlyExposedLayers: [],
      detached: []
    };
    if (damage <= 0 || this.aliveTotalVoxels <= 0) {
      return result;
    }
    const impact: Point3D | null = this.findNearestAlive3D(tx, ty, tz);
    if (!impact) {
      return result;
    }
    this.carveSphere(impact.x, impact.y, impact.z, radius, damage, result);
    if (result.voxelsRemoved > 0) {
      this.checkExposedLayers(result);
      this.refreshInvalidWeakpoints();
      this.dirtyVersion += 1;
    }
    return result;
  }

  private carveSphere(
    cx: number,
    cy: number,
    cz: number,
    radius: number,
    damageBudget: number,
    result: CarveResult3D,
    allowSpillover: boolean = true
  ): number {
    if (damageBudget <= 0) {
      return 0;
    }
    const avgVoxHp: number = Math.max(1e-5, this.config.totalHp / Math.max(1, this.initialTotalVoxels));
    const targetVox: number = (damageBudget / avgVoxHp) * 1.45;
    const energyR: number = Math.cbrt((targetVox * 3) / (2 * Math.PI));
    const effR: number = Math.min(22, Math.max(radius, energyR));

    const maxR: number = effR + 1.1;
    const minX: number = Math.max(0, Math.floor(cx - maxR));
    const maxX: number = Math.min(VOXEL_DIM - 1, Math.ceil(cx + maxR));
    const minY: number = Math.max(0, Math.floor(cy - maxR));
    const maxY: number = Math.min(VOXEL_DIM - 1, Math.ceil(cy + maxR));
    const minZ: number = Math.max(0, Math.floor(cz - maxR));
    const maxZ: number = Math.min(VOXEL_DIM - 1, Math.ceil(cz + maxR));

    let count: number = 0;
    const noiseSeed: number = (this.config.seed + Math.floor(cx * 5 + cy * 7 + cz * 11)) & 0xffff;

    for (let z = minZ; z <= maxZ; z++) {
      const dz: number = z - cz;
      for (let y = minY; y <= maxY; y++) {
        const dy: number = y - cy;
        for (let x = minX; x <= maxX; x++) {
          const idx: number = voxelIndex(x, y, z);
          if (this.materialGrid[idx] === MAT_VACUUM) {
            continue;
          }
          const dx: number = x - cx;
          const dist: number = Math.sqrt(dx * dx + dy * dy + dz * dz);
          const jitter: number = (hash3d(x, y, z, noiseSeed) - 0.5) * 1.15;
          if (dist <= effR + jitter && count < this.candidateIndices.length) {
            this.candidateIndices[count] = idx;
            this.candidateDists[count] = dist;
            count += 1;
          }
        }
      }
    }

    let spent: number = 0;
    if (count > 0) {
      // Center-out sort
      for (let gap = count >> 1; gap > 0; gap >>= 1) {
        for (let i = gap; i < count; i++) {
          const tIdx: number = this.candidateIndices[i];
          const tDist: number = this.candidateDists[i];
          let j: number = i;
          while (j >= gap && this.candidateDists[j - gap] > tDist) {
            this.candidateIndices[j] = this.candidateIndices[j - gap];
            this.candidateDists[j] = this.candidateDists[j - gap];
            j -= gap;
          }
          this.candidateIndices[j] = tIdx;
          this.candidateDists[j] = tDist;
        }
      }
      spent = this.applyDamageToCandidates(count, damageBudget, result);
    }

    const leftover: number = damageBudget - spent;
    if (allowSpillover && leftover > Math.max(0.05, damageBudget * 0.08) && effR < 25 && this.aliveTotalVoxels > 0) {
      spent += this.carveSphere(cx, cy, cz, Math.min(26, effR * 1.45 + 1.5), leftover, result, false);
    }
    return spent;
  }

  private carveDrillTunnel3D(
    sx: number,
    sy: number,
    sz: number,
    radius: number,
    depth: number,
    damageBudget: number,
    result: CarveResult3D
  ): number {
    const dxC: number = VOXEL_HALF - 0.5 - sx;
    const dyC: number = VOXEL_HALF - 0.5 - sy;
    const dzC: number = VOXEL_HALF - 0.5 - sz;
    const len: number = Math.sqrt(dxC * dxC + dyC * dyC + dzC * dzC) || 1;
    const ux: number = dxC / len;
    const uy: number = dyC / len;
    const uz: number = dzC / len;

    const ex: number = sx + ux * depth;
    const ey: number = sy + uy * depth;
    const ez: number = sz + uz * depth;
    const pad: number = radius + 1.5;

    const minX: number = Math.max(0, Math.floor(Math.min(sx, ex) - pad));
    const maxX: number = Math.min(VOXEL_DIM - 1, Math.ceil(Math.max(sx, ex) + pad));
    const minY: number = Math.max(0, Math.floor(Math.min(sy, ey) - pad));
    const maxY: number = Math.min(VOXEL_DIM - 1, Math.ceil(Math.max(sy, ey) + pad));
    const minZ: number = Math.max(0, Math.floor(Math.min(sz, ez) - pad));
    const maxZ: number = Math.min(VOXEL_DIM - 1, Math.ceil(Math.max(sz, ez) + pad));

    let count: number = 0;
    for (let z = minZ; z <= maxZ; z++) {
      for (let y = minY; y <= maxY; y++) {
        for (let x = minX; x <= maxX; x++) {
          const idx: number = voxelIndex(x, y, z);
          if (this.materialGrid[idx] === MAT_VACUUM) {
            continue;
          }
          const rx: number = x - sx;
          const ry: number = y - sy;
          const rz: number = z - sz;
          const along: number = rx * ux + ry * uy + rz * uz;
          if (along < -radius || along > depth + 1) continue;
          const clamped: number = Math.max(0, Math.min(depth, along));
          const px: number = rx - ux * clamped;
          const py: number = ry - uy * clamped;
          const pz: number = rz - uz * clamped;
          const perp: number = Math.sqrt(px * px + py * py + pz * pz);
          if (perp <= radius && count < this.candidateIndices.length) {
            this.candidateIndices[count] = idx;
            this.candidateDists[count] = along + perp * 0.25;
            count += 1;
          }
        }
      }
    }

    for (let gap = count >> 1; gap > 0; gap >>= 1) {
      for (let i = gap; i < count; i++) {
        const tIdx: number = this.candidateIndices[i];
        const tDist: number = this.candidateDists[i];
        let j: number = i;
        while (j >= gap && this.candidateDists[j - gap] > tDist) {
          this.candidateIndices[j] = this.candidateIndices[j - gap];
          this.candidateDists[j] = this.candidateDists[j - gap];
          j -= gap;
        }
        this.candidateIndices[j] = tIdx;
        this.candidateDists[j] = tDist;
      }
    }

    let spent: number = this.applyDamageToCandidates(count, damageBudget, result);
    const leftover: number = damageBudget - spent;
    if (leftover > Math.max(0.05, damageBudget * 0.10) && this.aliveTotalVoxels > 0) {
      const avgVoxHp: number = Math.max(1e-5, this.config.totalHp / Math.max(1, this.initialTotalVoxels));
      const energyR: number = Math.cbrt(((leftover / avgVoxHp) * 1.45 * 3) / (2 * Math.PI));
      const spillR: number = Math.min(18, Math.max(radius + 2.5, energyR));
      spent += this.carveSphere(
        sx + ux * depth * 0.65,
        sy + uy * depth * 0.65,
        sz + uz * depth * 0.65,
        spillR,
        leftover,
        result,
        false
      );
    }
    return spent;
  }

  private applyDamageToCandidates(count: number, damageBudget: number, result: CarveResult3D): number {
    let remaining: number = damageBudget;
    let spent: number = 0;
    let samplePicked: boolean = result.voxelsRemoved > 0;

    for (let i = 0; i < count; i++) {
      if (remaining <= 1e-6) {
        break;
      }
      const idx: number = this.candidateIndices[i];
      const mat: number = this.materialGrid[idx];
      if (mat === MAT_VACUUM) {
        continue;
      }
      const hp: number = this.hpGrid[idx];

      if (remaining >= hp) {
        const x: number = idx & 63;
        const y: number = (idx >>> 6) & 63;
        const z: number = idx >>> 12;
        remaining -= hp;
        spent += hp;
        this.hpGrid[idx] = 0;
        this.materialGrid[idx] = MAT_VACUUM;
        const bIdx: number = ((z >>> 2) << 8) | ((y >>> 2) << 4) | (x >>> 2);
        if (this.brickOccupancy[bIdx] > 0) {
          this.brickOccupancy[bIdx] -= 1;
        }
        this.remainingHp = Math.max(0, this.remainingHp - hp);
        const g: number = this.goldWeightGrid[idx];
        this.goldWeightGrid[idx] = 0;
        this.remainingPixelGold = Math.max(0, this.remainingPixelGold - g);
        this.aliveTotalVoxels -= 1;

        if (this.isCoordInCore(x, y, z)) {
          this.aliveCoreVoxels = Math.max(0, this.aliveCoreVoxels - 1);
          result.hitCore = true;
        }
        if (isMantleMaterial(mat)) result.hitMantle = true;
        if (isRockMaterial(mat)) result.hitRock = true;
        if (isGemMaterial(mat)) result.hitGem = true;
        if (!samplePicked) {
          result.sampleColorRgb = packRgb(getMaterialColor(mat, this.config.palette));
          samplePicked = true;
        }
        result.voxelsRemoved += 1;
        result.hpRemoved += hp;
        result.goldValue += g;
        if (isMineralClass(mat, this.config.index % 5)) {
          result.mineralGoldValue += g;
          result.mineralVoxelsRemoved += 1;
        } else {
          result.rockGoldValue += g;
          result.rockVoxelsRemoved += 1;
        }
      } else {
        this.hpGrid[idx] = hp - remaining;
        this.remainingHp = Math.max(0, this.remainingHp - remaining);
        spent += remaining;
        result.hpRemoved += remaining;
        result.voxelsDamaged += 1;
        remaining = 0;
      }
    }
    return spent;
  }

  private checkExposedLayers(result: CarveResult3D): void {
    if (!this.exposedRock && result.hitRock) {
      this.exposedRock = true;
      result.newlyExposedLayers.push('rock');
    }
    if (!this.exposedMantle && result.hitMantle) {
      this.exposedMantle = true;
      result.newlyExposedLayers.push('mantle');
    }
    if (!this.exposedCore && result.hitCore) {
      this.exposedCore = true;
      result.newlyExposedLayers.push('core');
    }
  }

  private isCoordInCore(x: number, y: number, z: number): boolean {
    const dx: number = x - (VOXEL_HALF - 0.5);
    const dy: number = y - (VOXEL_HALF - 0.5);
    const dz: number = z - (VOXEL_HALF - 0.5);
    return dx * dx + dy * dy + dz * dz <= CORE_VOXEL_RADIUS * CORE_VOXEL_RADIUS;
  }

  private countAliveNeighbors6(x: number, y: number, z: number): number {
    let alive: number = 0;
    if (this.getMaterialAt(x + 1, y, z) !== MAT_VACUUM) alive += 1;
    if (this.getMaterialAt(x - 1, y, z) !== MAT_VACUUM) alive += 1;
    if (this.getMaterialAt(x, y + 1, z) !== MAT_VACUUM) alive += 1;
    if (this.getMaterialAt(x, y - 1, z) !== MAT_VACUUM) alive += 1;
    if (this.getMaterialAt(x, y, z + 1) !== MAT_VACUUM) alive += 1;
    if (this.getMaterialAt(x, y, z - 1) !== MAT_VACUUM) alive += 1;
    return alive;
  }

  cleanupFloatingVoxels3D(
    minX: number,
    minY: number,
    minZ: number,
    maxX: number,
    maxY: number,
    maxZ: number,
    result: CarveResult3D
  ): number {
    const cMinX: number = Math.max(0, Math.floor(minX));
    const cMaxX: number = Math.min(VOXEL_DIM - 1, Math.ceil(maxX));
    const cMinY: number = Math.max(0, Math.floor(minY));
    const cMaxY: number = Math.min(VOXEL_DIM - 1, Math.ceil(maxY));
    const cMinZ: number = Math.max(0, Math.floor(minZ));
    const cMaxZ: number = Math.min(VOXEL_DIM - 1, Math.ceil(maxZ));
    const cx: number = VOXEL_HALF - 0.5;

    let detachedCount: number = 0;
    for (let z = cMinZ; z <= cMaxZ; z++) {
      for (let y = cMinY; y <= cMaxY; y++) {
        for (let x = cMinX; x <= cMaxX; x++) {
          const idx: number = voxelIndex(x, y, z);
          const mat: number = this.materialGrid[idx];
          if (mat === MAT_VACUUM) continue;
          const n6: number = this.countAliveNeighbors6(x, y, z);
          if (n6 > 1) continue;

          let detach: boolean = n6 === 0;
          if (!detach) {
            const dx: number = cx - x;
            const dy: number = cx - y;
            const dz: number = cx - z;
            const dist: number = Math.sqrt(dx * dx + dy * dy + dz * dz);
            if (dist > 2) {
              const ux: number = dx / dist;
              const uy: number = dy / dist;
              const uz: number = dz / dist;
              const checkLen: number = Math.min(6, Math.floor(dist));
              let allVac: boolean = true;
              for (let s = 1; s <= checkLen; s++) {
                const rx: number = Math.round(x + ux * s);
                const ry: number = Math.round(y + uy * s);
                const rz: number = Math.round(z + uz * s);
                if (rx === x && ry === y && rz === z) continue;
                if (this.getMaterialAt(rx, ry, rz) !== MAT_VACUUM) {
                  allVac = false;
                  break;
                }
              }
              detach = allVac;
            }
          }

          if (detach) {
            const hp: number = this.hpGrid[idx];
            const g: number = this.goldWeightGrid[idx];
            this.materialGrid[idx] = MAT_VACUUM;
            const bIdx: number = ((z >>> 2) << 8) | ((y >>> 2) << 4) | (x >>> 2);
            if (this.brickOccupancy[bIdx] > 0) {
              this.brickOccupancy[bIdx] -= 1;
            }
            this.hpGrid[idx] = 0;
            this.goldWeightGrid[idx] = 0;
            this.remainingHp = Math.max(0, this.remainingHp - hp);
            this.remainingPixelGold = Math.max(0, this.remainingPixelGold - g);
            this.aliveTotalVoxels -= 1;
            if (this.isCoordInCore(x, y, z)) {
              this.aliveCoreVoxels = Math.max(0, this.aliveCoreVoxels - 1);
            }
            result.detached.push({
              localX: x,
              localY: y,
              localZ: z,
              material: mat,
              colorRgb: packRgb(getMaterialColor(mat, this.config.palette)),
              goldValue: g
            });
            result.goldValue += g;
            result.voxelsRemoved += 1;
            if (isMineralClass(mat, this.config.index % 5)) {
              result.mineralGoldValue += g;
              result.mineralVoxelsRemoved += 1;
            } else {
              result.rockGoldValue += g;
              result.rockVoxelsRemoved += 1;
            }
            detachedCount += 1;
          }
        }
      }
    }
    return detachedCount;
  }

  getCoreDestroyedRatio(): number {
    if (this.initialCoreVoxels <= 0) return 1;
    return 1 - this.aliveCoreVoxels / this.initialCoreVoxels;
  }

  getTotalDestroyedRatio(): number {
    if (this.initialTotalVoxels <= 0) return 1;
    return 1 - this.aliveTotalVoxels / this.initialTotalVoxels;
  }

  checkCoreShatterTrigger(): 'core_80' | 'total_75' | null {
    if (this.getCoreDestroyedRatio() >= 0.8) {
      return 'core_80';
    }
    if (this.getTotalDestroyedRatio() >= 0.75) {
      return 'total_75';
    }
    return null;
  }

  shatterAllRemaining(trigger: 'core_80' | 'total_75'): CoreShatterResult {
    const samples: DetachedVoxel[] = [];
    const stride: number = Math.max(1, Math.floor(this.aliveTotalVoxels / 96));
    let seen: number = 0;

    for (let i = 0; i < this.initialSolidIndices.length; i++) {
      const idx: number = this.initialSolidIndices[i];
      const mat: number = this.materialGrid[idx];
      if (mat === MAT_VACUUM) continue;
      const g: number = this.goldWeightGrid[idx];
      if (seen % stride === 0 && samples.length < 96) {
        samples.push({
          localX: idx & 63,
          localY: (idx >>> 6) & 63,
          localZ: idx >>> 12,
          material: mat,
          colorRgb: packRgb(getMaterialColor(mat, this.config.palette)),
          goldValue: g
        });
      }
      seen += 1;
      this.materialGrid[idx] = MAT_VACUUM;
      this.hpGrid[idx] = 0;
      this.goldWeightGrid[idx] = 0;
    }

    const remainingGold: number = this.remainingPixelGold;
    const coreBonusGold: number = this.coreBonusGold;
    this.brickOccupancy.fill(0);
    this.remainingHp = 0;
    this.remainingPixelGold = 0;
    this.aliveTotalVoxels = 0;
    this.aliveCoreVoxels = 0;
    this.dirtyVersion += 1;

    return { trigger, remainingGold, coreBonusGold, samples };
  }

  // ===== Compact Per-Planet RLE Persistence (keeps craters across Galaxy Atlas switches & reloads!) =====

  exportCarvedMaskRle(): string {
    if (this.aliveTotalVoxels === this.initialTotalVoxels) {
      return '';
    }
    const bytes: number[] = [];
    let currentCarved: boolean = this.materialGrid[this.initialSolidIndices[0]] === MAT_VACUUM;
    let runLen: number = 0;
    // Header byte: 1 if first run is carved, 0 if solid
    bytes.push(currentCarved ? 1 : 0);

    for (let i = 0; i < this.initialSolidIndices.length; i++) {
      const isCarved: boolean = this.materialGrid[this.initialSolidIndices[i]] === MAT_VACUUM;
      if (isCarved === currentCarved) {
        runLen += 1;
      } else {
        this.pushVarint(bytes, runLen);
        currentCarved = isCarved;
        runLen = 1;
      }
    }
    this.pushVarint(bytes, runLen);
    return encodeUint8Base64(bytes);
  }

  private pushVarint(out: number[], value: number): void {
    let v: number = value >>> 0;
    while (v >= 0x80) {
      out.push((v & 0x7f) | 0x80);
      v >>>= 7;
    }
    out.push(v);
  }

  applyCarvedMaskRle(rle: string): void {
    if (!rle || rle.length === 0) {
      return;
    }
    const bytes: number[] = decodeBase64ToUint8(rle);
    if (bytes.length < 2) {
      return;
    }
    let currentCarved: boolean = bytes[0] === 1;
    let bytePos: number = 1;
    let solidCursor: number = 0;
    const total: number = this.initialSolidIndices.length;

    while (bytePos < bytes.length && solidCursor < total) {
      let runLen: number = 0;
      let shift: number = 0;
      while (bytePos < bytes.length) {
        const b: number = bytes[bytePos];
        bytePos += 1;
        runLen |= (b & 0x7f) << shift;
        if ((b & 0x80) === 0) break;
        shift += 7;
      }
      const end: number = Math.min(total, solidCursor + runLen);
      if (currentCarved) {
        for (let i = solidCursor; i < end; i++) {
          const idx: number = this.initialSolidIndices[i];
          if (this.materialGrid[idx] !== MAT_VACUUM) {
            const x: number = idx & 63;
            const y: number = (idx >>> 6) & 63;
            const z: number = idx >>> 12;
            const hp: number = this.hpGrid[idx];
            const g: number = this.goldWeightGrid[idx];
            this.materialGrid[idx] = MAT_VACUUM;
            const bIdx: number = ((z >>> 2) << 8) | ((y >>> 2) << 4) | (x >>> 2);
            if (this.brickOccupancy[bIdx] > 0) {
              this.brickOccupancy[bIdx] -= 1;
            }
            this.hpGrid[idx] = 0;
            this.goldWeightGrid[idx] = 0;
            this.remainingHp = Math.max(0, this.remainingHp - hp);
            this.remainingPixelGold = Math.max(0, this.remainingPixelGold - g);
            this.aliveTotalVoxels = Math.max(0, this.aliveTotalVoxels - 1);
            if (this.isCoordInCore(x, y, z)) {
              this.aliveCoreVoxels = Math.max(0, this.aliveCoreVoxels - 1);
            }
          }
        }
      }
      solidCursor = end;
      currentCarved = !currentCarved;
    }
    this.refreshInvalidWeakpoints();
    this.dirtyVersion += 1;
  }

  rebuildBrickOccupancy(): void {
    this.brickOccupancy.fill(0);
    for (let z = 0; z < VOXEL_DIM; z++) {
      const bz: number = (z >>> 2) << 8;
      const zOff: number = z << 12;
      for (let y = 0; y < VOXEL_DIM; y++) {
        const bzy: number = bz | ((y >>> 2) << 4);
        const zyOff: number = zOff | (y << 6);
        for (let x = 0; x < VOXEL_DIM; x++) {
          if (this.materialGrid[zyOff | x] !== MAT_VACUUM) {
            this.brickOccupancy[bzy | (x >>> 2)] += 1;
          }
        }
      }
    }
  }
}
