import { FACILITIES_CONFIG } from '../entry/src/main/ets/core/config/FacilitiesConfig';
import { LAUNCH_PLANETS, getPlanetConfig } from '../entry/src/main/ets/core/config/PlanetsConfig';
import { getUpgradeConfig } from '../entry/src/main/ets/core/config/UpgradesConfig';
import { WEAPONS_CONFIG } from '../entry/src/main/ets/core/config/WeaponsConfig';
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
} from '../entry/src/main/ets/core/simulation/EconomyMath';

export interface SimulationSummary {
  profile: string;
  firstBuySec: number;
  firstFacilitySec: number;
  manualDmgLv5Sec: number;
  clusterUnlockSec: number;
  prestigeReadyMin: number;
  clearsMin: Record<string, number>;
  finalAutoDps: number;
  totalGold: number;
  stardust: number;
  upgrades: {
    manualDamage: number;
    ammoRegen: number;
    rockRefining: number;
    veinProspecting: number;
    mineralValue: number;
    critChance: number;
    critMultiplier: number;
  };
  facilities: number[];
}

export function simulateProfile(
  profile: string,
  durationSec: number,
  activityFn: (tSec: number) => number
): SimulationSummary {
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
  let firstFacilitySec = -1;
  let manualDmgLv5Sec = -1;
  let clusterUnlockSec = -1;
  let prestigeReadyMin = -1;
  const clearsMin: Record<string, number> = {};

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

  for (let t = 1; t <= durationSec; t++) {
    const act = activityFn(t);
    let bestW = 0;
    for (let i = 1; i < WEAPONS_CONFIG.length; i++) {
      if (wUnlocked[i]) bestW = i;
    }
    const w = WEAPONS_CONFIG[bestW];
    const maxAmmo = 5 + planetIdx;
    ammo = Math.min(maxAmmo, ammo + getAmmoRegenRate(lvRegen));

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
      const pixelPool = cfg.totalGold / (1 + cfg.coreBonusRatio);
      const coreBonus = cfg.totalGold - pixelPool;
      const destroyedFrac = 1 - planetHp / cfg.totalHp;
      // Depth-gradient payout reflecting restrained exterior vs rich inner crust/mantle/core
      const depthGrad = destroyedFrac < 0.30 ? 0.78 : (destroyedFrac < 0.80 ? 1.0 : 1.32);

      if (dmg >= planetHp) {
        const gained = ((planetHp / cfg.totalHp) * pixelPool * depthGrad + coreBonus) * em;
        gold += gained;
        totalGold += gained;
        dmg -= planetHp;
        if (planetIdx < 5) {
          clearsMin[cfg.id] = Number((t / 60).toFixed(2));
        }
        planetIdx += 1;
        planetHp = getPlanetConfig(planetIdx).totalHp;
      } else {
        const gained = (dmg / cfg.totalHp) * pixelPool * depthGrad * em;
        gold += gained;
        totalGold += gained;
        planetHp -= dmg;
        dmg = 0;
      }
    }

    if (prestigeReadyMin < 0 && totalGold >= 100_000) {
      prestigeReadyMin = Number((t / 60).toFixed(2));
    }

    if (t % 2 === 0) {
      let bought = true;
      while (bought) {
        bought = false;
        let bestRoi = 0;
        let bestKind = '';
        let bestIdx = 0;
        let bestCost = 0;
        const curDps = Math.max(manualDpsRate(t) + ad, 8);

        for (let i = 1; i < WEAPONS_CONFIG.length; i++) {
          const wc = WEAPONS_CONFIG[i];
          const prereqW = !wc.prereqWeaponId || wUnlocked[i - 1];
          const reqDmg = wc.prereqManualDamageLv ?? 0;
          const reqP = wc.prereqPlanetsCleared ?? 0;
          const gateOk = reqP > 0 ? (planetIdx >= reqP || lvDmg >= reqDmg) : (lvDmg >= reqDmg);
          if (!wUnlocked[i] && prereqW && gateOk && gold >= wc.cost && act > 0) {
            bestRoi = 1e9;
            bestKind = 'w';
            bestIdx = i;
            bestCost = wc.cost;
          }
        }

        for (let i = 0; i < FACILITIES_CONFIG.length; i++) {
          if (i > 0 && fLv[i] === 0 && fLv[i - 1] < 5) continue;
          const fc = FACILITIES_CONFIG[i];
          const cost = getFacilityCost(fc, fLv[i]);
          if (gold >= cost) {
            const cur = getFacilityDpsRaw(fc, fLv[i], 0);
            const nxt = getFacilityDpsRaw(fc, fLv[i] + 1, 0);
            const roi = ((nxt - cur) * critFactor()) / cost;
            if (roi > bestRoi) {
              bestRoi = roi; bestKind = 'f'; bestIdx = i; bestCost = cost;
            }
          }
        }

        if (act > 0) {
          const cDmg = getUpgradeCost(getUpgradeConfig('manualDamage'), lvDmg);
          if (gold >= cDmg) {
            const c0 = manualDpsRate(t); lvDmg++; const c1 = manualDpsRate(t); lvDmg--;
            const roi = (c1 - c0) / cDmg;
            if (roi > bestRoi) { bestRoi = roi; bestKind = 'dmg'; bestCost = cDmg; }
          }
          if (lvRegen < 30 && (lvRegen > 0 || lvDmg >= 5)) {
            const cReg = getUpgradeCost(getUpgradeConfig('ammoRegen'), lvRegen);
            if (gold >= cReg) {
              const c0 = manualDpsRate(t); lvRegen++; const c1 = manualDpsRate(t); lvRegen--;
              const roi = (c1 - c0) / cReg;
              if (roi > bestRoi) { bestRoi = roi; bestKind = 'reg'; bestCost = cReg; }
            }
          }
        }

        const cRock = getUpgradeCost(getUpgradeConfig('rockRefining'), lvRock);
        if (gold >= cRock) {
          const e0 = econMult(); lvRock++; const e1 = econMult(); lvRock--;
          const roi = (((e1 / e0 - 1) * curDps) / cRock) * 0.72;
          if (roi > bestRoi) { bestRoi = roi; bestKind = 'rock'; bestCost = cRock; }
        }
        if (lvVein < 15 && (lvVein > 0 || lvRock >= 5)) {
          const cVein = getUpgradeCost(getUpgradeConfig('veinProspecting'), lvVein);
          if (gold >= cVein) {
            const e0 = econMult(); lvVein++; const e1 = econMult(); lvVein--;
            const roi = (((e1 / e0 - 1) * curDps) / cVein) * 0.80;
            if (roi > bestRoi) { bestRoi = roi; bestKind = 'vein'; bestCost = cVein; }
          }
        }
        if (lvVal > 0 || lvVein >= 5) {
          const cVal = getUpgradeCost(getUpgradeConfig('mineralValue'), lvVal);
          if (gold >= cVal) {
            const e0 = econMult(); lvVal++; const e1 = econMult(); lvVal--;
            const roi = (((e1 / e0 - 1) * curDps) / cVal) * 0.72;
            if (roi > bestRoi) { bestRoi = roi; bestKind = 'val'; bestCost = cVal; }
          }
        }
        if (lvCrit < 40 && (lvCrit > 0 || lvDmg >= 3)) {
          const cCc = getUpgradeCost(getUpgradeConfig('critChance'), lvCrit);
          if (gold >= cCc) {
            const o = critFactor(); lvCrit++; const n = critFactor(); lvCrit--;
            const roi = ((n / o - 1) * curDps) / cCc;
            if (roi > bestRoi) { bestRoi = roi; bestKind = 'cc'; bestCost = cCc; }
          }
        }
        if (lvCritDmg > 0 || lvCrit >= 5) {
          const cCm = getUpgradeCost(getUpgradeConfig('critMultiplier'), lvCritDmg);
          if (gold >= cCm) {
            const o = critFactor(); lvCritDmg++; const n = critFactor(); lvCritDmg--;
            const roi = ((n / o - 1) * curDps) / cCm;
            if (roi > bestRoi) { bestRoi = roi; bestKind = 'cm'; bestCost = cCm; }
          }
        }

        if (bestKind !== '' && bestRoi > 0) {
          gold -= bestCost;
          if (firstBuySec < 0) firstBuySec = t;
          if (bestKind === 'w') {
            wUnlocked[bestIdx] = true;
            if (bestIdx === 1 && clusterUnlockSec < 0) clusterUnlockSec = t;
          } else if (bestKind === 'f') {
            fLv[bestIdx] += 1;
            if (bestIdx === 0 && firstFacilitySec < 0) firstFacilitySec = t;
          } else if (bestKind === 'dmg') {
            lvDmg += 1;
            if (lvDmg >= 5 && manualDmgLv5Sec < 0) manualDmgLv5Sec = t;
          } else if (bestKind === 'reg') lvRegen += 1;
          else if (bestKind === 'rock') lvRock += 1;
          else if (bestKind === 'vein') lvVein += 1;
          else if (bestKind === 'val') lvVal += 1;
          else if (bestKind === 'cc') lvCrit += 1;
          else if (bestKind === 'cm') lvCritDmg += 1;
          bought = true;
        }
      }
    }
  }

  return {
    profile,
    firstBuySec,
    firstFacilitySec,
    manualDmgLv5Sec,
    clusterUnlockSec,
    prestigeReadyMin,
    clearsMin,
    finalAutoDps: Math.round(autoDps()),
    totalGold: Math.round(totalGold),
    stardust: calcPrestigeStardust(totalGold, 0),
    upgrades: {
      manualDamage: lvDmg,
      ammoRegen: lvRegen,
      rockRefining: lvRock,
      veinProspecting: lvVein,
      mineralValue: lvVal,
      critChance: lvCrit,
      critMultiplier: lvCritDmg
    },
    facilities: fLv
  };
}

function printReport(): void {
  console.log('=== Pixel Planet Breaker v6.0 · Commercial Economy Benchmark ===');
  console.log('Soft-wall ratios:');
  for (let i = 1; i < LAUNCH_PLANETS.length; i++) {
    const prev = LAUNCH_PLANETS[i - 1];
    const curr = LAUNCH_PLANETS[i];
    const hpR = curr.totalHp / prev.totalHp;
    const goldR = curr.totalGold / prev.totalGold;
    console.log(`  ${prev.id} -> ${curr.id}: HP ×${hpR.toFixed(2)} | Gold ×${goldR.toFixed(2)} | Wall ×${(hpR / goldR).toFixed(2)}`);
  }

  const runs = [
    simulateProfile('Active→Idle (15m/45m/11h)', 12 * 3600, (t) => t < 900 ? 1.0 : (t < 3600 ? 0.35 : 0)),
    simulateProfile('Casual 50%→Idle (10m/20m/11.5h)', 12 * 3600, (t) => t < 600 ? 0.5 : (t < 1800 ? 0.2 : 0)),
    simulateProfile('Ultra-Idle (35s tap only)', 12 * 3600, (t) => t < 35 ? 1.0 : 0),
    simulateProfile('Pure Active Burst (first 5m)', 300, () => 1.0)
  ];

  console.table(runs.map((r) => ({
    Profile: r.profile,
    '1stBuy(s)': r.firstBuySec,
    '1stFac(s)': r.firstFacilitySec,
    'DmgLv5(s)': r.manualDmgLv5Sec,
    'Cluster(s)': r.clusterUnlockSec,
    'Terra-01(m)': r.clearsMin['terra-01'] ?? '-',
    'Pyro-02(m)': r.clearsMin['pyro-02'] ?? '-',
    'Cryo-03(m)': r.clearsMin['cryo-03'] ?? '-',
    'Mecha-04(m)': r.clearsMin['mecha-04'] ?? '-',
    'Void-05(m)': r.clearsMin['void-05'] ?? '-',
    'Prestige(m)': r.prestigeReadyMin,
    '12hAutoDPS': r.finalAutoDps,
    'Stardust': r.stardust
  })));
}

printReport();
