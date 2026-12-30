import { describe, expect, it } from 'vitest';
import { HudSnapshot } from '@core/model/GameState';
import { PlanetPixelBody } from '@core/model/PlanetPixelBody';
import { GameEngine } from '@core/simulation/GameEngine';
import { PlanetLightingCache } from '@render/PlanetLightingCache';
import { getQualityProfile } from '@render/RenderQuality';
import { ICanvas2D, IGradient, IImageData, IOffscreenCanvas } from '@render/RenderTypes';

function createMockCanvasFactory(): {
  mainCtx: ICanvas2D;
  factory: (width: number, height: number) => IOffscreenCanvas;
  getLastImage: () => IImageData | null;
  getSmoothingDuringDraw: () => boolean | null;
} {
  let lastImage: IImageData | null = null;
  let smoothingDuringDraw: boolean | null = null;
  const noopGrad: IGradient = { addColorStop: () => {} };
  const makeCtx = (recordDrawSmoothing: boolean): ICanvas2D => {
    const ctx: ICanvas2D = {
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
      drawImage: () => {
        if (recordDrawSmoothing) {
          smoothingDuringDraw = ctx.imageSmoothingEnabled;
        }
      },
      getImageData: (_sx: number, _sy: number, sw: number, sh: number): IImageData => ({
        width: sw,
        height: sh,
        data: new Uint8ClampedArray(sw * sh * 4)
      }),
      putImageData: (img: IImageData) => {
        lastImage = img;
      }
    };
    return ctx;
  };
  const offCtx = makeCtx(false);
  const mainCtx = makeCtx(true);
  return {
    mainCtx,
    factory: (width: number, height: number): IOffscreenCanvas => ({
      width,
      height,
      getContext2D: () => offCtx,
      getSource: () => ({ tag: 'mock-bitmap' })
    }),
    getLastImage: () => lastImage,
    getSmoothingDuringDraw: () => smoothingDuringDraw
  };
}

function lumaAt(data: Uint8ClampedArray, w: number, x: number, y: number): number {
  const off = (y * w + x) * 4;
  return 0.2126 * data[off] + 0.7152 * data[off + 1] + 0.0722 * data[off + 2];
}

function meanRegionLuma(img: IImageData, x0: number, y0: number, x1: number, y1: number): number {
  let sum = 0;
  let count = 0;
  for (let y = Math.max(0, y0); y <= Math.min(img.height - 1, y1); y++) {
    for (let x = Math.max(0, x0); x <= Math.min(img.width - 1, x1); x++) {
      const a = img.data[(y * img.width + x) * 4 + 3];
      if (a === 255) {
        sum += lumaAt(img.data, img.width, x, y);
        count += 1;
      }
    }
  }
  return count > 0 ? sum / count : 0;
}

describe('Live HUD reactivity, overdrive lifecycle, all button flows, and 3D depth shading', () => {
  it('propagates deferred-boot HUD snapshots live through shot, regen, overdrive charge, trigger, decay, and re-charge', () => {
    const engine = new GameEngine(undefined, 987654321, true);
    while (engine.stepInitialPlanetLoad(6) < 1) {
      // finish deferred boot load
    }
    engine.setViewport({
      width: 400,
      height: 600,
      planetCx: 200,
      planetCy: 280,
      planetDrawRadius: 120,
      goldAnchorX: 50,
      goldAnchorY: 20
    });

    const snapshots: HudSnapshot[] = [];
    const unsub = engine.onHudUpdate((snap) => snapshots.push(snap));
    expect(snapshots.length).toBe(1);
    expect(snapshots[0].gold).toBe(0);
    expect(snapshots[0].overdriveCharge).toBe(0);
    expect(snapshots[0].ammoFull).toBe(5);

    // Tap to launch shot & advance past impact
    engine.onPointerDown(1, 200, 280);
    const res = engine.onPointerUp(1, 200, 280);
    expect(res.action).toBe('projectile_launched');
    expect(snapshots[snapshots.length - 1].ammoFull).toBe(4);

    for (let i = 0; i < 45; i++) {
      engine.stepFrame(1 / 60);
    }
    const afterImpact = snapshots[snapshots.length - 1];
    expect(afterImpact.gold).toBeGreaterThan(0);
    expect(afterImpact.overdriveCharge).toBeGreaterThan(0);
    expect(afterImpact.totalDestroyedPct).toBeGreaterThan(0);

    // Verify full charge -> auto-trigger -> active countdown -> re-charge
    engine.overdriveCharge = 99;
    engine.ammo.refillFull();
    engine.ammo.gcdRemaining = 0;
    engine.tryManualFireAt(200, 280);
    for (let i = 0; i < 45; i++) {
      engine.stepFrame(1 / 60);
    }
    const duringOver = snapshots[snapshots.length - 1];
    expect(duringOver.overdriveActiveSec).toBeGreaterThan(4.5);
    expect(duringOver.overdriveCharge).toBe(0);

    // Wait for overdrive duration (~6s) to expire
    for (let i = 0; i < 420; i++) {
      engine.stepFrame(1 / 60);
    }
    expect(snapshots[snapshots.length - 1].overdriveActiveSec).toBe(0);

    // Next impact charges cleanly again
    engine.ammo.refillFull();
    engine.ammo.gcdRemaining = 0;
    engine.tryManualFireAt(200, 280);
    for (let i = 0; i < 45; i++) {
      engine.stepFrame(1 / 60);
    }
    expect(snapshots[snapshots.length - 1].overdriveCharge).toBeGreaterThan(0);
    unsub();
  });

  it('exercises all UI button actions end-to-end (SFX, Atlas, Facilities, 3-pillar Upgrades, Weapons, Prestige)', () => {
    const engine = new GameEngine(undefined, 24680);
    engine.setViewport({
      width: 400,
      height: 600,
      planetCx: 200,
      planetCy: 280,
      planetDrawRadius: 120,
      goldAnchorX: 50,
      goldAnchorY: 20
    });
    let latest!: HudSnapshot;
    const unsub = engine.onHudUpdate((s) => {
      latest = s;
    });

    // 1. SFX toggle button
    const prevSfx = latest.sfxEnabled;
    engine.toggleSfx();
    expect(latest.sfxEnabled).toBe(!prevSfx);
    engine.toggleSfx();
    expect(latest.sfxEnabled).toBe(prevSfx);

    // 2. Facility affordance gating + +1 / +10 + Lv.5 aero_carrier unlock
    expect(latest.facilities[0].canAfford1).toBe(false);
    engine.save.gold = 10_000_000;
    engine.save.runGoldEarned = 10_000_000;
    engine.notifyHudNow();
    expect(latest.facilities[0].canAfford1).toBe(true);
    expect(latest.facilities[0].canAfford10).toBe(true);
    expect(engine.buyFacility('surface_hive', 1)).toBe(1);
    expect(latest.facilities[0].level).toBe(1);
    expect(latest.facilities[0].dps).toBeGreaterThan(0);
    expect(latest.facilities[0].visualCount).toBe(1);
    expect(engine.buyFacility('surface_hive', 10)).toBe(10);
    expect(latest.facilities[0].level).toBe(11);
    expect(latest.facilities[1].prereqMet).toBe(true);
    expect(engine.buyFacility('aero_carrier', 1)).toBe(1);

    // 3. All 3 upgrade pillars + near-cap partial bulk buy reaching MAX
    expect(engine.buyUpgrade('manualDamage', 5)).toBe(5);
    expect(engine.buyUpgrade('ammoRegen', 5)).toBe(5);
    expect(engine.buyUpgrade('weaponCdr', 10)).toBe(10);
    expect(engine.buyUpgrade('weaponCdr', 10)).toBe(10);
    const cdrItem = latest.upgrades.find((u) => u.id === 'weaponCdr')!;
    expect(cdrItem.buy10Count).toBe(4);
    expect(engine.buyUpgrade('weaponCdr', cdrItem.buy10Count)).toBe(4);
    expect(latest.upgrades.find((u) => u.id === 'weaponCdr')!.level).toBe(24);
    expect(latest.upgrades.find((u) => u.id === 'weaponCdr')!.canAfford1).toBe(false);

    expect(engine.buyUpgrade('critChance', 5)).toBe(5);
    expect(engine.buyUpgrade('critMultiplier', 5)).toBe(5);
    expect(engine.buyUpgrade('overdrivePower', 1)).toBe(1);

    expect(engine.buyUpgrade('rockRefining', 5)).toBe(5);
    expect(engine.buyUpgrade('veinProspecting', 5)).toBe(5);
    expect(engine.buyUpgrade('mineralValue', 1)).toBe(1);

    // 4. Weapon hotbar & drawer unlock/equip/switch
    expect(engine.buyOrEquipWeapon('cluster')).toBe(true);
    expect(latest.equippedWeapon).toBe('cluster');
    expect(engine.buyOrEquipWeapon('gravel')).toBe(true);
    expect(latest.equippedWeapon).toBe('gravel');

    // 5. Atlas planet switch preserving progress
    engine.tryManualFireAt(200, 280);
    for (let i = 0; i < 45; i++) engine.fixedUpdate(1 / 60);
    engine.notifyHudNow();
    const p0Destroyed = latest.totalDestroyedPct;
    expect(p0Destroyed).toBeGreaterThan(0);
    engine.jumpToPlanet(1);
    expect(latest.planetIndex).toBe(1);
    engine.jumpToPlanet(0);
    expect(latest.planetIndex).toBe(0);
    expect(latest.totalDestroyedPct).toBeCloseTo(p0Destroyed, 4);

    // 6. Prestige threshold (<100K blocked vs >=100K granted) & prestige tech buy
    const smallEngine = new GameEngine(undefined, 111);
    smallEngine.save.runGoldEarned = 50_000;
    expect(smallEngine.executePrestige()).toBe(0);

    expect(latest.prestigePending).toBeGreaterThan(0);
    const earnedDust = engine.executePrestige();
    expect(earnedDust).toBeGreaterThan(0);
    expect(latest.stardust).toBe(earnedDust);
    expect(engine.buyPrestigeTech('overdriveCore')).toBe(true);
    expect(latest.prestigeTechs.find((t) => t.id === 'overdriveCore')!.level).toBe(1);
    expect(latest.stardust).toBeLessThan(earnedDust);
    unsub();
  });

  it('maintains strong 3D spherical terminator contrast, integer-resonant resolution tiers, crater depth relief, and smooth rotation', () => {
    expect(getQualityProfile('high').planetRenderSize).toBe(176);
    expect(getQualityProfile('balanced').planetRenderSize).toBe(128);
    expect(getQualityProfile('performance').planetRenderSize).toBe(120);

    const mock = createMockCanvasFactory();
    const cache = new PlanetLightingCache(mock.factory);
    const engine = new GameEngine(undefined, 777);

    // Render intact sphere at default 128x128
    cache.renderLitRotatedPlanet(mock.mainCtx, engine.planet, 200, 200, 120, 0.0, 0, 0);
    const intact = mock.getLastImage()!;
    expect(intact.width).toBe(128);
    expect(intact.height).toBe(128);
    const intactSnapshot: IImageData = {
      width: intact.width,
      height: intact.height,
      data: new Uint8ClampedArray(intact.data)
    };

    const sunlitLuma = meanRegionLuma(intactSnapshot, 27, 27, 54, 54);
    const shadowLuma = meanRegionLuma(intactSnapshot, 74, 74, 101, 101);
    expect(sunlitLuma).toBeGreaterThan(0);
    expect(shadowLuma).toBeGreaterThan(0);
    expect(sunlitLuma / shadowLuma).toBeGreaterThanOrEqual(1.55);

    // Carve a controlled deep crater on the front face (radius 6, no supernova)
    const frontHit = engine.planet.raycastInwardLocal(0, 0, 1)!;
    engine.planet.carveAutoDamage3D(frontHit.x, frontHit.y, frontHit.z, 6.0, 5000);
    expect(engine.planet.checkCoreShatterTrigger()).toBeNull();
    cache.renderLitRotatedPlanet(mock.mainCtx, engine.planet, 200, 200, 120, 0.05, 0, 0);
    const carved = mock.getLastImage()!;
    const carvedSnapshot: IImageData = {
      width: carved.width,
      height: carved.height,
      data: new Uint8ClampedArray(carved.data)
    };

    // Measure luminance inside front-center crater region vs intact sunlit crust
    const craterRegion = { x0: 52, y0: 52, x1: 76, y1: 76 };
    let diffPixels = 0;
    let minCraterLuma = 999;
    let maxCraterLuma = 0;
    for (let y = craterRegion.y0; y <= craterRegion.y1; y++) {
      for (let x = craterRegion.x0; x <= craterRegion.x1; x++) {
        const off = (y * carvedSnapshot.width + x) * 4;
        if (carvedSnapshot.data[off + 3] === 255) {
          const lCarved = lumaAt(carvedSnapshot.data, carvedSnapshot.width, x, y);
          const lIntact = lumaAt(intactSnapshot.data, intactSnapshot.width, x, y);
          if (Math.abs(lCarved - lIntact) > 4) diffPixels += 1;
          if (lCarved < minCraterLuma) minCraterLuma = lCarved;
          if (lCarved > maxCraterLuma) maxCraterLuma = lCarved;
        }
      }
    }
    expect(diffPixels).toBeGreaterThan(20);
    expect(maxCraterLuma - minCraterLuma).toBeGreaterThan(35);

    // Verify rotation actually re-rasterizes changed pixels while keeping global luminance stable
    const beforeMean = meanRegionLuma(carvedSnapshot, 0, 0, 127, 127);
    engine.planet.applyTrackballDrag(4, 2, 120);
    cache.renderLitRotatedPlanet(mock.mainCtx, engine.planet, 200, 200, 120, 0.10, 0, 0);
    const rotated = mock.getLastImage()!;
    let changedPixels = 0;
    for (let i = 0; i < rotated.data.length; i += 4) {
      if (
        Math.abs(rotated.data[i] - carvedSnapshot.data[i]) > 2 ||
        Math.abs(rotated.data[i + 1] - carvedSnapshot.data[i + 1]) > 2 ||
        Math.abs(rotated.data[i + 2] - carvedSnapshot.data[i + 2]) > 2
      ) {
        changedPixels += 1;
      }
    }
    expect(changedPixels).toBeGreaterThan(20);
    const afterMean = meanRegionLuma(rotated, 0, 0, 127, 127);
    expect(beforeMean).toBeGreaterThan(0);
    expect(afterMean).toBeGreaterThan(0);
    expect(Math.abs(afterMean - beforeMean) / beforeMean).toBeLessThan(0.12);
  });

  it('uses razor-sharp nearest-neighbor blit, clears all 4 RGBA channels on vacuum, and keeps voxel width stable without 1-3px jumping', () => {
    const mock = createMockCanvasFactory();
    const cache = new PlanetLightingCache(mock.factory);
    const engine = new GameEngine(undefined, 777);

    // Paint a uniform dark slate-blue rock shell around a single screen-center mint-cyan core marker voxel (MAT_CORE_A = 9)
    const body = engine.planet;
    const hit = body.raycastScreen(64, 64, 64, 64, (64 * 29) / (29 + 0.9))!;
    const mx = Math.round(hit.vx);
    const my = Math.round(hit.vy);
    const mz = Math.round(hit.vz);
    for (let dz = -5; dz <= 5; dz++) {
      const nz = mz + dz;
      if (nz < 0 || nz >= 64) continue;
      for (let dy = -5; dy <= 5; dy++) {
        const ny = my + dy;
        if (ny < 0 || ny >= 64) continue;
        for (let dx = -5; dx <= 5; dx++) {
          const nx = mx + dx;
          if (nx < 0 || nx >= 64) continue;
          const idx = (nz << 12) | (ny << 6) | nx;
          if (body.materialGrid[idx] !== 0) {
            body.materialGrid[idx] = 4; // MAT_ROCK_B uniform dark background
          }
        }
      }
    }
    const markerIdx = (mz << 12) | (my << 6) | mx;
    body.materialGrid[markerIdx] = 9; // MAT_CORE_A high-contrast mint-cyan voxel
    body.dirtyVersion += 1;

    // Confirm planet blit disables smoothing (razor-sharp pixel art) while restoring caller's true state
    mock.mainCtx.imageSmoothingEnabled = true;
    cache.renderLitRotatedPlanet(mock.mainCtx, body, 200, 200, 120, 0.0, 0, 0);
    expect(mock.getSmoothingDuringDraw()).toBe(false);
    expect(mock.mainCtx.imageSmoothingEnabled).toBe(true);
    const firstImg = mock.getLastImage()!;

    // Anti-blur regression guard: marker voxel has crisp unblended peak green and zero wide halo
    const p0 = body.localToWorld3D(mx, my, mz, 64, 64, (64 * 29) / (29 + 0.9));
    const cx0 = Math.round(p0.x);
    const cy0 = Math.round(p0.y);
    let peakGreen = 0;
    let crispCorePixels = 0;
    let intermediateHaloPixels = 0;
    for (let y = cy0 - 5; y <= cy0 + 5; y++) {
      for (let x = cx0 - 5; x <= cx0 + 5; x++) {
        const off = (y * firstImg.width + x) * 4;
        const g = firstImg.data[off + 1];
        if (g > peakGreen) peakGreen = g;
        if (g >= 200) {
          crispCorePixels += 1;
        } else if (g >= 115) {
          intermediateHaloPixels += 1;
        }
      }
    }
    expect(peakGreen).toBeGreaterThanOrEqual(200);
    expect(crispCorePixels).toBeGreaterThanOrEqual(2);
    expect(intermediateHaloPixels).toBe(0);

    // Seed stale non-zero RGB into the reused ImageData buffer so vacuum clearing cannot pass on zero-init alone
    for (let i = 0; i < firstImg.data.length; i += 4) {
      firstImg.data[i] = 255;
      firstImg.data[i + 1] = 128;
      firstImg.data[i + 2] = 64;
    }
    body.dirtyVersion += 1;
    cache.renderLitRotatedPlanet(mock.mainCtx, body, 200, 200, 120, 0.0, 0, 0);
    const clearedImg = mock.getLastImage()!;

    // Verify all transparent vacuum pixels have R=G=B=A=0
    let vacuumChecked = 0;
    for (let i = 0; i < clearedImg.data.length; i += 4) {
      if (clearedImg.data[i + 3] === 0) {
        vacuumChecked += 1;
        expect(clearedImg.data[i]).toBe(0);
        expect(clearedImg.data[i + 1]).toBe(0);
        expect(clearedImg.data[i + 2]).toBe(0);
      }
    }
    expect(vacuumChecked).toBeGreaterThan(500);

    // Verify zero 1->3px voxel width jumping across 0..45 deg rotation at all 3 integer-resonant tiers
    const tierChecks = [
      { size: 120, minW: 2, maxW: 3, maxRatio: 1.5 },
      { size: 128, minW: 3, maxW: 4, maxRatio: 1.35 },
      { size: 176, minW: 4, maxW: 5, maxRatio: 1.25 }
    ];
    for (const tc of tierChecks) {
      // Reset orientation to face the front marker voxel cleanly across 0..45 deg
      body.qx = 0.14;
      body.qy = 0.25;
      body.qz = 0;
      body.qw = 0.958;
      body.updateRotationMatrix();
      cache.setRenderSize(tc.size);
      expect(cache.getRenderSize()).toBe(tc.size);
      const half = tc.size * 0.5;
      const projR = (half * 29) / (29 + 0.9);
      let obsMinW = 999;
      let obsMaxW = 0;

      for (let step = 0; step < 12; step++) {
        if (step > 0) {
          body.applyTrackballDrag(8.2, 0, 120);
        }
        body.dirtyVersion += 1;
        cache.renderLitRotatedPlanet(mock.mainCtx, body, 200, 200, 120, step * 0.02, 0, 0);
        const img = mock.getLastImage()!;
        const p = body.localToWorld3D(mx, my, mz, half, half, projR);
        const cx = Math.round(p.x);
        const cy = Math.round(p.y);
        let minX = 999;
        let maxX = -1;
        for (let y = Math.max(0, cy - 5); y <= Math.min(img.height - 1, cy + 5); y++) {
          for (let x = Math.max(0, cx - 5); x <= Math.min(img.width - 1, cx + 5); x++) {
            const off = (y * img.width + x) * 4;
            if (img.data[off + 3] === 255 && img.data[off + 1] >= 200) {
              if (x < minX) minX = x;
              if (x > maxX) maxX = x;
            }
          }
        }
        expect(maxX).toBeGreaterThanOrEqual(minX);
        const width = maxX - minX + 1;
        if (width < obsMinW) obsMinW = width;
        if (width > obsMaxW) obsMaxW = width;
      }
      expect(obsMinW).toBeGreaterThanOrEqual(tc.minW);
      expect(obsMaxW).toBeLessThanOrEqual(tc.maxW);
      expect(obsMaxW / obsMinW).toBeLessThanOrEqual(tc.maxRatio);
    }
  });

  it('keeps 4x4x4 brickOccupancy exact across lifecycle and matches brute-force DDA pixel-for-pixel (including axis-aligned rays)', () => {
    const engine = new GameEngine(undefined, 909);
    const body = engine.planet;

    const assertBrickParity = (): void => {
      const expected = new Uint8Array(16 * 16 * 16);
      for (let z = 0; z < 64; z++) {
        const bz = (z >>> 2) << 8;
        const zOff = z << 12;
        for (let y = 0; y < 64; y++) {
          const bzy = bz | ((y >>> 2) << 4);
          const zyOff = zOff | (y << 6);
          for (let x = 0; x < 64; x++) {
            if (body.materialGrid[zyOff | x] !== 0) {
              expected[bzy | (x >>> 2)] += 1;
            }
          }
        }
      }
      for (let i = 0; i < expected.length; i++) {
        expect(body.brickOccupancy[i]).toBe(expected[i]);
      }
    };

    // 1. After initial generation
    assertBrickParity();

    // 2. After carving craters + floating cleanup
    for (let i = 0; i < 4; i++) {
      const hit = body.raycastInwardLocal(Math.cos(i * 1.1) * 0.45, Math.sin(i * 1.1) * 0.35, 1)!;
      body.carveAutoDamage3D(hit.x, hit.y, hit.z, 6.0, 20000);
    }
    assertBrickParity();

    // 3. Pixel-for-pixel DDA parity: brick-skip vs forced brute-force across identity (axis-aligned) & angled rotations
    const mockSkip = createMockCanvasFactory();
    const mockBrute = createMockCanvasFactory();
    const cacheSkip = new PlanetLightingCache(mockSkip.factory, 128);
    const cacheBrute = new PlanetLightingCache(mockBrute.factory, 128);
    const savedBricks = new Uint8Array(body.brickOccupancy);

    const rotations: Array<[number, number, number, number]> = [
      [0, 0, 0, 1], // Identity: pure axis-aligned rays (tDeltaX = tDeltaY = 1e9!)
      [0.2, 0.35, -0.1, 0.91],
      [0.0, 0.3826834, 0.0, 0.9238795], // Exact 45 deg diagonal around Y
      [0.2798481, 0.3647052, -0.1159169, 0.8804762], // Oblique corner angle
      [-0.45, 0.15, 0.25, 0.845]
    ];
    for (const [qx, qy, qz, qw] of rotations) {
      const len = Math.sqrt(qx * qx + qy * qy + qz * qz + qw * qw);
      body.qx = qx / len;
      body.qy = qy / len;
      body.qz = qz / len;
      body.qw = qw / len;
      body.updateRotationMatrix();
      body.dirtyVersion += 1;

      body.brickOccupancy.set(savedBricks);
      cacheSkip.renderLitRotatedPlanet(mockSkip.mainCtx, body, 200, 200, 120, 1.0, 0, 0);
      const skipSnap = new Uint8ClampedArray(mockSkip.getLastImage()!.data);

      body.brickOccupancy.fill(1); // force brute-force DDA (never skips empty bricks)
      body.dirtyVersion += 1;
      cacheBrute.renderLitRotatedPlanet(mockBrute.mainCtx, body, 200, 200, 120, 1.0, 0, 0);
      const bruteSnap = mockBrute.getLastImage()!.data;

      body.brickOccupancy.set(savedBricks);
      expect(skipSnap.length).toBe(bruteSnap.length);
      for (let i = 0; i < skipSnap.length; i++) {
        if (skipSnap[i] !== bruteSnap[i]) {
          throw new Error(`Brick-skip mismatch at byte ${i} (rot=${qx},${qy},${qz},${qw}): skip=${skipSnap[i]} brute=${bruteSnap[i]}`);
        }
      }
    }

    // 3b. Deterministic <1e-4 grazing-boundary regression:
    // Analytically solve 3D quaternions so pixel (72, 80) at 128x128 exits an empty 4x4x4 brick
    // within < 4e-5 voxels of an adjacent voxel boundary (where a +1e-4 forward bias crosses the boundary!).
    const grazeCases: Array<{
      name: string;
      voxel: [number, number, number];
      exitPoint: [number, number, number];
      axis: 'x' | 'y';
      boundaryVal: number;
    }> = [
      {
        name: 'interior x=32 brick exit grazing y=32 into (32, 31, 52)',
        voxel: [32, 31, 52],
        exitPoint: [32, 31.99997, 52.5],
        axis: 'x',
        boundaryVal: 32
      },
      {
        name: 'outer empty brick y=60..63 exit grazing x=32 into (31, 59, 32)',
        voxel: [31, 59, 32],
        exitPoint: [31.999995, 60.0, 32.5],
        axis: 'y',
        boundaryVal: 32
      }
    ];
    const gBoundR = 29 + 0.9;
    const gInvScale = gBoundR / 64;
    const gPx = 72;
    const gPy = 80;
    const gSx = (gPx - 63.5) * gInvScale;
    const gSy = (gPy - 63.5) * gInvScale;

    for (const gc of grazeCases) {
      const grazeBody = new PlanetPixelBody(body.config);
      grazeBody.materialGrid.fill(0);
      grazeBody.hpGrid.fill(0);
      grazeBody.maxHpGrid.fill(0);
      const [vx, vy, vz] = gc.voxel;
      const vIdx = (vz << 12) | (vy << 6) | vx;
      grazeBody.materialGrid[vIdx] = 9; // MAT_CORE_A
      grazeBody.hpGrid[vIdx] = 10;
      grazeBody.maxHpGrid[vIdx] = 10;

      // Exercise rebuildBrickOccupancy() from zeroed state
      grazeBody.brickOccupancy.fill(0);
      grazeBody.rebuildBrickOccupancy();
      expect(grazeBody.brickOccupancy[((vz >>> 2) << 8) | ((vy >>> 2) << 4) | (vx >>> 2)]).toBe(1);
      const grazeBricks = new Uint8Array(grazeBody.brickOccupancy);

      // Compute quaternion rotating local exit-point direction onto world ray (gSx, gSy, gSz)
      const rx = gc.exitPoint[0] - 32;
      const ry = gc.exitPoint[1] - 32;
      const rz = gc.exitPoint[2] - 32;
      const normP = Math.sqrt(rx * rx + ry * ry + rz * rz);
      const gSz = Math.sqrt(normP * normP - gSx * gSx - gSy * gSy);
      const ux = rx / normP, uy = ry / normP, uz = rz / normP;
      const vwx = gSx / normP, vwy = gSy / normP, vwz = gSz / normP;
      const cx = uy * vwz - uz * vwy;
      const cy = uz * vwx - ux * vwz;
      const cz = ux * vwy - uy * vwx;
      const dot = ux * vwx + uy * vwy + uz * vwz;
      const qLen = Math.sqrt(cx * cx + cy * cy + cz * cz + (1 + dot) * (1 + dot));
      grazeBody.qx = cx / qLen;
      grazeBody.qy = cy / qLen;
      grazeBody.qz = cz / qLen;
      grazeBody.qw = (1 + dot) / qLen;
      grazeBody.updateRotationMatrix();
      grazeBody.dirtyVersion += 1;

      // Confirm mathematically that this exact pixel ray grazes within < 1e-4 and +1e-4 crosses the boundary
      const m = grazeBody.rotMat;
      const rdx = -m[6], rdy = -m[7];
      const szStart = Math.sqrt(gBoundR * gBoundR - gSx * gSx - gSy * gSy);
      const ox = m[0] * gSx + m[3] * gSy + m[6] * szStart + 32;
      const oy = m[1] * gSx + m[4] * gSy + m[7] * szStart + 32;
      if (gc.axis === 'x') {
        const tExit = (gc.exitPoint[0] - ox) / rdx;
        const yAt = oy + rdy * tExit;
        expect(yAt).toBeLessThan(gc.boundaryVal);
        expect(gc.boundaryVal - yAt).toBeLessThan(1e-4);
        expect(yAt + rdy * 1e-4).toBeGreaterThan(gc.boundaryVal);
      } else {
        const tExit = (gc.exitPoint[1] - oy) / rdy;
        const xAt = ox + rdx * tExit;
        expect(xAt).toBeLessThan(gc.boundaryVal);
        expect(gc.boundaryVal - xAt).toBeLessThan(1e-4);
        expect(xAt + rdx * 1e-4).toBeGreaterThan(gc.boundaryVal);
      }

      grazeBody.brickOccupancy.set(grazeBricks);
      cacheSkip.renderLitRotatedPlanet(mockSkip.mainCtx, grazeBody, 200, 200, 120, 0.5, 0, 0);
      const skipSnap = new Uint8ClampedArray(mockSkip.getLastImage()!.data);

      grazeBody.brickOccupancy.fill(1);
      grazeBody.dirtyVersion += 1;
      cacheBrute.renderLitRotatedPlanet(mockBrute.mainCtx, grazeBody, 200, 200, 120, 0.5, 0, 0);
      const bruteSnap = mockBrute.getLastImage()!.data;

      const pxOff = (gPy * 128 + gPx) * 4;
      expect(bruteSnap[pxOff + 3], `${gc.name}: brute-force ray must hit target voxel`).toBe(255);
      expect(skipSnap[pxOff + 3], `${gc.name}: brick-skip ray must hit target voxel`).toBe(255);
      expect(skipSnap).toEqual(bruteSnap);
    }

    // 4. After RLE export -> fresh planet import
    const rle = body.exportCarvedMaskRle();
    const restored = new PlanetPixelBody(body.config);
    restored.applyCarvedMaskRle(rle);
    for (let i = 0; i < body.brickOccupancy.length; i++) {
      expect(restored.brickOccupancy[i]).toBe(body.brickOccupancy[i]);
    }

    // 4b. Verify rebuildBrickOccupancy() restores exact counts from corrupted/zeroed state
    restored.brickOccupancy.fill(0);
    restored.rebuildBrickOccupancy();
    for (let i = 0; i < body.brickOccupancy.length; i++) {
      expect(restored.brickOccupancy[i]).toBe(body.brickOccupancy[i]);
    }

    // 5. After shatterAllRemaining -> all bricks zero
    body.shatterAllRemaining('total_75');
    for (let i = 0; i < body.brickOccupancy.length; i++) {
      expect(body.brickOccupancy[i]).toBe(0);
    }
  });
});
