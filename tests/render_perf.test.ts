import { describe, expect, it } from 'vitest';
import { GameEngine } from '@core/simulation/GameEngine';
import { PixelCanvasRenderer } from '@render/PixelCanvasRenderer';
import { PlanetLightingCache } from '@render/PlanetLightingCache';
import { ICanvas2D, IGradient, IImageData, IOffscreenCanvas, rgbToCss } from '@render/RenderTypes';
import { buildTurretBarrelModel, buildTurretBaseModel, hexToRgb } from '@render/VoxelModels';
import { VoxelBox, VoxelRenderer3D, mat3Identity } from '@render/VoxelRenderer3D';

interface MockStats {
  fillRects: number;
  linearGrads: number;
  radialGrads: number;
  saveCalls: number;
  restoreCalls: number;
  fontSets: number;
  putImageDataCalls: number;
  lastImage: IImageData | null;
}

function makeMockCanvas(stats: MockStats): ICanvas2D {
  const noopGrad: IGradient = { addColorStop: () => {} };
  let fontVal: string = '';
  return {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    imageSmoothingEnabled: false,
    get font(): string { return fontVal; },
    set font(val: string) {
      stats.fontSets += 1;
      fontVal = val;
    },
    textAlign: 'left',
    textBaseline: 'alphabetic',
    save: () => { stats.saveCalls += 1; },
    restore: () => { stats.restoreCalls += 1; },
    translate: () => {},
    rotate: () => {},
    scale: () => {},
    clearRect: () => {},
    fillRect: () => { stats.fillRects += 1; },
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
    createRadialGradient: () => {
      stats.radialGrads += 1;
      return noopGrad;
    },
    createLinearGradient: () => {
      stats.linearGrads += 1;
      return noopGrad;
    },
    drawImage: () => {},
    getImageData: (_sx: number, _sy: number, sw: number, sh: number): IImageData => ({
      width: sw,
      height: sh,
      data: new Uint8ClampedArray(sw * sh * 4)
    }),
    putImageData: (img: IImageData) => {
      stats.putImageDataCalls += 1;
      stats.lastImage = img;
    }
  };
}

function newStats(): MockStats {
  return {
    fillRects: 0,
    linearGrads: 0,
    radialGrads: 0,
    saveCalls: 0,
    restoreCalls: 0,
    fontSets: 0,
    putImageDataCalls: 0,
    lastImage: null
  };
}

describe('Render hot-path performance & caching regressions', () => {
  it('caches turret models and hexToRgb references to avoid per-frame allocations', () => {
    const c1 = hexToRgb('#6EF2D6');
    const c2 = hexToRgb('#6EF2D6');
    expect(c1).toBe(c2);
    expect(c1).toEqual({ r: 110, g: 242, b: 214 });

    const b1 = buildTurretBaseModel(c1);
    const b2 = buildTurretBaseModel({ r: 110, g: 242, b: 214 });
    expect(b1).toBe(b2);

    const w1 = hexToRgb('#FFE56E');
    const barrel1 = buildTurretBarrelModel(c1, w1);
    const barrel2 = buildTurretBarrelModel({ r: 110, g: 242, b: 214 }, { r: 255, g: 229, b: 110 });
    expect(barrel1).toBe(barrel2);
  });

  it('returns exact CSS color strings from cached rgbToCss without opaque/alpha collisions', () => {
    expect(rgbToCss(0x6ef2d6)).toBe('rgb(110,242,214)');
    expect(rgbToCss(0x6ef2d6, 1)).toBe('rgb(110,242,214)');
    expect(rgbToCss(0xffe56e, 0.5)).toBe('rgba(255,229,110,0.502)');
    expect(rgbToCss(0x000000, 0)).toBe('rgba(0,0,0,0.000)');
    // Regression: 0x006ef2 * 256 + 0xd6 === 0x6ef2d6 must not collide with opaque 0x6ef2d6
    expect(rgbToCss(0x006ef2, 0xd6 / 255)).toBe('rgba(0,110,242,0.839)');
    // Flood alpha cache beyond limit and verify opaque entry stays accurate
    for (let i = 0; i < 1100; i++) {
      rgbToCss(i, (i % 254) / 255);
    }
    expect(rgbToCss(0x6ef2d6, 1)).toBe('rgb(110,242,214)');
  });

  it('merges vertically contiguous same-width scanlines inside VoxelRenderer3D.drawModel', () => {
    const stats = newStats();
    const ctx = makeMockCanvas(stats);
    const vr = new VoxelRenderer3D();
    const rot = new Float32Array(9);
    mat3Identity(rot);

    // Tall axis-aligned vertical box produces identical horizontal span across ~10 scanlines
    const tallBox: VoxelBox[] = [{ x: 0, y: 0, z: 0, sx: 4, sy: 12, sz: 4, color: { r: 110, g: 242, b: 214 }, emissive: true }];
    vr.drawModel(ctx, tallBox, 100, 100, 2, rot, { r: 24, g: 16, b: 48 }, 2);

    // Without merging, 24px height / 2px step = 12 fillRect calls; with merging, strictly 1!
    expect(stats.fillRects).toBe(1);
  });

  it('caches backdrop gradients across steady frames in PixelCanvasRenderer.renderFrame', () => {
    const mainStats = newStats();
    const offStats = newStats();
    const mainCtx = makeMockCanvas(mainStats);
    const offCtx = makeMockCanvas(offStats);
    const srcObj = { tag: 'mock-bitmap' };
    const factory = (width: number, height: number): IOffscreenCanvas => ({
      width,
      height,
      getContext2D: () => offCtx,
      getSource: () => srcObj
    });

    const renderer = new PixelCanvasRenderer(factory);
    const engine = new GameEngine(undefined, 123);
    engine.setViewport({ width: 904, height: 449, planetCx: 452, planetCy: 224, planetDrawRadius: 135, goldAnchorX: 80, goldAnchorY: 20 });

    for (let i = 0; i < 10; i++) {
      renderer.renderFrame(mainCtx, engine, 1 / 60);
    }

    expect(mainStats.linearGrads).toBe(0);
    expect(mainStats.radialGrads).toBe(1);
    expect(offStats.linearGrads).toBe(1);
    expect(offStats.radialGrads).toBe(2);
    expect(mainStats.fontSets).toBeGreaterThanOrEqual(0);
    expect(mainStats.fontSets).toBeLessThan(120);
  });

  it('keeps PlanetLightingCache opaque, responsive at 60Hz drag, and safe on pulseTime rewind', () => {
    const mainStats = newStats();
    const offStats = newStats();
    const mainCtx = makeMockCanvas(mainStats);
    const offCtx = makeMockCanvas(offStats);
    const factory = (width: number, height: number): IOffscreenCanvas => ({
      width,
      height,
      getContext2D: () => offCtx,
      getSource: () => ({ tag: 'mock-bitmap' })
    });

    const cache = new PlanetLightingCache(factory);
    const engine = new GameEngine(undefined, 321);

    for (let step = 0; step < 3; step++) {
      engine.planet.applyTrackballDrag(28, 12, 120);
      cache.renderLitRotatedPlanet(mainCtx, engine.planet, 200, 200, 120, step * (1 / 60), 0, 0);
      expect(offStats.lastImage).not.toBeNull();
      let opaque = 0;
      const data = offStats.lastImage!.data;
      for (let i = 3; i < data.length; i += 4) {
        if (data[i] === 255) opaque += 1;
      }
      expect(opaque).toBeGreaterThan(2000);
    }
    // Every 60Hz (16.67ms) active drag frame must update smoothly
    expect(offStats.putImageDataCalls).toBe(3);

    // Idle frame should reuse cached image
    const putsBefore = offStats.putImageDataCalls;
    cache.renderLitRotatedPlanet(mainCtx, engine.planet, 200, 200, 120, 0.04, 0, 0);
    expect(offStats.putImageDataCalls).toBe(putsBefore);

    // Hit flash must NOT force an expensive full re-raycast
    cache.renderLitRotatedPlanet(mainCtx, engine.planet, 200, 200, 120, 0.04, 0.9, 0.5);
    expect(offStats.putImageDataCalls).toBe(putsBefore);

    // Clock rewind (pulseTime < lastRaycastTime) must immediately refresh
    cache.renderLitRotatedPlanet(mainCtx, engine.planet, 200, 200, 120, 0.0, 0, 0);
    expect(offStats.putImageDataCalls).toBe(putsBefore + 1);
  });

  it('batches drawPixelRing and drawPixelBeam into single stroke calls', async () => {
    const { drawPixelBeam, drawPixelRing } = await import('@render/VoxelRenderer3D');
    let strokes = 0;
    const stats = newStats();
    const ctx = makeMockCanvas(stats);
    ctx.stroke = () => { strokes += 1; };

    drawPixelRing(ctx, 100, 100, 40, 3, 2, '#6EF2D6', 1);
    expect(strokes).toBe(1);
    expect(stats.fillRects).toBe(0);

    drawPixelBeam(ctx, 10, 10, 200, 180, 6, 2, '#6EF2D6', '#FFFFFF', 1);
    expect(strokes).toBe(3);
    expect(stats.fillRects).toBe(0);
  });

  it('steps quality down on slow frames and back up with hysteresis on fast frames', async () => {
    const { AdaptiveQualityGovernor } = await import('@render/RenderQuality');
    const gov = new AdaptiveQualityGovernor('high');
    expect(gov.getTier()).toBe('high');

    for (let i = 0; i < 60; i++) {
      gov.recordFrameDt(0.032);
    }
    expect(gov.getTier()).toBe('balanced');

    for (let i = 0; i < 60; i++) {
      gov.recordFrameDt(0.035);
    }
    expect(gov.getTier()).toBe('performance');

    for (let i = 0; i < 200; i++) {
      gov.recordFrameDt(0.008);
    }
    expect(gov.getTier()).toBe('balanced');
  });

  it('produces identical planet state via incremental Z-slice generation and never leaves click reticle active', async () => {
    const { getPlanetConfig } = await import('@core/config/PlanetsConfig');
    const { PlanetPixelBody } = await import('@core/model/PlanetPixelBody');
    const cfg = getPlanetConfig(0);
    const syncBody = new PlanetPixelBody(cfg, 0, false);
    const incBody = new PlanetPixelBody(cfg, 0, true);
    expect(incBody.isGenerationComplete()).toBe(false);
    while (!incBody.isGenerationComplete()) {
      incBody.stepGeneration(7);
    }
    expect(incBody.initialTotalVoxels).toBe(syncBody.initialTotalVoxels);
    expect(incBody.initialCoreVoxels).toBe(syncBody.initialCoreVoxels);
    expect(incBody.remainingHp).toBeCloseTo(syncBody.remainingHp, 3);
    expect(incBody.remainingPixelGold).toBeCloseTo(syncBody.remainingPixelGold, 3);

    const engine = new GameEngine(undefined, 777, true);
    while (engine.stepInitialPlanetLoad(10) < 1) {
      // finish deferred boot load
    }
    engine.onPointerDown(1, engine.viewport.planetCx, engine.viewport.planetCy);
    expect(engine.hoverActive).toBe(false);
    engine.onPointerUp(1, engine.viewport.planetCx, engine.viewport.planetCy);
    expect(engine.hoverActive).toBe(false);
  });

  it('pre-warms the next planet incrementally during supernova instability and explosion', () => {
    const engine = new GameEngine(undefined, 999);
    const starter = engine as unknown as { startSupernova: (trigger: 'core_80' | 'total_75') => void };
    starter.startSupernova('core_80');
    expect(engine.supernovaPhase).toBe('instability');
    // Step ~110 ticks (~1.83s > 0.55s + 1.1s) so pre-warm completes and switches cleanly
    for (let i = 0; i < 110; i++) {
      engine.fixedUpdate(1 / 60);
    }
    expect(engine.save.planetIndex).toBe(1);
    expect(engine.planetCache.has(1)).toBe(true);
    expect(engine.planet.isGenerationComplete()).toBe(true);
  });
});
