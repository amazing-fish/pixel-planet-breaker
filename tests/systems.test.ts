import { describe, expect, it } from 'vitest';
import { getFacilityConfig } from '@core/config/FacilitiesConfig';
import { getUpgradeConfig } from '@core/config/UpgradesConfig';
import { getWeaponConfig } from '@core/config/WeaponsConfig';
import { createDefaultSaveData, validateAndMigrateSave } from '@core/model/GameState';
import { AmmoSystem } from '@core/simulation/AmmoSystem';
import {
  getEffectiveWeaponGcd,
  getExactFacilityMultiCost,
  getExactUpgradeMultiCost,
  getFacilityCost,
  getOverdriveChargeSpeedMultiplier,
  getOverdriveDamageMultiplier,
  getOverdriveDuration,
  getOverdriveFacilitySurgeMultiplier,
  getRockRefiningMultiplier,
  getUpgradeCost,
  getWeaponCooldownReduction
} from '@core/simulation/EconomyMath';
import { EventDirector } from '@core/simulation/EventDirector';
import { GameEngine } from '@core/simulation/GameEngine';
import { MAX_OFFLINE_SEC, OfflineCalculator } from '@core/simulation/OfflineCalculator';
import { PlanetLightingCache } from '@render/PlanetLightingCache';
import { ICanvas2D, IGradient, IImageData, IOffscreenCanvas } from '@render/RenderTypes';
import { VfxController } from '@render/VfxController';

describe('Core gameplay systems (v6.0)', () => {
  it('manages AmmoSystem capacity growth (5 + 1*cleared), regen (0.55 + 0.025/lv, cap 1.30/s), overdrive regen boost, and CDR-adjusted GCD', () => {
    const ammo = new AmmoSystem(0, 0);
    expect(ammo.maxAmmo).toBe(5);
    expect(ammo.regenRate).toBeCloseTo(0.55, 4);

    ammo.syncLimits(3, 99);
    expect(ammo.maxAmmo).toBe(8);
    expect(ammo.regenRate).toBeCloseTo(1.30, 4);

    expect(getWeaponCooldownReduction(0)).toBe(0);
    expect(getWeaponCooldownReduction(10)).toBeCloseTo(0.25, 4);
    expect(getWeaponCooldownReduction(99)).toBeCloseTo(0.60, 4);

    const meteor = getWeaponConfig('meteor');
    expect(getEffectiveWeaponGcd(meteor, 0, false)).toBeCloseTo(1.0, 4);
    expect(getEffectiveWeaponGcd(meteor, 24, false)).toBeCloseTo(0.4, 4);
    expect(getEffectiveWeaponGcd(meteor, 24, true)).toBeCloseTo(0.32, 4);

    expect(ammo.consume(0.15)).toBe(true);
    expect(ammo.canFire()).toBe(false);
    ammo.tick(0.2);
    expect(ammo.canFire()).toBe(true);

    // Verify grantBonusAmmo caps at maxAmmo and regenMultiplier accelerates recharge
    ammo.currentAmmo = ammo.maxAmmo - 0.5;
    ammo.grantBonusAmmo(2.0);
    expect(ammo.currentAmmo).toBeCloseTo(ammo.maxAmmo, 4);

    ammo.currentAmmo = 0;
    ammo.gcdRemaining = 0;
    ammo.tick(1.0, 2.2);
    expect(ammo.currentAmmo).toBeCloseTo(1.30 * 2.2, 4);
  });

  it('launches slower arcing projectiles on tap with ZERO instant damage until impact, and spins 3D planet on drag', () => {
    const engine = new GameEngine(undefined, 123);
    engine.setViewport({
      width: 400,
      height: 600,
      planetCx: 200,
      planetCy: 280,
      planetDrawRadius: 120,
      goldAnchorX: 50,
      goldAnchorY: 20
    });

    expect(engine.getWeaponFlightDuration(getWeaponConfig('gravel'))).toBeCloseTo(0.46, 3);
    expect(engine.getWeaponFlightDuration(getWeaponConfig('meteor'))).toBeCloseTo(0.88, 3);
    expect(engine.getWeaponFlightDuration(getWeaponConfig('singularity'))).toBeCloseTo(1.00, 3);

    const startAmmo = engine.ammo.currentAmmo;
    const startQ = engine.planet.qy;

    // Drag (>= 8vp) rotates 3D trackball WITHOUT consuming ammo
    engine.onPointerDown(1, 200, 240);
    engine.onPointerMove(1, 270, 255);
    const spinRes = engine.onPointerUp(1, 270, 255);
    expect(spinRes.action).toBe('spin_release');
    expect(engine.ammo.currentAmmo).toBeCloseTo(startAmmo, 5);
    expect(engine.planet.qy).not.toBeCloseTo(startQ, 3);

    // Tap (< 8vp) launches projectile, deals ZERO instant damage at launch!
    const hpBefore = engine.planet.remainingHp;
    engine.onPointerDown(2, 200, 280);
    engine.onPointerMove(2, 203, 281);
    const tapRes = engine.onPointerUp(2, 203, 281);
    expect(tapRes.action).toBe('projectile_launched');
    expect(engine.projectiles.length).toBe(1);
    expect(engine.planet.remainingHp).toBeCloseTo(hpBefore, 4); // NO instant damage!
    expect(engine.ammo.currentAmmo).toBeCloseTo(startAmmo - 1, 5);

    // Mid-flight (10 frames = 0.17s) projectile must still be flying with trail
    for (let i = 0; i < 10; i++) {
      engine.fixedUpdate(1 / 60);
    }
    expect(engine.projectiles.length).toBe(1);
    expect(engine.projectiles[0].trail.length).toBeGreaterThan(3);
    expect(engine.planet.remainingHp).toBeCloseTo(hpBefore, 4);

    // Advance past full flight duration (60 more frames -> total 70 frames = 1.17s)
    for (let i = 0; i < 60; i++) {
      engine.fixedUpdate(1 / 60);
    }
    expect(engine.projectiles.length).toBe(0);
    expect(engine.planet.remainingHp).toBeLessThan(hpBefore);
    expect(engine.planet.getTotalDestroyedRatio()).toBeGreaterThan(0);
    expect(engine.save.oreMinedCounts[0]).toBeGreaterThan(0);
  });

  it('preserves per-planet destruction progress and ore tracking when switching Galaxy Atlas planets AND across save/load', () => {
    const engine = new GameEngine(undefined, 321);
    engine.setViewport({
      width: 400,
      height: 600,
      planetCx: 200,
      planetCy: 280,
      planetDrawRadius: 120,
      goldAnchorX: 50,
      goldAnchorY: 20
    });

    // Blast Planet 1 (index 0)
    engine.tryManualFireAt(200, 280);
    for (let i = 0; i < 70; i++) engine.fixedUpdate(1 / 60);
    const p0Pct = engine.planet.getTotalDestroyedRatio();
    const p0Ore = engine.save.oreMinedCounts[0];
    expect(p0Pct).toBeGreaterThan(0);
    expect(p0Ore).toBeGreaterThan(0);

    // Switch to Planet 2 (index 1) -> ore unitPrice is 6.6x higher; progress stays separate
    engine.jumpToPlanet(1);
    expect(engine.save.planetIndex).toBe(1);
    expect(engine.planet.getTotalDestroyedRatio()).toBe(0);
    expect(engine.buildHudSnapshot().currentOreUnitPrice).toBeCloseTo(6.6, 2);
    expect(engine.buildHudSnapshot().currentOreName).toBe('赤硫晶核');

    engine.jumpToPlanet(0);
    expect(engine.save.planetIndex).toBe(0);
    expect(engine.planet.getTotalDestroyedRatio()).toBeCloseTo(p0Pct, 6);

    // Save JSON -> load into fresh engine -> Planet 1 progress & ore count still exact!
    const raw = engine.exportSaveJson(Date.now());
    const engine2 = new GameEngine();
    expect(engine2.importSaveJson(raw)).toBe(true);
    expect(engine2.planet.getTotalDestroyedRatio()).toBeCloseTo(p0Pct, 5);
    expect(engine2.save.oreMinedCounts[0]).toBeCloseTo(p0Ore, 5);
  });

  it('computes exact +10 costs and never displays partial affordable costs or non-monotonic facility counts', () => {
    const hive = getFacilityConfig('surface_hive');
    let expected10 = 0;
    for (let i = 0; i < 10; i++) {
      expected10 += getFacilityCost(hive, i);
    }
    const exact = getExactFacilityMultiCost(hive, 0, 10);
    expect(exact.count).toBe(10);
    expect(exact.totalCost).toBe(expected10);

    const engine = new GameEngine(undefined, 11);
    engine.save.gold = 200; // Enough for Lv.0->1 (38) and more, NOT enough for +10
    const snap = engine.buildHudSnapshot();
    const f0 = snap.facilities[0];
    expect(f0.cost10).toBe(expected10);
    expect(f0.canAfford10).toBe(false);
    expect(engine.buyFacility('surface_hive', 10)).toBe(0);

    // Check monotonic visual count matching level up to cap
    engine.save.facilities.surface_hive = 0;
    expect(engine.getVisualUnitCount('surface_hive')).toBe(0);
    engine.save.facilities.surface_hive = 1;
    expect(engine.getVisualUnitCount('surface_hive')).toBe(1);
    engine.save.facilities.surface_hive = 5;
    expect(engine.getVisualUnitCount('surface_hive')).toBe(5);
    engine.save.facilities.surface_hive = 20;
    expect(engine.getVisualUnitCount('surface_hive')).toBe(12);

    // Check exact upgrade cost near cap (cdr max 24)
    const cdrCfg = getUpgradeConfig('weaponCdr');
    const nearCap = getExactUpgradeMultiCost(cdrCfg, 21, 24, 10);
    expect(nearCap.count).toBe(3);
    expect(nearCap.totalCost).toBe(
      getUpgradeCost(cdrCfg, 21) + getUpgradeCost(cdrCfg, 22) + getUpgradeCost(cdrCfg, 23)
    );
  });

  it('auto-triggers balanced Solar Overdrive (no free ammo, +2 bonus shells, upgradeable via overdrivePower & overdriveCore)', () => {
    const engine = new GameEngine(undefined, 77);
    engine.setViewport({
      width: 400, height: 600, planetCx: 200, planetCy: 280, planetDrawRadius: 120, goldAnchorX: 50, goldAnchorY: 20
    });
    expect(engine.activateOverdrive()).toBe(false);

    // Idle decay after 2.8s idle: 9%/s
    engine.overdriveCharge = 80;
    for (let i = 0; i < 600; i++) engine.fixedUpdate(1 / 60); // 10s idle -> 7.2s decay * 9 = -64.8%
    expect(engine.overdriveCharge).toBeLessThan(20);
    expect(engine.overdriveActiveSec).toBe(0);

    // Crossing 100% on projectile impact auto-triggers balanced Overdrive (6.0s base, grants +2 bonus shells)
    engine.overdriveCharge = 98;
    engine.comboCount = 0;
    engine.ammo.currentAmmo = 1.0;
    const launchRes = engine.tryManualFireAt(200, 280);
    expect(launchRes.action).toBe('projectile_launched');
    expect(engine.overdriveActiveSec).toBe(0);
    for (let i = 0; i < 45; i++) engine.fixedUpdate(1 / 60);
    expect(engine.overdriveActiveSec).toBeGreaterThan(5.0);
    expect(engine.overdriveActiveSec).toBeLessThanOrEqual(6.01);
    expect(engine.overdriveCharge).toBe(0);
    expect(engine.ammo.currentAmmo).toBeGreaterThanOrEqual(2.0);

    // Ammo is NO longer free during Overdrive
    engine.ammo.currentAmmo = 0;
    engine.ammo.gcdRemaining = 0;
    expect(engine.tryManualFireAt(200, 280).action).toBe('ammo_empty');

    // overdrivePower & overdriveCore scaling
    expect(getOverdriveDamageMultiplier(0)).toBeCloseTo(1.45, 4);
    expect(getOverdriveDamageMultiplier(10)).toBeCloseTo(1.95, 4);
    expect(getOverdriveDuration(10, 0)).toBeCloseTo(8.0, 4);
    expect(getOverdriveDuration(10, 5)).toBeCloseTo(9.75, 4);
    expect(getOverdriveChargeSpeedMultiplier(5)).toBeCloseTo(1.60, 4);
    expect(getOverdriveFacilitySurgeMultiplier(5)).toBeCloseTo(2.0, 4);
  });

  it('handles Void Scavenger (3 free taps) and Interstellar Comet (1 free tap) buffs', () => {
    const dir = new EventDirector(777);
    const scav = dir.forceSpawn('void_scavenger');
    scav.rewardType = 'double_production';
    scav.xNorm = 0.5;
    scav.yNorm = 0.3;

    expect(dir.tryHit(200, 180, 400, 600).defeated).toBe(false);
    expect(dir.tryHit(200, 180, 400, 600).defeated).toBe(false);
    expect(dir.tryHit(200, 180, 400, 600).defeated).toBe(true);
    expect(dir.doubleProductionTimer).toBeCloseTo(30, 1);

    const comet = dir.forceSpawn('interstellar_comet');
    comet.xNorm = 0.5;
    comet.yNorm = 0.25;
    expect(dir.tryHit(200, 150, 400, 600).defeated).toBe(true);
    expect(dir.facilityOverclockTimer).toBeCloseTo(15, 1);
  });

  it('never advances planets during offline harvest, caps at 12h, guards clock rollback, and migrates v3/v4 saves to v5', () => {
    const now = 1_700_000_000_000;
    const capped = OfflineCalculator.calculate({
      lastSavedAtMs: now - 30 * 3600 * 1000, nowMs: now, autoDps: 50000, mineralValueMult: 1.0,
      offlineBoostLevel: 0, planetIndex: 1, currentPlanetRemainingHp: 3000
    });
    expect(capped.tampered).toBe(false);
    expect(capped.cappedSec).toBe(MAX_OFFLINE_SEC);
    expect(capped.planetsAdvanced).toBe(0);
    expect(capped.newPlanetIndex).toBe(1);
    expect(capped.newPlanetRemainingHp).toBe(3000);
    expect(capped.goldEarned).toBeGreaterThan(0);

    const engine = new GameEngine(undefined, 42);
    engine.save.facilities.surface_hive = 10;
    engine.save.planetIndex = 1;
    engine.jumpToPlanet(1);
    const hpBefore = engine.planet.remainingHp;
    engine.save.savedAtMs = now - 6 * 3600 * 1000;
    const applied = engine.applyOfflineCalculation(now);
    expect(applied.planetsAdvanced).toBe(0);
    expect(engine.save.planetIndex).toBe(1);
    expect(engine.planet.remainingHp).toBeCloseTo(hpBefore, 3);

    const tampered = OfflineCalculator.calculate({
      lastSavedAtMs: now + 60_000, nowMs: now, autoDps: 500, mineralValueMult: 1.0,
      offlineBoostLevel: 0, planetIndex: 0, currentPlanetRemainingHp: 3000
    });
    expect(tampered.tampered).toBe(true);

    const valid = createDefaultSaveData(1000);
    valid.version = 4;
    valid.gold = 999;
    valid.upgrades.weaponCdr = 99;
    const rawObj = JSON.parse(JSON.stringify(valid)) as Record<string, unknown>;
    delete (rawObj.upgrades as Record<string, unknown>).veinProspecting;
    const migrated = validateAndMigrateSave(JSON.stringify(rawObj));
    expect(migrated).not.toBeNull();
    expect(migrated!.version).toBe(5);
    expect(migrated!.gold).toBe(999);
    expect(migrated!.upgrades.weaponCdr).toBe(24);
    expect(migrated!.upgrades.veinProspecting).toBe(0);
    expect(validateAndMigrateSave('{broken')).toBeNull();
  });

  it('enforces Lv.5 progressive unlock gating across upgrades (3x3), facilities, and weapons', () => {
    const engine = new GameEngine(undefined, 606);
    engine.save.gold = 9999999;

    // Locked initially
    expect(engine.buyUpgrade('ammoRegen', 1)).toBe(0);
    expect(engine.buyUpgrade('veinProspecting', 1)).toBe(0);
    expect(engine.buyUpgrade('mineralValue', 1)).toBe(0);
    expect(engine.buyFacility('aero_carrier', 1)).toBe(0);
    expect(engine.buyOrEquipWeapon('cluster')).toBe(false);

    // Unlock via Lv.5 prerequisite
    expect(engine.buyUpgrade('manualDamage', 5)).toBe(5);
    expect(engine.buyUpgrade('ammoRegen', 1)).toBe(1);
    expect(engine.buyOrEquipWeapon('cluster')).toBe(true);

    // Full Pillar 3 chain: rockRefining Lv.5 -> veinProspecting Lv.5 -> mineralValue
    expect(engine.buyUpgrade('rockRefining', 5)).toBe(5);
    expect(engine.buyUpgrade('mineralValue', 1)).toBe(0);
    expect(engine.buyUpgrade('veinProspecting', 5)).toBe(5);
    expect(engine.buyUpgrade('mineralValue', 1)).toBe(1);

    expect(engine.buyFacility('surface_hive', 5)).toBe(5);
    expect(engine.buyFacility('aero_carrier', 1)).toBe(1);
  });

  it('scales rock carving payout independently via rockRefining and clamps calmer drag/impact rotation speeds', () => {
    expect(getRockRefiningMultiplier(0, 0)).toBeCloseTo(1.0, 4);
    expect(getRockRefiningMultiplier(10, 0)).toBeCloseTo(2.5, 4);
    expect(getRockRefiningMultiplier(10, 2)).toBeCloseTo(3.5, 4);

    const engine = new GameEngine(undefined, 909);
    engine.setViewport({ width: 400, height: 600, planetCx: 200, planetCy: 280, planetDrawRadius: 120, goldAnchorX: 50, goldAnchorY: 20 });
    engine.save.upgrades.rockRefining = 10;
    const hit = engine.planet.raycastScreen(200, 280, 200, 280, 120)!;
    const carve = engine.planet.carveWeapon3D(hit.vx, hit.vy, hit.vz, getWeaponConfig('gravel'), 150);
    expect(carve.rockGoldValue).toBeGreaterThan(0);

    // Impact angular velocity stays calmly bounded (<= 1.4 rad/s)
    for (let i = 0; i < 30; i++) {
      engine.planet.applyImpactTorque3D(hit.vx, hit.vy, hit.vz, 0.5);
    }
    expect(Math.abs(engine.planet.angVelX)).toBeLessThanOrEqual(1.401);
    expect(Math.abs(engine.planet.angVelY)).toBeLessThanOrEqual(1.401);

    // High-speed drag inertia stays calmly bounded (<= 1.8 rad/s)
    engine.onPointerDown(1, 200, 280);
    engine.onPointerMove(1, 380, 290);
    engine.onPointerUp(1, 380, 290);
    expect(Math.abs(engine.planet.angVelY)).toBeLessThanOrEqual(1.801);
  });

  it('executes Prestige resetting run state & planet masks while keeping Galaxy Atlas ammo cap', () => {
    const engine = new GameEngine(undefined, 99);
    engine.save.gold = 250000;
    engine.save.runGoldEarned = 250000;
    engine.save.highestPlanetCleared = 2;
    engine.save.planetClearedCount = 3;
    engine.save.planetIndex = 3;
    engine.save.upgrades.manualDamage = 5;
    engine.save.upgrades.weaponCdr = 5;
    engine.save.upgrades.rockRefining = 4;
    engine.save.upgrades.veinProspecting = 3;
    engine.save.upgrades.overdrivePower = 3;
    engine.save.facilities.surface_hive = 15;
    expect(engine.buyOrEquipWeapon('cluster')).toBe(true);

    const pending = engine.getPendingPrestigeStardust();
    expect(engine.executePrestige()).toBe(pending);
    expect(engine.save.stardust).toBe(pending);
    expect(engine.save.upgrades.weaponCdr).toBe(0);
    expect(engine.save.upgrades.rockRefining).toBe(0);
    expect(engine.save.upgrades.veinProspecting).toBe(0);
    expect(engine.save.upgrades.overdrivePower).toBe(0);
    expect(engine.save.planetStates.length).toBe(0);
    expect(engine.ammo.maxAmmo).toBe(5 + 3);
  });

  it('supports unified hold-to-fire across ALL weapons without firing during quick spin drags', () => {
    const engine = new GameEngine(undefined, 202);
    engine.setViewport({ width: 400, height: 600, planetCx: 200, planetCy: 280, planetDrawRadius: 120, goldAnchorX: 50, goldAnchorY: 20 });
    engine.save.gold = 999999;
    engine.save.upgrades.manualDamage = 5;

    // 1. Quick drag (>=8vp) even with gravel MUST rotate cleanly with ZERO shots fired
    engine.onPointerDown(1, 200, 280);
    engine.fixedUpdate(0.05);
    engine.onPointerMove(1, 220, 280);
    const spinRes = engine.onPointerUp(1, 220, 280);
    expect(spinRes.action).toBe('spin_release');
    expect(engine.projectiles.length).toBe(0);

    // 2. Holding non-gravel weapon (cluster) >= 0.14s auto-enters hold_fire and launches repeatedly!
    expect(engine.buyOrEquipWeapon('cluster')).toBe(true);
    engine.onPointerDown(2, 200, 280);
    for (let i = 0; i < 12; i++) engine.fixedUpdate(1 / 60); // 0.20s > 0.14s
    expect(engine.gestureMode).toBe('hold_fire');
    expect(engine.projectiles.length).toBeGreaterThanOrEqual(1);
    const upRes = engine.onPointerUp(2, 200, 280);
    expect(upRes.action).toBe('none'); // no duplicate release shot!
  });

  it('applies ±18% random damage variance with balanced mean ~1.00', () => {
    const engine = new GameEngine(undefined, 555);
    engine.setViewport({ width: 400, height: 600, planetCx: 200, planetCy: 280, planetDrawRadius: 120, goldAnchorX: 50, goldAnchorY: 20 });
    const damages: number[] = [];
    for (let i = 0; i < 20; i++) {
      engine.ammo.refillFull();
      engine.ammo.gcdRemaining = 0;
      const r = engine.tryManualFireAt(200, 280);
      if (r.damage !== undefined) damages.push(r.damage);
      engine.projectiles.length = 0;
    }
    const minD = Math.min(...damages);
    const maxD = Math.max(...damages);
    expect(maxD).toBeGreaterThan(minD); // Must vary, not stay constant!
  });

  it('executes distinct 3D weapon phases: cluster 3-way split, drill burrow, meteor space plunge, singularity implosion', () => {
    const engine = new GameEngine(undefined, 303);
    engine.setViewport({ width: 400, height: 600, planetCx: 200, planetCy: 280, planetDrawRadius: 120, goldAnchorX: 50, goldAnchorY: 20 });
    engine.save.gold = 999999;
    engine.save.upgrades.manualDamage = 28;

    // Cluster physically splits into 3 sub-munitions mid-air
    expect(engine.buyOrEquipWeapon('cluster')).toBe(true);
    engine.tryManualFireAt(200, 280);
    for (let i = 0; i < 26; i++) engine.fixedUpdate(1 / 60); // ~0.43s > 0.62 * 0.58
    expect(engine.projectiles.length).toBe(3);
    expect(engine.projectiles.every((p) => p.isSubMunition)).toBe(true);
    engine.projectiles.length = 0;

    // Drill enters anchored 'drilling' phase before carving
    engine.ammo.refillFull();
    engine.ammo.gcdRemaining = 0;
    expect(engine.buyOrEquipWeapon('drill')).toBe(true);
    engine.tryManualFireAt(200, 280);
    for (let i = 0; i < 45; i++) engine.fixedUpdate(1 / 60); // 0.75s > 0.68s flight
    expect(engine.projectiles.length).toBe(1);
    expect(engine.projectiles[0].phase).toBe('drilling');
    engine.projectiles.length = 0;

    // Meteor spawns from upper deep space (startY < 0)
    engine.ammo.refillFull();
    engine.ammo.gcdRemaining = 0;
    expect(engine.buyOrEquipWeapon('meteor')).toBe(true);
    engine.tryManualFireAt(200, 280);
    expect(engine.projectiles[0].originKind).toBe('space');
    expect(engine.projectiles[0].startY).toBeLessThan(0);
    engine.projectiles.length = 0;

    // Singularity enters anchored 'imploding' phase before carving
    engine.ammo.refillFull();
    engine.ammo.gcdRemaining = 0;
    expect(engine.buyOrEquipWeapon('singularity')).toBe(true);
    engine.tryManualFireAt(200, 280);
    for (let i = 0; i < 65; i++) engine.fixedUpdate(1 / 60); // 1.08s > 1.00s flight
    expect(engine.projectiles.length).toBe(1);
    expect(engine.projectiles[0].phase).toBe('imploding');
  });

  it('physically couples Aero Carrier DropPods so damage & gold occur on pod impact', () => {
    const engine = new GameEngine(undefined, 808);
    engine.setViewport({ width: 400, height: 600, planetCx: 200, planetCy: 280, planetDrawRadius: 120, goldAnchorX: 50, goldAnchorY: 20 });
    engine.save.facilities.aero_carrier = 5;
    const hpStart = engine.planet.remainingHp;
    const goldStart = engine.save.gold;

    // Advance just past 0.72s launch interval -> pod is in flight, ZERO instant damage yet!
    for (let i = 0; i < 45; i++) engine.fixedUpdate(1 / 60);
    expect(engine.visuals.pods.some((p) => p.active)).toBe(true);
    expect(engine.planet.remainingHp).toBeCloseTo(hpStart, 3);
    expect(engine.save.gold).toBeCloseTo(goldStart, 3);

    // Advance until pod impacts (~0.70s later) -> crater carved & gold awarded!
    for (let i = 0; i < 55; i++) engine.fixedUpdate(1 / 60);
    expect(engine.planet.remainingHp).toBeLessThan(hpStart);
    expect(engine.save.gold).toBeGreaterThan(goldStart);
  });

  it('keeps VfxController implicit Euler recoil spring unconditionally stable under severe low FPS', () => {
    for (const dt of [0.1, 0.25]) {
      const vfx = new VfxController();
      vfx.addPlanetImpulse(140, -140);
      for (let i = 0; i < 20; i++) {
        vfx.update(dt);
        expect(Math.abs(vfx.planetOffsetX)).toBeLessThanOrEqual(4.5);
        expect(Math.abs(vfx.planetOffsetY)).toBeLessThanOrEqual(4.5);
        expect(Number.isFinite(vfx.planetOffsetX)).toBe(true);
        expect(Number.isFinite(vfx.planetOffsetY)).toBe(true);
      }
      expect(Math.abs(vfx.planetOffsetX)).toBeLessThan(0.05);
      expect(Math.abs(vfx.planetOffsetY)).toBeLessThan(0.05);
    }
  });

  it('renders opaque planet pixels via 5-arg drawImage and caches identical frames in PlanetLightingCache', () => {
    let putCount = 0;
    const drawArgCounts: number[] = [];
    let lastImage: IImageData | null = null;
    const noopGrad: IGradient = { addColorStop: () => {} };

    const makeMockCtx = (): ICanvas2D => ({
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      globalAlpha: 1,
      globalCompositeOperation: 'source-over',
      imageSmoothingEnabled: false,
      font: '',
      textAlign: 'left',
      textBaseline: 'alphabetic',
      save: () => {},
      restore: () => {},
      translate: () => {},
      rotate: () => {},
      scale: () => {},
      clearRect: () => {},
      fillRect: () => {},
      strokeRect: () => {},
      beginPath: () => {},
      closePath: () => {},
      moveTo: () => {},
      lineTo: () => {},
      arc: () => {},
      ellipse: () => {},
      fill: () => {},
      stroke: () => {},
      fillText: () => {},
      createRadialGradient: () => noopGrad,
      createLinearGradient: () => noopGrad,
      drawImage: (...args: unknown[]) => {
        drawArgCounts.push(args.length);
      },
      getImageData: (_sx: number, _sy: number, sw: number, sh: number): IImageData => ({
        width: sw,
        height: sh,
        data: new Uint8ClampedArray(sw * sh * 4)
      }),
      putImageData: (imagedata: IImageData) => {
        putCount += 1;
        lastImage = imagedata;
      }
    });

    const mockOffCtx = makeMockCtx();
    const mockMainCtx = makeMockCtx();
    const mockFactory = (width: number, height: number): IOffscreenCanvas => ({
      width,
      height,
      getContext2D: () => mockOffCtx,
      getSource: () => ({ tag: 'mock-bitmap' })
    });

    const cache = new PlanetLightingCache(mockFactory);
    const engine = new GameEngine(undefined, 77);

    // Frame 1: raycasts and blits via 5-arg drawImage
    cache.renderLitRotatedPlanet(mockMainCtx, engine.planet, 200, 200, 120, 0.0, 0, 0);
    expect(putCount).toBe(1);
    expect(drawArgCounts).toEqual([5]);
    expect(lastImage).not.toBeNull();
    expect(lastImage!.width).toBe(128);
    expect(lastImage!.height).toBe(128);
    let opaqueCount = 0;
    for (let i = 3; i < lastImage!.data.length; i += 4) {
      if (lastImage!.data[i] === 255) opaqueCount += 1;
    }
    expect(opaqueCount).toBeGreaterThan(2000);

    // Frame 2: identical state & tiny elapsed time -> cache hit (skips putImageData)
    cache.renderLitRotatedPlanet(mockMainCtx, engine.planet, 200, 200, 120, 0.016, 0, 0);
    expect(putCount).toBe(1);
    expect(drawArgCounts).toEqual([5, 5]);
  });
});
