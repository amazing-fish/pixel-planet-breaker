export type UpgradeId =
  | 'manualDamage'
  | 'ammoRegen'
  | 'weaponCdr'
  | 'critChance'
  | 'critMultiplier'
  | 'overdrivePower'
  | 'rockRefining'
  | 'veinProspecting'
  | 'mineralValue';

export type UpgradeCategory = 'firepower' | 'burst' | 'mining';

export type PrestigeTechId =
  | 'offlineBoost'
  | 'critOverflow'
  | 'startAccel'
  | 'overdriveCore'
  | 'stardustResonance';

export interface UpgradeConfig {
  id: UpgradeId;
  name: string;
  category: UpgradeCategory;
  tier: 1 | 2 | 3;
  prereqUpgradeId?: UpgradeId;
  prereqLevel?: number;
  baseValue: number;
  perLevel: number;
  baseCost: number;
  costRatio: number;
  maxLevel: number;
  unitLabel: string;
  hasMilestones: boolean;
  description: string;
}

export interface PrestigeTechConfig {
  id: PrestigeTechId;
  name: string;
  baseCost: number;
  costRatio: number;
  maxLevel: number;
  perLevelPct: number;
  description: string;
}

export const UPGRADES_CONFIG: UpgradeConfig[] = [
  // Pillar 1: 火力与弹道 (Firepower & Ballistics)
  {
    id: 'manualDamage',
    name: '炮击威力',
    category: 'firepower',
    tier: 1,
    baseValue: 13,
    perLevel: 3.5,
    baseCost: 14,
    costRatio: 1.16,
    maxLevel: 0,
    unitLabel: '伤害',
    hasMilestones: true,
    description: '基值 13，每级 +3.5；Lv.25/50/100 触发阶跃倍率（Lv.5 解锁弹仓回复与集束弹）'
  },
  {
    id: 'ammoRegen',
    name: '弹仓回复',
    category: 'firepower',
    tier: 2,
    prereqUpgradeId: 'manualDamage',
    prereqLevel: 5,
    baseValue: 0.55,
    perLevel: 0.025,
    baseCost: 30,
    costRatio: 1.24,
    maxLevel: 30,
    unitLabel: '发/s',
    hasMilestones: false,
    description: '基值 0.55/s，每级 +0.025/s，上限 30 级 (1.30/s)（Lv.5 解锁冷却缩短）'
  },
  {
    id: 'weaponCdr',
    name: '冷却缩短',
    category: 'firepower',
    tier: 3,
    prereqUpgradeId: 'ammoRegen',
    prereqLevel: 5,
    baseValue: 0,
    perLevel: 0.025,
    baseCost: 42,
    costRatio: 1.23,
    maxLevel: 24,
    unitLabel: '%',
    hasMilestones: false,
    description: '每级缩减武器发射冷却 2.5%（最高 -60%），同步提升投掷弹速'
  },

  // Pillar 2: 暴击与超载 (Crit & Overdrive)
  {
    id: 'critChance',
    name: '暴击率',
    category: 'burst',
    tier: 1,
    prereqUpgradeId: 'manualDamage',
    prereqLevel: 3,
    baseValue: 0.05,
    perLevel: 0.01,
    baseCost: 40,
    costRatio: 1.23,
    maxLevel: 40,
    unitLabel: '%',
    hasMilestones: false,
    description: '基值 5%，每级 +1%，常规上限 45%（Lv.5 解锁暴击倍率）'
  },
  {
    id: 'critMultiplier',
    name: '暴击倍率',
    category: 'burst',
    tier: 2,
    prereqUpgradeId: 'critChance',
    prereqLevel: 5,
    baseValue: 1.8,
    perLevel: 0.1,
    baseCost: 75,
    costRatio: 1.25,
    maxLevel: 0,
    unitLabel: '×',
    hasMilestones: false,
    description: '基值 1.8×，每级 +0.10×，全局共享（Lv.5 解锁超载增幅）'
  },
  {
    id: 'overdrivePower',
    name: '超载增幅',
    category: 'burst',
    tier: 3,
    prereqUpgradeId: 'critMultiplier',
    prereqLevel: 5,
    baseValue: 1.45,
    perLevel: 0.05,
    baseCost: 110,
    costRatio: 1.26,
    maxLevel: 20,
    unitLabel: '×',
    hasMilestones: false,
    description: '每级超载伤害 +5%、持续 +0.20s、超载回弹加速 +0.08×'
  },

  // Pillar 3: 采矿与精炼 (Mining & Refining)
  {
    id: 'rockRefining',
    name: '岩石精炼',
    category: 'mining',
    tier: 1,
    baseValue: 1.0,
    perLevel: 0.15,
    baseCost: 20,
    costRatio: 1.20,
    maxLevel: 0,
    unitLabel: '×',
    hasMilestones: false,
    description: '基值 1.0×，每级 +0.15×，从普通岩石与表壳中提炼更多星币（Lv.5 解锁矿脉勘探）'
  },
  {
    id: 'veinProspecting',
    name: '矿脉勘探',
    category: 'mining',
    tier: 2,
    prereqUpgradeId: 'rockRefining',
    prereqLevel: 5,
    baseValue: 1.0,
    perLevel: 0.14,
    baseCost: 55,
    costRatio: 1.26,
    maxLevel: 15,
    unitLabel: '×',
    hasMilestones: false,
    description: '克制提升各深度矿脉占比与品位（+14%/lv，上限 15 级），升级立即可在星体内部探明新矿簇（Lv.5 解锁矿物提纯）'
  },
  {
    id: 'mineralValue',
    name: '矿物提纯',
    category: 'mining',
    tier: 3,
    prereqUpgradeId: 'veinProspecting',
    prereqLevel: 5,
    baseValue: 1.0,
    perLevel: 0.12,
    baseCost: 110,
    costRatio: 1.23,
    maxLevel: 0,
    unitLabel: '×',
    hasMilestones: false,
    description: '基值 1.0×，每级 +0.12×，与矿脉勘探乘算放大矿脉、地幔与星核星币收益'
  }
];

export const PRESTIGE_TECHS_CONFIG: PrestigeTechConfig[] = [
  {
    id: 'offlineBoost',
    name: '暗物质挂机阵',
    baseCost: 2,
    costRatio: 1.8,
    maxLevel: 12,
    perLevelPct: 25,
    description: '每级离线收益效率 +25%（基础 50% 起，不跨星跳过战斗）'
  },
  {
    id: 'critOverflow',
    name: '超限暴击透镜',
    baseCost: 3,
    costRatio: 1.9,
    maxLevel: 15,
    perLevelPct: 5,
    description: '每级提升暴击率上限 +5%；超额暴击转化为超级暴击'
  },
  {
    id: 'startAccel',
    name: '跃迁加速信标',
    baseCost: 2,
    costRatio: 1.7,
    maxLevel: 20,
    perLevelPct: 25,
    description: '每级全局伤害 +25%，并在转生后获赠开局启动星币'
  },
  {
    id: 'overdriveCore',
    name: '太阳耀斑核心',
    baseCost: 3,
    costRatio: 1.85,
    maxLevel: 12,
    perLevelPct: 20,
    description: '每级超载充能速度 +12%、持续 +0.35s，且超载期间自动设施额外 +20%'
  },
  {
    id: 'stardustResonance',
    name: '星尘共鸣核心',
    baseCost: 3,
    costRatio: 1.85,
    maxLevel: 15,
    perLevelPct: 20,
    description: '每级岩石与矿物价值均 +20%，并提升献祭星尘结算 +12%'
  }
];

export function getUpgradeConfig(id: UpgradeId): UpgradeConfig {
  for (let i = 0; i < UPGRADES_CONFIG.length; i++) {
    if (UPGRADES_CONFIG[i].id === id) {
      return UPGRADES_CONFIG[i];
    }
  }
  return UPGRADES_CONFIG[0];
}

export function getPrestigeTechConfig(id: PrestigeTechId): PrestigeTechConfig {
  for (let i = 0; i < PRESTIGE_TECHS_CONFIG.length; i++) {
    if (PRESTIGE_TECHS_CONFIG[i].id === id) {
      return PRESTIGE_TECHS_CONFIG[i];
    }
  }
  return PRESTIGE_TECHS_CONFIG[0];
}
