import { RgbColor } from '../core/config/PlanetsConfig';
import { VoxelBox } from './VoxelRenderer3D';

function c(r: number, g: number, b: number): RgbColor {
  return { r, g, b };
}

function box(
  x: number,
  y: number,
  z: number,
  sx: number,
  sy: number,
  sz: number,
  color: RgbColor,
  emissive: boolean = false
): VoxelBox {
  return { x, y, z, sx, sy, sz, color, emissive };
}

// ===== Shared Hull & Energy Palettes =====
const STEEL_DARK: RgbColor = c(38, 34, 68);
const STEEL_MID: RgbColor = c(72, 68, 114);
const STEEL_LIGHT: RgbColor = c(132, 134, 178);
const SOLAR_BLUE: RgbColor = c(56, 112, 206);
const SOLAR_TRIM: RgbColor = c(138, 224, 255);
const GOLD_ELITE: RgbColor = c(255, 228, 108);
const CYAN_GLOW: RgbColor = c(110, 242, 214);
const AMBER_GLOW: RgbColor = c(255, 168, 72);
const CORAL_GLOW: RgbColor = c(255, 93, 115);
const VOID_DARK: RgbColor = c(24, 12, 48);
const VIOLET_MID: RgbColor = c(92, 54, 152);
const VIOLET_GLOW: RgbColor = c(206, 118, 255);
const MAGMA_CORE: RgbColor = c(255, 140, 56);
const BASALT_DARK: RgbColor = c(68, 36, 48);
const BASALT_MID: RgbColor = c(114, 58, 62);
const WHITE_HOT: RgbColor = c(255, 248, 220);

const HEX_RGB_CACHE: Map<string, RgbColor> = new Map<string, RgbColor>();
const TURRET_BASE_CACHE: Map<number, VoxelBox[]> = new Map<number, VoxelBox[]>();
const TURRET_BARREL_CACHE: Map<number, VoxelBox[]> = new Map<number, VoxelBox[]>();

function packColorKey(rgb: RgbColor): number {
  return ((rgb.r & 0xff) << 16) | ((rgb.g & 0xff) << 8) | (rgb.b & 0xff);
}

export function hexToRgb(hex: string): RgbColor {
  const cached: RgbColor | undefined = HEX_RGB_CACHE.get(hex);
  if (cached !== undefined) {
    return cached;
  }
  const clean: string = hex.replace('#', '');
  let result: RgbColor = CYAN_GLOW;
  if (clean.length === 6) {
    const r: number = parseInt(clean.substring(0, 2), 16);
    const g: number = parseInt(clean.substring(2, 4), 16);
    const b: number = parseInt(clean.substring(4, 6), 16);
    if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
      result = { r, g, b };
    }
  }
  if (HEX_RGB_CACHE.size < 64) {
    HEX_RGB_CACHE.set(hex, result);
  }
  return result;
}

// ===== 1. 3D Orbital Railgun Turret (Base + Gimbal Barrel) =====

export function buildTurretBaseModel(accent: RgbColor): VoxelBox[] {
  const key: number = packColorKey(accent);
  const cached: VoxelBox[] | undefined = TURRET_BASE_CACHE.get(key);
  if (cached !== undefined) {
    return cached;
  }
  const model: VoxelBox[] = [
    box(0, 2.0, 0, 14.0, 2.2, 8.0, STEEL_DARK),
    box(0, 0.2, 0, 10.5, 2.4, 6.4, STEEL_MID),
    box(-6.0, 1.4, 0, 2.6, 2.8, 4.8, STEEL_LIGHT),
    box(6.0, 1.4, 0, 2.6, 2.8, 4.8, STEEL_LIGHT),
    box(0, -1.3, 0, 6.2, 1.8, 5.2, STEEL_MID),
    box(0, 0.1, 3.0, 6.6, 1.1, 1.0, accent, true),
    box(-2.8, 0.1, 2.8, 1.0, 1.0, 1.2, WHITE_HOT, true),
    box(2.8, 0.1, 2.8, 1.0, 1.0, 1.2, WHITE_HOT, true)
  ];
  if (TURRET_BASE_CACHE.size < 32) {
    TURRET_BASE_CACHE.set(key, model);
  }
  return model;
}

// Barrel points along local +Z so mat3LookAt aligns it directly at 3D target!
export function buildTurretBarrelModel(accent: RgbColor, weaponAccent: RgbColor): VoxelBox[] {
  const key: number = packColorKey(accent) * 0x1000000 + packColorKey(weaponAccent);
  const cached: VoxelBox[] | undefined = TURRET_BARREL_CACHE.get(key);
  if (cached !== undefined) {
    return cached;
  }
  const model: VoxelBox[] = [
    // Heavy breech block
    box(0, 0, -1.4, 4.2, 3.2, 3.8, STEEL_DARK),
    box(0, 0.6, -2.0, 2.8, 1.6, 2.4, STEEL_LIGHT),
    // Twin parallel railgun rails
    box(-1.55, 0, 3.0, 1.3, 1.9, 8.2, STEEL_MID),
    box(1.55, 0, 3.0, 1.3, 1.9, 8.2, STEEL_MID),
    box(-1.55, 0.85, 3.2, 0.9, 0.7, 7.6, STEEL_LIGHT),
    box(1.55, 0.85, 3.2, 0.9, 0.7, 7.6, STEEL_LIGHT),
    // Glowing inner plasma channel
    box(0, 0, 3.2, 1.4, 1.0, 7.0, weaponAccent, true),
    // Muzzle stabilizer collar
    box(0, 0, 6.6, 4.8, 2.4, 1.4, STEEL_DARK),
    box(0, 0, 7.4, 2.6, 1.5, 0.8, accent, true),
    // Side heat sinks
    box(-2.4, 0, 1.2, 0.8, 1.4, 2.6, accent, true),
    box(2.4, 0, 1.2, 0.8, 1.4, 2.6, accent, true)
  ];
  if (TURRET_BARREL_CACHE.size < 64) {
    TURRET_BARREL_CACHE.set(key, model);
  }
  return model;
}

// ===== 2. Surface Mining Hive Dome & 2-Frame Hexapod Spider =====

const HIVE_BASE_T0: VoxelBox[] = [
  box(0, 0, -0.6, 5.2, 5.2, 1.6, STEEL_DARK),
  box(0, 0, 0.8, 4.0, 4.0, 1.8, c(36, 78, 98)),
  box(0, 0, 2.0, 2.8, 2.8, 1.4, c(64, 138, 148)),
  box(0, 0, 3.2, 1.2, 1.2, 2.2, STEEL_LIGHT),
  box(0, 0, 4.4, 1.4, 1.4, 1.0, CYAN_GLOW, true),
  box(-2.5, 0, 0.4, 1.2, 1.8, 1.6, STEEL_MID),
  box(2.5, 0, 0.4, 1.2, 1.8, 1.6, STEEL_MID),
  box(0, -2.5, 0.4, 1.8, 1.2, 1.6, STEEL_MID),
  box(0, 2.5, 0.4, 1.8, 1.2, 1.6, STEEL_MID)
];

const HIVE_BASE_T1: VoxelBox[] = [
  box(0, 0, -0.6, 5.4, 5.4, 1.6, STEEL_DARK),
  box(0, 0, 0.8, 4.2, 4.2, 1.8, c(74, 58, 108)),
  box(0, 0, 2.0, 3.0, 3.0, 1.4, c(158, 118, 62)),
  box(0, 0, 3.3, 1.3, 1.3, 2.4, STEEL_LIGHT),
  box(0, 0, 4.6, 1.6, 1.6, 1.1, GOLD_ELITE, true),
  box(-2.6, 0, 0.4, 1.2, 2.0, 1.6, GOLD_ELITE),
  box(2.6, 0, 0.4, 1.2, 2.0, 1.6, GOLD_ELITE),
  box(0, -2.6, 0.4, 2.0, 1.2, 1.6, GOLD_ELITE),
  box(0, 2.6, 0.4, 2.0, 1.2, 1.6, GOLD_ELITE)
];

export function buildHiveDomeModel(tier: number): VoxelBox[] {
  return tier >= 1 ? HIVE_BASE_T1 : HIVE_BASE_T0;
}

function makeSpider(accent: RgbColor, bodyCol: RgbColor, stride: number, mouthGlow: RgbColor): VoxelBox[] {
  return [
    box(0, 0, 0.7, 2.2, 2.0, 1.5, bodyCol),
    box(0, 0, 1.5, 1.3, 1.2, 0.7, accent, true),
    box(0, 1.1, 0.3, 1.2, 0.9, 0.8, mouthGlow, true),
    // 6 alternating stepped legs
    box(-1.5, -0.7 + stride, 0.2, 1.2, 0.55, 0.7, STEEL_DARK),
    box(1.5, -0.7 - stride, 0.2, 1.2, 0.55, 0.7, STEEL_DARK),
    box(-1.7, -stride * 0.6, 0.2, 1.4, 0.55, 0.7, STEEL_MID),
    box(1.7, stride * 0.6, 0.2, 1.4, 0.55, 0.7, STEEL_MID),
    box(-1.5, 0.7 + stride, 0.2, 1.2, 0.55, 0.7, STEEL_DARK),
    box(1.5, 0.7 - stride, 0.2, 1.2, 0.55, 0.7, STEEL_DARK)
  ];
}

const SPIDER_T0_A = makeSpider(CYAN_GLOW, c(42, 86, 108), 0.38, STEEL_LIGHT);
const SPIDER_T0_B = makeSpider(CYAN_GLOW, c(42, 86, 108), -0.38, STEEL_LIGHT);
const SPIDER_T0_NIBBLE = makeSpider(GOLD_ELITE, c(42, 86, 108), 0.25, GOLD_ELITE);
const SPIDER_T1_A = makeSpider(GOLD_ELITE, c(98, 62, 114), 0.38, AMBER_GLOW);
const SPIDER_T1_B = makeSpider(GOLD_ELITE, c(98, 62, 114), -0.38, AMBER_GLOW);
const SPIDER_T1_NIBBLE = makeSpider(WHITE_HOT, c(98, 62, 114), 0.25, WHITE_HOT);

export function buildSpiderModel(tier: number, frameB: boolean, nibbling: boolean): VoxelBox[] {
  if (tier >= 1) {
    return nibbling ? SPIDER_T1_NIBBLE : (frameB ? SPIDER_T1_B : SPIDER_T1_A);
  }
  return nibbling ? SPIDER_T0_NIBBLE : (frameB ? SPIDER_T0_B : SPIDER_T0_A);
}

// ===== 3. Aero Carrier Drop-Ship & Drop Pod (+Z forward along orbit tangent) =====

function makeCarrier(trim: RgbColor, thrust: RgbColor): VoxelBox[] {
  return [
    box(0, 0, 0.6, 3.0, 2.0, 7.6, STEEL_MID),
    box(0, -0.7, 2.4, 2.0, 1.1, 2.4, SOLAR_TRIM, true), // bridge canopy
    box(0, 1.0, -0.2, 2.0, 0.9, 3.6, STEEL_DARK), // ventral drop bay
    box(-3.2, 0.1, -0.8, 3.8, 0.8, 3.4, STEEL_DARK), // left swept wing
    box(3.2, 0.1, -0.8, 3.8, 0.8, 3.4, STEEL_DARK), // right swept wing
    box(-4.2, -0.2, -1.6, 1.8, 1.0, 2.6, trim), // left wing pod
    box(4.2, -0.2, -1.6, 1.8, 1.0, 2.6, trim), // right wing pod
    box(-1.1, 0, -3.5, 1.1, 1.1, 1.4, thrust, true), // twin thruster L
    box(1.1, 0, -3.5, 1.1, 1.1, 1.4, thrust, true) // twin thruster R
  ];
}

const CARRIER_T0 = makeCarrier(AMBER_GLOW, c(255, 148, 72));
const CARRIER_T1 = makeCarrier(GOLD_ELITE, CYAN_GLOW);

export function buildAeroCarrierModel(tier: number): VoxelBox[] {
  return tier >= 1 ? CARRIER_T1 : CARRIER_T0;
}

const POD_STD: VoxelBox[] = [
  box(0, 0, 0.3, 1.8, 1.8, 2.6, STEEL_MID),
  box(0, 0, 1.6, 1.2, 1.2, 0.8, STEEL_LIGHT),
  box(0, 0, -1.3, 1.2, 1.2, 1.0, AMBER_GLOW, true)
];

const POD_ELITE: VoxelBox[] = [
  box(0, 0, 0.3, 2.0, 2.0, 2.8, c(94, 62, 128)),
  box(0, 0, 1.7, 1.4, 1.4, 0.9, GOLD_ELITE, true),
  box(0, 0, -1.4, 1.3, 1.3, 1.1, CYAN_GLOW, true)
];

export function buildDropPodModel(elite: boolean): VoxelBox[] {
  return elite ? POD_ELITE : POD_STD;
}

// ===== 4. Orbital Array Solar-Wing Satellite (+Z aimed at planet center) =====

function makeSatellite(coreGlow: RgbColor, dishCol: RgbColor): VoxelBox[] {
  return [
    box(0, 0, 0, 2.4, 2.4, 2.6, STEEL_MID),
    box(0, 0, 1.8, 1.8, 1.8, 1.0, dishCol),
    box(0, 0, 2.4, 1.0, 1.0, 0.7, coreGlow, true),
    // Twin solar wings along X
    box(-4.0, 0, -0.2, 4.4, 2.2, 0.45, SOLAR_BLUE),
    box(-4.0, 0, 0.08, 4.6, 0.4, 0.5, SOLAR_TRIM),
    box(4.0, 0, -0.2, 4.4, 2.2, 0.45, SOLAR_BLUE),
    box(4.0, 0, 0.08, 4.6, 0.4, 0.5, SOLAR_TRIM),
    box(0, -1.6, -0.6, 0.7, 1.2, 0.7, STEEL_LIGHT)
  ];
}

const SAT_T0 = makeSatellite(CYAN_GLOW, STEEL_LIGHT);
const SAT_T1 = makeSatellite(GOLD_ELITE, GOLD_ELITE);

export function buildSatelliteModel(tier: number): VoxelBox[] {
  return tier >= 1 ? SAT_T1 : SAT_T0;
}

// ===== 5. Dyson Siphon Ring Truss & Collector Pylon (+Z aimed at planet center) =====

const DYSON_SEG_T0: VoxelBox[] = [box(0, 0, 0, 2.6, 1.4, 1.6, c(84, 52, 138))];
const DYSON_SEG_NODE_T0: VoxelBox[] = [
  box(0, 0, 0, 2.8, 1.6, 1.8, c(128, 78, 212)),
  box(0, 0, 0.7, 1.2, 0.9, 0.8, VIOLET_GLOW, true)
];
const DYSON_SEG_T1: VoxelBox[] = [box(0, 0, 0, 2.6, 1.5, 1.6, c(132, 76, 178))];
const DYSON_SEG_NODE_T1: VoxelBox[] = [
  box(0, 0, 0, 2.8, 1.7, 1.8, GOLD_ELITE),
  box(0, 0, 0.7, 1.2, 0.9, 0.8, WHITE_HOT, true)
];

export function buildDysonSegmentModel(tier: number, isNode: boolean): VoxelBox[] {
  if (tier >= 1) return isNode ? DYSON_SEG_NODE_T1 : DYSON_SEG_T1;
  return isNode ? DYSON_SEG_NODE_T0 : DYSON_SEG_T0;
}

function makeDysonPylon(bodyCol: RgbColor, spireGlow: RgbColor, capCol: RgbColor): VoxelBox[] {
  return [
    box(0, 0, -0.4, 3.0, 3.8, 2.6, VOID_DARK),
    box(0, -1.8, 0.4, 2.4, 1.4, 3.0, bodyCol),
    box(0, 1.8, 0.4, 2.4, 1.4, 3.0, bodyCol),
    box(0, 0, 1.4, 1.4, 1.6, 2.8, spireGlow, true),
    box(0, -2.5, 1.6, 1.0, 1.0, 1.2, capCol, true),
    box(0, 2.5, 1.6, 1.0, 1.0, 1.2, capCol, true)
  ];
}

const PYRON_T0 = makeDysonPylon(VIOLET_MID, VIOLET_GLOW, CYAN_GLOW);
const PYRON_T1 = makeDysonPylon(c(148, 86, 198), GOLD_ELITE, WHITE_HOT);

export function buildDysonPylonModel(tier: number): VoxelBox[] {
  return tier >= 1 ? PYRON_T1 : PYRON_T0;
}

// ===== 6. 5 Weapon 3D Voxel Projectiles =====

const PROJ_GRAVEL_STD: VoxelBox[] = [
  box(0, 0, 0, 2.2, 2.2, 2.8, c(56, 168, 164)),
  box(0, 0, 1.2, 1.4, 1.4, 1.4, CYAN_GLOW, true),
  box(0, 0, -1.4, 1.2, 1.2, 1.0, WHITE_HOT, true)
];

const PROJ_GRAVEL_OVER: VoxelBox[] = [
  box(0, 0, 0, 2.4, 2.4, 3.0, AMBER_GLOW),
  box(0, 0, 1.3, 1.5, 1.5, 1.5, GOLD_ELITE, true),
  box(0, 0, -1.5, 1.3, 1.3, 1.1, WHITE_HOT, true)
];

export function buildProjGravelModel(overdrive: boolean): VoxelBox[] {
  return overdrive ? PROJ_GRAVEL_OVER : PROJ_GRAVEL_STD;
}

const PROJ_CLUSTER_MAIN: VoxelBox[] = [
  box(0, 0, 0, 3.0, 3.0, 3.8, STEEL_DARK),
  box(-1.3, -1.1, 0.2, 1.3, 1.3, 2.6, GOLD_ELITE),
  box(1.3, -1.1, 0.2, 1.3, 1.3, 2.6, GOLD_ELITE),
  box(0, 1.3, 0.2, 1.4, 1.3, 2.6, AMBER_GLOW),
  box(0, 0, 2.0, 1.6, 1.6, 1.0, CORAL_GLOW, true)
];

const PROJ_CLUSTER_SUB: VoxelBox[] = [
  box(0, 0, 0, 1.9, 1.9, 2.2, GOLD_ELITE),
  box(0, 0, 1.0, 1.2, 1.2, 1.0, WHITE_HOT, true)
];

export function buildProjClusterModel(isSub: boolean): VoxelBox[] {
  return isSub ? PROJ_CLUSTER_SUB : PROJ_CLUSTER_MAIN;
}

// Spiral thermal auger along +Z
const PROJ_DRILL: VoxelBox[] = [
  box(0, 0, -1.8, 2.6, 2.6, 1.8, STEEL_DARK),
  box(0, 0, -2.9, 1.6, 1.6, 1.2, AMBER_GLOW, true), // thruster tail
  box(0, 0, -0.3, 2.8, 2.8, 1.5, c(178, 86, 48)),
  box(0, 0, 1.1, 2.2, 2.2, 1.4, AMBER_GLOW, true),
  box(0, 0, 2.3, 1.5, 1.5, 1.3, GOLD_ELITE, true),
  box(0, 0, 3.4, 0.9, 0.9, 1.0, WHITE_HOT, true)
];

export function buildProjDrillModel(): VoxelBox[] {
  return PROJ_DRILL;
}

// Jagged basalt asteroid with glowing magma veins
const PROJ_METEOR: VoxelBox[] = [
  box(0, 0, 0, 4.6, 4.2, 4.4, BASALT_DARK),
  box(1.2, 0.8, 0.6, 3.0, 3.0, 2.8, BASALT_MID),
  box(-1.4, -0.9, -0.8, 2.8, 2.6, 2.8, BASALT_MID),
  box(-0.6, 1.5, 0.9, 2.2, 1.8, 2.0, CORAL_GLOW, true),
  box(0.8, -1.4, 1.2, 2.2, 1.8, 1.8, MAGMA_CORE, true),
  box(0, 0, 2.0, 1.8, 1.8, 1.4, GOLD_ELITE, true),
  box(0.4, 0.2, -2.2, 2.2, 2.0, 1.4, CORAL_GLOW, true)
];

export function buildProjMeteorModel(): VoxelBox[] {
  return PROJ_METEOR;
}

// Dark singularity cube surrounded by glowing neon orbital anchors
const PROJ_SINGULARITY: VoxelBox[] = [
  box(0, 0, 0, 2.8, 2.8, 2.8, c(12, 5, 28)),
  box(0, 0, 0, 3.1, 1.2, 1.2, VIOLET_GLOW, true),
  box(2.5, 0, 0, 1.0, 1.0, 1.0, CYAN_GLOW, true),
  box(-2.5, 0, 0, 1.0, 1.0, 1.0, CYAN_GLOW, true),
  box(0, 2.5, 0, 1.0, 1.0, 1.0, VIOLET_GLOW, true),
  box(0, -2.5, 0, 1.0, 1.0, 1.0, VIOLET_GLOW, true),
  box(0, 0, 2.5, 1.0, 1.0, 1.0, GOLD_ELITE, true),
  box(0, 0, -2.5, 1.0, 1.0, 1.0, VIOLET_GLOW, true)
];

export function buildProjSingularityModel(): VoxelBox[] {
  return PROJ_SINGULARITY;
}

// ===== 7. Cosmic Event UFO & Comet =====

function makeUfo(hull: RgbColor, rim: RgbColor, dome: RgbColor): VoxelBox[] {
  return [
    box(0, 0.2, 0, 6.2, 1.2, 6.2, hull),
    box(0, 0.8, 0, 4.4, 0.8, 4.4, rim, true),
    box(0, -0.9, 0, 3.0, 1.6, 3.0, dome, true),
    box(-3.0, 0.2, 0, 1.0, 0.8, 1.0, GOLD_ELITE, true),
    box(3.0, 0.2, 0, 1.0, 0.8, 1.0, GOLD_ELITE, true),
    box(0, 0.2, 3.0, 1.0, 0.8, 1.0, CYAN_GLOW, true),
    box(0, 0.2, -3.0, 1.0, 0.8, 1.0, CYAN_GLOW, true)
  ];
}

const UFO_STD = makeUfo(c(84, 58, 146), VIOLET_GLOW, CYAN_GLOW);
const UFO_FLASH = makeUfo(WHITE_HOT, WHITE_HOT, WHITE_HOT);

export function buildUfoModel(flashing: boolean): VoxelBox[] {
  return flashing ? UFO_FLASH : UFO_STD;
}

const COMET_MODEL: VoxelBox[] = [
  box(0, 0, 0, 3.2, 3.2, 3.2, c(110, 232, 248)),
  box(0.8, -0.6, 0.8, 2.0, 2.0, 2.0, WHITE_HOT, true),
  box(-1.0, 0.8, -0.6, 1.8, 1.8, 1.8, GOLD_ELITE, true)
];

export function buildCometModel(): VoxelBox[] {
  return COMET_MODEL;
}
