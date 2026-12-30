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

    expect(mainStats.linearGrads).toBe(1);
    expect(mainStats.radialGrads).toBe(3);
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
    // Every 60Hz (16.67ms) active drag frame must update instead of dropping to 30Hz
    expect(offStats.putImageDataCalls).toBe(3);

    // Idle frame should reuse cached image
    const putsBefore = offStats.putImageDataCalls;
    cache.renderLitRotatedPlanet(mainCtx, engine.planet, 200, 200, 120, 0.04, 0, 0);
    expect(offStats.putImageDataCalls).toBe(putsBefore);

    // Clock rewind (pulseTime < lastRaycastTime) must immediately refresh
    cache.renderLitRotatedPlanet(mainCtx, engine.planet, 200, 200, 120, 0.0, 0, 0);
    expect(offStats.putImageDataCalls).toBe(putsBefore + 1);
  });
});
