import { describe, expect, it } from 'vitest';
import { FACILITIES_CONFIG } from '@core/config/FacilitiesConfig';
import { LAUNCH_PLANETS, getPlanetConfig } from '@core/config/PlanetsConfig';
import { getUpgradeConfig } from '@core/config/UpgradesConfig';
import { WEAPONS_CONFIG } from '@core/config/WeaponsConfig';
import {
  calcPrestigeStardust,
  getAmmoRegenRate,
  getCombinedEconomyMultiplier,
  getCritChance,
  getCritMultiplier,
  getExpectedCritFactor,
  getFacilityCost,
  getFacilityDpsRaw,
  getManualDamageBase,
  getUpgradeCost
} from '@core/simulation/EconomyMath';

interface SimOut {
  firstBuySec: number;
  firstFacSec: number;
  clears: Record<string, number>;
  finalAutoDps: number;
  totalGold: number;
  lvVein: number;
  lvVal: number;
}

function runSim(activityFn: (t: number) => number): SimOut {
  let gold = 0;
  let totalGold = 0;
  let planetIdx = 0;
  let planetHp = getPlanetConfig(0).totalHp;

  let lvDmg = 0;
  let lvRegen = 0;
  let lvRock = 0;
  let lvVein = 0;
  let lvVal = 0;
  let lvCrit = 0;
  let lvCritDmg = 0;
  let ammo = 5;
  const wUnlocked = [true, false, false, false, false];
  const fLv = [0, 0, 0, 0];

  let firstBuySec = -1;
  let firstFacSec = -1;
  const clears: Record<string, number> = {};

  const critFactor = () => getExpectedCritFactor(getCritChance(lvCrit, 0), getCritMultiplier(lvCritDmg));
  const econMult = () => getCombinedEconomyMultiplier(lvRock, lvVal, 0, lvVein);
  const autoDps = () => {
    let s = 0;
    for (let i = 0; i < FACILITIES_CONFIG.length; i++) {
      s += getFacilityDpsRaw(FACILITIES_CONFIG[i], fLv[i], 0);
    }
    return s * critFactor();
  };
  const manualDpsRate = (tSec: number) => {
    const act = activityFn(tSec);
    if (act <= 0) return 0;
    let bestW = 0;
    for (let i = 1; i < WEAPONS_CONFIG.length; i++) {
      if (wUnlocked[i]) bestW = i;
    }
    const w = WEAPONS_CONFIG[bestW];
    const rps = Math.min(getAmmoRegenRate(lvRegen), 1 / w.gcdSec) * act;
    return rps * getManualDamageBase(lvDmg, 0) * w.damageMultiplier * critFactor();
  };

  for (let t = 1; t <= 12 * 3600; t++) {
    const act = activityFn(t);
    let bestW = 0;
    for (let i = 1; i < WEAPONS_CONFIG.length; i++) {
      if (wUnlocked[i]) bestW = i;
    }
    const w = WEAPONS_CONFIG[bestW];
    ammo = Math.min(5 + planetIdx, ammo + getAmmoRegenRate(lvRegen));
    let shots = 0;
    if (act > 0) {
      shots = Math.min(ammo, (1 / w.gcdSec) * act);
      ammo -= shots;
    }

    const md = shots * getManualDamageBase(lvDmg, 0) * w.damageMultiplier * critFactor();
    const ad = autoDps();
    let dmg = md + ad;
    const em = econMult();

    while (dmg > 0) {
      const cfg = getPlanetConfig(planetIdx);
      const pool = cfg.totalGold / (1 + cfg.coreBonusRatio);
      const cb = cfg.totalGold - pool;
      const destroyedFrac = 1 - planetHp / cfg.totalHp;
      const depthGrad = destroyedFrac < 0.30 ? 0.78 : (destroyedFrac < 0.80 ? 1.0 : 1.32);
      if (dmg >= planetHp) {
        const g = ((planetHp / cfg.totalHp) * pool * depthGrad + cb) * em;
        gold += g; totalGold += g; dmg -= planetHp;
        if (planetIdx < 5) clears[cfg.id] = t / 60;
        planetIdx += 1;
        planetHp = getPlanetConfig(planetIdx).totalHp;
      } else {
        const g = (dmg / cfg.totalHp) * pool * depthGrad * em;
        gold += g; totalGold += g; planetHp -= dmg; dmg = 0;
      }
    }

    if (t % 2 === 0) {
      let bought = true;
      while (bought) {
        bought = false;
        let br = 0;
        let bk = '';
        let bi = 0;
        let bc = 0;
        const curDps = Math.max(manualDpsRate(t) + ad, 8);

        for (let i = 1; i < WEAPONS_CONFIG.length; i++) {
          const wc = WEAPONS_CONFIG[i];
          const pOk = !wc.prereqWeaponId || wUnlocked[i - 1];
          const reqDmg = wc.prereqManualDamageLv ?? 0;
          const reqP = wc.prereqPlanetsCleared ?? 0;
          const gOk = reqP > 0 ? (planetIdx >= reqP || lvDmg >= reqDmg) : (lvDmg >= reqDmg);
          if (!wUnlocked[i] && pOk && gOk && gold >= wc.cost && act > 0) {
            br = 1e9; bk = 'w'; bi = i; bc = wc.cost;
          }
        }
        for (let i = 0; i < FACILITIES_CONFIG.length; i++) {
          if (i > 0 && fLv[i] === 0 && fLv[i - 1] < 5) continue;
          const fc = FACILITIES_CONFIG[i];
          const c = getFacilityCost(fc, fLv[i]);
          if (gold >= c) {
            const r = ((getFacilityDpsRaw(fc, fLv[i] + 1, 0) - getFacilityDpsRaw(fc, fLv[i], 0)) * critFactor()) / c;
            if (r > br) { br = r; bk = 'f'; bi = i; bc = c; }
          }
        }
        if (act > 0) {
          const cd = getUpgradeCost(getUpgradeConfig('manualDamage'), lvDmg);
          if (gold >= cd) {
            const c0 = manualDpsRate(t); lvDmg++; const c1 = manualDpsRate(t); lvDmg--;
            const r = (c1 - c0) / cd;
            if (r > br) { br = r; bk = 'dmg'; bc = cd; }
          }
          if (lvRegen < 30 && (lvRegen > 0 || lvDmg >= 5)) {
            const cr = getUpgradeCost(getUpgradeConfig('ammoRegen'), lvRegen);
            if (gold >= cr) {
              const c0 = manualDpsRate(t); lvRegen++; const c1 = manualDpsRate(t); lvRegen--;
              const r = (c1 - c0) / cr;
              if (r > br) { br = r; bk = 'reg'; bc = cr; }
            }
          }
        }
        const crk = getUpgradeCost(getUpgradeConfig('rockRefining'), lvRock);
        if (gold >= crk) {
          const e0 = econMult(); lvRock++; const e1 = econMult(); lvRock--;
          const r = (((e1 / e0 - 1) * curDps) / crk) * 0.72;
          if (r > br) { br = r; bk = 'rock'; bc = crk; }
        }
        if (lvVein < 15 && (lvVein > 0 || lvRock >= 5)) {
          const cvn = getUpgradeCost(getUpgradeConfig('veinProspecting'), lvVein);
          if (gold >= cvn) {
            const e0 = econMult(); lvVein++; const e1 = econMult(); lvVein--;
            const r = (((e1 / e0 - 1) * curDps) / cvn) * 0.80;
            if (r > br) { br = r; bk = 'vein'; bc = cvn; }
          }
        }
        if (lvVal > 0 || lvVein >= 5) {
          const cv = getUpgradeCost(getUpgradeConfig('mineralValue'), lvVal);
          if (gold >= cv) {
            const e0 = econMult(); lvVal++; const e1 = econMult(); lvVal--;
            const r = (((e1 / e0 - 1) * curDps) / cv) * 0.72;
            if (r > br) { br = r; bk = 'val'; bc = cv; }
          }
        }
        if (lvCrit < 40 && (lvCrit > 0 || lvDmg >= 3)) {
          const cc = getUpgradeCost(getUpgradeConfig('critChance'), lvCrit);
          if (gold >= cc) {
            const o = critFactor(); lvCrit++; const n = critFactor(); lvCrit--;
            const r = ((n / o - 1) * curDps) / cc;
            if (r > br) { br = r; bk = 'cc'; bc = cc; }
          }
        }
        if (lvCritDmg > 0 || lvCrit >= 5) {
          const cm = getUpgradeCost(getUpgradeConfig('critMultiplier'), lvCritDmg);
          if (gold >= cm) {
            const o = critFactor(); lvCritDmg++; const n = critFactor(); lvCritDmg--;
            const r = ((n / o - 1) * curDps) / cm;
            if (r > br) { br = r; bk = 'cm'; bc = cm; }
          }
        }

        if (bk !== '' && br > 0) {
          gold -= bc;
          if (firstBuySec < 0) firstBuySec = t;
          if (bk === 'w') wUnlocked[bi] = true;
          else if (bk === 'f') { fLv[bi]++; if (bi === 0 && firstFacSec < 0) firstFacSec = t; }
          else if (bk === 'dmg') lvDmg++;
          else if (bk === 'reg') lvRegen++;
          else if (bk === 'rock') lvRock++;
          else if (bk === 'vein') lvVein++;
          else if (bk === 'val') lvVal++;
          else if (bk === 'cc') lvCrit++;
          else if (bk === 'cm') lvCritDmg++;
          bought = true;
        }
      }
    }
  }

  return {
    firstBuySec,
    firstFacSec,
    clears,
    finalAutoDps: autoDps(),
    totalGold,
    lvVein,
    lvVal
  };
}

describe('12-hour commercial economy simulation (v6.0)', () => {
  it('enforces ~2.2x commercial soft-wall ratio across all 5 launch planets', () => {
    for (let i = 1; i < LAUNCH_PLANETS.length; i++) {
      const prev = LAUNCH_PLANETS[i - 1];
      const curr = LAUNCH_PLANETS[i];
      const hpRatio = curr.totalHp / prev.totalHp;
      const goldRatio = curr.totalGold / prev.totalGold;
      const wallRatio = hpRatio / goldRatio;
      expect(hpRatio).toBeGreaterThanOrEqual(14.0);
      expect(hpRatio).toBeLessThanOrEqual(15.6);
      expect(goldRatio).toBeGreaterThanOrEqual(6.5);
      expect(goldRatio).toBeLessThanOrEqual(7.3);
      expect(wallRatio).toBeGreaterThanOrEqual(2.05);
      expect(wallRatio).toBeLessThanOrEqual(2.30);
    }
  });

  it('delivers fast commercial early hook, zero soft-lock for ultra-idle players, and clean 12h convergence', () => {
    const active = runSim((t) => t < 900 ? 1.0 : (t < 3600 ? 0.35 : 0));
    expect(active.firstBuySec).toBeLessThanOrEqual(8);
    expect(active.firstFacSec).toBeGreaterThan(0);
    expect(active.firstFacSec).toBeLessThanOrEqual(45);
    expect(active.clears['terra-01']).toBeGreaterThan(0.8);
    expect(active.clears['terra-01']).toBeLessThan(2.5);
    expect(active.clears['pyro-02']).toBeGreaterThan(2.8);
    expect(active.clears['pyro-02']).toBeLessThan(8.0);
    expect(active.clears['cryo-03']).toBeGreaterThan(6.5);
    expect(active.clears['cryo-03']).toBeLessThan(18.0);
    expect(active.clears['mecha-04']).toBeGreaterThan(15.0);
    expect(active.clears['mecha-04']).toBeLessThan(48.0);
    expect(active.clears['void-05']).toBeGreaterThan(45.0);
    expect(active.clears['void-05']).toBeLessThan(150.0);
    expect(active.finalAutoDps).toBeGreaterThan(150_000);
    expect(active.finalAutoDps).toBeLessThan(900_000);
    expect(active.lvVein).toBeGreaterThan(0);
    expect(active.lvVal).toBeGreaterThan(0);
    expect(calcPrestigeStardust(active.totalGold, 0)).toBeGreaterThanOrEqual(10);

    const casual = runSim((t) => t < 600 ? 0.5 : (t < 1800 ? 0.2 : 0));
    expect(casual.firstFacSec).toBeGreaterThan(0);
    expect(casual.firstFacSec).toBeLessThanOrEqual(60);
    expect(casual.clears['void-05']).toBeLessThan(150.0);

    const ultraIdle = runSim((t) => t < 35 ? 1.0 : 0);
    expect(ultraIdle.firstFacSec).toBeGreaterThan(0);
    expect(ultraIdle.firstFacSec).toBeLessThanOrEqual(35);
    expect(ultraIdle.clears['terra-01']).toBeLessThan(5.0);
    expect(ultraIdle.clears['void-05']).toBeLessThan(180.0);
  });
});
