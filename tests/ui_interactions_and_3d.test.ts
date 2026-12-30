import { describe, expect, it } from 'vitest';
import { HudSnapshot } from '@core/model/GameState';
import { GameEngine } from '@core/simulation/GameEngine';
import { PlanetLightingCache } from '@render/PlanetLightingCache';
import { getQualityProfile } from '@render/RenderQuality';
import { ICanvas2D, IGradient, IImageData, IOffscreenCanvas } from '@render/RenderTypes';

function createMockCanvasFactory(): {
  mainCtx: ICanvas2D;
  factory: (width: number, height: number) => IOffscreenCanvas;
  getLastImage: () => IImageData | null;
} {
  let lastImage: IImageData | null = null;
  const noopGrad: IGradient = { addColorStop: () => {} };
  const makeCtx = (): ICanvas2D => ({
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
    drawImage: () => {},
    getImageData: (_sx: number, _sy: number, sw: number, sh: number): IImageData => ({
      width: sw,
      height: sh,
      data: new Uint8ClampedArray(sw * sh * 4)
    }),
    putImageData: (img: IImageData) => {
      lastImage = img;
    }
  });
  const offCtx = makeCtx();
  const mainCtx = makeCtx();
  return {
    mainCtx,
    factory: (width: number, height: number): IOffscreenCanvas => ({
      width,
      height,
      getContext2D: () => offCtx,
      getSource: () => ({ tag: 'mock-bitmap' })
    }),
    getLastImage: () => lastImage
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

  it('maintains strong 3D spherical terminator contrast, higher resolution tiers, crater depth relief, and smooth rotation', () => {
    expect(getQualityProfile('high').planetRenderSize).toBe(96);
    expect(getQualityProfile('balanced').planetRenderSize).toBe(84);
    expect(getQualityProfile('performance').planetRenderSize).toBe(68);

    const mock = createMockCanvasFactory();
    const cache = new PlanetLightingCache(mock.factory);
    const engine = new GameEngine(undefined, 777);

    // Render intact sphere at default 84x84
    cache.renderLitRotatedPlanet(mock.mainCtx, engine.planet, 200, 200, 120, 0.0, 0, 0);
    const intact = mock.getLastImage()!;
    expect(intact.width).toBe(84);
    expect(intact.height).toBe(84);
    // Copy intact buffer since cache reuses ImageData
    const intactSnapshot: IImageData = {
      width: intact.width,
      height: intact.height,
      data: new Uint8ClampedArray(intact.data)
    };

    const sunlitLuma = meanRegionLuma(intactSnapshot, 18, 18, 36, 36);
    const shadowLuma = meanRegionLuma(intactSnapshot, 48, 48, 66, 66);
    expect(sunlitLuma).toBeGreaterThan(0);
    expect(shadowLuma).toBeGreaterThan(0);
    expect(sunlitLuma / shadowLuma).toBeGreaterThanOrEqual(1.55);

    // Carve a controlled deep crater on the front face (radius 6, no supernova)
    const frontHit = engine.planet.raycastInwardLocal(0, 0, 1)!;
    engine.planet.carveAutoDamage3D(frontHit.x, frontHit.y, frontHit.z, 6.0, 5000);
    expect(engine.planet.checkCoreShatterTrigger()).toBeNull();
    cache.renderLitRotatedPlanet(mock.mainCtx, engine.planet, 200, 200, 120, 0.05, 0, 0);
    const carved = mock.getLastImage()!;

    // Measure luminance inside front-center crater region vs intact sunlit crust
    const craterRegion = { x0: 34, y0: 34, x1: 50, y1: 50 };
    let diffPixels = 0;
    let minCraterLuma = 999;
    let maxCraterLuma = 0;
    for (let y = craterRegion.y0; y <= craterRegion.y1; y++) {
      for (let x = craterRegion.x0; x <= craterRegion.x1; x++) {
        const off = (y * carved.width + x) * 4;
        if (carved.data[off + 3] === 255) {
          const lCarved = lumaAt(carved.data, carved.width, x, y);
          const lIntact = lumaAt(intactSnapshot.data, intactSnapshot.width, x, y);
          if (Math.abs(lCarved - lIntact) > 4) diffPixels += 1;
          if (lCarved < minCraterLuma) minCraterLuma = lCarved;
          if (lCarved > maxCraterLuma) maxCraterLuma = lCarved;
        }
      }
    }
    expect(diffPixels).toBeGreaterThan(20);
    expect(maxCraterLuma - minCraterLuma).toBeGreaterThan(35);

    // Verify smooth rotation step stability (no severe global luminance popping)
    const beforeMean = meanRegionLuma(carved, 0, 0, 83, 83);
    engine.planet.applyTrackballDrag(4, 2, 120);
    cache.renderLitRotatedPlanet(mock.mainCtx, engine.planet, 200, 200, 120, 0.10, 0, 0);
    const rotated = mock.getLastImage()!;
    const afterMean = meanRegionLuma(rotated, 0, 0, 83, 83);
    expect(beforeMean).toBeGreaterThan(0);
    expect(afterMean).toBeGreaterThan(0);
    expect(Math.abs(afterMean - beforeMean) / beforeMean).toBeLessThan(0.12);
  });
});
