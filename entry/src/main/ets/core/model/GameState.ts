import { FacilityId } from '../config/FacilitiesConfig';
import { PrestigeTechId, UpgradeCategory, UpgradeId } from '../config/UpgradesConfig';
import { WeaponId } from '../config/WeaponsConfig';

export const SAVE_VERSION: number = 5;

export interface UpgradeLevels {
  manualDamage: number;
  ammoRegen: number;
  weaponCdr: number;
  critChance: number;
  critMultiplier: number;
  overdrivePower: number;
  rockRefining: number;
  veinProspecting: number;
  mineralValue: number;
}

export interface FacilityLevels {
  surface_hive: number;
  aero_carrier: number;
  orbital_array: number;
  dyson_siphon: number;
}

export interface PrestigeTechLevels {
  offlineBoost: number;
  critOverflow: number;
  startAccel: number;
  overdriveCore: number;
  stardustResonance: number;
}

export interface AudioSettings {
  sfxEnabled: boolean;
  hapticsEnabled: boolean;
}

export interface SavedPlanetState {
  planetIndex: number;
  carvedMaskRle: string;
  exposedRock: boolean;
  exposedMantle: boolean;
  exposedCore: boolean;
  destroyedPct: number;
}

export interface GameSaveData {
  version: number;
  savedAtMs: number;
  gold: number;
  runGoldEarned: number;
  lifetimeGoldEarned: number;
  planetIndex: number;
  highestPlanetCleared: number;
  planetClearedCount: number;
  equippedWeapon: WeaponId;
  unlockedWeapons: WeaponId[];
  upgrades: UpgradeLevels;
  facilities: FacilityLevels;
  stardust: number;
  lifetimeStardust: number;
  prestigeCount: number;
  prestigeTechs: PrestigeTechLevels;
  planetStates: SavedPlanetState[];
  oreMinedCounts: number[];
  settings: AudioSettings;
}

export function createDefaultSaveData(nowMs: number = Date.now()): GameSaveData {
  return {
    version: SAVE_VERSION,
    savedAtMs: nowMs,
    gold: 0,
    runGoldEarned: 0,
    lifetimeGoldEarned: 0,
    planetIndex: 0,
    highestPlanetCleared: -1,
    planetClearedCount: 0,
    equippedWeapon: 'gravel',
    unlockedWeapons: ['gravel'],
    upgrades: {
      manualDamage: 0,
      ammoRegen: 0,
      weaponCdr: 0,
      critChance: 0,
      critMultiplier: 0,
      overdrivePower: 0,
      rockRefining: 0,
      veinProspecting: 0,
      mineralValue: 0
    },
    facilities: {
      surface_hive: 0,
      aero_carrier: 0,
      orbital_array: 0,
      dyson_siphon: 0
    },
    stardust: 0,
    lifetimeStardust: 0,
    prestigeCount: 0,
    prestigeTechs: {
      offlineBoost: 0,
      critOverflow: 0,
      startAccel: 0,
      overdriveCore: 0,
      stardustResonance: 0
    },
    planetStates: [],
    oreMinedCounts: [0, 0, 0, 0, 0],
    settings: {
      sfxEnabled: true,
      hapticsEnabled: true
    }
  };
}

export function getUpgradeLevel(u: UpgradeLevels, id: UpgradeId): number {
  switch (id) {
    case 'manualDamage': return u.manualDamage;
    case 'ammoRegen': return u.ammoRegen;
    case 'weaponCdr': return u.weaponCdr;
    case 'critChance': return u.critChance;
    case 'critMultiplier': return u.critMultiplier;
    case 'overdrivePower': return u.overdrivePower;
    case 'rockRefining': return u.rockRefining;
    case 'veinProspecting': return u.veinProspecting;
    case 'mineralValue': return u.mineralValue;
  }
}

export function setUpgradeLevel(u: UpgradeLevels, id: UpgradeId, value: number): void {
  switch (id) {
    case 'manualDamage': u.manualDamage = value; break;
    case 'ammoRegen': u.ammoRegen = value; break;
    case 'weaponCdr': u.weaponCdr = value; break;
    case 'critChance': u.critChance = value; break;
    case 'critMultiplier': u.critMultiplier = value; break;
    case 'overdrivePower': u.overdrivePower = value; break;
    case 'rockRefining': u.rockRefining = value; break;
    case 'veinProspecting': u.veinProspecting = value; break;
    case 'mineralValue': u.mineralValue = value; break;
  }
}

export function getFacilityLevel(f: FacilityLevels, id: FacilityId): number {
  switch (id) {
    case 'surface_hive': return f.surface_hive;
    case 'aero_carrier': return f.aero_carrier;
    case 'orbital_array': return f.orbital_array;
    case 'dyson_siphon': return f.dyson_siphon;
  }
}

export function setFacilityLevel(f: FacilityLevels, id: FacilityId, value: number): void {
  switch (id) {
    case 'surface_hive': f.surface_hive = value; break;
    case 'aero_carrier': f.aero_carrier = value; break;
    case 'orbital_array': f.orbital_array = value; break;
    case 'dyson_siphon': f.dyson_siphon = value; break;
  }
}

export function getPrestigeTechLevel(p: PrestigeTechLevels, id: PrestigeTechId): number {
  switch (id) {
    case 'offlineBoost': return p.offlineBoost;
    case 'critOverflow': return p.critOverflow;
    case 'startAccel': return p.startAccel;
    case 'overdriveCore': return p.overdriveCore;
    case 'stardustResonance': return p.stardustResonance;
  }
}

export function setPrestigeTechLevel(p: PrestigeTechLevels, id: PrestigeTechId, value: number): void {
  switch (id) {
    case 'offlineBoost': p.offlineBoost = value; break;
    case 'critOverflow': p.critOverflow = value; break;
    case 'startAccel': p.startAccel = value; break;
    case 'overdriveCore': p.overdriveCore = value; break;
    case 'stardustResonance': p.stardustResonance = value; break;
  }
}

function asNonNegNumber(val: Object | null | undefined, fallback: number = 0): number {
  if (typeof val === 'number' && Number.isFinite(val) && val >= 0) {
    return val;
  }
  return fallback;
}

function asNonNegInt(val: Object | null | undefined, fallback: number = 0): number {
  return Math.floor(asNonNegNumber(val, fallback));
}

function isValidWeaponId(v: Object | null | undefined): v is WeaponId {
  return v === 'gravel' || v === 'cluster' || v === 'drill' || v === 'meteor' || v === 'singularity';
}

export function validateAndMigrateSave(rawJson: string): GameSaveData | null {
  try {
    const parsed: Object | null = JSON.parse(rawJson) as Object | null;
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return null;
    }
    const obj: Map<string, Object | null> = new Map<string, Object | null>(Object.entries(parsed));
    const version: number = asNonNegInt(obj.get('version'), 0);
    if (version < 1 || version > SAVE_VERSION) {
      return null;
    }

    const base: GameSaveData = createDefaultSaveData(Date.now());
    base.version = SAVE_VERSION;
    base.savedAtMs = asNonNegNumber(obj.get('savedAtMs'), Date.now());
    base.gold = asNonNegNumber(obj.get('gold'), 0);
    base.runGoldEarned = asNonNegNumber(obj.get('runGoldEarned'), base.gold);
    base.lifetimeGoldEarned = asNonNegNumber(obj.get('lifetimeGoldEarned'), base.runGoldEarned);
    base.planetIndex = asNonNegInt(obj.get('planetIndex'), 0);
    const highestRaw: Object | null | undefined = obj.get('highestPlanetCleared');
    base.highestPlanetCleared = typeof highestRaw === 'number' && Number.isFinite(highestRaw)
      ? Math.floor(highestRaw)
      : -1;
    base.planetClearedCount = asNonNegInt(obj.get('planetClearedCount'), Math.max(0, base.highestPlanetCleared + 1));

    const eqRaw: Object | null | undefined = obj.get('equippedWeapon');
    if (isValidWeaponId(eqRaw)) {
      base.equippedWeapon = eqRaw;
    }

    const uwRaw: Object | null | undefined = obj.get('unlockedWeapons');
    if (Array.isArray(uwRaw)) {
      const clean: WeaponId[] = ['gravel'];
      for (let i = 0; i < uwRaw.length; i++) {
        const item: Object | null = uwRaw[i] as Object | null;
        if (isValidWeaponId(item) && clean.indexOf(item) < 0) {
          clean.push(item);
        }
      }
      base.unlockedWeapons = clean;
    }
    if (base.unlockedWeapons.indexOf(base.equippedWeapon) < 0) {
      base.equippedWeapon = 'gravel';
    }

    const upRaw: Object | null | undefined = obj.get('upgrades');
    if (upRaw && typeof upRaw === 'object' && !Array.isArray(upRaw)) {
      const upMap: Map<string, Object | null> = new Map<string, Object | null>(Object.entries(upRaw));
      base.upgrades.manualDamage = asNonNegInt(upMap.get('manualDamage'), 0);
      base.upgrades.ammoRegen = Math.min(30, asNonNegInt(upMap.get('ammoRegen'), 0));
      base.upgrades.weaponCdr = Math.min(24, asNonNegInt(upMap.get('weaponCdr'), 0));
      base.upgrades.critChance = asNonNegInt(upMap.get('critChance'), 0);
      base.upgrades.critMultiplier = asNonNegInt(upMap.get('critMultiplier'), 0);
      base.upgrades.overdrivePower = Math.min(20, asNonNegInt(upMap.get('overdrivePower'), 0));
      base.upgrades.rockRefining = asNonNegInt(upMap.get('rockRefining'), 0);
      base.upgrades.veinProspecting = Math.min(15, asNonNegInt(upMap.get('veinProspecting'), 0));
      base.upgrades.mineralValue = asNonNegInt(upMap.get('mineralValue'), 0);
    }

    const facRaw: Object | null | undefined = obj.get('facilities');
    if (facRaw && typeof facRaw === 'object' && !Array.isArray(facRaw)) {
      const facMap: Map<string, Object | null> = new Map<string, Object | null>(Object.entries(facRaw));
      base.facilities.surface_hive = asNonNegInt(facMap.get('surface_hive'), 0);
      base.facilities.aero_carrier = asNonNegInt(facMap.get('aero_carrier'), 0);
      base.facilities.orbital_array = asNonNegInt(facMap.get('orbital_array'), 0);
      base.facilities.dyson_siphon = asNonNegInt(facMap.get('dyson_siphon'), 0);
    }

    base.stardust = asNonNegInt(obj.get('stardust'), 0);
    base.lifetimeStardust = asNonNegInt(obj.get('lifetimeStardust'), base.stardust);
    base.prestigeCount = asNonNegInt(obj.get('prestigeCount'), 0);

    const ptRaw: Object | null | undefined = obj.get('prestigeTechs');
    if (ptRaw && typeof ptRaw === 'object' && !Array.isArray(ptRaw)) {
      const ptMap: Map<string, Object | null> = new Map<string, Object | null>(Object.entries(ptRaw));
      base.prestigeTechs.offlineBoost = Math.min(12, asNonNegInt(ptMap.get('offlineBoost'), 0));
      base.prestigeTechs.critOverflow = Math.min(15, asNonNegInt(ptMap.get('critOverflow'), 0));
      base.prestigeTechs.startAccel = Math.min(20, asNonNegInt(ptMap.get('startAccel'), 0));
      base.prestigeTechs.overdriveCore = Math.min(12, asNonNegInt(ptMap.get('overdriveCore'), 0));
      base.prestigeTechs.stardustResonance = Math.min(15, asNonNegInt(ptMap.get('stardustResonance'), 0));
    }

    // Keep per-planet voxel masks from v3+ (2D v2 masks do not map onto 3D voxels)
    const psRaw: Object | null | undefined = obj.get('planetStates');
    if (version >= 3 && Array.isArray(psRaw)) {
      const list: SavedPlanetState[] = [];
      for (let i = 0; i < psRaw.length; i++) {
        const entry: Object | null = psRaw[i] as Object | null;
        if (!entry || typeof entry !== 'object' || Array.isArray(entry)) continue;
        const pMap: Map<string, Object | null> = new Map<string, Object | null>(Object.entries(entry));
        const rleRaw: Object | null | undefined = pMap.get('carvedMaskRle');
        if (typeof rleRaw !== 'string') continue;
        list.push({
          planetIndex: asNonNegInt(pMap.get('planetIndex'), 0),
          carvedMaskRle: rleRaw,
          exposedRock: pMap.get('exposedRock') === true,
          exposedMantle: pMap.get('exposedMantle') === true,
          exposedCore: pMap.get('exposedCore') === true,
          destroyedPct: Math.min(100, asNonNegNumber(pMap.get('destroyedPct'), 0))
        });
      }
      base.planetStates = list;
    }

    const oreRaw: Object | null | undefined = obj.get('oreMinedCounts');
    if (Array.isArray(oreRaw)) {
      const oreList: number[] = [0, 0, 0, 0, 0];
      for (let i = 0; i < Math.min(5, oreRaw.length); i++) {
        oreList[i] = asNonNegNumber(oreRaw[i] as Object | null, 0);
      }
      base.oreMinedCounts = oreList;
    }

    const stRaw: Object | null | undefined = obj.get('settings');
    if (stRaw && typeof stRaw === 'object' && !Array.isArray(stRaw)) {
      const stMap: Map<string, Object | null> = new Map<string, Object | null>(Object.entries(stRaw));
      const sfx: Object | null | undefined = stMap.get('sfxEnabled');
      const hap: Object | null | undefined = stMap.get('hapticsEnabled');
      base.settings.sfxEnabled = typeof sfx === 'boolean' ? sfx : true;
      base.settings.hapticsEnabled = typeof hap === 'boolean' ? hap : true;
    }

    return base;
  } catch (_err) {
    return null;
  }
}

export interface HudWeaponItem {
  id: WeaponId;
  name: string;
  shortName: string;
  hotkey: string;
  cost: number;
  baseGcdSec: number;
  gcdSec: number;
  damageMultiplier: number;
  unlocked: boolean;
  equipped: boolean;
  canAfford: boolean;
  prereqMet: boolean;
  prereqLabel: string;
  accentColor: string;
  summary: string;
}

export interface HudFacilityItem {
  id: FacilityId;
  name: string;
  level: number;
  unlocked: boolean;
  prereqMet: boolean;
  prereqLabel: string;
  costNext: number;
  cost10: number;
  buy10Count: number;
  canAfford1: boolean;
  canAfford10: boolean;
  dps: number;
  dpsPerNextLevel: number;
  milestoneTier: number;
  nextMilestone: number;
  visualCount: number;
  visualCap: number;
  accentColor: string;
  description: string;
}

export interface HudUpgradeItem {
  id: UpgradeId;
  name: string;
  category: UpgradeCategory;
  tier: number;
  prereqMet: boolean;
  prereqLabel: string;
  level: number;
  maxLevel: number;
  valueLabel: string;
  nextValueLabel: string;
  costNext: number;
  cost10: number;
  buy10Count: number;
  canAfford1: boolean;
  canAfford10: boolean;
  milestoneTier: number;
  nextMilestone: number;
  hasMilestones: boolean;
  description: string;
}

export interface HudPrestigeTechItem {
  id: PrestigeTechId;
  name: string;
  level: number;
  maxLevel: number;
  costNext: number;
  canAfford: boolean;
  bonusLabel: string;
  description: string;
}

export interface HudPlanetProgressItem {
  planetIndex: number;
  destroyedPct: number;
}

export interface HudSnapshot {
  gold: number;
  runGoldEarned: number;
  incomePerSec: number;
  stardust: number;
  lifetimeStardust: number;
  prestigePending: number;
  prestigeCount: number;
  manualDpsEstimate: number;
  autoDps: number;
  totalDps: number;
  planetIndex: number;
  planetName: string;
  planetEnName: string;
  sectorLabel: string;
  currentOreName: string;
  currentOreColor: string;
  currentOreUnitPrice: number;
  currentOreMined: number;
  planetHpRemaining: number;
  planetHpTotal: number;
  totalDestroyedPct: number;
  coreDestroyedPct: number;
  highestPlanetCleared: number;
  planetClearedCount: number;
  planetProgressList: HudPlanetProgressItem[];
  ammoCurrent: number;
  ammoFull: number;
  ammoMax: number;
  ammoRegenRate: number;
  ammoRegenProgress: number;
  gcdProgress: number;
  equippedWeaponGcdRemaining: number;
  equippedWeaponGcdDuration: number;
  weaponCdrPct: number;
  comboCount: number;
  overdriveCharge: number;
  overdriveActiveSec: number;
  overdriveDurationSec: number;
  overdriveDmgMult: number;
  equippedWeapon: WeaponId;
  doubleProductionSec: number;
  facilityOverclockSec: number;
  activeEventType: 'void_scavenger' | 'interstellar_comet' | null;
  activeEventHp: number;
  activeEventMaxHp: number;
  supernovaPhase: 'idle' | 'instability' | 'exploding' | 'spawning';
  sfxEnabled: boolean;
  hapticsEnabled: boolean;
  weapons: HudWeaponItem[];
  facilities: HudFacilityItem[];
  upgrades: HudUpgradeItem[];
  prestigeTechs: HudPrestigeTechItem[];
}
