export type FacilityId = 'surface_hive' | 'aero_carrier' | 'orbital_array' | 'dyson_siphon';

export interface FacilityConfig {
  id: FacilityId;
  name: string;
  enName: string;
  prereqFacilityId?: FacilityId;
  prereqLevel?: number;
  unlockCost: number;
  baseCost: number;
  costRatio: number;
  baseDpsPerLevel: number;
  visualCap: number;
  accentColor: string;
  eliteColor: string;
  description: string;
}

export const MILESTONE_LEVELS: number[] = [25, 50, 100];

export const FACILITIES_CONFIG: FacilityConfig[] = [
  {
    id: 'surface_hive',
    name: '地表采矿母巢',
    enName: 'SurfaceHive',
    unlockCost: 30,
    baseCost: 30,
    costRatio: 1.16,
    baseDpsPerLevel: 4.0,
    visualCap: 12,
    accentColor: '#6EF2D6',
    eliteColor: '#FFF08A',
    description: '单座母巢孵化采集蛛贴合弹坑啃噬（同屏封顶 12 只 · Lv.5 解锁空投母舰）'
  },
  {
    id: 'aero_carrier',
    name: '大气层空投母舰',
    enName: 'AeroCarrier',
    prereqFacilityId: 'surface_hive',
    prereqLevel: 5,
    unlockCost: 1500,
    baseCost: 680,
    costRatio: 1.17,
    baseDpsPerLevel: 30.0,
    visualCap: 8,
    accentColor: '#F6C453',
    eliteColor: '#FF8A5B',
    description: '平流层母舰空投物理爆破舱（同屏封顶 8 枚 · Lv.5 解锁轨道卫星）'
  },
  {
    id: 'orbital_array',
    name: '同步轨道卫星阵',
    enName: 'OrbitalArray',
    prereqFacilityId: 'aero_carrier',
    prereqLevel: 5,
    unlockCost: 26000,
    baseCost: 11000,
    costRatio: 1.18,
    baseDpsPerLevel: 240.0,
    visualCap: 6,
    accentColor: '#6BB8FF',
    eliteColor: '#98F5FF',
    description: '轨道卫星发射像素激光直击朝向矿脉（同屏封顶 6 节点 · Lv.5 解锁戴森环）'
  },
  {
    id: 'dyson_siphon',
    name: '戴森星核虹吸环',
    enName: 'DysonSiphon',
    prereqFacilityId: 'orbital_array',
    prereqLevel: 5,
    unlockCost: 400000,
    baseCost: 165000,
    costRatio: 1.19,
    baseDpsPerLevel: 2150.0,
    visualCap: 4,
    accentColor: '#C975FF',
    eliteColor: '#FF9CEB',
    description: '戴森能量塔直抽最深处暴露星核与地幔（同屏封顶 4 座主塔）'
  }
];

export function getFacilityConfig(id: FacilityId): FacilityConfig {
  for (let i = 0; i < FACILITIES_CONFIG.length; i++) {
    if (FACILITIES_CONFIG[i].id === id) {
      return FACILITIES_CONFIG[i];
    }
  }
  return FACILITIES_CONFIG[0];
}
