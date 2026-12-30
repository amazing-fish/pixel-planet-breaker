import { performance } from 'node:perf_hooks';
import { getPlanetConfig } from '../entry/src/main/ets/core/config/PlanetsConfig';
import { PlanetPixelBody } from '../entry/src/main/ets/core/model/PlanetPixelBody';
import { GameEngine } from '../entry/src/main/ets/core/simulation/GameEngine';
import { PixelCanvasRenderer } from '../entry/src/main/ets/render/PixelCanvasRenderer';
import { PlanetLightingCache } from '../entry/src/main/ets/render/PlanetLightingCache';
import { ICanvas2D, IGradient, IImageData, IOffscreenCanvas } from '../entry/src/main/ets/render/RenderTypes';

interface Counters {
  fillRects: number;
  saveCalls: number;
  restoreCalls: number;
  gradients: number;
  fontSets: number;
  fillStyleSets: number;
  putImageDataCalls: number;
  drawImageCalls: number;
}

function createCounters(): Counters {
  return {
    fillRects: 0,
    saveCalls: 0,
    restoreCalls: 0,
    gradients: 0,
    fontSets: 0,
    fillStyleSets: 0,
    putImageDataCalls: 0,
    drawImageCalls: 0
  };
}

function makeCountingCanvas(counters: Counters): ICanvas2D {
  const noopGrad: IGradient = { addColorStop: () => {} };
  let fillStyleVal: string | IGradient = '';
  let strokeStyleVal: string = '';
  let lineWidthVal: number = 1;
  let globalAlphaVal: number = 1;
  let globalCompositeVal: string = 'source-over';
  let imageSmoothingVal: boolean = false;
  let fontVal: string = '';
  let textAlignVal: string = 'left';
  let textBaselineVal: string = 'alphabetic';

  return {
    get fillStyle(): string | IGradient { return fillStyleVal; },
    set fillStyle(val: string | IGradient) {
      counters.fillStyleSets += 1;
      fillStyleVal = val;
    },
    get strokeStyle(): string { return strokeStyleVal; },
    set strokeStyle(val: string) { strokeStyleVal = val; },
    get lineWidth(): number { return lineWidthVal; },
    set lineWidth(val: number) { lineWidthVal = val; },
    get globalAlpha(): number { return globalAlphaVal; },
    set globalAlpha(val: number) { globalAlphaVal = val; },
    get globalCompositeOperation(): string { return globalCompositeVal; },
    set globalCompositeOperation(val: string) { globalCompositeVal = val; },
    get imageSmoothingEnabled(): boolean { return imageSmoothingVal; },
    set imageSmoothingEnabled(val: boolean) { imageSmoothingVal = val; },
    get font(): string { return fontVal; },
    set font(val: string) {
      counters.fontSets += 1;
      fontVal = val;
    },
    get textAlign(): string { return textAlignVal; },
    set textAlign(val: string) { textAlignVal = val; },
    get textBaseline(): string { return textBaselineVal; },
    set textBaseline(val: string) { textBaselineVal = val; },
    save: () => { counters.saveCalls += 1; },
    restore: () => { counters.restoreCalls += 1; },
    translate: () => {},
    rotate: () => {},
    scale: () => {},
    clearRect: () => {},
    fillRect: () => { counters.fillRects += 1; },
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
      counters.gradients += 1;
      return noopGrad;
    },
    createLinearGradient: () => {
      counters.gradients += 1;
      return noopGrad;
    },
    drawImage: () => { counters.drawImageCalls += 1; },
    getImageData: (_sx: number, _sy: number, sw: number, sh: number): IImageData => ({
      width: sw,
      height: sh,
      data: new Uint8ClampedArray(sw * sh * 4)
    }),
    putImageData: () => { counters.putImageDataCalls += 1; }
  };
}

function makeMockFactory(offCounters: Counters): (w: number, h: number) => IOffscreenCanvas {
  const offCtx = makeCountingCanvas(offCounters);
  const srcObj = { tag: 'bench-bitmap' };
  return (width: number, height: number): IOffscreenCanvas => ({
    width,
    height,
    getContext2D: () => offCtx,
    getSource: () => srcObj
  });
}

function runSceneBenchmark(): void {
  const mainCounters = createCounters();
  const offCounters = createCounters();
  const mainCtx = makeCountingCanvas(mainCounters);
  const renderer = new PixelCanvasRenderer(makeMockFactory(offCounters));
  const engine = new GameEngine(undefined, 2026);
  engine.setViewport({
    width: 904,
    height: 449,
    planetCx: 452,
    planetCy: 224,
    planetDrawRadius: 135,
    goldAnchorX: 80,
    goldAnchorY: 20
  });
  engine.save.facilities.surface_hive = 25;
  engine.save.facilities.aero_carrier = 25;
  engine.save.facilities.orbital_array = 25;
  engine.save.facilities.dyson_siphon = 25;
  engine.ammo.refillFull();

  // Warm up 1 frame & seed heavy late-game VFX
  for (let i = 0; i < 120; i++) {
    const ang = (i / 120) * Math.PI * 2;
    renderer.pool.spawnParticle(
      452 + Math.cos(ang) * 40,
      224 + Math.sin(ang) * 40,
      Math.cos(ang) * 60,
      Math.sin(ang) * 60,
      2.6,
      5.0,
      i % 2 === 0 ? 0x6ef2d6 : 0xffe56e,
      15,
      0.95,
      true
    );
  }
  for (let i = 0; i < 60; i++) {
    const ang = (i / 60) * Math.PI * 2;
    renderer.pool.spawnGem(452 + Math.cos(ang) * 30, 224 + Math.sin(ang) * 30, Math.cos(ang) * 80, Math.sin(ang) * 80, 4, 0xffe56e, false, false);
  }
  for (let i = 0; i < 20; i++) {
    renderer.pool.spawnText(420 + (i % 5) * 18, 220, `+${(i + 1) * 12}`, i % 3 === 0 ? '#FFE56E' : '#E6ECFF', i % 4 === 0 ? 1.26 : 0.96, 5.0, i % 4 === 0);
  }
  renderer.renderFrame(mainCtx, engine, 1 / 60);

  // Reset counters after initial warmup frame
  const startCounters: Counters = { ...mainCounters };
  const frames = 120;
  const t0 = performance.now();
  for (let f = 0; f < frames; f++) {
    engine.fixedUpdate(1 / 60);
    if (f % 10 === 0) {
      engine.tryManualFireAt(452 + Math.sin(f) * 40, 224 + Math.cos(f) * 30);
    }
    renderer.renderFrame(mainCtx, engine, 1 / 60);
  }
  const totalMs = performance.now() - t0;

  const avgFrameMs = totalMs / frames;
  const fillRectPerFrame = (mainCounters.fillRects - startCounters.fillRects) / frames;
  const saveRestorePerFrame = (mainCounters.saveCalls - startCounters.saveCalls + mainCounters.restoreCalls - startCounters.restoreCalls) / frames;
  const gradientsTotal = mainCounters.gradients - startCounters.gradients;
  const fontSetsPerFrame = (mainCounters.fontSets - startCounters.fontSets) / frames;
  const fillStyleSetsPerFrame = (mainCounters.fillStyleSets - startCounters.fillStyleSets) / frames;

  // Standalone PlanetLightingCache active-spin vs idle-cache benchmark
  const rcOffCounters = createCounters();
  const rcMainCounters = createCounters();
  const rcMainCtx = makeCountingCanvas(rcMainCounters);
  const rcCache = new PlanetLightingCache(makeMockFactory(rcOffCounters));
  const rcEngine = new GameEngine(undefined, 99);
  const spinFrames = 100;
  const tSpin0 = performance.now();
  for (let i = 0; i < spinFrames; i++) {
    rcEngine.planet.applyTrackballDrag(6, 2, 120);
    rcCache.renderLitRotatedPlanet(rcMainCtx, rcEngine.planet, 200, 200, 120, i * (1 / 60), 0, 0);
  }
  const raycastActiveMs = (performance.now() - tSpin0) / spinFrames;

  const putsBeforeIdle = rcOffCounters.putImageDataCalls;
  for (let i = 0; i < 100; i++) {
    rcCache.renderLitRotatedPlanet(rcMainCtx, rcEngine.planet, 200, 200, 120, 2.5 + i * 0.001, 0, 0);
  }
  const idlePuts = rcOffCounters.putImageDataCalls - putsBeforeIdle;
  const raycastIdleCacheHitPct = ((100 - idlePuts) / 100) * 100;

  const tGen0 = performance.now();
  const benchBody = new PlanetPixelBody(getPlanetConfig(0), 0);
  const planetGenMs = performance.now() - tGen0;
  void benchBody;

  console.log(JSON.stringify({
    frames,
    qualityTier: renderer.qualityGovernor.getTier(),
    planetRenderSize: renderer.lightingCache.getRenderSize(),
    planetGenMs: Number(planetGenMs.toFixed(3)),
    avgFrameMs: Number(avgFrameMs.toFixed(3)),
    raycastActiveMs: Number(raycastActiveMs.toFixed(3)),
    raycastIdleCacheHitPct: Number(raycastIdleCacheHitPct.toFixed(1)),
    fillRectPerFrame: Number(fillRectPerFrame.toFixed(1)),
    saveRestorePerFrame: Number(saveRestorePerFrame.toFixed(1)),
    gradientsTotal,
    fontSetsPerFrame: Number(fontSetsPerFrame.toFixed(1)),
    fillStyleSetsPerFrame: Number(fillStyleSetsPerFrame.toFixed(1))
  }, null, 2));
}

runSceneBenchmark();
