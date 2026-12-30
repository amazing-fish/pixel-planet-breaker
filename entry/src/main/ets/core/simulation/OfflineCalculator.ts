import { getPlanetConfig } from '../config/PlanetsConfig';
import { calcOfflineEfficiency } from './EconomyMath';

export const MAX_OFFLINE_SEC: number = 12 * 3600;
export const MIN_OFFLINE_SEC: number = 30;
export const CLOCK_ROLLBACK_TOLERANCE_MS: number = 5000;

export interface OfflineCalcInput {
  lastSavedAtMs: number;
  nowMs: number;
  autoDps: number;
  mineralValueMult: number;
  offlineBoostLevel: number;
  planetIndex: number;
  currentPlanetRemainingHp: number;
}

export interface OfflineCalcResult {
  elapsedSec: number;
  cappedSec: number;
  goldEarned: number;
  damageDealt: number;
  planetsAdvanced: number;
  newPlanetIndex: number;
  newPlanetRemainingHp: number;
  tampered: boolean;
  efficiency: number;
}

export class OfflineCalculator {
  static calculate(input: OfflineCalcInput): OfflineCalcResult {
    const empty: OfflineCalcResult = {
      elapsedSec: 0,
      cappedSec: 0,
      goldEarned: 0,
      damageDealt: 0,
      planetsAdvanced: 0,
      newPlanetIndex: input.planetIndex,
      newPlanetRemainingHp: input.currentPlanetRemainingHp,
      tampered: false,
      efficiency: calcOfflineEfficiency(input.offlineBoostLevel)
    };

    if (!Number.isFinite(input.nowMs) || !Number.isFinite(input.lastSavedAtMs) || input.lastSavedAtMs <= 0) {
      return empty;
    }

    const deltaMs: number = input.nowMs - input.lastSavedAtMs;
    if (deltaMs < -CLOCK_ROLLBACK_TOLERANCE_MS) {
      return {
        elapsedSec: 0,
        cappedSec: 0,
        goldEarned: 0,
        damageDealt: 0,
        planetsAdvanced: 0,
        newPlanetIndex: input.planetIndex,
        newPlanetRemainingHp: input.currentPlanetRemainingHp,
        tampered: true,
        efficiency: empty.efficiency
      };
    }

    const elapsedSec: number = Math.max(0, deltaMs / 1000);
    if (elapsedSec < MIN_OFFLINE_SEC || input.autoDps <= 0) {
      empty.elapsedSec = elapsedSec;
      return empty;
    }

    const cappedSec: number = Math.min(MAX_OFFLINE_SEC, elapsedSec);
    const efficiency: number = calcOfflineEfficiency(input.offlineBoostLevel);
    const totalDamage: number = input.autoDps * efficiency * cappedSec;

    // Strictly settle offline harvest in the CURRENT sector — NEVER skip or shatter planets offline!
    const cfg = getPlanetConfig(input.planetIndex);
    const pixelGoldPool: number = cfg.totalGold / (1 + cfg.coreBonusRatio);
    const goldPerHp: number = pixelGoldPool / Math.max(1, cfg.totalHp);
    const goldEarned: number = totalDamage * goldPerHp * input.mineralValueMult;

    return {
      elapsedSec,
      cappedSec,
      goldEarned: Math.floor(goldEarned),
      damageDealt: totalDamage,
      planetsAdvanced: 0,
      newPlanetIndex: input.planetIndex,
      newPlanetRemainingHp: input.currentPlanetRemainingHp,
      tampered: false,
      efficiency
    };
  }
}
