import { describe, expect, it } from 'vitest';
import { getPlanetConfig } from '@core/config/PlanetsConfig';
import { WEAPONS_CONFIG, getWeaponConfig } from '@core/config/WeaponsConfig';
import {
  CORE_VOXEL_RADIUS,
  MAT_ROCK_A,
  MAT_VACUUM,
  PlanetPixelBody,
  VOXEL_DIM,
  VOXEL_HALF,
  isCoreMaterial,
  isMantleMaterial,
  voxelIndex
} from '@core/model/PlanetPixelBody';

describe('3D Voxel PlanetPixelBody (64x64x64)', () => {
  it('generates an intact 3D sphere hiding inner mantle/core with conserved HP and gold', () => {
    const cfg = getPlanetConfig(0);
    const body = new PlanetPixelBody(cfg);

    expect(body.dim).toBe(VOXEL_DIM);
    expect(body.materialGrid.length).toBe(VOXEL_DIM * VOXEL_DIM * VOXEL_DIM);
    expect(body.initialTotalVoxels).toBeGreaterThan(95000);
    expect(body.initialCoreVoxels).toBeGreaterThan(1800);

    // Every initial raycast onto the undamaged sphere must hit EXTERIOR crust/ocean/ice, NOT mantle or core!
    const centerHit = body.raycastScreen(200, 200, 200, 200, 120);
    expect(centerHit).not.toBeNull();
    expect(isCoreMaterial(centerHit!.material)).toBe(false);
    expect(isMantleMaterial(centerHit!.material)).toBe(false);

    let hpSum = 0;
    let goldSum = 0;
    for (let i = 0; i < body.initialSolidIndices.length; i++) {
      const idx = body.initialSolidIndices[i];
      hpSum += body.hpGrid[idx];
      goldSum += body.goldWeightGrid[idx];
    }
    expect(hpSum).toBeCloseTo(cfg.totalHp, 1);
    expect(goldSum + body.coreBonusGold).toBeCloseTo(cfg.totalGold, 1);
  });

  it('supports 3D quaternion trackball rotation and screen raycast round-trip', () => {
    const body = new PlanetPixelBody(getPlanetConfig(0));
    body.applyTrackballDrag(55, -35, 120);
    const hit = body.raycastScreen(215, 190, 200, 200, 120);
    expect(hit).not.toBeNull();
    const projected = body.localToWorld3D(hit!.vx, hit!.vy, hit!.vz, 200, 200, 120);
    expect(projected.x).toBeCloseTo(215, -1);
    expect(projected.y).toBeCloseTo(190, -1);
    expect(projected.visibleFront).toBe(true);
  });

  it('carves 3D volumetric craters for all 5 weapons while conserving damage energy', () => {
    for (const weapon of WEAPONS_CONFIG) {
      const body = new PlanetPixelBody(getPlanetConfig(0));
      const hit = body.raycastScreen(200, 200, 200, 200, 120)!;
      const budget = 350;
      const res = body.carveWeapon3D(hit.vx, hit.vy, hit.vz, weapon, budget);
      expect(res.voxelsRemoved + res.voxelsDamaged).toBeGreaterThan(0);
      expect(res.hpRemoved).toBeLessThanOrEqual(budget + 1e-3);
    }

    // Drill bores deeper straight toward core exposing deeper layers
    const drillBody = new PlanetPixelBody(getPlanetConfig(0));
    const hit = drillBody.raycastScreen(200, 200, 200, 200, 120)!;
    const drillRes = drillBody.carveWeapon3D(hit.vx, hit.vy, hit.vz, getWeaponConfig('drill'), 2500);
    expect(drillRes.voxelsRemoved).toBeGreaterThan(150);
    expect(drillRes.hitRock || drillRes.hitMantle).toBe(true);

    // Energy conservation on opening gravel shots: 13 dmg conserves >= 90% and 5-shot volley yields >= 18 gold
    const openerBody = new PlanetPixelBody(getPlanetConfig(0), 0);
    const shot1Hit = openerBody.raycastScreen(200, 200, 200, 200, 120)!;
    const shot1 = openerBody.carveWeapon3D(shot1Hit.vx, shot1Hit.vy, shot1Hit.vz, getWeaponConfig('gravel'), 13);
    expect(shot1.hpRemoved).toBeGreaterThanOrEqual(13 * 0.9);
    let volleyGold = shot1.goldValue;
    for (let s = 0; s < 4; s++) {
      const h = openerBody.raycastScreen(200, 200, 200, 200, 120)!;
      volleyGold += openerBody.carveWeapon3D(h.vx, h.vy, h.vz, getWeaponConfig('gravel'), 13).goldValue;
    }
    expect(volleyGold).toBeGreaterThanOrEqual(18);
  });

  it('detaches isolated floating 3D voxels', () => {
    const body = new PlanetPixelBody(getPlanetConfig(0));
    for (let z = 54; z <= 62; z++) {
      for (let y = 28; y <= 36; y++) {
        for (let x = 28; x <= 36; x++) {
          const idx = voxelIndex(x, y, z);
          body.materialGrid[idx] = MAT_VACUUM;
          body.hpGrid[idx] = 0;
          body.goldWeightGrid[idx] = 0;
        }
      }
    }
    const isoIdx = voxelIndex(32, 32, 58);
    body.materialGrid[isoIdx] = MAT_ROCK_A;
    body.hpGrid[isoIdx] = 3;
    body.goldWeightGrid[isoIdx] = 1;

    const dummy = {
      voxelsRemoved: 0, voxelsDamaged: 0, hpRemoved: 0, goldValue: 0,
      rockGoldValue: 0, mineralGoldValue: 0, rockVoxelsRemoved: 0, mineralVoxelsRemoved: 0,
      sampleColorRgb: 0, hitCore: false, hitMantle: false, hitRock: false,
      hitGem: false, newlyExposedLayers: [], detached: []
    };
    const count = body.cleanupFloatingVoxels3D(28, 28, 54, 36, 36, 62, dummy);
    expect(count).toBe(1);
    expect(body.materialGrid[isoIdx]).toBe(MAT_VACUUM);
  });

  it('triggers dual-condition core shatter at 80% core OR 75% total', () => {
    const bodyA = new PlanetPixelBody(getPlanetConfig(0));
    let removed = 0;
    const needed = Math.ceil(bodyA.initialCoreVoxels * 0.81);
    for (let z = VOXEL_HALF - CORE_VOXEL_RADIUS - 1; z <= VOXEL_HALF + CORE_VOXEL_RADIUS + 1 && removed < needed; z++) {
      for (let y = VOXEL_HALF - CORE_VOXEL_RADIUS - 1; y <= VOXEL_HALF + CORE_VOXEL_RADIUS + 1 && removed < needed; y++) {
        for (let x = VOXEL_HALF - CORE_VOXEL_RADIUS - 1; x <= VOXEL_HALF + CORE_VOXEL_RADIUS + 1 && removed < needed; x++) {
          const dx = x - (VOXEL_HALF - 0.5);
          const dy = y - (VOXEL_HALF - 0.5);
          const dz = z - (VOXEL_HALF - 0.5);
          if (dx * dx + dy * dy + dz * dz <= CORE_VOXEL_RADIUS * CORE_VOXEL_RADIUS) {
            const idx = voxelIndex(x, y, z);
            if (bodyA.materialGrid[idx] !== MAT_VACUUM) {
              bodyA.materialGrid[idx] = MAT_VACUUM;
              bodyA.aliveCoreVoxels -= 1;
              bodyA.aliveTotalVoxels -= 1;
              removed += 1;
            }
          }
        }
      }
    }
    expect(bodyA.checkCoreShatterTrigger()).toBe('core_80');
    const shatter = bodyA.shatterAllRemaining('core_80');
    expect(bodyA.aliveTotalVoxels).toBe(0);
    const expectedBonus = bodyA.config.totalGold - bodyA.config.totalGold / (1 + bodyA.config.coreBonusRatio);
    expect(shatter.coreBonusGold).toBeCloseTo(expectedBonus, 1);

    const bodyB = new PlanetPixelBody(getPlanetConfig(0));
    bodyB.aliveTotalVoxels = Math.floor(bodyB.initialTotalVoxels * 0.24);
    expect(bodyB.checkCoreShatterTrigger()).toBe('total_75');
  });

  it('round-trips compact RLE carved masks with exact voxel & destruction % fidelity', () => {
    const body = new PlanetPixelBody(getPlanetConfig(0));
    const hit = body.raycastScreen(200, 200, 200, 200, 120)!;
    body.carveWeapon3D(hit.vx, hit.vy, hit.vz, getWeaponConfig('meteor'), 900);
    const aliveBefore = body.aliveTotalVoxels;
    const pctBefore = body.getTotalDestroyedRatio();
    const rle = body.exportCarvedMaskRle();
    expect(rle.length).toBeGreaterThan(4);

    const restored = new PlanetPixelBody(getPlanetConfig(0));
    restored.applyCarvedMaskRle(rle);
    expect(restored.aliveTotalVoxels).toBe(aliveBefore);
    expect(restored.getTotalDestroyedRatio()).toBeCloseTo(pctBefore, 6);
    expect(restored.getMaterialAt(hit.vx, hit.vy, hit.vz)).toBe(MAT_VACUUM);
  });

  it('spawns 2 surface weakpoints and relocates when hit', () => {
    const body = new PlanetPixelBody(getPlanetConfig(0));
    expect(body.weakpoints.length).toBe(2);
    const wp = body.weakpoints[0];
    const oldX = wp.vx, oldY = wp.vy, oldZ = wp.vz;
    expect(body.checkWeakpointHit(oldX, oldY, oldZ)).toBe(true);
    const moved = body.weakpoints[0];
    expect(moved.vx !== oldX || moved.vy !== oldY || moved.vz !== oldZ).toBe(true);
  });

  it('aligns raycastInwardLocal and findDeepestFacingVoxelLocal with 3D directions and yields richer gold/HP in deep layers', () => {
    const body = new PlanetPixelBody(getPlanetConfig(0));
    const hitPosX = body.raycastInwardLocal(1, 0, 0);
    expect(hitPosX).not.toBeNull();
    expect(hitPosX!.x).toBeGreaterThan(VOXEL_HALF + 18);
    expect(Math.abs(hitPosX!.y - (VOXEL_HALF - 0.5))).toBeLessThanOrEqual(1);
    expect(Math.abs(hitPosX!.z - (VOXEL_HALF - 0.5))).toBeLessThanOrEqual(1);

    const surfaceR = body.getSurfaceRadiusAtLocalDir(1, 0, 0);
    expect(surfaceR).toBeGreaterThan(24);

    // Measure gold-per-HP ratio across outer topsoil vs gem pockets vs core
    let topHp = 0, topGold = 0, coreHp = 0, coreGold = 0, gemHp = 0, gemGold = 0;
    for (let i = 0; i < body.initialSolidIndices.length; i++) {
      const idx = body.initialSolidIndices[i];
      const mat = body.materialGrid[idx];
      if (mat === 1 || mat === 2) { topHp += body.hpGrid[idx]; topGold += body.goldWeightGrid[idx]; }
      else if (mat === 5 || mat === 6) { gemHp += body.hpGrid[idx]; gemGold += body.goldWeightGrid[idx]; }
      else if (mat === 9 || mat === 10) { coreHp += body.hpGrid[idx]; coreGold += body.goldWeightGrid[idx]; }
    }
    expect(topHp).toBeGreaterThan(0);
    expect(gemHp).toBeGreaterThan(0);
    expect(coreHp).toBeGreaterThan(0);
    expect(coreGold / coreHp).toBeGreaterThan((topGold / topHp) * 2.0);
    expect(gemGold / gemHp).toBeGreaterThan((topGold / topHp) * 3.0);

    // Tunnel from +X inward and verify findDeepestFacingVoxelLocal lands on the inner exposed side
    const deepBefore = body.findDeepestFacingVoxelLocal(1, 0, 0)!;
    expect(deepBefore.x).toBeGreaterThanOrEqual(VOXEL_HALF - 1);
    for (let x = VOXEL_HALF; x <= 60; x++) {
      const idx = voxelIndex(x, VOXEL_HALF, VOXEL_HALF);
      body.materialGrid[idx] = MAT_VACUUM;
    }
    const rAfter = body.getSurfaceRadiusAtLocalDir(1, 0, 0);
    expect(rAfter).toBeLessThan(surfaceR);
  });

  it('keeps initial Lv.0 surface outcrops restrained and clean, scales veins with veinProspecting, and conserves rock/mineral payouts', () => {
    const body0 = new PlanetPixelBody(getPlanetConfig(0), 0);
    let shallowGems0 = 0;
    let exteriorCount = 0;
    let midGems0 = 0;
    let deepGems0 = 0;
    let totalGems0 = 0;
    for (let i = 0; i < body0.initialSolidIndices.length; i++) {
      const idx = body0.initialSolidIndices[i];
      const mat = body0.materialGrid[idx];
      const x = idx & 63;
      const y = (idx >>> 6) & 63;
      const z = idx >>> 12;
      const dx = x - (VOXEL_HALF - 0.5);
      const dy = y - (VOXEL_HALF - 0.5);
      const dz = z - (VOXEL_HALF - 0.5);
      const r = Math.sqrt(dx * dx + dy * dy + dz * dz);
      if (r > 24) exteriorCount += 1;
      if (mat !== 5 && mat !== 6) continue;
      totalGems0 += 1;
      if (r > 24) shallowGems0 += 1;
      else if (r > 16) midGems0 += 1;
      else if (r > 8) deepGems0 += 1;
    }
    const shallowPct0 = (shallowGems0 / Math.max(1, exteriorCount)) * 100;
    expect(shallowGems0).toBeGreaterThan(0);
    expect(shallowPct0).toBeLessThan(3.5);
    expect(midGems0).toBeGreaterThan(150);
    expect(deepGems0).toBeGreaterThan(150);

    // Higher veinProspecting density yields richer internal & surface veins while staying visually restrained
    const body12 = new PlanetPixelBody(getPlanetConfig(0), 12);
    let shallowGems12 = 0;
    let totalGems12 = 0;
    for (let i = 0; i < body12.initialSolidIndices.length; i++) {
      const idx = body12.initialSolidIndices[i];
      const mat = body12.materialGrid[idx];
      if (mat !== 5 && mat !== 6) continue;
      totalGems12 += 1;
      const x = idx & 63;
      const y = (idx >>> 6) & 63;
      const z = idx >>> 12;
      const dx = x - (VOXEL_HALF - 0.5);
      const dy = y - (VOXEL_HALF - 0.5);
      const dz = z - (VOXEL_HALF - 0.5);
      if (Math.sqrt(dx * dx + dy * dy + dz * dz) > 24) shallowGems12 += 1;
    }
    expect(totalGems12).toBeGreaterThan(totalGems0);
    expect((shallowGems12 / Math.max(1, exteriorCount)) * 100).toBeLessThan(7.0);

    // In-flight prospecting converts subsurface rock/mantle clusters and marks grid dirty
    const verBefore = body0.dirtyVersion;
    const prospected = body0.prospectSubsurfaceVein(4);
    expect(prospected).toBeGreaterThan(0);
    expect(body0.dirtyVersion).toBeGreaterThan(verBefore);

    const hit = body0.raycastScreen(200, 200, 200, 200, 120)!;
    const carve = body0.carveWeapon3D(hit.vx, hit.vy, hit.vz, getWeaponConfig('drill'), 2200);
    expect(carve.voxelsRemoved).toBeGreaterThan(0);
    expect(carve.rockGoldValue + carve.mineralGoldValue).toBeCloseTo(carve.goldValue, 6);
    expect(carve.rockVoxelsRemoved + carve.mineralVoxelsRemoved).toBe(carve.voxelsRemoved);
  });
});
