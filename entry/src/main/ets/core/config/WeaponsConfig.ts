import { AudioCueId, HapticTier } from '../events/EventBus';

export type WeaponId = 'gravel' | 'cluster' | 'drill' | 'meteor' | 'singularity';
export type WeaponShape = 'circle' | 'cluster' | 'drill' | 'meteor' | 'singularity';

export interface WeaponConfig {
  id: WeaponId;
  name: string;
  shortName: string;
  enName: string;
  hotkey: string;
  prereqWeaponId?: WeaponId;
  prereqManualDamageLv?: number;
  prereqPlanetsCleared?: number;
  cost: number;
  gcdSec: number;
  damageMultiplier: number;
  craterRadius: number;
  drillDepth: number;
  shape: WeaponShape;
  recoilTorque: number;
  hitstopSec: number;
  traumaAmount: number;
  audioCue: AudioCueId;
  hapticTier: HapticTier;
  accentColor: string;
  summary: string;
}

export const WEAPONS_CONFIG: WeaponConfig[] = [
  {
    id: 'gravel',
    name: '碎星砾',
    shortName: '碎星',
    enName: 'Star Gravel',
    hotkey: '1',
    cost: 0,
    gcdSec: 0.15,
    damageMultiplier: 1.0,
    craterRadius: 6,
    drillDepth: 0,
    shape: 'circle',
    recoilTorque: 0.03,
    hitstopSec: 0,
    traumaAmount: 0.08,
    audioCue: 'fire_gravel',
    hapticTier: 'light',
    accentColor: '#6EF2D6',
    summary: '轨道实弹连射 · 轻快弹道 · 命中弱点 +35% 伤'
  },
  {
    id: 'cluster',
    name: '集束震荡弹',
    shortName: '集束',
    enName: 'Cluster Shell',
    hotkey: '2',
    prereqWeaponId: 'gravel',
    prereqManualDamageLv: 5,
    cost: 280,
    gcdSec: 0.35,
    damageMultiplier: 1.6,
    craterRadius: 11,
    drillDepth: 0,
    shape: 'cluster',
    recoilTorque: 0.07,
    hitstopSec: 0,
    traumaAmount: 0.14,
    audioCue: 'fire_cluster',
    hapticTier: 'light',
    accentColor: '#F6C453',
    summary: '高空分裂 3 枚实体子母弹 · 表层地壳破甲 +40%'
  },
  {
    id: 'drill',
    name: '钻地热熔弹',
    shortName: '钻地',
    enName: 'Thermal Drill',
    hotkey: '3',
    prereqWeaponId: 'cluster',
    prereqManualDamageLv: 10,
    prereqPlanetsCleared: 1,
    cost: 3600,
    gcdSec: 0.60,
    damageMultiplier: 2.6,
    craterRadius: 4.5,
    drillDepth: 15,
    shape: 'drill',
    recoilTorque: 0.09,
    hitstopSec: 0.012,
    traumaAmount: 0.18,
    audioCue: 'fire_drill',
    hapticTier: 'medium',
    accentColor: '#FF844B',
    summary: '落点旋转掘进钻穿岩层 · 地幔与星核伤害 +60%'
  },
  {
    id: 'meteor',
    name: '聚能陨石',
    shortName: '陨石',
    enName: 'Focus Meteor',
    hotkey: '4',
    prereqWeaponId: 'drill',
    prereqManualDamageLv: 18,
    prereqPlanetsCleared: 2,
    cost: 42000,
    gcdSec: 1.00,
    damageMultiplier: 4.2,
    craterRadius: 20,
    drillDepth: 0,
    shape: 'meteor',
    recoilTorque: 0.18,
    hitstopSec: 0.028,
    traumaAmount: 0.36,
    audioCue: 'fire_meteor',
    hapticTier: 'heavy',
    accentColor: '#FF5D73',
    summary: '轨道信标引导深空巨型陨石坠落 · 强烈定向反冲'
  },
  {
    id: 'singularity',
    name: '奇点坍缩弹',
    shortName: '奇点',
    enName: 'Singularity Orb',
    hotkey: '5',
    prereqWeaponId: 'meteor',
    prereqManualDamageLv: 28,
    prereqPlanetsCleared: 3,
    cost: 380000,
    gcdSec: 1.50,
    damageMultiplier: 7.0,
    craterRadius: 26,
    drillDepth: 0,
    shape: 'singularity',
    recoilTorque: 0.16,
    hitstopSec: 0.036,
    traumaAmount: 0.42,
    audioCue: 'fire_singularity',
    hapticTier: 'heavy',
    accentColor: '#C975FF',
    summary: '引力坍缩奇点聚拢吸碎 · 扩大弱点判定并全屏吸矿'
  }
];

export function getWeaponConfig(id: WeaponId): WeaponConfig {
  for (let i = 0; i < WEAPONS_CONFIG.length; i++) {
    if (WEAPONS_CONFIG[i].id === id) {
      return WEAPONS_CONFIG[i];
    }
  }
  return WEAPONS_CONFIG[0];
}
