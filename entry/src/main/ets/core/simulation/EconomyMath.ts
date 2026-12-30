import { FacilityConfig } from '../config/FacilitiesConfig';
import { PrestigeTechConfig, UpgradeConfig } from '../config/UpgradesConfig';
import { WeaponConfig } from '../config/WeaponsConfig';

export interface BulkBuyResult {
  levelsToBuy: number;
  totalCost: number;
}

export interface ExactMultiCostResult {
  count: number;
  totalCost: number;
}

export interface CritRollResult {
  isCrit: boolean;
  isSuperCrit: boolean;
  multiplier: number;
}

export function getMilestoneTier(level: number): number {
  if (level >= 100) return 3;
  if (level >= 50) return 2;
  if (level >= 25) return 1;
  return 0;
}

export function getMilestoneMultiplier(level: number): number {
  let mult: number = 1.0;
  if (level >= 25) mult *= 1.5;
  if (level >= 50) mult *= 2.0;
  if (level >= 100) mult *= 2.5;
  return mult;
}

export function getNextMilestone(level: number): number {
  if (level < 25) return 25;
  if (level < 50) return 50;
  return 100;
}

export function getUpgradeCost(cfg: UpgradeConfig, currentLevel: number): number {
  return Math.floor(cfg.baseCost * Math.pow(cfg.costRatio, currentLevel));
}

export function getExactUpgradeMultiCost(
  cfg: UpgradeConfig,
  currentLevel: number,
  maxCap: number,
  requestedCount: number
): ExactMultiCostResult {
  const hardCap: number = maxCap > 0 ? Math.max(0, maxCap - currentLevel) : requestedCount;
  const count: number = Math.min(requestedCount, hardCap);
  let totalCost: number = 0;
  for (let i = 0; i < count; i++) {
    totalCost += getUpgradeCost(cfg, currentLevel + i);
  }
  return { count, totalCost };
}

export function getUpgradeBulkBuy(
  cfg: UpgradeConfig,
  currentLevel: number,
  maxCap: number,
  availableGold: number,
  requestedCount: number
): BulkBuyResult {
  const exact: ExactMultiCostResult = getExactUpgradeMultiCost(cfg, currentLevel, maxCap, requestedCount);
  if (exact.count > 0 && availableGold >= exact.totalCost) {
    return { levelsToBuy: exact.count, totalCost: exact.totalCost };
  }
  return { levelsToBuy: 0, totalCost: exact.totalCost };
}

export function getFacilityCost(cfg: FacilityConfig, currentLevel: number): number {
  if (currentLevel <= 0) return cfg.unlockCost;
  return Math.floor(cfg.baseCost * Math.pow(cfg.costRatio, currentLevel));
}

export function getExactFacilityMultiCost(
  cfg: FacilityConfig,
  currentLevel: number,
  requestedCount: number
): ExactMultiCostResult {
  let totalCost: number = 0;
  for (let i = 0; i < requestedCount; i++) {
    totalCost += getFacilityCost(cfg, currentLevel + i);
  }
  return { count: requestedCount, totalCost };
}

export function getFacilityBulkBuy(
  cfg: FacilityConfig,
  currentLevel: number,
  availableGold: number,
  requestedCount: number
): BulkBuyResult {
  const exact: ExactMultiCostResult = getExactFacilityMultiCost(cfg, currentLevel, requestedCount);
  if (exact.count > 0 && availableGold >= exact.totalCost) {
    return { levelsToBuy: exact.count, totalCost: exact.totalCost };
  }
  return { levelsToBuy: 0, totalCost: exact.totalCost };
}

export function getPrestigeTechCost(cfg: PrestigeTechConfig, currentLevel: number): number {
  return Math.floor(cfg.baseCost * Math.pow(cfg.costRatio, currentLevel));
}

export function getWeaponCooldownReduction(cdrLevel: number): number {
  const clamped: number = Math.min(24, Math.max(0, Math.floor(cdrLevel)));
  return Math.min(0.60, clamped * 0.025);
}

export function getEffectiveWeaponGcd(
  weapon: WeaponConfig,
  cdrLevel: number,
  overdriveActive: boolean = false
): number {
  const baseCdr: number = getWeaponCooldownReduction(cdrLevel);
  let effective: number = weapon.gcdSec * (1 - baseCdr);
  if (overdriveActive) {
    effective *= 0.80; // Balanced 20% faster GCD during Overdrive (was 0.50!)
  }
  return Math.max(0.05, effective);
}

// ===== Balanced Upgradeable Solar Overdrive Curves =====

export function getOverdriveDuration(overdrivePowerLevel: number, overdriveCoreLevel: number): number {
  const pLv: number = Math.min(20, Math.max(0, Math.floor(overdrivePowerLevel)));
  const cLv: number = Math.min(12, Math.max(0, Math.floor(overdriveCoreLevel)));
  return 6.0 + 0.20 * pLv + 0.35 * cLv;
}

export function getOverdriveDamageMultiplier(overdrivePowerLevel: number): number {
  const pLv: number = Math.min(20, Math.max(0, Math.floor(overdrivePowerLevel)));
  return 1.45 + 0.05 * pLv;
}

export function getOverdriveAmmoRegenMultiplier(overdrivePowerLevel: number): number {
  const pLv: number = Math.min(20, Math.max(0, Math.floor(overdrivePowerLevel)));
  return 2.20 + 0.08 * pLv;
}

export function getOverdriveChargeSpeedMultiplier(overdriveCoreLevel: number): number {
  const cLv: number = Math.min(12, Math.max(0, Math.floor(overdriveCoreLevel)));
  return 1.0 + 0.12 * cLv;
}

export function getOverdriveFacilitySurgeMultiplier(overdriveCoreLevel: number): number {
  const cLv: number = Math.min(12, Math.max(0, Math.floor(overdriveCoreLevel)));
  return 1.0 + 0.20 * cLv;
}

export function getManualDamageBase(manualDamageLevel: number, startAccelLevel: number): number {
  const linear: number = 13 + 3.5 * manualDamageLevel;
  const milestone: number = getMilestoneMultiplier(manualDamageLevel);
  const prestigeMult: number = 1 + 0.25 * startAccelLevel;
  return linear * milestone * prestigeMult;
}

export function getFacilityDpsRaw(
  cfg: FacilityConfig,
  level: number,
  startAccelLevel: number
): number {
  if (level <= 0) return 0;
  const milestone: number = getMilestoneMultiplier(level);
  const prestigeMult: number = 1 + 0.25 * startAccelLevel;
  return level * cfg.baseDpsPerLevel * milestone * prestigeMult;
}

export function getAmmoRegenRate(ammoRegenLevel: number): number {
  const clamped: number = Math.min(30, Math.max(0, ammoRegenLevel));
  return 0.55 + 0.025 * clamped;
}

export function getMaxAmmo(clearedPlanets: number): number {
  return 5 + Math.max(0, Math.floor(clearedPlanets));
}

// ===== Rock Refining vs Vein Prospecting vs Mineral Purity Multipliers =====

export function getRockRefiningMultiplier(rockRefiningLevel: number, stardustResonanceLevel: number): number {
  const baseVal: number = 1.0 + 0.15 * Math.max(0, rockRefiningLevel);
  const resonance: number = 1.0 + 0.20 * Math.max(0, stardustResonanceLevel);
  return baseVal * resonance;
}

export function getVeinProspectingMultiplier(veinProspectingLevel: number): number {
  const clamped: number = Math.min(15, Math.max(0, Math.floor(veinProspectingLevel)));
  return 1.0 + 0.14 * clamped;
}

export function getMineralValueMultiplier(mineralValueLevel: number, stardustResonanceLevel: number): number {
  const baseVal: number = 1.0 + 0.12 * Math.max(0, mineralValueLevel);
  const resonance: number = 1.0 + 0.20 * Math.max(0, stardustResonanceLevel);
  return baseVal * resonance;
}

export function getCombinedEconomyMultiplier(
  rockRefiningLevel: number,
  mineralValueLevel: number,
  stardustResonanceLevel: number,
  veinProspectingLevel: number = 0
): number {
  return (
    0.55 * getRockRefiningMultiplier(rockRefiningLevel, stardustResonanceLevel) +
    0.45 * getMineralValueMultiplier(mineralValueLevel, stardustResonanceLevel) * getVeinProspectingMultiplier(veinProspectingLevel)
  );
}

export function getCritChanceCap(critOverflowLevel: number): number {
  return 0.45 + 0.05 * Math.max(0, critOverflowLevel);
}

export function getCritChanceMaxLevel(critOverflowLevel: number): number {
  return 40 + 5 * Math.max(0, critOverflowLevel);
}

export function getCritChance(critChanceLevel: number, critOverflowLevel: number): number {
  const cap: number = getCritChanceCap(critOverflowLevel);
  return Math.min(cap, 0.05 + 0.01 * Math.max(0, critChanceLevel));
}

export function getCritMultiplier(critMultiplierLevel: number): number {
  return 1.8 + 0.1 * Math.max(0, critMultiplierLevel);
}

export function getExpectedCritFactor(critChance: number, critMultiplier: number): number {
  const clampedBase: number = Math.min(1.0, critChance);
  const overflow: number = Math.max(0, critChance - 1.0);
  const baseExpect: number = 1.0 + clampedBase * (critMultiplier - 1.0);
  return baseExpect + overflow * (critMultiplier * 0.5);
}

export function rollCrit(
  critChance: number,
  critMultiplier: number,
  rngValue: number
): CritRollResult {
  if (critChance >= 1.0) {
    const overflowChance: number = critChance - 1.0;
    if (rngValue < overflowChance) {
      return {
        isCrit: true,
        isSuperCrit: true,
        multiplier: critMultiplier * 1.5
      };
    }
    return {
      isCrit: true,
      isSuperCrit: false,
      multiplier: critMultiplier
    };
  }
  if (rngValue < critChance) {
    return {
      isCrit: true,
      isSuperCrit: false,
      multiplier: critMultiplier
    };
  }
  return {
    isCrit: false,
    isSuperCrit: false,
    multiplier: 1.0
  };
}

export const DAMAGE_VARIANCE_MIN: number = 0.82;
export const DAMAGE_VARIANCE_MAX: number = 1.18;

export function rollDamageVariance(rngValue: number): number {
  const clamped: number = Math.max(0, Math.min(0.999999, rngValue));
  return DAMAGE_VARIANCE_MIN + clamped * (DAMAGE_VARIANCE_MAX - DAMAGE_VARIANCE_MIN);
}

export function calcPrestigeStardust(runGold: number, stardustResonanceLevel: number = 0): number {
  if (!Number.isFinite(runGold) || runGold < 100000) return 0;
  const baseDelta: number = Math.floor(Math.pow(runGold / 100000, 0.35));
  if (stardustResonanceLevel <= 0) return baseDelta;
  return Math.floor(baseDelta * (1 + 0.12 * stardustResonanceLevel));
}

export function calcOfflineEfficiency(offlineBoostLevel: number): number {
  return Math.min(3.5, 0.5 + 0.25 * Math.max(0, offlineBoostLevel));
}

export function calcStartingGoldOnPrestige(startAccelLevel: number): number {
  if (startAccelLevel <= 0) return 0;
  return Math.floor(150 * Math.pow(1.45, startAccelLevel - 1));
}
