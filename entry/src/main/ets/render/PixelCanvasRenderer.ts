import { PlanetPalette, RgbColor } from '../core/config/PlanetsConfig';
import { getWeaponConfig } from '../core/config/WeaponsConfig';
import { getFacilityLevel } from '../core/model/GameState';
import { VOXEL_HALF } from '../core/model/PlanetPixelBody';
import { getMilestoneTier } from '../core/simulation/EconomyMath';
import { ActiveCosmicEvent } from '../core/simulation/EventDirector';
import {
  ActiveProjectile,
  BeamVisualState,
  DropPodVisualState,
  GameEngine,
  OrbitalWorldPos,
  SpiderVisualState
} from '../core/simulation/GameEngine';
import { ObjectPool } from './ObjectPool';
import { PlanetLightingCache } from './PlanetLightingCache';
import { ICanvas2D, IGradient, OffscreenCanvasFactory, rgbToCss } from './RenderTypes';
import { VfxController } from './VfxController';
import {
  buildAeroCarrierModel,
  buildCometModel,
  buildDropPodModel,
  buildDysonPylonModel,
  buildDysonSegmentModel,
  buildHiveDomeModel,
  buildProjClusterModel,
  buildProjDrillModel,
  buildProjGravelModel,
  buildProjMeteorModel,
  buildProjSingularityModel,
  buildSatelliteModel,
  buildSpiderModel,
  buildTurretBarrelModel,
  buildTurretBaseModel,
  buildUfoModel,
  hexToRgb
} from './VoxelModels';
import {
  Mat3,
  VoxelRenderer3D,
  createMat3,
  drawPixelArc,
  drawPixelBeam,
  drawPixelBracket,
  drawPixelRing,
  mat3FromEuler,
  mat3LookAt
} from './VoxelRenderer3D';

interface StarPoint {
  xNorm: number;
  yNorm: number;
  size: number;
  phase: number;
  speed: number;
  color: string;
}

interface CraterAfterglow {
  active: boolean;
  localX: number;
  localY: number;
  localZ: number;
  life: number;
  maxLife: number;
  radius: number;
  color: string;
}

const CYAN_RGB: RgbColor = { r: 110, g: 242, b: 214 };
const GOLD_RGB: RgbColor = { r: 255, g: 229, b: 110 };
const STAR_COLORS: string[] = ['#E6E2FF', '#A7D8FF', '#FFE6B3', '#C9A8FF', '#91F2E4'];

export class PixelCanvasRenderer {
  readonly lightingCache: PlanetLightingCache;
  readonly pool: ObjectPool = new ObjectPool();
  readonly vfx: VfxController = new VfxController();
  private readonly voxel3d: VoxelRenderer3D = new VoxelRenderer3D();
  private readonly tmpMat: Mat3 = createMat3();
  private readonly stars: StarPoint[] = [];
  private readonly dimStarsByColor: StarPoint[][] = [];
  private readonly brightStars: StarPoint[] = [];
  private readonly afterglows: CraterAfterglow[] = [];
  private afterglowCursor: number = 0;
  private richPopupCooldown: number = 0;

  private cachedBgGrad: IGradient | null = null;
  private cachedNebMainGrad: IGradient | null = null;
  private cachedNebAccentGrad: IGradient | null = null;
  private cachedHaloGrad: IGradient | null = null;
  private lastBgW: number = -1;
  private lastBgH: number = -1;
  private lastBgCx: number = -1;
  private lastBgCy: number = -1;
  private lastBgDrawR: number = -1;
  private lastBgAccent: string = '';
  private lastBgHaloInner: string = '';
  private lastBgHaloOuter: string = '';
  private lastBgOverdrive: boolean = false;
  private lastBgCtx: ICanvas2D | null = null;

  constructor(createOffscreenCanvas: OffscreenCanvasFactory) {
    this.lightingCache = new PlanetLightingCache(createOffscreenCanvas);
    this.initStarfield();
    for (let i = 0; i < 8; i++) {
      this.afterglows.push({
        active: false, localX: 32, localY: 32, localZ: 32,
        life: 0, maxLife: 0.38, radius: 10, color: '#FFA852'
      });
    }
  }

  private spawnAfterglow(lx: number, ly: number, lz: number, radius: number, color: string): void {
    const slot: CraterAfterglow = this.afterglows[this.afterglowCursor];
    this.afterglowCursor = (this.afterglowCursor + 1) % this.afterglows.length;
    slot.active = true;
    slot.localX = lx;
    slot.localY = ly;
    slot.localZ = lz;
    slot.life = 0.38;
    slot.maxLife = 0.38;
    slot.radius = radius;
    slot.color = color;
  }

  private initStarfield(): void {
    for (let c = 0; c < STAR_COLORS.length; c++) {
      this.dimStarsByColor.push([]);
    }
    let seed: number = 31415926;
    const rand = (): number => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < 95; i++) {
      const colorIdx: number = Math.floor(rand() * STAR_COLORS.length);
      const size: number = rand() > 0.84 ? 3 : (rand() > 0.45 ? 2 : 1);
      const star: StarPoint = {
        xNorm: rand(),
        yNorm: rand(),
        size,
        phase: rand() * Math.PI * 2,
        speed: 0.7 + rand() * 1.9,
        color: STAR_COLORS[colorIdx]
      };
      this.stars.push(star);
      if (size === 1) {
        this.dimStarsByColor[colorIdx].push(star);
      } else {
        this.brightStars.push(star);
      }
    }
  }

  attachEngineEvents(engine: GameEngine): () => void {
    const unsubs: (() => void)[] = [];

    unsubs.push(engine.bus.projectileLaunched.on((p) => {
      const burstColor: number = p.isOverdrive ? 0xffe56e : (p.weaponId === 'meteor' ? 0xff5d73 : 0x6ef2d6);
      const count: number = p.weaponId === 'meteor' ? 7 : 8;
      for (let i = 0; i < count; i++) {
        this.pool.spawnParticle(
          p.startX + (Math.random() - 0.5) * 10,
          p.startY + (Math.random() - 0.5) * 8,
          (Math.random() - 0.5) * 100,
          (p.weaponId === 'meteor' ? 40 : -55) + (Math.random() - 0.5) * 95,
          2 + Math.random() * 2,
          0.22 + Math.random() * 0.14,
          burstColor,
          0,
          0.9,
          true
        );
      }
      this.vfx.addTrauma(p.weaponId === 'meteor' ? 0.05 : 0.02);
    }));

    unsubs.push(engine.bus.craterCarved.on((p) => {
      const count: number = p.isManual
        ? Math.min(34, Math.max(12, Math.floor(p.pixelsRemoved * 0.18) + 10))
        : Math.min(6, Math.max(2, Math.floor(p.pixelsRemoved * 0.08) + 1));

      // Directional 3D surface-normal ejecta cone (75% outward plume, 25% wide sparks)
      const normalAng: number = Math.atan2(p.worldNy, p.worldNx);
      for (let i = 0; i < count; i++) {
        const inCone: boolean = i < count * 0.75;
        const ang: number = inCone
          ? normalAng + (Math.random() - 0.5) * 1.45
          : Math.random() * Math.PI * 2;
        const speed: number = inCone
          ? ((p.isManual ? 75 : 32) + Math.random() * (p.isManual ? 185 : 65))
          : ((p.isManual ? 45 : 22) + Math.random() * (p.isManual ? 130 : 48));
        const size: number = p.isManual
          ? (inCone ? 2.2 + Math.random() * 3.8 : 1.8 + Math.random() * 1.6)
          : (1.8 + Math.random() * 1.5);
        this.pool.spawnParticle(
          p.worldX + (Math.random() - 0.5) * 8,
          p.worldY + (Math.random() - 0.5) * 8,
          Math.cos(ang) * speed,
          Math.sin(ang) * speed,
          size,
          0.35 + Math.random() * 0.48,
          inCone ? p.sampleColorRgb : 0xffd47a,
          p.isManual && inCone ? 42 : 0,
          0.92,
          !inCone
        );
      }

      if (p.isManual) {
        let push: number = 18;
        let glowCol: string = '#78F8E0';
        if (p.weaponId === 'singularity') {
          this.pool.vacuumAllGems();
          this.pool.spawnShockwave(p.worldX, p.worldY, 6, 92, 0.58, '#C975FF', 4.0);
          this.pool.spawnShockwave(p.worldX, p.worldY, 2, 52, 0.36, '#8EF9FF', 2.4);
          this.vfx.addTrauma(0.42);
          push = 65;
          glowCol = '#C975FF';
        } else if (p.weaponId === 'meteor') {
          this.pool.spawnShockwave(p.worldX, p.worldY, 4, 72, 0.45, '#FF5D73', 4.0);
          this.pool.spawnShockwave(p.worldX, p.worldY, 2, 40, 0.28, '#FFE56E', 2.6);
          this.vfx.addTrauma(0.36);
          push = 75;
          glowCol = '#FF7A45';
        } else if (p.weaponId === 'drill') {
          this.pool.spawnShockwave(p.worldX, p.worldY, 2, 34, 0.3, '#FFA852', 2.8);
          this.vfx.addTrauma(0.18);
          push = 35;
          glowCol = '#FFA852';
        } else if (p.weaponId === 'cluster') {
          this.pool.spawnShockwave(p.worldX, p.worldY, 3, 42, 0.32, '#F6C453', 2.6);
          this.vfx.addTrauma(0.14);
          push = 30;
          glowCol = '#F6C453';
        } else {
          this.pool.spawnShockwave(p.worldX, p.worldY, 2, 22, 0.22, '#78F8E0', 2.0);
          this.vfx.addTrauma(0.08);
          push = 18;
        }

        // Physical knockback jolt opposite impact normal + rotating fresh crater ember glow
        this.vfx.addPlanetImpulse(-p.worldNx * push, -p.worldNy * push);
        this.spawnAfterglow(p.localX, p.localY, p.localZ, Math.max(8, p.radius * 1.4), glowCol);
        this.vfx.triggerHitFlash(0.06);
        this.vfx.triggerHitstop(p.hitstopSec);

        const dmgText: string = p.damageDealt >= 1000
          ? `${(p.damageDealt / 1000).toFixed(2)}K`
          : Math.round(p.damageDealt).toString();
        this.pool.spawnText(
          p.worldX + (Math.random() - 0.5) * 18,
          p.worldY - 14,
          p.isWeakpoint ? `弱点! ${dmgText}` : (p.isCrit ? `${dmgText}!` : dmgText),
          p.isWeakpoint ? '#6EF2D6' : (p.isCrit ? '#FFE46B' : '#E6ECFF'),
          p.isWeakpoint ? 1.42 : (p.isCrit ? 1.26 : 0.96),
          p.isWeakpoint ? 1.1 : (p.isCrit ? 0.9 : 0.65),
          p.isCrit || p.isWeakpoint
        );
      } else if (p.richLayer !== 'none' && p.goldEarned >= 1 && this.richPopupCooldown <= 0) {
        this.richPopupCooldown = 0.42;
        const goldLabel: string = p.goldEarned >= 1000
          ? `${(p.goldEarned / 1000).toFixed(2)}K`
          : Math.round(p.goldEarned).toString();
        const tag: string = p.richLayer === 'core'
          ? `星核 +${goldLabel}`
          : (p.richLayer === 'gem' ? `矿物脉 +${goldLabel}` : `地幔 +${goldLabel}`);
        const col: string = p.richLayer === 'core'
          ? '#FFE56E'
          : (p.richLayer === 'gem' ? '#6EF2D6' : '#FFA852');
        this.pool.spawnText(p.worldX, p.worldY - 10, tag, col, 0.85, 0.85, false);
      }
    }));

    unsubs.push(engine.bus.weakpointHit.on((p) => {
      this.pool.spawnShockwave(p.worldX, p.worldY, 4, 60, 0.4, '#6EF2D6', 3.0);
      this.pool.spawnText(p.worldX, p.worldY - 34, '+0.4弹仓 · +12%超载', '#FFE56E', 1.05, 1.1, true);
    }));

    unsubs.push(engine.bus.layerBreakthrough.on((p) => {
      this.pool.spawnShockwave(
        engine.viewport.planetCx,
        engine.viewport.planetCy,
        engine.viewport.planetDrawRadius * 0.45,
        engine.viewport.planetDrawRadius * 1.45,
        0.72,
        p.layer === 'core' ? '#FFE56E' : '#6EF2D6',
        3.5
      );
      this.pool.spawnText(
        engine.viewport.planetCx,
        engine.viewport.planetCy - engine.viewport.planetDrawRadius * 1.05,
        p.label,
        '#FFE56E',
        1.25,
        1.8,
        true
      );
    }));

    unsubs.push(engine.bus.overdriveActivated.on((p) => {
      this.vfx.addTrauma(0.32);
      this.pool.spawnShockwave(
        engine.viewport.planetCx,
        engine.viewport.planetCy,
        10,
        engine.viewport.planetDrawRadius * 2.0,
        0.72,
        '#FFE56E',
        4.0
      );
      this.pool.spawnText(
        engine.viewport.planetCx,
        engine.viewport.planetCy - 20,
        `⚡ 自动超载爆发 ${p.durationSec.toFixed(1)}s!`,
        '#FFE56E',
        1.42,
        1.5,
        true
      );
    }));

    unsubs.push(engine.bus.gemDrop.on((p) => {
      const ang: number = Math.random() * Math.PI * 2;
      const spd: number = (p.isCoreGem ? 140 : 65) + Math.random() * (p.isCoreGem ? 260 : 120);
      this.pool.spawnGem(
        p.worldX,
        p.worldY,
        Math.cos(ang) * spd,
        Math.sin(ang) * spd,
        p.isCoreGem ? 5.2 : 3.8,
        p.colorRgb,
        p.isCoreGem,
        p.instantVacuum
      );
    }));

    unsubs.push(engine.bus.floatingDebrisDetached.on((p) => {
      this.pool.spawnParticle(
        p.sampleWorldX,
        p.sampleWorldY,
        (Math.random() - 0.5) * 60,
        -40 - Math.random() * 50,
        3.2,
        0.45,
        p.sampleColorRgb,
        24,
        0.95,
        true
      );
    }));

    unsubs.push(engine.bus.coreShattered.on((p) => {
      this.vfx.triggerSupernovaFlash();
      const cx: number = engine.viewport.planetCx;
      const cy: number = engine.viewport.planetCy;
      this.pool.spawnShockwave(cx, cy, 8, engine.viewport.planetDrawRadius * 2.5, 0.95, '#FFF3B0', 5.0);
      this.pool.spawnShockwave(cx, cy, 4, engine.viewport.planetDrawRadius * 1.9, 0.65, '#6EF2D6', 3.2);
      for (let i = 0; i < 65; i++) {
        const ang: number = Math.random() * Math.PI * 2;
        const spd: number = 90 + Math.random() * 340;
        this.pool.spawnParticle(cx, cy, Math.cos(ang) * spd, Math.sin(ang) * spd, 3 + Math.random() * 4.5, 0.65 + Math.random() * 0.65, i % 2 === 0 ? 0xfff0a0 : 0x6ef2d6, 0, 0.95, true);
      }
      this.pool.spawnText(cx, cy - 28, `星核碎裂! +${Math.floor(p.coreBonusGold)}`, '#FFE56E', 1.45, 1.4, true);
    }));

    unsubs.push(engine.bus.cosmicEventTriggered.on((p) => {
      const label: string = p.rewardType === 'ammo_refill'
        ? '弹仓瞬满!'
        : (p.rewardType === 'double_production' ? '双倍产能 30s!' : '全设施超频 15s!');
      this.pool.spawnShockwave(p.worldX, p.worldY, 4, 72, 0.48, '#6EF2D6', 3.0);
      this.pool.spawnText(p.worldX, p.worldY - 12, label, '#6EF2D6', 1.25, 1.35, true);
      for (let i = 0; i < 18; i++) {
        const ang: number = Math.random() * Math.PI * 2;
        const spd: number = 50 + Math.random() * 140;
        this.pool.spawnParticle(p.worldX, p.worldY, Math.cos(ang) * spd, Math.sin(ang) * spd, 3, 0.55, 0x6ef2d6, 0, 0.94, true);
      }
    }));

    unsubs.push(engine.bus.facilityMilestone.on((p) => {
      this.pool.spawnText(
        engine.viewport.planetCx,
        engine.viewport.planetCy - engine.viewport.planetDrawRadius * 0.9,
        `${p.facilityName} Lv.${p.level} ×${p.multiplier}`,
        '#FFE56E',
        1.2,
        1.5,
        true
      );
    }));

    return (): void => {
      for (let i = 0; i < unsubs.length; i++) {
        unsubs[i]();
      }
    };
  }

  renderFrame(ctx: ICanvas2D, engine: GameEngine, dt: number): void {
    if (this.richPopupCooldown > 0) {
      this.richPopupCooldown = Math.max(0, this.richPopupCooldown - dt);
    }

    for (let i = 0; i < this.afterglows.length; i++) {
      if (this.afterglows[i].active) {
        this.afterglows[i].life -= dt;
        if (this.afterglows[i].life <= 0) {
          this.afterglows[i].active = false;
        }
      }
    }

    this.emitProjectileTrailParticles(engine.projectiles);
    this.vfx.update(dt);
    this.pool.update(
      dt,
      engine.viewport.goldAnchorX,
      engine.viewport.goldAnchorY,
      engine.viewport.planetCx,
      engine.viewport.planetCy
    );

    const w: number = engine.viewport.width;
    const h: number = engine.viewport.height;
    const cx: number = engine.viewport.planetCx;
    const cy: number = engine.viewport.planetCy;
    const pCx: number = cx + this.vfx.planetOffsetX;
    const pCy: number = cy + this.vfx.planetOffsetY;
    const drawR: number = engine.viewport.planetDrawRadius * engine.planetSpawnScale;
    const palette: PlanetPalette = engine.planet.config.palette;
    const scorch: RgbColor = palette.scorchTarget;
    const overdrive: boolean = engine.overdriveActiveSec > 0;
    const pxStep: number = Math.max(2, Math.round(drawR / 78));

    // Layer 1: Deep Space backdrop + pixel starfield + atmospheric halo (keep backdrop/compass anchored!)
    this.drawDeepSpaceLayer(ctx, w, h, cx, cy, pCx, pCy, drawR, engine.elapsedTime, palette, overdrive);

    ctx.save();
    const shake = this.vfx.getShakeOffset();
    if (shake.x !== 0 || shake.y !== 0) {
      ctx.translate(cx + shake.x, cy + shake.y);
      ctx.rotate(shake.angle);
      ctx.translate(-cx, -cy);
    }

    // Back hemisphere 3D voxel orbiting facilities (Z-sorted behind planet)
    this.drawFacilitiesHalf(ctx, engine, pCx, pCy, drawR, scorch, pxStep, false);

    // Layer 2: True 3D Voxel Planet via DDA raycasting (recoils with damped spring!)
    if (engine.supernovaPhase !== 'exploding') {
      const instability: number = engine.supernovaPhase === 'instability'
        ? Math.max(0, 1 - engine.supernovaTimer / 0.55)
        : 0;
      const jitterX: number = instability > 0 ? (Math.random() - 0.5) * instability * 5.5 : 0;
      const jitterY: number = instability > 0 ? (Math.random() - 0.5) * instability * 5.5 : 0;

      this.lightingCache.renderLitRotatedPlanet(
        ctx,
        engine.planet,
        pCx + jitterX,
        pCy + jitterY,
        drawR,
        engine.elapsedTime,
        this.vfx.hitFlashTimer / 0.065,
        instability
      );

      // Fresh crater glowing ember afterglow rings rotating right on the 3D surface
      for (let i = 0; i < this.afterglows.length; i++) {
        const ag: CraterAfterglow = this.afterglows[i];
        if (!ag.active) continue;
        const p3 = engine.planet.localToWorld3D(ag.localX, ag.localY, ag.localZ, pCx, pCy, drawR);
        if (!p3.visibleFront) continue;
        const ratio: number = Math.max(0, ag.life / ag.maxLife);
        drawPixelRing(ctx, p3.x, p3.y, ag.radius * (0.7 + (1 - ratio) * 0.4), pxStep, pxStep, ag.color, ratio * 0.8);
      }
    }

    // Front hemisphere 3D voxel orbiting facilities + grounded hive/spiders
    this.drawFacilitiesHalf(ctx, engine, pCx, pCy, drawR, scorch, pxStep, true);

    // Pixel-stepped 3D surface weakpoint markers
    if (engine.supernovaPhase === 'idle') {
      this.drawWeakpoints(ctx, engine, pCx, pCy, drawR, pxStep);
    }

    // Pixel-stepped hover aiming reticle
    if (engine.hoverActive && engine.supernovaPhase === 'idle') {
      this.drawHoverReticle(ctx, engine, pxStep);
    }

    // 3D voxel cosmic event UFO / Comet
    this.drawCosmicEvent(ctx, engine.events.activeEvent, w, h, engine.elapsedTime, scorch, pxStep);

    // True 3D voxel orbital railgun turret with gimbal barrel & axial recoil
    this.drawLauncherTurret(ctx, engine, cx, h, scorch, pxStep, overdrive);

    // 3D voxel projectiles, cluster sub-munitions, drilling augers, meteor plunge & implosion
    this.drawProjectiles(ctx, engine.projectiles, scorch, pxStep, engine.elapsedTime);

    // Layer 4: Pixel-stepped beams, shockwaves, voxel debris particles, gems & floating text
    this.drawBeams(ctx, engine.visuals.beams, pxStep);
    this.drawVfxLayer(ctx, pxStep);

    ctx.restore();

    // Subtle golden edge vignette while Auto-Overdrive is active
    if (overdrive) {
      const vig = ctx.createRadialGradient(cx, cy, drawR * 1.15, cx, cy, Math.max(w, h) * 0.72);
      vig.addColorStop(0.0, 'rgba(255, 224, 96, 0.0)');
      vig.addColorStop(1.0, `rgba(255, 196, 56, ${(0.12 + 0.06 * Math.sin(engine.elapsedTime * 10)).toFixed(3)})`);
      ctx.fillStyle = vig;
      ctx.fillRect(0, 0, w, h);
    }

    // Supernova flash
    if (this.vfx.supernovaFlashAlpha > 0.01) {
      ctx.fillStyle = `rgba(255, 248, 224, ${(this.vfx.supernovaFlashAlpha * 0.65).toFixed(3)})`;
      ctx.fillRect(0, 0, w, h);
    }
  }

  private emitProjectileTrailParticles(projectiles: ActiveProjectile[]): void {
    for (let i = 0; i < projectiles.length; i++) {
      const p: ActiveProjectile = projectiles[i];

      if (p.phase === 'drilling') {
        // Continuous molten sparks spraying from buried drill!
        for (let s = 0; s < 2; s++) {
          const ang: number = Math.random() * Math.PI * 2;
          const spd: number = 45 + Math.random() * 115;
          this.pool.spawnParticle(
            p.screenX,
            p.screenY,
            Math.cos(ang) * spd,
            Math.sin(ang) * spd,
            2.4,
            0.22 + Math.random() * 0.14,
            Math.random() > 0.4 ? 0xffa852 : 0xffe56e,
            20,
            0.9,
            true
          );
        }
        continue;
      }

      if (p.phase === 'imploding') {
        // Inward gravity debris drawn toward the singularity core!
        const ang: number = Math.random() * Math.PI * 2;
        const dist: number = 22 + Math.random() * 18;
        const sx: number = p.screenX + Math.cos(ang) * dist;
        const sy: number = p.screenY + Math.sin(ang) * dist;
        this.pool.spawnParticle(
          sx,
          sy,
          -Math.cos(ang) * 95,
          -Math.sin(ang) * 95,
          2.2,
          0.22,
          Math.random() > 0.5 ? 0xc975ff : 0x8ef9ff,
          0,
          0.95,
          true
        );
        continue;
      }

      if (Math.random() > 0.65) continue;
      let colorRgb: number = 0x6ef2d6;
      if (p.isOverdrive) colorRgb = 0xffe56e;
      else if (p.weapon.id === 'cluster') colorRgb = 0xf6c453;
      else if (p.weapon.id === 'drill') colorRgb = 0xff844b;
      else if (p.weapon.id === 'meteor') colorRgb = 0xff5d73;
      else if (p.weapon.id === 'singularity') colorRgb = 0xc975ff;

      this.pool.spawnParticle(
        p.screenX + (Math.random() - 0.5) * 5,
        p.screenY + (Math.random() - 0.5) * 5,
        (Math.random() - 0.5) * 28,
        (Math.random() - 0.5) * 28,
        p.weapon.id === 'meteor' ? 3.5 : 2.2,
        0.24 + Math.random() * 0.16,
        colorRgb,
        0,
        0.92,
        true
      );
    }
  }

  private drawDeepSpaceLayer(
    ctx: ICanvas2D,
    w: number,
    h: number,
    cx: number,
    cy: number,
    haloCx: number,
    haloCy: number,
    drawR: number,
    t: number,
    palette: PlanetPalette,
    overdrive: boolean
  ): void {
    const mainR: number = Math.max(w, h) * 0.58;
    const accX: number = cx - drawR * 1.15;
    const accY: number = cy - drawR * 0.85;
    const accR: number = Math.max(w, h) * 0.36;
    const haloR: number = drawR * 1.34;
    const rCx: number = Math.round(cx);
    const rCy: number = Math.round(cy);
    const rDrawR: number = Math.round(drawR);

    if (
      ctx !== this.lastBgCtx ||
      w !== this.lastBgW ||
      h !== this.lastBgH ||
      rCx !== this.lastBgCx ||
      rCy !== this.lastBgCy ||
      rDrawR !== this.lastBgDrawR ||
      palette.bgAccent !== this.lastBgAccent ||
      palette.haloInner !== this.lastBgHaloInner ||
      palette.haloOuter !== this.lastBgHaloOuter ||
      overdrive !== this.lastBgOverdrive ||
      this.cachedBgGrad === null ||
      this.cachedNebMainGrad === null ||
      this.cachedNebAccentGrad === null ||
      this.cachedHaloGrad === null
    ) {
      const bg = ctx.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0.0, '#050510');
      bg.addColorStop(0.52, overdrive ? '#160f24' : '#0a091b');
      bg.addColorStop(1.0, '#060614');
      this.cachedBgGrad = bg;

      const nebMain = ctx.createRadialGradient(cx, cy, drawR * 0.25, cx, cy, mainR);
      nebMain.addColorStop(0.0, overdrive ? 'rgba(247, 200, 96, 0.16)' : palette.bgAccent);
      nebMain.addColorStop(0.55, 'rgba(34, 42, 86, 0.08)');
      nebMain.addColorStop(1.0, 'rgba(8, 7, 22, 0.0)');
      this.cachedNebMainGrad = nebMain;

      const nebAccent = ctx.createRadialGradient(accX, accY, 8, accX, accY, accR);
      nebAccent.addColorStop(0.0, 'rgba(92, 128, 224, 0.075)');
      nebAccent.addColorStop(1.0, 'rgba(8, 7, 22, 0.0)');
      this.cachedNebAccentGrad = nebAccent;

      // Origin-centered halo gradient translated to (haloCx, haloCy) avoids rebuilding during recoil
      const halo = ctx.createRadialGradient(0, 0, drawR * 0.90, 0, 0, haloR);
      halo.addColorStop(0.0, overdrive ? 'rgba(247, 215, 116, 0.28)' : palette.haloInner);
      halo.addColorStop(0.55, overdrive ? 'rgba(255, 160, 62, 0.08)' : palette.bgAccent);
      halo.addColorStop(1.0, palette.haloOuter);
      this.cachedHaloGrad = halo;

      this.lastBgW = w;
      this.lastBgH = h;
      this.lastBgCx = rCx;
      this.lastBgCy = rCy;
      this.lastBgDrawR = rDrawR;
      this.lastBgAccent = palette.bgAccent;
      this.lastBgHaloInner = palette.haloInner;
      this.lastBgHaloOuter = palette.haloOuter;
      this.lastBgOverdrive = overdrive;
      this.lastBgCtx = ctx;
    }

    ctx.fillStyle = this.cachedBgGrad;
    ctx.fillRect(0, 0, w, h);

    // Clamped nebula bounding rectangles avoid full-screen overdraw
    const mX0: number = Math.max(0, Math.floor(cx - mainR));
    const mY0: number = Math.max(0, Math.floor(cy - mainR));
    const mX1: number = Math.min(w, Math.ceil(cx + mainR));
    const mY1: number = Math.min(h, Math.ceil(cy + mainR));
    if (mX1 > mX0 && mY1 > mY0) {
      ctx.fillStyle = this.cachedNebMainGrad;
      ctx.fillRect(mX0, mY0, mX1 - mX0, mY1 - mY0);
    }

    const aX0: number = Math.max(0, Math.floor(accX - accR));
    const aY0: number = Math.max(0, Math.floor(accY - accR));
    const aX1: number = Math.min(w, Math.ceil(accX + accR));
    const aY1: number = Math.min(h, Math.ceil(accY + accR));
    if (aX1 > aX0 && aY1 > aY0) {
      ctx.fillStyle = this.cachedNebAccentGrad;
      ctx.fillRect(aX0, aY0, aX1 - aX0, aY1 - aY0);
    }

    // Batched dim stars: 5 color buckets at a single globalAlpha (no per-star sin/fillStyle)
    const prevAlpha: number = ctx.globalAlpha;
    ctx.globalAlpha = 0.34;
    for (let c = 0; c < this.dimStarsByColor.length; c++) {
      const bucket: StarPoint[] = this.dimStarsByColor[c];
      if (bucket.length === 0) continue;
      ctx.fillStyle = STAR_COLORS[c];
      for (let i = 0; i < bucket.length; i++) {
        const s: StarPoint = bucket[i];
        ctx.fillRect(Math.round(s.xNorm * w), Math.round(s.yNorm * h), 1, 1);
      }
    }

    // Twinkling foreground bright stars with rare 4-point cross sparkles
    for (let i = 0; i < this.brightStars.length; i++) {
      const s: StarPoint = this.brightStars[i];
      const sx: number = Math.round(s.xNorm * w);
      const sy: number = Math.round(s.yNorm * h);
      const twinkle: number = 0.42 + 0.52 * (0.5 + 0.5 * Math.sin(t * s.speed + s.phase));
      ctx.globalAlpha = twinkle;
      ctx.fillStyle = s.color;
      ctx.fillRect(sx, sy, s.size, s.size);
      if (s.size === 3 && i % 7 === 0) {
        ctx.globalAlpha = twinkle * 0.42;
        ctx.fillRect(sx - 3, sy + 1, 9, 1);
        ctx.fillRect(sx + 1, sy - 3, 1, 9);
      }
    }
    ctx.globalAlpha = prevAlpha;

    // Ultra-subtle tactical orbital compass framing ring behind the planet
    const ringR: number = drawR * 1.38;
    ctx.strokeStyle = overdrive ? 'rgba(247, 215, 116, 0.14)' : 'rgba(148, 178, 255, 0.065)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, cy, ringR, 0, Math.PI * 2);
    ctx.stroke();

    // 4 tiny cardinal tick marks on the compass ring
    ctx.strokeStyle = overdrive ? 'rgba(247, 215, 116, 0.26)' : 'rgba(148, 178, 255, 0.14)';
    for (let k = 0; k < 4; k++) {
      const ang: number = k * Math.PI * 0.5;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * (ringR - 4), cy + Math.sin(ang) * (ringR - 4));
      ctx.lineTo(cx + Math.cos(ang) * (ringR + 5), cy + Math.sin(ang) * (ringR + 5));
      ctx.stroke();
    }

    // Cleaner, tighter atmospheric corona following the recoiling planet center via translate
    ctx.translate(haloCx, haloCy);
    ctx.fillStyle = this.cachedHaloGrad;
    ctx.beginPath();
    ctx.arc(0, 0, haloR, 0, Math.PI * 2);
    ctx.fill();
    ctx.translate(-haloCx, -haloCy);
  }

  private drawFacilitiesHalf(
    ctx: ICanvas2D,
    engine: GameEngine,
    cx: number,
    cy: number,
    drawR: number,
    scorch: RgbColor,
    pxStep: number,
    frontPass: boolean
  ): void {
    const unitScale: number = Math.max(1.8, drawR / 46);
    const m: Float32Array = engine.planet.rotMat;

    // 1. Dyson Siphon Ring: 3D cubic truss blocks + 3D collector pylons pointing at core
    const dysonLv: number = getFacilityLevel(engine.save.facilities, 'dyson_siphon');
    if (dysonLv > 0) {
      const tier: number = getMilestoneTier(dysonLv);
      const rx: number = drawR * 1.72;
      const ry: number = drawR * 0.36;
      const tilt: number = -0.18;
      const cosT: number = Math.cos(tilt);
      const sinT: number = Math.sin(tilt);
      const segs: number = 36;
      const segModel = buildDysonSegmentModel(tier, false);
      const nodeModel = buildDysonSegmentModel(tier, true);

      for (let i = 0; i < segs; i++) {
        const a: number = (i / segs) * Math.PI * 2 + engine.visuals.dysonAngle * 0.15;
        if ((Math.sin(a) >= 0) !== frontPass) continue;
        const ex: number = Math.cos(a) * rx;
        const ey: number = Math.sin(a) * ry;
        const sx: number = cx + ex * cosT - ey * sinT;
        const sy: number = cy + ex * sinT + ey * cosT;
        const tx: number = -Math.sin(a) * cosT - Math.cos(a) * 0.21 * sinT;
        const ty: number = -Math.sin(a) * sinT + Math.cos(a) * 0.21 * cosT;
        const tz: number = Math.cos(a);
        mat3LookAt(this.tmpMat, tx, ty, tz, 0, -1, 0);
        this.voxel3d.drawModel(ctx, i % 3 === 0 ? nodeModel : segModel, sx, sy, unitScale * 1.15, this.tmpMat, scorch, pxStep);
      }

      const pylonModel = buildDysonPylonModel(tier);
      const dysonCount: number = engine.getVisualUnitCount('dyson_siphon');
      for (let i = 0; i < dysonCount; i++) {
        const pos: OrbitalWorldPos = engine.getDysonPylonWorldPos(i, dysonCount, cx, cy, drawR);
        if ((pos.z >= 0) !== frontPass) continue;
        mat3LookAt(this.tmpMat, cx - pos.x, cy - pos.y, -pos.z, 0, -1, 0);
        this.voxel3d.drawModel(ctx, pylonModel, pos.x, pos.y, unitScale * 1.5, this.tmpMat, scorch, pxStep);
      }
    }

    // 2. Orbital Array: 3D solar-wing satellites aimed at planet center
    const orbLv: number = getFacilityLevel(engine.save.facilities, 'orbital_array');
    if (orbLv > 0) {
      const tier: number = getMilestoneTier(orbLv);
      const satModel = buildSatelliteModel(tier);
      const nodes: number = engine.getVisualUnitCount('orbital_array');
      for (let i = 0; i < nodes; i++) {
        const pos: OrbitalWorldPos = engine.getSatelliteWorldPos(i, nodes, cx, cy, drawR);
        if ((pos.z >= 0) !== frontPass) continue;
        mat3LookAt(this.tmpMat, cx - pos.x, cy - pos.y, -pos.z, 0, -1, 0);
        this.voxel3d.drawModel(ctx, satModel, pos.x, pos.y, unitScale * 1.35, this.tmpMat, scorch, pxStep);
      }
    }

    // 3. Aero Carrier: 3D swept-wing armored drop-ship + physical 3D Drop Pods
    const carrierLv: number = getFacilityLevel(engine.save.facilities, 'aero_carrier');
    if (carrierLv > 0) {
      const tier: number = getMilestoneTier(carrierLv);
      const cPos: OrbitalWorldPos = engine.getCarrierWorldPos(cx, cy, drawR);
      if ((cPos.z >= 0) === frontPass) {
        mat3LookAt(this.tmpMat, cPos.vx, cPos.vy, cPos.vz, 0, -1, 0);
        this.voxel3d.drawModel(ctx, buildAeroCarrierModel(tier), cPos.x, cPos.y, unitScale * 1.55, this.tmpMat, scorch, pxStep);
      }

      for (let i = 0; i < engine.visuals.pods.length; i++) {
        const pod: DropPodVisualState = engine.visuals.pods[i];
        if (!pod.active) continue;
        if ((pod.worldZ >= 0) !== frontPass) continue;
        const targetW = engine.planet.localToWorld3D(pod.targetVx, pod.targetVy, pod.targetVz, cx, cy, drawR);
        const px: number = pod.startX + (targetW.x - pod.startX) * pod.progress;
        const py: number = pod.startY + (targetW.y - pod.startY) * pod.progress;
        mat3LookAt(this.tmpMat, targetW.x - pod.startX, targetW.y - pod.startY, targetW.z - pod.startZ, 0, -1, 0);
        this.voxel3d.drawModel(ctx, buildDropPodModel(pod.elite), px, py, unitScale * 1.25, this.tmpMat, scorch, pxStep);
      }
    }

    // 4. Surface Hive dome + grounded 3D hexapod mining spiders
    const hiveLv: number = getFacilityLevel(engine.save.facilities, 'surface_hive');
    if (hiveLv > 0) {
      const tier: number = getMilestoneTier(hiveLv);
      const useFrameB: boolean = Math.floor(engine.elapsedTime * 7) % 2 === 1;
      const count: number = engine.getVisualUnitCount('surface_hive');
      for (let i = 0; i < count; i++) {
        const sp: SpiderVisualState = engine.visuals.spiders[i];
        const ldx: number = Math.cos(sp.lat) * Math.cos(sp.lon);
        const ldy: number = Math.sin(sp.lat);
        const ldz: number = Math.cos(sp.lat) * Math.sin(sp.lon);
        const rSurf: number = sp.rSurf + Math.sin(sp.phase) * 0.25;
        const p3 = engine.planet.localToWorld3D(
          VOXEL_HALF - 0.5 + ldx * rSurf,
          VOXEL_HALF - 0.5 + ldy * rSurf,
          VOXEL_HALF - 0.5 + ldz * rSurf,
          cx,
          cy,
          drawR
        );
        if ((p3.z >= 0) !== frontPass) continue;
        const wnx: number = m[0] * ldx + m[1] * ldy + m[2] * ldz;
        const wny: number = m[3] * ldx + m[4] * ldy + m[5] * ldz;
        const wnz: number = m[6] * ldx + m[7] * ldy + m[8] * ldz;
        mat3LookAt(this.tmpMat, wnx, wny, wnz, 0, -1, 0);
        const spModel = buildSpiderModel(tier, useFrameB !== (i % 2 === 0), sp.nibbleFlash > 0.2);
        this.voxel3d.drawModel(ctx, spModel, p3.x, p3.y, unitScale * 1.15, this.tmpMat, scorch, pxStep);
      }

      const hLon: number = engine.visuals.hiveLon;
      const hdx: number = Math.cos(hLon);
      const hdy: number = -0.13;
      const hdz: number = Math.sin(hLon);
      const hLen: number = Math.sqrt(hdx * hdx + hdy * hdy + hdz * hdz) || 1;
      const unx: number = hdx / hLen;
      const uny: number = hdy / hLen;
      const unz: number = hdz / hLen;
      const hR: number = engine.visuals.hiveR + 0.6;
      const hp = engine.planet.localToWorld3D(
        VOXEL_HALF - 0.5 + unx * hR,
        VOXEL_HALF - 0.5 + uny * hR,
        VOXEL_HALF - 0.5 + unz * hR,
        cx,
        cy,
        drawR
      );
      if ((hp.z >= 0) === frontPass) {
        const wnx: number = m[0] * unx + m[1] * uny + m[2] * unz;
        const wny: number = m[3] * unx + m[4] * uny + m[5] * unz;
        const wnz: number = m[6] * unx + m[7] * uny + m[8] * unz;
        mat3LookAt(this.tmpMat, wnx, wny, wnz, 0, -1, 0);
        this.voxel3d.drawModel(ctx, buildHiveDomeModel(tier), hp.x, hp.y, unitScale * 1.4, this.tmpMat, scorch, pxStep);
      }
    }
  }

  private drawWeakpoints(
    ctx: ICanvas2D,
    engine: GameEngine,
    cx: number,
    cy: number,
    drawR: number,
    pxStep: number
  ): void {
    for (let i = 0; i < engine.planet.weakpoints.length; i++) {
      const wp = engine.planet.weakpoints[i];
      const p3 = engine.planet.localToWorld3D(wp.vx, wp.vy, wp.vz, cx, cy, drawR);
      const pulse: number = 0.5 + 0.5 * Math.sin(wp.pulsePhase);

      if (p3.visibleFront) {
        const rr: number = 9 + pulse * 5;
        drawPixelRing(ctx, p3.x, p3.y, rr, pxStep, pxStep, '#6EF2D6', 0.55 + pulse * 0.4);
        drawPixelBracket(ctx, p3.x, p3.y, rr + pxStep, pxStep * 2, pxStep, '#FFE56E');
        ctx.fillStyle = '#FFE56E';
        ctx.fillRect(Math.round(p3.x - pxStep), Math.round(p3.y - pxStep), pxStep * 2, pxStep * 2);
      } else {
        const ang: number = Math.atan2(p3.y - cy, p3.x - cx);
        const ix: number = Math.round((cx + Math.cos(ang) * (drawR + 10)) / pxStep) * pxStep;
        const iy: number = Math.round((cy + Math.sin(ang) * (drawR + 10)) / pxStep) * pxStep;
        ctx.save();
        ctx.globalAlpha = 0.4 + pulse * 0.4;
        ctx.fillStyle = '#FFE56E';
        ctx.fillRect(ix - pxStep, iy - pxStep, pxStep * 2, pxStep * 2);
        const tx: number = ix + Math.round(Math.cos(ang) * pxStep * 2);
        const ty: number = iy + Math.round(Math.sin(ang) * pxStep * 2);
        ctx.fillRect(tx - pxStep * 0.5, ty - pxStep * 0.5, pxStep, pxStep);
        ctx.restore();
      }
    }
  }

  private drawHoverReticle(ctx: ICanvas2D, engine: GameEngine, pxStep: number): void {
    const x: number = engine.hoverScreenX;
    const y: number = engine.hoverScreenY;
    const dist: number = Math.sqrt(
      (x - engine.viewport.planetCx) * (x - engine.viewport.planetCx) +
      (y - engine.viewport.planetCy) * (y - engine.viewport.planetCy)
    );
    if (dist > engine.viewport.planetDrawRadius * 1.15) {
      return;
    }

    const wId = engine.save.equippedWeapon;
    const weapon = getWeaponConfig(wId);
    const col: string = engine.overdriveActiveSec > 0 ? '#FFE56E' : weapon.accentColor;
    const r: number = wId === 'singularity' ? 28 : (wId === 'meteor' ? 22 : (wId === 'cluster' ? 16 : (wId === 'drill' ? 12 : 11)));

    drawPixelRing(ctx, x, y, r, pxStep, pxStep, col, 0.72);
    if (engine.ammo.gcdRemaining > 0 && engine.ammo.gcdDuration > 0) {
      const frac: number = 1 - engine.ammo.gcdRemaining / engine.ammo.gcdDuration;
      drawPixelArc(ctx, x, y, r + pxStep * 2, -Math.PI * 0.5, -Math.PI * 0.5 + frac * Math.PI * 2, pxStep, pxStep, '#FFFFFF');
    }

    ctx.fillStyle = col;
    ctx.fillRect(Math.round(x / pxStep) * pxStep - pxStep * 0.5, Math.round(y / pxStep) * pxStep - pxStep * 0.5, pxStep, pxStep);
  }

  private drawLauncherTurret(
    ctx: ICanvas2D,
    engine: GameEngine,
    cx: number,
    h: number,
    scorch: RgbColor,
    pxStep: number,
    overdrive: boolean
  ): void {
    const baseY: number = h - 14;
    const accentRgb: RgbColor = overdrive ? GOLD_RGB : CYAN_RGB;
    const weaponRgb: RgbColor = overdrive ? GOLD_RGB : hexToRgb(getWeaponConfig(engine.save.equippedWeapon).accentColor);
    const unitPx: number = Math.max(2.1, engine.viewport.planetDrawRadius / 46);

    // Subtle grounded orbital docking deck & curved hairline arc
    ctx.save();
    const dockR: number = Math.max(46, unitPx * 19);
    ctx.fillStyle = 'rgba(11, 10, 26, 0.72)';
    ctx.beginPath();
    ctx.arc(cx, h + dockR * 0.56, dockR, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = overdrive ? 'rgba(247, 215, 116, 0.34)' : 'rgba(100, 240, 216, 0.16)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(cx, h + dockR * 0.56, dockR, Math.PI * 1.12, Math.PI * 1.88);
    ctx.stroke();
    ctx.restore();

    // 3D voxel pedestal slightly pitched toward viewer
    mat3FromEuler(this.tmpMat, 0.32, 0, 0);
    this.voxel3d.drawModel(ctx, buildTurretBaseModel(accentRgb), cx, baseY + 2, unitPx, this.tmpMat, scorch, pxStep);

    // 3D gimbal twin-rail barrel pointing directly toward cursor/target with axial recoil!
    const aimAng: number = engine.launcherAimAngle;
    const fx: number = Math.cos(aimAng);
    const fy: number = Math.sin(aimAng);
    const fz: number = -0.35;
    const fLen: number = Math.sqrt(fx * fx + fy * fy + fz * fz) || 1;
    const ux: number = fx / fLen;
    const uy: number = fy / fLen;
    const uz: number = fz / fLen;
    const recoilPx: number = engine.launcherRecoil * 1.1;

    mat3LookAt(this.tmpMat, ux, uy, uz, 0, 0, 1);
    this.voxel3d.drawModel(
      ctx,
      buildTurretBarrelModel(accentRgb, weaponRgb),
      cx - ux * recoilPx,
      baseY - 4 - uy * recoilPx,
      unitPx,
      this.tmpMat,
      scorch,
      pxStep
    );
  }

  private drawProjectiles(
    ctx: ICanvas2D,
    projectiles: ActiveProjectile[],
    scorch: RgbColor,
    pxStep: number,
    t: number
  ): void {
    for (let i = 0; i < projectiles.length; i++) {
      const p: ActiveProjectile = projectiles[i];
      const accent: string = p.isOverdrive ? '#FFE56E' : p.weapon.accentColor;

      // 1. Stepped pixel lock-on target bracket on the rotating 3D planet surface
      const ringHalf: number = p.phase !== 'flying'
        ? (p.phase === 'imploding' ? Math.max(8, 28 * (1 - p.progress * 0.72)) : 12 + Math.sin(t * 24) * 2)
        : (p.originKind === 'space' ? Math.max(9, 26 * (1 - p.progress * 0.65)) : Math.max(7, 20 * (1 - p.progress * 0.58)));
      drawPixelBracket(ctx, p.targetScreenX, p.targetScreenY, ringHalf, pxStep * 2.5, pxStep, accent);

      if (p.originKind === 'space') {
        drawPixelRing(ctx, p.targetScreenX, p.targetScreenY, ringHalf + pxStep, pxStep, pxStep, '#FF5D73', 0.45 + p.progress * 0.45);
      }

      // 2. Stepped voxel-cube wake trail (no smooth vector ribbons!)
      if (p.phase === 'flying' && p.trail.length >= 2) {
        const baseCube: number = p.weapon.id === 'meteor' ? pxStep * 3.2 : (p.isSubMunition ? pxStep * 1.4 : pxStep * 2.0);
        const prevAlpha: number = ctx.globalAlpha;
        for (let k = 0; k < p.trail.length - 1; k++) {
          const frac: number = (k + 1) / p.trail.length;
          const sz: number = Math.max(pxStep, Math.round((baseCube * frac) / pxStep) * pxStep);
          const tp = p.trail[k];
          ctx.globalAlpha = frac * frac * 0.72;
          ctx.fillStyle = (p.weapon.id === 'meteor' && k % 2 === 0) ? '#FFE56E' : accent;
          ctx.fillRect(Math.round(tp.x / pxStep) * pxStep - sz * 0.5, Math.round(tp.y / pxStep) * pxStep - sz * 0.5, sz, sz);
        }
        ctx.globalAlpha = prevAlpha;
      }

      // 3. Special phase VFX + True 3D Voxel Projectile Model
      const unitPx: number = Math.max(1.8, 2.5 * p.scale);
      if (p.phase === 'drilling') {
        drawPixelRing(ctx, p.screenX, p.screenY, 10 + Math.sin(t * 36) * 3, pxStep, pxStep, '#FFA852', 0.85);
        mat3FromEuler(this.tmpMat, 0.35, 0.15, p.spinAngle);
        this.voxel3d.drawModel(ctx, buildProjDrillModel(), p.screenX, p.screenY, unitPx * 1.15, this.tmpMat, scorch, pxStep);
      } else if (p.phase === 'imploding') {
        const outerR: number = Math.max(6, 36 * (1 - p.progress * 0.78));
        drawPixelRing(ctx, p.screenX, p.screenY, outerR, pxStep * 1.5, pxStep, '#C975FF', 0.75);
        drawPixelRing(ctx, p.screenX, p.screenY, outerR * 0.55, pxStep, pxStep, '#8EF9FF', 0.85);
        mat3FromEuler(this.tmpMat, p.spinAngle * 0.7, p.spinAngle, p.spinAngle * 0.4);
        this.voxel3d.drawModel(ctx, buildProjSingularityModel(), p.screenX, p.screenY, unitPx * 1.25, this.tmpMat, scorch, pxStep);
      } else if (p.weapon.id === 'meteor') {
        mat3FromEuler(this.tmpMat, p.spinAngle * 0.8, p.spinAngle, p.spinAngle * 0.5);
        this.voxel3d.drawModel(ctx, buildProjMeteorModel(), p.screenX, p.screenY, unitPx * 1.35, this.tmpMat, scorch, pxStep);
      } else if (p.weapon.id === 'singularity') {
        drawPixelRing(ctx, p.screenX, p.screenY, 11 * p.scale, pxStep, pxStep, '#C975FF', 0.45 + 0.2 * Math.sin(t * 18));
        mat3FromEuler(this.tmpMat, p.spinAngle * 0.6, p.spinAngle, 0.3);
        this.voxel3d.drawModel(ctx, buildProjSingularityModel(), p.screenX, p.screenY, unitPx * 1.1, this.tmpMat, scorch, pxStep);
      } else if (p.weapon.id === 'drill') {
        mat3LookAt(this.tmpMat, Math.cos(p.angle), Math.sin(p.angle), -0.25, 0, 0, 1);
        this.voxel3d.drawModel(ctx, buildProjDrillModel(), p.screenX, p.screenY, unitPx * 1.1, this.tmpMat, scorch, pxStep);
      } else if (p.weapon.id === 'cluster') {
        if (p.isSubMunition) {
          mat3FromEuler(this.tmpMat, p.spinAngle, p.spinAngle * 0.7, 0);
          this.voxel3d.drawModel(ctx, buildProjClusterModel(true), p.screenX, p.screenY, unitPx * 1.3, this.tmpMat, scorch, pxStep);
        } else {
          mat3LookAt(this.tmpMat, Math.cos(p.angle), Math.sin(p.angle), -0.2, 0, 0, 1);
          this.voxel3d.drawModel(ctx, buildProjClusterModel(false), p.screenX, p.screenY, unitPx * 1.05, this.tmpMat, scorch, pxStep);
        }
      } else {
        mat3FromEuler(this.tmpMat, p.spinAngle * 0.7, p.spinAngle, p.angle);
        this.voxel3d.drawModel(ctx, buildProjGravelModel(p.isOverdrive), p.screenX, p.screenY, unitPx * 1.05, this.tmpMat, scorch, pxStep);
      }
    }
  }

  private drawCosmicEvent(
    ctx: ICanvas2D,
    ev: ActiveCosmicEvent | null,
    w: number,
    h: number,
    t: number,
    scorch: RgbColor,
    pxStep: number
  ): void {
    if (!ev) return;
    const ex: number = Math.round(ev.xNorm * w);
    const ey: number = Math.round(ev.yNorm * h);

    if (ev.type === 'void_scavenger') {
      const glow: number = 0.5 + 0.35 * Math.sin(t * 7);
      // Stepped pixel tractor beam cone under saucer
      ctx.save();
      ctx.globalAlpha = glow * 0.25;
      ctx.fillStyle = '#6EF2D6';
      for (let row = 0; row < 5; row++) {
        const rw: number = 12 + row * 8;
        ctx.fillRect(ex - rw * 0.5, ey + 10 + row * (pxStep * 3), rw, pxStep * 2);
      }
      ctx.restore();

      mat3FromEuler(this.tmpMat, 0.28, t * 1.6, 0.08 * Math.sin(t * 4));
      this.voxel3d.drawModel(ctx, buildUfoModel(ev.hitFlashTimer > 0), ex, ey, Math.max(3.2, pxStep * 1.7), this.tmpMat, scorch, pxStep);

      for (let i = 0; i < ev.maxHp; i++) {
        ctx.fillStyle = i < ev.hp ? '#FFE46B' : 'rgba(255,255,255,0.22)';
        ctx.fillRect(ex - 11 + i * 8, ey - 22, 6, 4);
      }
    } else {
      const dir: number = ev.vxNorm >= 0 ? -1 : 1;
      const prevAlpha: number = ctx.globalAlpha;
      for (let i = 1; i <= 6; i++) {
        ctx.globalAlpha = Math.max(0.1, 0.85 - i * 0.13);
        ctx.fillStyle = i % 2 === 0 ? '#78F8E0' : '#FFE46B';
        const s: number = Math.max(pxStep, Math.round((13 - i * 1.8) / pxStep) * pxStep);
        ctx.fillRect(ex + dir * i * 9 - s * 0.5, ey - dir * i * 2.5 - s * 0.5, s, s);
      }
      ctx.globalAlpha = prevAlpha;
      mat3FromEuler(this.tmpMat, t * 2.5, t * 3.1, 0.4);
      this.voxel3d.drawModel(ctx, buildCometModel(), ex, ey, Math.max(3.2, pxStep * 1.6), this.tmpMat, scorch, pxStep);
    }
  }

  private drawBeams(ctx: ICanvas2D, beams: BeamVisualState[], pxStep: number): void {
    for (let i = 0; i < beams.length; i++) {
      const b: BeamVisualState = beams[i];
      const alpha: number = Math.max(0, b.life / b.maxLife);
      drawPixelBeam(ctx, b.sourceX, b.sourceY, b.targetX, b.targetY, b.width + pxStep, pxStep, b.color, '#FFFFFF', alpha);
    }
  }

  private drawVfxLayer(ctx: ICanvas2D, pxStep: number): void {
    for (let i = 0; i < this.pool.shockwaves.length; i++) {
      const s = this.pool.shockwaves[i];
      if (!s.active) continue;
      drawPixelRing(ctx, s.x, s.y, s.radius, s.lineWidth, pxStep, s.color, Math.max(0, s.life / s.maxLife));
    }

    for (let i = 0; i < this.pool.particles.length; i++) {
      const p = this.pool.particles[i];
      if (!p.active) continue;
      const alpha: number = Math.max(0, p.life / p.maxLife);
      const sz: number = Math.max(pxStep, Math.round((p.size * (0.4 + 0.6 * alpha)) / pxStep) * pxStep);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = rgbToCss(p.colorRgb);
      ctx.fillRect(Math.round((p.x - sz * 0.5) / pxStep) * pxStep, Math.round((p.y - sz * 0.5) / pxStep) * pxStep, sz, sz);
    }
    ctx.globalAlpha = 1;

    for (let i = 0; i < this.pool.gems.length; i++) {
      const g = this.pool.gems[i];
      if (!g.active) continue;
      const gx: number = Math.round(g.x / pxStep) * pxStep;
      const gy: number = Math.round(g.y / pxStep) * pxStep;
      const s: number = Math.max(pxStep, Math.round(g.size));
      ctx.fillStyle = rgbToCss(g.colorRgb, 0.35);
      ctx.fillRect(gx - s, gy - s, s * 2, s * 2);
      ctx.fillStyle = rgbToCss(g.colorRgb);
      ctx.fillRect(gx - s * 0.5, gy - s * 0.5, s, s);
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(gx - 1, gy - 1, 2, 2);
    }

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    let lastFontSize: number = -1;
    for (let i = 0; i < this.pool.texts.length; i++) {
      const t = this.pool.texts[i];
      if (!t.active) continue;
      const alpha: number = Math.min(1, (t.life / t.maxLife) * 1.4);
      ctx.globalAlpha = Math.max(0, alpha);
      const fontSize: number = Math.round(13 * t.scale);
      if (fontSize !== lastFontSize) {
        ctx.font = `700 ${fontSize}px monospace`;
        lastFontSize = fontSize;
      }
      ctx.fillStyle = 'rgba(10, 8, 24, 0.85)';
      ctx.fillText(t.text, Math.round(t.x) + 1, Math.round(t.y) + 1);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, Math.round(t.x), Math.round(t.y));
    }
    ctx.globalAlpha = 1;
  }
}
