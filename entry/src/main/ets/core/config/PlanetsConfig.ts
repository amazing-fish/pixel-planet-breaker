export interface RgbColor {
  r: number;
  g: number;
  b: number;
}

export interface PlanetOreConfig {
  oreId: string;
  oreName: string;
  oreEnName: string;
  unitPrice: number;
  oreColor: string;
  oreGlow: string;
}

export interface PlanetPalette {
  topsoilA: RgbColor;
  topsoilB: RgbColor;
  rockA: RgbColor;
  rockB: RgbColor;
  gemA: RgbColor;
  gemB: RgbColor;
  mantleA: RgbColor;
  mantleB: RgbColor;
  coreA: RgbColor;
  coreB: RgbColor;
  oceanA: RgbColor;
  oceanB: RgbColor;
  iceCap: RgbColor;
  scorchTarget: RgbColor;
  rimLight: string;
  haloInner: string;
  haloOuter: string;
  terminatorColor: string;
  keyLightColor: string;
  bgAccent: string;
}

export interface PlanetConfig {
  index: number;
  id: string;
  name: string;
  enName: string;
  sectorLabel: string;
  totalHp: number;
  totalGold: number;
  coreBonusRatio: number;
  baseSpinSpeed: number;
  seed: number;
  ore: PlanetOreConfig;
  palette: PlanetPalette;
  description: string;
}

function rgb(r: number, g: number, b: number): RgbColor {
  return { r, g, b };
}

export const LAUNCH_PLANETS: PlanetConfig[] = [
  {
    index: 0,
    id: 'terra-01',
    name: '翠玉荒星',
    enName: 'Terra-01',
    sectorLabel: 'SECTOR I',
    totalHp: 2400,
    totalGold: 1300,
    coreBonusRatio: 0.2,
    baseSpinSpeed: 0.075,
    seed: 1013904223,
    description: '覆满翡翠苔岩的温带行星，地壳下埋藏青金矿脉。',
    ore: {
      oreId: 'jade_ore',
      oreName: '翡翠原矿',
      oreEnName: 'Jade Ore',
      unitPrice: 1.0,
      oreColor: '#5CF0E8',
      oreGlow: 'rgba(92, 240, 232, 0.35)'
    },
    palette: {
      topsoilA: rgb(58, 168, 132),
      topsoilB: rgb(88, 206, 152),
      rockA: rgb(54, 62, 98),
      rockB: rgb(74, 84, 128),
      gemA: rgb(92, 240, 232),
      gemB: rgb(252, 224, 118),
      mantleA: rgb(214, 96, 62),
      mantleB: rgb(245, 166, 76),
      coreA: rgb(186, 255, 228),
      coreB: rgb(255, 244, 188),
      oceanA: rgb(32, 98, 152),
      oceanB: rgb(52, 146, 186),
      iceCap: rgb(206, 242, 248),
      scorchTarget: rgb(27, 20, 51),
      rimLight: 'rgba(116, 248, 224, 0.42)',
      haloInner: 'rgba(72, 222, 198, 0.24)',
      haloOuter: 'rgba(42, 92, 138, 0.0)',
      terminatorColor: 'rgba(20, 14, 48, 0.62)',
      keyLightColor: 'rgba(255, 242, 192, 0.24)',
      bgAccent: 'rgba(54, 146, 128, 0.14)'
    }
  },
  {
    index: 1,
    id: 'pyro-02',
    name: '赤炎硫星',
    enName: 'Pyro-02',
    sectorLabel: 'SECTOR II',
    totalHp: 35000,
    totalGold: 8600,
    coreBonusRatio: 0.2,
    baseSpinSpeed: 0.085,
    seed: 1664525,
    description: '玄武岩与硫磺裂谷交错的熔岩炼狱，富含黄晶热核。',
    ore: {
      oreId: 'sulfur_crystal',
      oreName: '赤硫晶核',
      oreEnName: 'Sulfur Crystal',
      unitPrice: 6.6,
      oreColor: '#FFD452',
      oreGlow: 'rgba(255, 212, 82, 0.36)'
    },
    palette: {
      topsoilA: rgb(96, 48, 64),
      topsoilB: rgb(146, 66, 60),
      rockA: rgb(76, 42, 58),
      rockB: rgb(188, 124, 62),
      gemA: rgb(255, 212, 82),
      gemB: rgb(255, 132, 84),
      mantleA: rgb(232, 68, 52),
      mantleB: rgb(255, 148, 58),
      coreA: rgb(255, 236, 146),
      coreB: rgb(255, 178, 92),
      oceanA: rgb(206, 64, 34),
      oceanB: rgb(252, 134, 48),
      iceCap: rgb(212, 192, 120),
      scorchTarget: rgb(32, 14, 34),
      rimLight: 'rgba(255, 148, 92, 0.45)',
      haloInner: 'rgba(238, 92, 62, 0.26)',
      haloOuter: 'rgba(92, 24, 52, 0.0)',
      terminatorColor: 'rgba(28, 10, 36, 0.64)',
      keyLightColor: 'rgba(255, 224, 148, 0.26)',
      bgAccent: 'rgba(208, 76, 56, 0.14)'
    }
  },
  {
    index: 2,
    id: 'cryo-03',
    name: '极寒晶星',
    enName: 'Cryo-03',
    sectorLabel: 'SECTOR III',
    totalHp: 520000,
    totalGold: 58000,
    coreBonusRatio: 0.2,
    baseSpinSpeed: 0.065,
    seed: 22695477,
    description: '冰川与棱镜蓝晶构筑的高密度星体，极光在内核翻涌。',
    ore: {
      oreId: 'aurora_ice',
      oreName: '极光冰晶',
      oreEnName: 'Aurora Ice',
      unitPrice: 44.6,
      oreColor: '#8AFCFF',
      oreGlow: 'rgba(138, 252, 255, 0.36)'
    },
    palette: {
      topsoilA: rgb(118, 206, 238),
      topsoilB: rgb(174, 236, 255),
      rockA: rgb(42, 74, 136),
      rockB: rgb(68, 108, 178),
      gemA: rgb(138, 252, 255),
      gemB: rgb(188, 144, 255),
      mantleA: rgb(74, 198, 232),
      mantleB: rgb(126, 128, 242),
      coreA: rgb(224, 252, 255),
      coreB: rgb(184, 232, 255),
      oceanA: rgb(32, 74, 152),
      oceanB: rgb(62, 132, 212),
      iceCap: rgb(232, 248, 255),
      scorchTarget: rgb(20, 22, 62),
      rimLight: 'rgba(154, 244, 255, 0.5)',
      haloInner: 'rgba(92, 186, 255, 0.28)',
      haloOuter: 'rgba(38, 52, 124, 0.0)',
      terminatorColor: 'rgba(14, 18, 56, 0.60)',
      keyLightColor: 'rgba(218, 250, 255, 0.28)',
      bgAccent: 'rgba(72, 148, 224, 0.15)'
    }
  },
  {
    index: 3,
    id: 'mecha-04',
    name: '废土机械星',
    enName: 'Mecha-04',
    sectorLabel: 'SECTOR IV',
    totalHp: 7800000,
    totalGold: 400000,
    coreBonusRatio: 0.2,
    baseSpinSpeed: 0.060,
    seed: 1103515245,
    description: '锈蚀铜甲包裹的远古戴森遗骸，内藏紫晶聚变反应炉。',
    ore: {
      oreId: 'titanium_core',
      oreName: '超导钛核',
      oreEnName: 'Titanium Core',
      unitPrice: 308.0,
      oreColor: '#FFC648',
      oreGlow: 'rgba(255, 198, 72, 0.36)'
    },
    palette: {
      topsoilA: rgb(156, 92, 68),
      topsoilB: rgb(196, 128, 86),
      rockA: rgb(62, 68, 88),
      rockB: rgb(92, 102, 124),
      gemA: rgb(255, 198, 72),
      gemB: rgb(94, 238, 178),
      mantleA: rgb(138, 78, 206),
      mantleB: rgb(208, 106, 236),
      coreA: rgb(255, 228, 134),
      coreB: rgb(228, 186, 255),
      oceanA: rgb(52, 58, 78),
      oceanB: rgb(232, 172, 64),
      iceCap: rgb(136, 144, 168),
      scorchTarget: rgb(24, 18, 38),
      rimLight: 'rgba(255, 196, 92, 0.4)',
      haloInner: 'rgba(164, 104, 218, 0.22)',
      haloOuter: 'rgba(42, 32, 72, 0.0)',
      terminatorColor: 'rgba(18, 14, 42, 0.65)',
      keyLightColor: 'rgba(255, 234, 184, 0.24)',
      bgAccent: 'rgba(168, 108, 76, 0.14)'
    }
  },
  {
    index: 4,
    id: 'void-05',
    name: '虚空黑洞星',
    enName: 'Void-05',
    sectorLabel: 'SECTOR V',
    totalHp: 118000000,
    totalGold: 2800000,
    coreBonusRatio: 0.2,
    baseSpinSpeed: 0.080,
    seed: 214013,
    description: '引力扭曲的黑曜石奇点星，撕裂后将爆出漫天星尘。',
    ore: {
      oreId: 'singularity_shard',
      oreName: '奇点暗晶',
      oreEnName: 'Singularity Shard',
      unitPrice: 2154.0,
      oreColor: '#F45CDA',
      oreGlow: 'rgba(244, 92, 218, 0.38)'
    },
    palette: {
      topsoilA: rgb(64, 42, 96),
      topsoilB: rgb(98, 56, 138),
      rockA: rgb(32, 26, 62),
      rockB: rgb(52, 40, 92),
      gemA: rgb(244, 92, 218),
      gemB: rgb(88, 244, 248),
      mantleA: rgb(156, 56, 228),
      mantleB: rgb(252, 114, 206),
      coreA: rgb(255, 236, 255),
      coreB: rgb(172, 138, 255),
      oceanA: rgb(28, 18, 58),
      oceanB: rgb(186, 64, 232),
      iceCap: rgb(124, 226, 255),
      scorchTarget: rgb(14, 8, 30),
      rimLight: 'rgba(232, 98, 255, 0.52)',
      haloInner: 'rgba(156, 68, 255, 0.30)',
      haloOuter: 'rgba(28, 10, 62, 0.0)',
      terminatorColor: 'rgba(12, 6, 28, 0.68)',
      keyLightColor: 'rgba(244, 206, 255, 0.25)',
      bgAccent: 'rgba(148, 58, 224, 0.16)'
    }
  }
];

export function getPlanetConfig(index: number): PlanetConfig {
  const safeIdx: number = Math.max(0, Math.floor(index));
  if (safeIdx < LAUNCH_PLANETS.length) {
    return LAUNCH_PLANETS[safeIdx];
  }
  const baseIdx: number = safeIdx % LAUNCH_PLANETS.length;
  const cycle: number = Math.floor(safeIdx / LAUNCH_PLANETS.length);
  const template: PlanetConfig = LAUNCH_PLANETS[baseIdx];
  const extraSteps: number = safeIdx - (LAUNCH_PLANETS.length - 1);
  const lastLaunch: PlanetConfig = LAUNCH_PLANETS[LAUNCH_PLANETS.length - 1];
  const oreScale: number = Math.pow(7, extraSteps);
  return {
    index: safeIdx,
    id: `${template.id}-x${cycle + 1}`,
    name: `${template.name} · ${cycle + 1}阶`,
    enName: `${template.enName} +${cycle}`,
    sectorLabel: `SECTOR ${safeIdx + 1}`,
    totalHp: lastLaunch.totalHp * Math.pow(15, extraSteps),
    totalGold: lastLaunch.totalGold * oreScale,
    coreBonusRatio: 0.2,
    baseSpinSpeed: template.baseSpinSpeed + 0.01 * Math.min(8, cycle),
    seed: template.seed + safeIdx * 7919,
    description: `${template.description}（深空高能阶跃体）`,
    ore: {
      oreId: `${template.ore.oreId}_x${cycle + 1}`,
      oreName: `${template.ore.oreName}·${cycle + 1}阶`,
      oreEnName: `${template.ore.oreEnName} +${cycle}`,
      unitPrice: lastLaunch.ore.unitPrice * oreScale,
      oreColor: template.ore.oreColor,
      oreGlow: template.ore.oreGlow
    },
    palette: template.palette
  };
}

export function packRgb(c: RgbColor): number {
  return ((c.r & 0xff) << 16) | ((c.g & 0xff) << 8) | (c.b & 0xff);
}
