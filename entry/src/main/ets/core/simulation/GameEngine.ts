import { FACILITIES_CONFIG, FacilityId, getFacilityConfig } from '../config/FacilitiesConfig';
import { getPlanetConfig, packRgb } from '../config/PlanetsConfig';
import {
  PRESTIGE_TECHS_CONFIG,
  PrestigeTechId,
  UPGRADES_CONFIG,
  UpgradeId,
  getPrestigeTechConfig,
  getUpgradeConfig
} from '../config/UpgradesConfig';
import { WEAPONS_CONFIG, WeaponConfig, WeaponId, getWeaponConfig } from '../config/WeaponsConfig';
import { EventBus } from '../events/EventBus';
import {
  GameSaveData,
  HudFacilityItem,
  HudPlanetProgressItem,
  HudPrestigeTechItem,
  HudSnapshot,
  HudUpgradeItem,
  HudWeaponItem,
  SavedPlanetState,
  createDefaultSaveData,
  getFacilityLevel,
  getPrestigeTechLevel,
  getUpgradeLevel,
  setFacilityLevel,
  setPrestigeTechLevel,
  setUpgradeLevel,
  validateAndMigrateSave
} from '../model/GameState';
import {
  CarveResult3D,
  CoreShatterResult,
  DetachedVoxel,
  PlanetPixelBody,
  Point3D,
  ProjectedPoint3D,
  VOXEL_HALF,
  VoxelRayHit
} from '../model/PlanetPixelBody';
import { AmmoSystem } from './AmmoSystem';
import {
  calcPrestigeStardust,
  calcStartingGoldOnPrestige,
  getAmmoRegenRate,
  getCombinedEconomyMultiplier,
  getCritChance,
  getCritChanceMaxLevel,
  getCritMultiplier,
  getEffectiveWeaponGcd,
  getExactFacilityMultiCost,
  getExactUpgradeMultiCost,
  getExpectedCritFactor,
  getFacilityBulkBuy,
  getFacilityCost,
  getFacilityDpsRaw,
  getManualDamageBase,
  getMilestoneMultiplier,
  getMilestoneTier,
  getMineralValueMultiplier,
  getNextMilestone,
  getOverdriveAmmoRegenMultiplier,
  getOverdriveChargeSpeedMultiplier,
  getOverdriveDamageMultiplier,
  getOverdriveDuration,
  getOverdriveFacilitySurgeMultiplier,
  getPrestigeTechCost,
  getRockRefiningMultiplier,
  getUpgradeBulkBuy,
  getUpgradeCost,
  getVeinProspectingMultiplier,
  getWeaponCooldownReduction,
  rollCrit,
  rollDamageVariance
} from './EconomyMath';
import { ActiveCosmicEvent, EventDirector } from './EventDirector';
import { OfflineCalcResult, OfflineCalculator } from './OfflineCalculator';

export const FIXED_DT: number = 1 / 60;
export const MAX_DT: number = 0.1;
export const GESTURE_SPIN_THRESHOLD_VP: number = 8;
export const GESTURE_HOLD_FIRE_SEC: number = 0.14;
export const HUD_THROTTLE_MS: number = 150;
export const OVERDRIVE_DURATION_SEC: number = 6.0;

export interface PrereqCheck {
  met: boolean;
  label: string;
}

export type SupernovaPhase = 'idle' | 'instability' | 'exploding' | 'spawning';
export type GestureMode = 'none' | 'pending' | 'hold_fire' | 'spin';

export interface OrbitalWorldPos {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
}

export interface ViewportLayout {
  width: number;
  height: number;
  planetCx: number;
  planetCy: number;
  planetDrawRadius: number;
  goldAnchorX: number;
  goldAnchorY: number;
}

export interface TrailPoint {
  x: number;
  y: number;
}

export interface ActiveProjectile {
  id: number;
  weapon: WeaponConfig;
  startX: number;
  startY: number;
  arcSide: number;
  targetVx: number;
  targetVy: number;
  targetVz: number;
  planetIndex: number;
  elapsed: number;
  duration: number;
  phase: 'flying' | 'drilling' | 'imploding';
  phaseElapsed: number;
  phaseDuration: number;
  isSubMunition: boolean;
  hasSplit: boolean;
  originKind: 'turret' | 'space' | 'split';
  localDirX: number;
  localDirY: number;
  localDirZ: number;
  damage: number;
  isCrit: boolean;
  isSuperCrit: boolean;
  isOverdrive: boolean;
  screenX: number;
  screenY: number;
  prevScreenX: number;
  prevScreenY: number;
  angle: number;
  scale: number;
  spinAngle: number;
  trail: TrailPoint[];
  targetScreenX: number;
  targetScreenY: number;
  progress: number;
}

export interface SpiderVisualState {
  lat: number;
  lon: number;
  rSurf: number;
  nibbleFlash: number;
  phase: number;
  speed: number;
}

export interface BeamVisualState {
  sourceX: number;
  sourceY: number;
  targetX: number;
  targetY: number;
  life: number;
  maxLife: number;
  color: string;
  width: number;
}

export interface DropPodVisualState {
  startX: number;
  startY: number;
  startZ: number;
  targetVx: number;
  targetVy: number;
  targetVz: number;
  worldZ: number;
  planetIndex: number;
  damage: number;
  isCrit: boolean;
  progress: number;
  active: boolean;
  elite: boolean;
}

export interface FacilityVisualState {
  hiveLon: number;
  hiveR: number;
  carrierAngle: number;
  orbitalAngle: number;
  dysonAngle: number;
  spiders: SpiderVisualState[];
  pods: DropPodVisualState[];
  beams: BeamVisualState[];
}

export interface GestureResult {
  action: 'none' | 'event_hit' | 'event_defeated' | 'projectile_launched' | 'ammo_empty' | 'spin_release' | 'miss';
  weaponId?: WeaponId;
  damage?: number;
  isCrit?: boolean;
}

export class GameEngine {
  readonly bus: EventBus = new EventBus();
  readonly ammo: AmmoSystem;
  readonly events: EventDirector;
  save: GameSaveData;
  planet: PlanetPixelBody;
  readonly planetCache: Map<number, PlanetPixelBody> = new Map<number, PlanetPixelBody>();
  readonly projectiles: ActiveProjectile[] = [];

  viewport: ViewportLayout = {
    width: 420,
    height: 760,
    planetCx: 210,
    planetCy: 255,
    planetDrawRadius: 118,
    goldAnchorX: 72,
    goldAnchorY: 36
  };

  supernovaPhase: SupernovaPhase = 'idle';
  supernovaTimer: number = 0;
  planetSpawnScale: number = 1;
  elapsedTime: number = 0;

  // Auto-trigger harder Solar Overdrive burst (0..100 charge -> auto 8s frenzy!)
  overdriveCharge: number = 0;
  overdriveActiveSec: number = 0;
  comboCount: number = 0;
  private comboWindowSec: number = 0;
  private idleSinceManualHitSec: number = 0;

  // Bottom orbital launcher turret & hover reticle state
  launcherAimAngle: number = -Math.PI * 0.5;
  launcherRecoil: number = 0;
  hoverScreenX: number = 0;
  hoverScreenY: number = 0;
  hoverActive: boolean = false;

  // Rolling income-per-second tracker (credits/s over recent window)
  private recentGoldEarned: number = 0;
  private incomeSampleSec: number = 0;
  incomePerSec: number = 0;

  readonly visuals: FacilityVisualState = {
    hiveLon: -0.4,
    hiveR: 29.8,
    carrierAngle: 0.7,
    orbitalAngle: 0.0,
    dysonAngle: 0.0,
    spiders: [],
    pods: [],
    beams: []
  };

  private accumulator: number = 0;
  private autoTickTimers: number[] = [0, 0, 0, 0];
  private facilityUnitCursors: number[] = [0, 0, 0, 0];
  private hudTimerMs: number = 0;
  private hudListeners: ((snapshot: HudSnapshot) => void)[] = [];
  private rngState: number = 987654321;
  private projectileSeq: number = 0;

  // Unified gesture arbitration + hold-to-fire state (ALL 5 weapons)
  gestureMode: GestureMode = 'none';
  private activePointerId: number = -1;
  private pointerDownX: number = 0;
  private pointerDownY: number = 0;
  private pointerLastX: number = 0;
  private pointerLastY: number = 0;
  private pointerCumulativeDist: number = 0;
  private pointerHoldSec: number = 0;
  private firedDuringGesture: boolean = false;
  private lastDragVelX: number = 0;
  private lastDragVelY: number = 0;

  private lastOfflineResult: OfflineCalcResult | null = null;
  private autoSaveAccumSec: number = 0;
  private pendingDeferredSaveSec: number = -1;
  private prewarmPlanetIndex: number = -1;
  private prewarmBody: PlanetPixelBody | null = null;
  private saveCallback: ((data: GameSaveData) => void) | null = null;
  private pendingShatterTrigger: 'core_80' | 'total_75' = 'core_80';

  constructor(initialSave?: GameSaveData, seed: number = 987654321, deferPlanetInit: boolean = false) {
    this.rngState = (seed >>> 0) || 987654321;
    this.save = initialSave ? initialSave : createDefaultSaveData(Date.now());
    this.ammo = new AmmoSystem(this.save.planetClearedCount, this.save.upgrades.ammoRegen);
    this.events = new EventDirector(seed ^ 0x5a5a);
    this.planet = deferPlanetInit
      ? new PlanetPixelBody(getPlanetConfig(this.save.planetIndex), this.save.upgrades.veinProspecting, true)
      : this.getOrCreatePlanetBody(this.save.planetIndex);
    this.initVisualPools();
  }

  stepInitialPlanetLoad(zSlices: number = 8): number {
    if (!this.planet.isGenerationComplete()) {
      const done: boolean = this.planet.stepGeneration(zSlices);
      if (done) {
        this.restoreSavedStateOntoBody(this.planet, this.save.planetIndex);
        this.planetCache.set(this.save.planetIndex, this.planet);
      }
    }
    return this.planet.getGenerationProgress();
  }

  private restoreSavedStateOntoBody(body: PlanetPixelBody, planetIndex: number): void {
    for (let i = 0; i < this.save.planetStates.length; i++) {
      const st: SavedPlanetState = this.save.planetStates[i];
      if (st.planetIndex === planetIndex) {
        body.applyCarvedMaskRle(st.carvedMaskRle);
        body.exposedRock = st.exposedRock;
        body.exposedMantle = st.exposedMantle;
        body.exposedCore = st.exposedCore;
        break;
      }
    }
  }

  private clearPrewarm(): void {
    this.prewarmBody = null;
    this.prewarmPlanetIndex = -1;
  }

  private nextRand(): number {
    let x: number = this.rngState | 0;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.rngState = x >>> 0;
    return this.rngState / 4294967296;
  }

  private getOrCreatePlanetBody(planetIndex: number): PlanetPixelBody {
    const cached = this.planetCache.get(planetIndex);
    if (cached) {
      return cached;
    }
    const body = new PlanetPixelBody(getPlanetConfig(planetIndex), this.save.upgrades.veinProspecting);
    this.restoreSavedStateOntoBody(body, planetIndex);
    this.planetCache.set(planetIndex, body);
    return body;
  }

  private syncPlanetStateIntoSave(body: PlanetPixelBody): void {
    const idx: number = body.config.index;
    const pct: number = body.getTotalDestroyedRatio() * 100;
    let existingIdx: number = -1;
    for (let i = 0; i < this.save.planetStates.length; i++) {
      if (this.save.planetStates[i].planetIndex === idx) {
        existingIdx = i;
        break;
      }
    }
    if (pct <= 0 && !body.exposedRock && !body.exposedMantle && !body.exposedCore) {
      if (existingIdx >= 0) {
        this.save.planetStates.splice(existingIdx, 1);
      }
      return;
    }
    const record: SavedPlanetState = {
      planetIndex: idx,
      carvedMaskRle: body.exportCarvedMaskRle(),
      exposedRock: body.exposedRock,
      exposedMantle: body.exposedMantle,
      exposedCore: body.exposedCore,
      destroyedPct: pct
    };
    if (existingIdx >= 0) {
      this.save.planetStates[existingIdx] = record;
    } else {
      this.save.planetStates.push(record);
    }
  }

  private syncAllCachedPlanetsToSave(): void {
    this.planetCache.forEach((body: PlanetPixelBody) => {
      if (body.aliveTotalVoxels > 0) {
        this.syncPlanetStateIntoSave(body);
      }
    });
  }

  private initVisualPools(): void {
    this.visuals.spiders = [];
    for (let i = 0; i < 12; i++) {
      this.visuals.spiders.push({
        lat: (this.nextRand() - 0.5) * 1.9,
        lon: (i / 12) * Math.PI * 2,
        rSurf: 29.8,
        nibbleFlash: 0,
        phase: this.nextRand() * Math.PI * 2,
        speed: 0.25 + (i % 3) * 0.1
      });
    }
    this.visuals.pods = [];
    for (let i = 0; i < 8; i++) {
      this.visuals.pods.push({
        startX: 0,
        startY: 0,
        startZ: 0,
        targetVx: VOXEL_HALF,
        targetVy: VOXEL_HALF,
        targetVz: VOXEL_HALF + 25,
        worldZ: 0,
        planetIndex: 0,
        damage: 0,
        isCrit: false,
        progress: 0,
        active: false,
        elite: false
      });
    }
    this.visuals.beams = [];
  }

  private clearActivePods(): void {
    for (let i = 0; i < this.visuals.pods.length; i++) {
      this.visuals.pods[i].active = false;
    }
  }

  getCarrierWorldPos(cx: number, cy: number, drawR: number): OrbitalWorldPos {
    const a: number = this.visuals.carrierAngle;
    const orbitR: number = drawR * 1.32;
    const ox: number = Math.cos(a) * orbitR;
    const oy: number = Math.sin(a) * orbitR * 0.56 + Math.sin(this.elapsedTime * 3) * 2.5;
    const oz: number = Math.sin(a) * orbitR;
    return {
      x: cx + ox,
      y: cy + oy,
      z: oz,
      vx: -Math.sin(a) * orbitR * 0.42,
      vy: Math.cos(a) * orbitR * 0.56 * 0.42,
      vz: Math.cos(a) * orbitR * 0.42
    };
  }

  getSatelliteWorldPos(index: number, count: number, cx: number, cy: number, drawR: number): OrbitalWorldPos {
    const safeCount: number = Math.max(1, count);
    const a: number = this.visuals.orbitalAngle + (index / safeCount) * Math.PI * 2;
    const orbitR: number = drawR * 1.54;
    const ox: number = Math.cos(a) * orbitR;
    const oy: number = Math.sin(a) * orbitR * 0.48 + Math.sin(this.elapsedTime * 2 + index) * 3;
    const oz: number = Math.sin(a) * orbitR;
    return {
      x: cx + ox,
      y: cy + oy,
      z: oz,
      vx: Math.sin(a) * orbitR * 0.35,
      vy: -Math.cos(a) * orbitR * 0.48 * 0.35,
      vz: -Math.cos(a) * orbitR * 0.35
    };
  }

  getDysonPylonWorldPos(index: number, count: number, cx: number, cy: number, drawR: number): OrbitalWorldPos {
    const safeCount: number = Math.max(1, count);
    const a: number = this.visuals.dysonAngle + (index / safeCount) * Math.PI * 2;
    const rx: number = drawR * 1.72;
    const ry: number = drawR * 0.36;
    const tilt: number = -0.18;
    const cosT: number = Math.cos(tilt);
    const sinT: number = Math.sin(tilt);
    const ex: number = Math.cos(a) * rx;
    const ey: number = Math.sin(a) * ry;
    const ox: number = ex * cosT - ey * sinT;
    const oy: number = ex * sinT + ey * cosT;
    const oz: number = Math.sin(a) * rx;
    const dex: number = -Math.sin(a) * rx * 0.16;
    const dey: number = Math.cos(a) * ry * 0.16;
    return {
      x: cx + ox,
      y: cy + oy,
      z: oz,
      vx: dex * cosT - dey * sinT,
      vy: dex * sinT + dey * cosT,
      vz: Math.cos(a) * rx * 0.16
    };
  }

  setViewport(layout: ViewportLayout): void {
    this.viewport = {
      width: Math.max(100, layout.width),
      height: Math.max(100, layout.height),
      planetCx: layout.planetCx,
      planetCy: layout.planetCy,
      planetDrawRadius: Math.max(48, layout.planetDrawRadius),
      goldAnchorX: layout.goldAnchorX,
      goldAnchorY: layout.goldAnchorY
    };
  }

  onHudUpdate(listener: (snapshot: HudSnapshot) => void): () => void {
    this.hudListeners.push(listener);
    listener(this.buildHudSnapshot());
    return (): void => {
      const idx: number = this.hudListeners.indexOf(listener);
      if (idx >= 0) {
        this.hudListeners.splice(idx, 1);
      }
    };
  }

  setSaveCallback(cb: (data: GameSaveData) => void): void {
    this.saveCallback = cb;
  }

  notifyHudNow(): void {
    this.hudTimerMs = 0;
    const snap: HudSnapshot = this.buildHudSnapshot();
    for (let i = 0; i < this.hudListeners.length; i++) {
      this.hudListeners[i](snap);
    }
  }

  getAutoDps(): number {
    let raw: number = 0;
    for (let i = 0; i < FACILITIES_CONFIG.length; i++) {
      const cfg = FACILITIES_CONFIG[i];
      const lv: number = getFacilityLevel(this.save.facilities, cfg.id);
      raw += getFacilityDpsRaw(cfg, lv, this.save.prestigeTechs.startAccel);
    }
    const cc: number = getCritChance(this.save.upgrades.critChance, this.save.prestigeTechs.critOverflow);
    const cm: number = getCritMultiplier(this.save.upgrades.critMultiplier);
    const critExpect: number = getExpectedCritFactor(cc, cm);
    const prodBuff: number = this.events.getAllProductionMultiplier();
    const overclock: number = this.events.getFacilityOverclockMultiplier();
    const overSurge: number = this.overdriveActiveSec > 0
      ? getOverdriveFacilitySurgeMultiplier(this.save.prestigeTechs.overdriveCore)
      : 1.0;
    return raw * critExpect * prodBuff * overclock * overSurge;
  }

  getManualDpsEstimate(): number {
    const weapon: WeaponConfig = getWeaponConfig(this.save.equippedWeapon);
    const baseDmg: number = getManualDamageBase(this.save.upgrades.manualDamage, this.save.prestigeTechs.startAccel);
    const cc: number = getCritChance(this.save.upgrades.critChance, this.save.prestigeTechs.critOverflow);
    const cm: number = getCritMultiplier(this.save.upgrades.critMultiplier);
    const critExpect: number = getExpectedCritFactor(cc, cm);
    const overActive: boolean = this.overdriveActiveSec > 0;
    const regenBase: number = getAmmoRegenRate(this.save.upgrades.ammoRegen);
    const regen: number = overActive
      ? regenBase * getOverdriveAmmoRegenMultiplier(this.save.upgrades.overdrivePower)
      : regenBase;
    const effGcd: number = getEffectiveWeaponGcd(weapon, this.save.upgrades.weaponCdr, overActive);
    const effectiveRps: number = Math.min(regen, 1.0 / effGcd);
    const prodBuff: number = this.events.getAllProductionMultiplier() * (overActive ? this.getOverdriveDamageMult() : 1.0);
    return baseDmg * weapon.damageMultiplier * critExpect * effectiveRps * prodBuff;
  }

  getMineralMultiplier(): number {
    return (
      getMineralValueMultiplier(
        this.save.upgrades.mineralValue,
        this.save.prestigeTechs.stardustResonance
      ) * getVeinProspectingMultiplier(this.save.upgrades.veinProspecting)
    );
  }

  getRockMultiplier(): number {
    return getRockRefiningMultiplier(
      this.save.upgrades.rockRefining,
      this.save.prestigeTechs.stardustResonance
    );
  }

  getOverdriveDurationSec(): number {
    return getOverdriveDuration(
      this.save.upgrades.overdrivePower,
      this.save.prestigeTechs.overdriveCore
    );
  }

  getOverdriveDamageMult(): number {
    return getOverdriveDamageMultiplier(this.save.upgrades.overdrivePower);
  }

  getVisualUnitCount(facilityId: FacilityId): number {
    const cfg = getFacilityConfig(facilityId);
    const lv: number = getFacilityLevel(this.save.facilities, facilityId);
    if (lv <= 0) {
      return 0;
    }
    if (facilityId === 'surface_hive') {
      return Math.min(cfg.visualCap, lv);
    }
    if (facilityId === 'aero_carrier') {
      return Math.min(cfg.visualCap, Math.ceil(lv / 2));
    }
    if (facilityId === 'orbital_array') {
      return Math.min(cfg.visualCap, Math.ceil(lv / 3));
    }
    return Math.min(cfg.visualCap, Math.ceil(lv / 5));
  }

  getWeaponFlightDuration(weapon: WeaponConfig): number {
    let base: number = 0.46;
    switch (weapon.id) {
      case 'gravel': base = 0.46; break;
      case 'cluster': base = 0.62; break;
      case 'drill': base = 0.68; break;
      case 'meteor': base = 0.88; break;
      case 'singularity': base = 1.00; break;
    }
    const cdr: number = getWeaponCooldownReduction(this.save.upgrades.weaponCdr);
    const speedFactor: number = Math.max(0.75, 1 - cdr * 0.42);
    return base * speedFactor;
  }

  activateOverdrive(): boolean {
    if (this.overdriveActiveSec > 0 || this.overdriveCharge < 100) {
      return false;
    }
    const dur: number = this.getOverdriveDurationSec();
    this.overdriveCharge = 0;
    this.overdriveActiveSec = dur;
    this.ammo.grantBonusAmmo(2.0);
    this.bus.overdriveActivated.emit({ durationSec: dur });
    this.bus.audioCue.emit({ cue: 'overdrive', gain: 1.0 });
    this.bus.hapticCue.emit({ tier: 'heavy' });
    this.notifyHudNow();
    return true;
  }

  aimLauncherAt(x: number, y: number): void {
    const tx: number = this.viewport.planetCx;
    const ty: number = this.viewport.height - 14;
    const ang: number = Math.atan2(y - ty, x - tx);
    this.launcherAimAngle = Math.max(-Math.PI + 0.25, Math.min(-0.25, ang));
  }

  setHoverPosition(x: number, y: number, active: boolean): void {
    this.hoverScreenX = x;
    this.hoverScreenY = y;
    this.hoverActive = active;
    if (active) {
      this.aimLauncherAt(x, y);
    }
  }

  stepFrame(rawDtSec: number): void {
    const clampedDt: number = Math.max(0, Math.min(MAX_DT, rawDtSec));
    this.accumulator += clampedDt;
    while (this.accumulator >= FIXED_DT) {
      this.fixedUpdate(FIXED_DT);
      this.accumulator -= FIXED_DT;
    }

    if (this.pendingDeferredSaveSec >= 0) {
      this.pendingDeferredSaveSec -= clampedDt;
      if (this.pendingDeferredSaveSec <= 0) {
        this.pendingDeferredSaveSec = -1;
        this.autoSaveAccumSec = 0;
        this.triggerSave();
      }
    }

    this.hudTimerMs += clampedDt * 1000;
    if (this.hudTimerMs >= HUD_THROTTLE_MS) {
      this.notifyHudNow();
    }

    this.autoSaveAccumSec += clampedDt;
    if (this.autoSaveAccumSec >= 15) {
      this.autoSaveAccumSec = 0;
      this.triggerSave();
    }
  }

  fixedUpdate(dt: number): void {
    this.elapsedTime += dt;
    this.ammo.syncLimits(this.save.planetClearedCount, this.save.upgrades.ammoRegen);
    const overRegenMult: number = this.overdriveActiveSec > 0
      ? getOverdriveAmmoRegenMultiplier(this.save.upgrades.overdrivePower)
      : 1.0;
    this.ammo.tick(dt, overRegenMult);

    // Smooth launcher recoil recovery
    if (this.launcherRecoil > 0) {
      this.launcherRecoil = Math.max(0, this.launcherRecoil - dt * 28);
    }

    // Rolling income-per-second telemetry (updated every 1.0s)
    this.incomeSampleSec += dt;
    if (this.incomeSampleSec >= 1.0) {
      const instant: number = this.recentGoldEarned / this.incomeSampleSec;
      this.incomePerSec = this.incomePerSec * 0.45 + instant * 0.55;
      this.recentGoldEarned = 0;
      this.incomeSampleSec = 0;
    }

    if (this.comboWindowSec > 0) {
      this.comboWindowSec = Math.max(0, this.comboWindowSec - dt);
      if (this.comboWindowSec <= 0) {
        this.comboCount = 0;
      }
    }

    if (this.overdriveActiveSec > 0) {
      this.overdriveActiveSec = Math.max(0, this.overdriveActiveSec - dt);
    } else {
      this.idleSinceManualHitSec += dt;
      if (this.idleSinceManualHitSec > 2.8 && this.overdriveCharge > 0) {
        this.overdriveCharge = Math.max(0, this.overdriveCharge - dt * 9.0);
      }
    }

    // 3D quaternion trackball rotation
    this.planet.stepRotation(dt, this.gestureMode === 'spin');

    // Update pulsing weakpoints
    for (let i = 0; i < this.planet.weakpoints.length; i++) {
      this.planet.weakpoints[i].pulsePhase += dt * 4.6;
    }

    // Cosmic event scheduling
    const evTick = this.events.tick(dt);
    if (evTick.spawned) {
      this.emitCosmicSpawned(evTick.spawned);
    }

    // Unified hold-to-fire state machine (works identically for ALL 5 weapons!)
    if (this.gestureMode === 'pending') {
      this.pointerHoldSec += dt;
      if (this.pointerHoldSec >= GESTURE_HOLD_FIRE_SEC) {
        this.gestureMode = 'hold_fire';
        const firstRes: GestureResult = this.tryManualFireAt(this.pointerLastX, this.pointerLastY);
        if (firstRes.action === 'projectile_launched') {
          this.firedDuringGesture = true;
        }
      }
    } else if (this.gestureMode === 'hold_fire') {
      if (this.ammo.canFire()) {
        const repeatRes: GestureResult = this.tryManualFireAt(this.pointerLastX, this.pointerLastY);
        if (repeatRes.action === 'projectile_launched') {
          this.firedDuringGesture = true;
        }
      }
    }

    // Advance thrown / plunging / drilling / imploding projectiles
    this.updateProjectiles(dt);

    // Update facility visual orbits, spider surface grounding & physical drop pods
    this.updateVisuals(dt);

    // Supernova state machine
    if (this.supernovaPhase !== 'idle') {
      this.updateSupernova(dt);
      return;
    }

    this.updateAutonomousFacilities(dt);
  }

  private updateProjectiles(dt: number): void {
    const newChildren: ActiveProjectile[] = [];

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p: ActiveProjectile = this.projectiles[i];
      p.prevScreenX = p.screenX;
      p.prevScreenY = p.screenY;

      // Track live rotating 3D target point
      const body: PlanetPixelBody = p.planetIndex === this.save.planetIndex
        ? this.planet
        : this.getOrCreatePlanetBody(p.planetIndex);
      const proj: ProjectedPoint3D = body.localToWorld3D(
        p.targetVx,
        p.targetVy,
        p.targetVz,
        this.viewport.planetCx,
        this.viewport.planetCy,
        this.viewport.planetDrawRadius * this.planetSpawnScale
      );
      p.targetScreenX = proj.x;
      p.targetScreenY = proj.y;

      // Phase 2: Anchored surface drilling (drill) or vortex implosion (singularity)
      if (p.phase !== 'flying') {
        p.phaseElapsed += dt;
        p.screenX = proj.x;
        p.screenY = proj.y;
        p.progress = Math.min(1, p.phaseElapsed / Math.max(0.05, p.phaseDuration));
        if (p.phase === 'drilling') {
          p.spinAngle += dt * 32;
          p.scale = 1.05 - p.progress * 0.16;
        } else {
          p.spinAngle += dt * (18 + p.progress * 28);
          p.scale = 1.15 * (1 - p.progress * 0.55) + 0.18;
        }
        if (p.phaseElapsed >= p.phaseDuration) {
          this.projectiles.splice(i, 1);
          if (p.planetIndex === this.save.planetIndex && this.supernovaPhase === 'idle') {
            this.resolveProjectileImpact(p);
          }
        }
        continue;
      }

      // Phase 1: Flight trajectory
      p.elapsed += dt;
      const t: number = Math.min(1, p.elapsed / Math.max(0.05, p.duration));
      p.progress = t;

      if (p.originKind === 'space') {
        // Meteor plunges steeply from upper deep space with gravity acceleration
        const ease: number = Math.pow(t, 1.55);
        p.screenX = p.startX + (proj.x - p.startX) * ease;
        p.screenY = p.startY + (proj.y - p.startY) * ease;
        p.scale = 1.48 - t * 0.42;
        p.spinAngle += dt * 6.5;
      } else if (p.originKind === 'split') {
        // Cluster sub-munition fans outward briefly then arcs cleanly into its target pit
        const arcLift: number = Math.sin(t * Math.PI);
        p.screenX = p.startX + (proj.x - p.startX) * t + p.arcSide * arcLift * 20;
        p.screenY = p.startY + (proj.y - p.startY) * t - arcLift * 22;
        p.scale = 0.85 - t * 0.15;
        p.spinAngle += dt * 14;
      } else {
        // Weighty 3D parabolic bezier arc from bottom 3D orbital turret
        let ease: number = t * t * (3 - 2 * t);
        if (p.weapon.id === 'drill') {
          ease = Math.pow(t, 1.38);
        } else if (p.weapon.id === 'gravel') {
          ease = 1 - Math.pow(1 - t, 1.6);
        }

        const arcLift: number = Math.sin(t * Math.PI);
        const sideAmp: number = p.weapon.id === 'drill'
          ? Math.min(44, this.viewport.width * 0.07)
          : Math.min(84, this.viewport.width * 0.13);
        const highAmp: number = p.weapon.id === 'singularity' ? 88 : 62;

        const linearX: number = p.startX + (proj.x - p.startX) * ease;
        const linearY: number = p.startY + (proj.y - p.startY) * ease;
        p.screenX = linearX + p.arcSide * arcLift * sideAmp;
        p.screenY = linearY - arcLift * highAmp;
        p.scale = (1.55 - t * 0.65) * (1 + arcLift * 0.2);
        p.spinAngle += dt * (p.weapon.id === 'singularity' ? 14 : 10);
      }

      const vx: number = p.screenX - p.prevScreenX;
      const vy: number = p.screenY - p.prevScreenY;
      if (vx * vx + vy * vy > 0.04) {
        p.angle = Math.atan2(vy, vx);
      }

      p.trail.push({ x: p.screenX, y: p.screenY });
      if (p.trail.length > 12) {
        p.trail.shift();
      }

      // Cluster shell physically splits mid-air into 3 real voxel sub-munitions!
      if (p.weapon.id === 'cluster' && !p.isSubMunition && !p.hasSplit && t >= 0.58) {
        p.hasSplit = true;
        this.spawnClusterSubMunitions(p, body, newChildren);
        this.projectiles.splice(i, 1);
        continue;
      }

      if (t >= 1) {
        if (p.weapon.id === 'drill') {
          p.phase = 'drilling';
          p.phaseElapsed = 0;
          p.phaseDuration = 0.30;
          p.progress = 0;
          p.trail.length = 0;
          this.bus.audioCue.emit({ cue: 'fire_drill', gain: 0.45 });
        } else if (p.weapon.id === 'singularity') {
          p.phase = 'imploding';
          p.phaseElapsed = 0;
          p.phaseDuration = 0.34;
          p.progress = 0;
          p.trail.length = 0;
          this.bus.audioCue.emit({ cue: 'fire_singularity', gain: 0.45 });
        } else {
          this.projectiles.splice(i, 1);
          if (p.planetIndex === this.save.planetIndex && this.supernovaPhase === 'idle') {
            this.resolveProjectileImpact(p);
          }
        }
      }
    }

    for (let i = 0; i < newChildren.length; i++) {
      this.projectiles.push(newChildren[i]);
    }
  }

  private spawnClusterSubMunitions(parent: ActiveProjectile, body: PlanetPixelBody, out: ActiveProjectile[]): void {
    const cx: number = parent.targetVx - (VOXEL_HALF - 0.5);
    const cy: number = parent.targetVy - (VOXEL_HALF - 0.5);
    const cz: number = parent.targetVz - (VOXEL_HALF - 0.5);
    const len: number = Math.sqrt(cx * cx + cy * cy + cz * cz) || 1;
    const nx: number = cx / len;
    const ny: number = cy / len;
    const nz: number = cz / len;

    const refX: number = Math.abs(ny) < 0.85 ? 0 : 1;
    const refY: number = Math.abs(ny) < 0.85 ? 1 : 0;
    let tx1: number = -nz * refY;
    let ty1: number = nz * refX;
    let tz1: number = nx * refY - ny * refX;
    const tLen: number = Math.sqrt(tx1 * tx1 + ty1 * ty1 + tz1 * tz1) || 1;
    tx1 /= tLen; ty1 /= tLen; tz1 /= tLen;

    const weights: number[] = [0.40, 0.30, 0.30];
    const offsets: number[] = [0, -4.8, 4.8];
    const arcs: number[] = [0, -1, 1];

    for (let k = 0; k < 3; k++) {
      let tvx: number = parent.targetVx;
      let tvy: number = parent.targetVy;
      let tvz: number = parent.targetVz;
      if (k > 0) {
        const snapped = body.findNearestAlive3D(
          parent.targetVx + tx1 * offsets[k],
          parent.targetVy + ty1 * offsets[k],
          parent.targetVz + tz1 * offsets[k]
        );
        if (snapped) {
          tvx = snapped.x;
          tvy = snapped.y;
          tvz = snapped.z;
        }
      }
      this.projectileSeq += 1;
      out.push({
        id: this.projectileSeq,
        weapon: parent.weapon,
        startX: parent.screenX,
        startY: parent.screenY,
        arcSide: arcs[k],
        targetVx: tvx,
        targetVy: tvy,
        targetVz: tvz,
        planetIndex: parent.planetIndex,
        elapsed: 0,
        duration: 0.28,
        phase: 'flying',
        phaseElapsed: 0,
        phaseDuration: 0,
        isSubMunition: true,
        hasSplit: true,
        originKind: 'split',
        localDirX: parent.localDirX,
        localDirY: parent.localDirY,
        localDirZ: parent.localDirZ,
        damage: parent.damage * weights[k],
        isCrit: parent.isCrit,
        isSuperCrit: parent.isSuperCrit,
        isOverdrive: parent.isOverdrive,
        screenX: parent.screenX,
        screenY: parent.screenY,
        prevScreenX: parent.screenX,
        prevScreenY: parent.screenY,
        angle: parent.angle,
        scale: 0.85,
        spinAngle: k * 1.1,
        trail: [{ x: parent.screenX, y: parent.screenY }],
        targetScreenX: parent.targetScreenX,
        targetScreenY: parent.targetScreenY,
        progress: 0
      });
    }
    this.bus.audioCue.emit({ cue: 'fire_cluster', gain: 0.5 });
  }

  private resolveProjectileImpact(p: ActiveProjectile): void {
    const wpExtraR: number = p.weapon.id === 'singularity' ? 3.0 : 0;
    const isWeakpoint: boolean = this.planet.checkWeakpointHit(p.targetVx, p.targetVy, p.targetVz, wpExtraR);
    const wpDmgMult: number = isWeakpoint
      ? (p.weapon.id === 'gravel' ? 2.5 * 1.35 : 2.5)
      : 1.0;
    const wpGoldMult: number = isWeakpoint ? 2.0 : 1.0;

    // Weapon tactical layer bonus based on distance from center of 3D planet
    const dxC: number = p.targetVx - (VOXEL_HALF - 0.5);
    const dyC: number = p.targetVy - (VOXEL_HALF - 0.5);
    const dzC: number = p.targetVz - (VOXEL_HALF - 0.5);
    const rImpact: number = Math.sqrt(dxC * dxC + dyC * dyC + dzC * dzC);
    let layerBonus: number = 1.0;
    if (p.weapon.id === 'cluster' && rImpact > 22) {
      layerBonus = 1.4; // Cluster excels at blasting outer crust/ocean/ice
    } else if (p.weapon.id === 'drill' && rImpact <= 17.5) {
      layerBonus = 1.6; // Thermal Drill melts inner mantle & core
    }

    const finalDmg: number = p.damage * wpDmgMult * layerBonus;
    const torqueScale: number = p.isSubMunition ? 0.45 : 1.0;

    this.planet.applyImpactTorque3D(
      p.targetVx,
      p.targetVy,
      p.targetVz,
      p.weapon.recoilTorque * torqueScale * (isWeakpoint ? 1.35 : 1.0)
    );

    const carve: CarveResult3D = p.isSubMunition
      ? this.planet.carveAutoDamage3D(p.targetVx, p.targetVy, p.targetVz, 3.0, finalDmg)
      : this.planet.carveWeapon3D(p.targetVx, p.targetVy, p.targetVz, p.weapon, finalDmg);

    const world: ProjectedPoint3D = this.planet.localToWorld3D(
      p.targetVx,
      p.targetVy,
      p.targetVz,
      this.viewport.planetCx,
      this.viewport.planetCy,
      this.viewport.planetDrawRadius * this.planetSpawnScale
    );

    // Update combo & harder Auto-Trigger Solar Overdrive charge
    this.comboCount += 1;
    this.comboWindowSec = 2.2;
    this.idleSinceManualHitSec = 0;

    if (this.overdriveActiveSec <= 0) {
      const baseHeat: number = (isWeakpoint ? 12.0 : (p.isCrit ? 4.5 : 2.5)) * (p.isSubMunition ? 0.4 : 1.0);
      const comboMult: number = this.comboCount >= 5 ? 1.35 : 1.0;
      const chargeSpeed: number = getOverdriveChargeSpeedMultiplier(this.save.prestigeTechs.overdriveCore);
      this.overdriveCharge = Math.min(100, this.overdriveCharge + baseHeat * comboMult * chargeSpeed);
      if (this.overdriveCharge >= 100) {
        this.activateOverdrive();
      }
    }

    if (isWeakpoint) {
      this.ammo.refund(0.4);
      const bonusGold: number = Math.max(8, carve.goldValue * this.getMineralMultiplier() * 1.0);
      this.addGold(bonusGold);
      this.bus.weakpointHit.emit({
        worldX: world.x,
        worldY: world.y,
        bonusGold,
        ammoRefund: 0.4
      });
      this.bus.audioCue.emit({ cue: 'weakpoint', gain: 0.95 });
    }

    this.processCarveOutcome(
      carve,
      p.targetVx,
      p.targetVy,
      p.targetVz,
      p.isSubMunition ? 3.0 : p.weapon.craterRadius,
      p.weapon.id,
      finalDmg,
      p.isCrit || isWeakpoint,
      isWeakpoint,
      true,
      p.weapon.id === 'singularity',
      p.weapon.recoilTorque * torqueScale,
      p.isSubMunition ? 0 : p.weapon.hitstopSec,
      wpGoldMult
    );

    if (p.isCrit && !isWeakpoint) {
      this.bus.critHit.emit({
        worldX: world.x,
        worldY: world.y,
        damage: finalDmg,
        isSuperCrit: p.isSuperCrit
      });
      this.bus.audioCue.emit({ cue: 'crit', gain: 0.72 });
    }
    this.bus.audioCue.emit({ cue: p.weapon.audioCue, gain: p.isSubMunition ? 0.55 : 0.85 });
    this.bus.hapticCue.emit({ tier: isWeakpoint ? 'heavy' : p.weapon.hapticTier });

    this.syncPlanetStateIntoSave(this.planet);

    const shatterCheck = this.planet.checkCoreShatterTrigger();
    if (shatterCheck) {
      this.startSupernova(shatterCheck);
    }
    this.notifyHudNow();
  }

  private emitCosmicSpawned(ev: ActiveCosmicEvent): void {
    this.bus.cosmicEventSpawned.emit({
      eventId: ev.id,
      eventType: ev.type,
      rewardType: ev.rewardType,
      durationSec: ev.lifeSec,
      worldX: ev.xNorm * this.viewport.width,
      worldY: ev.yNorm * this.viewport.height
    });
    this.bus.audioCue.emit({ cue: 'event_spawn', gain: 0.7 });
  }

  private updateSupernova(dt: number): void {
    this.supernovaTimer -= dt;
    if (this.supernovaPhase === 'instability' || this.supernovaPhase === 'exploding') {
      if (this.prewarmBody !== null && !this.prewarmBody.isGenerationComplete()) {
        this.prewarmBody.stepGeneration(2);
      }
    }
    if (this.supernovaPhase === 'instability') {
      this.planet.angVelY += dt * 5.0;
      if (this.supernovaTimer <= 0) {
        this.supernovaPhase = 'exploding';
        this.supernovaTimer = 1.1;
        this.completePlanetShatter();
      }
    } else if (this.supernovaPhase === 'exploding') {
      if (this.supernovaTimer <= 0) {
        this.advanceToNextPlanet();
      }
    } else if (this.supernovaPhase === 'spawning') {
      const progress: number = 1 - Math.max(0, this.supernovaTimer / 0.45);
      const s: number = progress < 1 ? 1 - Math.pow(1 - progress, 3) : 1;
      this.planetSpawnScale = Math.max(0.05, s);
      if (this.supernovaTimer <= 0) {
        this.supernovaPhase = 'idle';
        this.planetSpawnScale = 1;
        this.notifyHudNow();
      }
    }
  }

  private startSupernova(trigger: 'core_80' | 'total_75'): void {
    if (this.supernovaPhase !== 'idle') {
      return;
    }
    this.pendingShatterTrigger = trigger;
    this.supernovaPhase = 'instability';
    this.supernovaTimer = 0.55;
    this.projectiles.length = 0;
    this.clearActivePods();
    const nextIdx: number = this.save.planetIndex + 1;
    if (!this.planetCache.has(nextIdx)) {
      this.prewarmPlanetIndex = nextIdx;
      this.prewarmBody = new PlanetPixelBody(getPlanetConfig(nextIdx), this.save.upgrades.veinProspecting, true);
    }
    this.bus.hapticCue.emit({ tier: 'heavy' });
    this.bus.audioCue.emit({ cue: 'core_shatter', gain: 1.0 });
    this.notifyHudNow();
  }

  private completePlanetShatter(): void {
    const shatter: CoreShatterResult = this.planet.shatterAllRemaining(this.pendingShatterTrigger);
    const valMult: number = this.getMineralMultiplier();
    const prodMult: number = this.events.getAllProductionMultiplier();
    const totalBonusGold: number = (shatter.remainingGold + shatter.coreBonusGold) * valMult * prodMult;
    this.addGold(totalBonusGold);

    this.bus.coreShattered.emit({
      planetIndex: this.save.planetIndex,
      planetName: this.planet.config.name,
      trigger: shatter.trigger,
      coreBonusGold: shatter.coreBonusGold * valMult * prodMult
    });

    const maxBurstGems: number = Math.min(48, shatter.samples.length);
    const step: number = maxBurstGems > 0 ? shatter.samples.length / maxBurstGems : 1;
    const perSampleGold: number = maxBurstGems > 0
      ? totalBonusGold / maxBurstGems
      : totalBonusGold;

    for (let i = 0; i < maxBurstGems; i++) {
      const sample: DetachedVoxel = shatter.samples[Math.floor(i * step)];
      const world = this.planet.localToWorld3D(
        sample.localX,
        sample.localY,
        sample.localZ,
        this.viewport.planetCx,
        this.viewport.planetCy,
        this.viewport.planetDrawRadius
      );
      this.bus.gemDrop.emit({
        worldX: world.x,
        worldY: world.y,
        goldValue: perSampleGold,
        colorRgb: sample.colorRgb,
        isCoreGem: true,
        instantVacuum: false
      });
    }

    // Clear saved mask for the conquered planet so revisiting starts a fresh intact sphere
    this.planetCache.delete(this.save.planetIndex);
    for (let i = this.save.planetStates.length - 1; i >= 0; i--) {
      if (this.save.planetStates[i].planetIndex === this.save.planetIndex) {
        this.save.planetStates.splice(i, 1);
      }
    }

    if (this.save.planetIndex > this.save.highestPlanetCleared) {
      this.save.highestPlanetCleared = this.save.planetIndex;
      this.save.planetClearedCount = this.save.highestPlanetCleared + 1;
      this.ammo.syncLimits(this.save.planetClearedCount, this.save.upgrades.ammoRegen);
      this.bus.planetCleared.emit({
        planetIndex: this.save.planetIndex,
        newMaxAmmo: this.ammo.maxAmmo
      });
    }
    // Defer JSON serialization & Preferences flush off the explosion frame
    this.pendingDeferredSaveSec = 0.35;
    this.notifyHudNow();
  }

  private advanceToNextPlanet(): void {
    const nextIdx: number = this.save.planetIndex + 1;
    this.save.planetIndex = nextIdx;
    if (this.prewarmBody !== null && this.prewarmPlanetIndex === nextIdx) {
      const readyBody: PlanetPixelBody = this.prewarmBody;
      this.clearPrewarm();
      if (!readyBody.isGenerationComplete()) {
        readyBody.stepGeneration(64);
      }
      this.restoreSavedStateOntoBody(readyBody, nextIdx);
      this.planetCache.set(nextIdx, readyBody);
      this.planet = readyBody;
    } else {
      this.clearPrewarm();
      this.planet = this.getOrCreatePlanetBody(nextIdx);
    }
    this.supernovaPhase = 'spawning';
    this.supernovaTimer = 0.45;
    this.planetSpawnScale = 0.05;
    this.notifyHudNow();
  }

  private updateVisuals(dt: number): void {
    this.visuals.hiveLon += dt * 0.25;
    this.visuals.carrierAngle += dt * 0.42;
    this.visuals.orbitalAngle -= dt * 0.35;
    this.visuals.dysonAngle += dt * 0.16;

    // Ground the hive dome right onto the carved surface radius
    this.visuals.hiveR = this.planet.getSurfaceRadiusAtLocalDir(
      Math.cos(this.visuals.hiveLon),
      -0.13,
      Math.sin(this.visuals.hiveLon)
    );

    const spiderCount: number = this.getVisualUnitCount('surface_hive');
    for (let i = 0; i < spiderCount; i++) {
      const sp: SpiderVisualState = this.visuals.spiders[i];
      sp.lon += dt * sp.speed * (i % 2 === 0 ? 1 : -1);
      sp.phase += dt * 9.0;
      if (sp.nibbleFlash > 0) {
        sp.nibbleFlash = Math.max(0, sp.nibbleFlash - dt * 3.0);
      }
      const dx: number = Math.cos(sp.lat) * Math.cos(sp.lon);
      const dy: number = Math.sin(sp.lat);
      const dz: number = Math.cos(sp.lat) * Math.sin(sp.lon);
      sp.rSurf = this.planet.getSurfaceRadiusAtLocalDir(dx, dy, dz) + 0.8;
    }

    const drawR: number = this.viewport.planetDrawRadius * this.planetSpawnScale;
    for (let i = 0; i < this.visuals.pods.length; i++) {
      const pod: DropPodVisualState = this.visuals.pods[i];
      if (!pod.active) continue;
      pod.progress += dt * 1.45;
      const targetW: ProjectedPoint3D = this.planet.localToWorld3D(
        pod.targetVx,
        pod.targetVy,
        pod.targetVz,
        this.viewport.planetCx,
        this.viewport.planetCy,
        drawR
      );
      pod.worldZ = pod.startZ + (targetW.z - pod.startZ) * Math.min(1, pod.progress);

      if (pod.progress >= 1) {
        pod.active = false;
        // Drop pod deals damage & extracts resources ON PHYSICAL IMPACT!
        if (pod.planetIndex === this.save.planetIndex && this.supernovaPhase === 'idle' && pod.damage > 0) {
          const carve: CarveResult3D = this.planet.carveAutoDamage3D(
            pod.targetVx,
            pod.targetVy,
            pod.targetVz,
            3.0,
            pod.damage
          );
          this.processCarveOutcome(
            carve,
            pod.targetVx,
            pod.targetVy,
            pod.targetVz,
            3.0,
            'aero_carrier',
            pod.damage,
            pod.isCrit,
            false,
            false,
            false,
            0,
            0,
            1.0
          );
          const shatterCheck = this.planet.checkCoreShatterTrigger();
          if (shatterCheck) {
            this.startSupernova(shatterCheck);
          }
        }
      }
    }

    for (let i = this.visuals.beams.length - 1; i >= 0; i--) {
      this.visuals.beams[i].life -= dt;
      if (this.visuals.beams[i].life <= 0) {
        this.visuals.beams.splice(i, 1);
      }
    }
  }

  private updateAutonomousFacilities(dt: number): void {
    const intervals: number[] = [0.45, 0.72, 0.55, 0.42];
    const radii: number[] = [2.2, 3.0, 2.5, 3.4];

    const prodBuff: number = this.events.getAllProductionMultiplier();
    const overclock: number = this.events.getFacilityOverclockMultiplier();
    const overSurge: number = this.overdriveActiveSec > 0
      ? getOverdriveFacilitySurgeMultiplier(this.save.prestigeTechs.overdriveCore)
      : 1.0;
    const cc: number = getCritChance(this.save.upgrades.critChance, this.save.prestigeTechs.critOverflow);
    const cm: number = getCritMultiplier(this.save.upgrades.critMultiplier);
    const cx: number = this.viewport.planetCx;
    const cy: number = this.viewport.planetCy;
    const drawR: number = this.viewport.planetDrawRadius * this.planetSpawnScale;

    for (let i = 0; i < FACILITIES_CONFIG.length; i++) {
      const cfg = FACILITIES_CONFIG[i];
      const lv: number = getFacilityLevel(this.save.facilities, cfg.id);
      if (lv <= 0) continue;

      this.autoTickTimers[i] += dt;
      const interval: number = intervals[i];
      if (this.autoTickTimers[i] < interval) continue;
      this.autoTickTimers[i] -= interval;

      const dpsRaw: number = getFacilityDpsRaw(cfg, lv, this.save.prestigeTechs.startAccel);
      const critRes = rollCrit(cc, cm, this.nextRand());
      const variance: number = rollDamageVariance(this.nextRand());
      const dmg: number = dpsRaw * interval * prodBuff * overclock * overSurge * critRes.multiplier * variance;
      const tier: number = getMilestoneTier(lv);
      const beamColor: string = tier >= 1 ? cfg.eliteColor : cfg.accentColor;

      if (cfg.id === 'surface_hive') {
        const spiderCount: number = Math.max(1, this.getVisualUnitCount('surface_hive'));
        const spIdx: number = this.facilityUnitCursors[0] % spiderCount;
        this.facilityUnitCursors[0] = (this.facilityUnitCursors[0] + 1) % 10000;
        const sp: SpiderVisualState = this.visuals.spiders[spIdx];
        const dx: number = Math.cos(sp.lat) * Math.cos(sp.lon);
        const dy: number = Math.sin(sp.lat);
        const dz: number = Math.cos(sp.lat) * Math.sin(sp.lon);
        const target: Point3D | null = this.planet.raycastInwardLocal(dx, dy, dz);
        if (!target) continue;
        const tx: number = target.x - (VOXEL_HALF - 0.5);
        const ty: number = target.y - (VOXEL_HALF - 0.5);
        const tz: number = target.z - (VOXEL_HALF - 0.5);
        sp.rSurf = Math.sqrt(tx * tx + ty * ty + tz * tz) + 0.8;
        sp.nibbleFlash = 1.0;

        const carve: CarveResult3D = this.planet.carveAutoDamage3D(target.x, target.y, target.z, radii[i], dmg);
        this.processCarveOutcome(
          carve,
          target.x,
          target.y,
          target.z,
          radii[i],
          cfg.id,
          dmg,
          critRes.isCrit,
          false,
          false,
          false,
          0,
          0,
          1.0
        );
      } else if (cfg.id === 'aero_carrier') {
        const carrierPos: OrbitalWorldPos = this.getCarrierWorldPos(cx, cy, drawR);
        const localDir: Point3D = this.planet.worldDirToLocal(carrierPos.x - cx, carrierPos.y - cy, carrierPos.z);
        const target: Point3D | null = this.planet.raycastInwardLocal(localDir.x, localDir.y, localDir.z);
        if (!target) continue;
        this.spawnDropPod(
          carrierPos.x,
          carrierPos.y,
          carrierPos.z,
          target.x,
          target.y,
          target.z,
          dmg,
          critRes.isCrit,
          tier >= 1
        );
        continue; // Damage & ore yield happen when pod lands on the planet!
      } else if (cfg.id === 'orbital_array') {
        const satCount: number = Math.max(1, this.getVisualUnitCount('orbital_array'));
        const satIdx: number = this.facilityUnitCursors[2] % satCount;
        this.facilityUnitCursors[2] = (this.facilityUnitCursors[2] + 1) % 10000;
        const satPos: OrbitalWorldPos = this.getSatelliteWorldPos(satIdx, satCount, cx, cy, drawR);
        const localDir: Point3D = this.planet.worldDirToLocal(satPos.x - cx, satPos.y - cy, satPos.z);
        const target: Point3D | null = this.planet.raycastInwardLocal(localDir.x, localDir.y, localDir.z);
        if (!target) continue;

        const carve: CarveResult3D = this.planet.carveAutoDamage3D(target.x, target.y, target.z, radii[i], dmg);
        this.processCarveOutcome(
          carve,
          target.x,
          target.y,
          target.z,
          radii[i],
          cfg.id,
          dmg,
          critRes.isCrit,
          false,
          false,
          false,
          0,
          0,
          1.0
        );
        const targetWorld: ProjectedPoint3D = this.planet.localToWorld3D(target.x, target.y, target.z, cx, cy, drawR);
        this.pushBeam(satPos.x, satPos.y, targetWorld.x, targetWorld.y, 0.24, beamColor, tier >= 2 ? 3.5 : 2.2);
      } else {
        // Dyson Siphon Pylon: pulls from the deepest exposed core/mantle facing that pylon!
        const pylonCount: number = Math.max(1, this.getVisualUnitCount('dyson_siphon'));
        const pylonIdx: number = this.facilityUnitCursors[3] % pylonCount;
        this.facilityUnitCursors[3] = (this.facilityUnitCursors[3] + 1) % 10000;
        const pylonPos: OrbitalWorldPos = this.getDysonPylonWorldPos(pylonIdx, pylonCount, cx, cy, drawR);
        const localDir: Point3D = this.planet.worldDirToLocal(pylonPos.x - cx, pylonPos.y - cy, pylonPos.z);
        const target: Point3D | null = this.planet.findDeepestFacingVoxelLocal(localDir.x, localDir.y, localDir.z);
        if (!target) continue;

        const carve: CarveResult3D = this.planet.carveAutoDamage3D(target.x, target.y, target.z, radii[i], dmg);
        this.processCarveOutcome(
          carve,
          target.x,
          target.y,
          target.z,
          radii[i],
          cfg.id,
          dmg,
          critRes.isCrit,
          false,
          false,
          false,
          0,
          0,
          1.0
        );
        const targetWorld: ProjectedPoint3D = this.planet.localToWorld3D(target.x, target.y, target.z, cx, cy, drawR);
        this.pushBeam(pylonPos.x, pylonPos.y, targetWorld.x, targetWorld.y, 0.34, beamColor, tier >= 2 ? 6.0 : 4.2);
      }

      const shatterCheck = this.planet.checkCoreShatterTrigger();
      if (shatterCheck) {
        this.startSupernova(shatterCheck);
        break;
      }
    }
  }

  private spawnDropPod(
    sx: number,
    sy: number,
    sz: number,
    tx: number,
    ty: number,
    tz: number,
    damage: number,
    isCrit: boolean,
    elite: boolean
  ): void {
    for (let i = 0; i < this.visuals.pods.length; i++) {
      const pod: DropPodVisualState = this.visuals.pods[i];
      if (!pod.active) {
        pod.active = true;
        pod.startX = sx;
        pod.startY = sy;
        pod.startZ = sz;
        pod.targetVx = tx;
        pod.targetVy = ty;
        pod.targetVz = tz;
        pod.worldZ = sz;
        pod.planetIndex = this.save.planetIndex;
        pod.damage = damage;
        pod.isCrit = isCrit;
        pod.progress = 0;
        pod.elite = elite;
        return;
      }
    }
  }

  private pushBeam(
    sx: number,
    sy: number,
    tx: number,
    ty: number,
    duration: number,
    color: string,
    width: number
  ): void {
    if (this.visuals.beams.length >= 16) {
      this.visuals.beams.shift();
    }
    this.visuals.beams.push({ sourceX: sx, sourceY: sy, targetX: tx, targetY: ty, life: duration, maxLife: duration, color, width });
  }

  private processCarveOutcome(
    carve: CarveResult3D,
    localX: number,
    localY: number,
    localZ: number,
    radius: number,
    weaponId: string,
    damage: number,
    isCrit: boolean,
    isWeakpoint: boolean,
    isManual: boolean,
    instantVacuum: boolean,
    recoilTorque: number,
    hitstopSec: number,
    extraGoldMult: number
  ): void {
    const rockMult: number = this.getRockMultiplier();
    const minMult: number = this.getMineralMultiplier();
    const prodMult: number = this.events.getAllProductionMultiplier();
    const rockGoldEarned: number = carve.rockGoldValue * rockMult * prodMult * extraGoldMult;
    const mineralGoldEarned: number = carve.mineralGoldValue * minMult * prodMult * extraGoldMult;
    const goldEarned: number = rockGoldEarned + mineralGoldEarned;
    if (goldEarned > 0) {
      this.addGold(goldEarned);
    }

    // World-space outward surface normal for directional 3D ejecta & planet knockback impulse
    const lxN: number = localX - (VOXEL_HALF - 0.5);
    const lyN: number = localY - (VOXEL_HALF - 0.5);
    const lzN: number = localZ - (VOXEL_HALF - 0.5);
    const lLenN: number = Math.sqrt(lxN * lxN + lyN * lyN + lzN * lzN) || 1;
    const uxN: number = lxN / lLenN;
    const uyN: number = lyN / lLenN;
    const uzN: number = lzN / lLenN;
    const m = this.planet.rotMat;
    const worldNx: number = m[0] * uxN + m[1] * uyN + m[2] * uzN;
    const worldNy: number = m[3] * uxN + m[4] * uyN + m[5] * uzN;
    const worldNz: number = m[6] * uxN + m[7] * uyN + m[8] * uzN;

    const richLayer: 'none' | 'gem' | 'mantle' | 'core' = carve.hitCore
      ? 'core'
      : (carve.hitGem ? 'gem' : (carve.hitMantle ? 'mantle' : 'none'));

    const world = this.planet.localToWorld3D(
      localX,
      localY,
      localZ,
      this.viewport.planetCx,
      this.viewport.planetCy,
      this.viewport.planetDrawRadius * this.planetSpawnScale
    );

    if (carve.hpRemoved > 0 || carve.voxelsRemoved > 0) {
      this.bus.craterCarved.emit({
        localX,
        localY,
        localZ,
        worldX: world.x,
        worldY: world.y,
        radius,
        weaponId,
        pixelsRemoved: carve.voxelsRemoved,
        damageDealt: isManual ? damage : carve.hpRemoved,
        goldEarned,
        rockGoldEarned,
        mineralGoldEarned,
        worldNx,
        worldNy,
        worldNz,
        richLayer,
        isCrit,
        isWeakpoint,
        isManual,
        sampleColorRgb: carve.sampleColorRgb,
        recoilTorque,
        hitstopSec
      });
    }

    // Celebrate geological layer breakthroughs on first entry
    for (let i = 0; i < carve.newlyExposedLayers.length; i++) {
      const layer = carve.newlyExposedLayers[i];
      const label: string = layer === 'rock'
        ? '突破地壳! 发现矿脉岩层'
        : (layer === 'mantle' ? '击穿岩层! 熔岩地幔显露' : '直抵星核! 集中火力摧毁');
      this.bus.layerBreakthrough.emit({
        planetIndex: this.save.planetIndex,
        layer,
        label,
        worldX: world.x,
        worldY: world.y
      });
      this.bus.audioCue.emit({ cue: 'layer_break', gain: 0.9 });
    }

    if (goldEarned > 0) {
      const gemCount: number = isManual ? Math.min(5, Math.max(1, Math.floor(carve.voxelsRemoved / 12) + 1)) : 1;
      const perGem: number = goldEarned / gemCount;
      for (let i = 0; i < gemCount; i++) {
        this.bus.gemDrop.emit({
          worldX: world.x,
          worldY: world.y,
          goldValue: perGem,
          colorRgb: carve.hitGem ? packRgb(this.planet.config.palette.gemA) : carve.sampleColorRgb,
          isCoreGem: carve.hitCore,
          instantVacuum
        });
      }
    }

    if (carve.detached.length > 0) {
      let detachGold: number = 0;
      for (let i = 0; i < carve.detached.length; i++) {
        detachGold += carve.detached[i].goldValue;
      }
      const first: DetachedVoxel = carve.detached[0];
      const dw = this.planet.localToWorld3D(
        first.localX,
        first.localY,
        first.localZ,
        this.viewport.planetCx,
        this.viewport.planetCy,
        this.viewport.planetDrawRadius
      );
      const detachMult: number = carve.goldValue > 0 ? (goldEarned / carve.goldValue) : (rockMult * prodMult);
      this.bus.floatingDebrisDetached.emit({
        count: carve.detached.length,
        totalGold: detachGold * detachMult,
        sampleWorldX: dw.x,
        sampleWorldY: dw.y,
        sampleColorRgb: first.colorRgb
      });
    }
  }

  private addGold(amount: number): void {
    if (!Number.isFinite(amount) || amount <= 0) return;
    this.save.gold += amount;
    this.save.runGoldEarned += amount;
    this.save.lifetimeGoldEarned += amount;
    this.recentGoldEarned += amount;

    const unitPrice: number = Math.max(0.01, this.planet.config.ore.unitPrice * this.getMineralMultiplier());
    const oreIdx: number = this.save.planetIndex % 5;
    if (this.save.oreMinedCounts.length < 5) {
      this.save.oreMinedCounts = [0, 0, 0, 0, 0];
    }
    this.save.oreMinedCounts[oreIdx] += amount / unitPrice;
  }

  // ===== 3D Trackball Gesture Arbitration (<8vp tap vs >=8vp 3D rotate) =====

  onPointerDown(pointerId: number, x: number, y: number): void {
    if (this.gestureMode !== 'none') return;
    this.activePointerId = pointerId;
    this.gestureMode = 'pending';
    this.pointerDownX = x;
    this.pointerDownY = y;
    this.pointerLastX = x;
    this.pointerLastY = y;
    this.pointerCumulativeDist = 0;
    this.pointerHoldSec = 0;
    this.firedDuringGesture = false;
    this.lastDragVelX = 0;
    this.lastDragVelY = 0;
    this.aimLauncherAt(x, y);
  }

  onPointerMove(pointerId: number, x: number, y: number): void {
    if (this.gestureMode === 'none' || pointerId !== this.activePointerId) return;
    const stepDx: number = x - this.pointerLastX;
    const stepDy: number = y - this.pointerLastY;
    this.pointerCumulativeDist += Math.sqrt(stepDx * stepDx + stepDy * stepDy);
    const totalDist: number = Math.sqrt(
      (x - this.pointerDownX) * (x - this.pointerDownX) +
      (y - this.pointerDownY) * (y - this.pointerDownY)
    );

    if (this.gestureMode === 'pending' && (totalDist >= GESTURE_SPIN_THRESHOLD_VP || this.pointerCumulativeDist >= GESTURE_SPIN_THRESHOLD_VP)) {
      this.gestureMode = 'spin';
    }

    if (this.gestureMode === 'spin') {
      this.planet.applyTrackballDrag(stepDx, stepDy, this.viewport.planetDrawRadius);
      const scale: number = 0.95 / Math.max(60, this.viewport.planetDrawRadius);
      this.lastDragVelY = stepDx * scale * 8.5;
      this.lastDragVelX = -stepDy * scale * 8.5;
    } else if (this.gestureMode === 'hold_fire') {
      this.aimLauncherAt(x, y);
    }

    this.pointerLastX = x;
    this.pointerLastY = y;
  }

  onPointerUp(pointerId: number, x: number, y: number): GestureResult {
    if (this.gestureMode === 'none' || pointerId !== this.activePointerId) {
      return { action: 'none' };
    }
    const modeAtRelease: GestureMode = this.gestureMode;
    const alreadyFired: boolean = this.firedDuringGesture;
    this.gestureMode = 'none';
    this.activePointerId = -1;
    this.pointerHoldSec = 0;
    this.firedDuringGesture = false;
    this.hoverActive = false;

    if (modeAtRelease === 'spin') {
      this.planet.angVelX = Math.max(-1.8, Math.min(1.8, this.lastDragVelX));
      this.planet.angVelY = Math.max(-1.8, Math.min(1.8, this.lastDragVelY));
      return { action: 'spin_release' };
    }

    if (modeAtRelease === 'hold_fire' && alreadyFired) {
      return { action: 'none' };
    }

    // Cosmic event first (0 ammo cost!)
    const evHit = this.events.tryHit(x, y, this.viewport.width, this.viewport.height);
    if (evHit.hit && evHit.event) {
      this.bus.audioCue.emit({ cue: 'event_hit', gain: 0.9 });
      this.bus.hapticCue.emit({ tier: 'light' });
      if (evHit.defeated) {
        if (evHit.event.rewardType === 'ammo_refill') {
          this.ammo.refillFull();
        }
        this.bus.cosmicEventTriggered.emit({
          eventId: evHit.event.id,
          eventType: evHit.event.type,
          rewardType: evHit.event.rewardType,
          durationSec: evHit.event.rewardType === 'facility_overclock' ? 15 : 30,
          worldX: x,
          worldY: y
        });
        this.notifyHudNow();
        return { action: 'event_defeated' };
      }
      this.notifyHudNow();
      return { action: 'event_hit' };
    }

    return this.tryManualFireAt(x, y);
  }

  onPointerCancel(): void {
    this.gestureMode = 'none';
    this.activePointerId = -1;
    this.pointerHoldSec = 0;
    this.firedDuringGesture = false;
    this.hoverActive = false;
  }

  /**
   * Clicking NEVER deals instant damage! Instead, raycasts into the 3D voxel planet
   * and launches weapon-specific 3D voxel ordnance (turret arc / deep-space meteor / drill / singularity).
   */
  tryManualFireAt(wx: number, wy: number): GestureResult {
    if (this.supernovaPhase !== 'idle') {
      return { action: 'miss' };
    }
    const drawR: number = this.viewport.planetDrawRadius * this.planetSpawnScale;
    const hit: VoxelRayHit | null = this.planet.raycastScreen(
      wx,
      wy,
      this.viewport.planetCx,
      this.viewport.planetCy,
      drawR
    );
    if (!hit) {
      return { action: 'miss' };
    }

    const weapon: WeaponConfig = getWeaponConfig(this.save.equippedWeapon);
    const overActive: boolean = this.overdriveActiveSec > 0;
    const effectiveGcd: number = getEffectiveWeaponGcd(weapon, this.save.upgrades.weaponCdr, overActive);
    if (!this.ammo.consume(effectiveGcd)) {
      return { action: 'ammo_empty' };
    }

    const baseDmg: number = getManualDamageBase(this.save.upgrades.manualDamage, this.save.prestigeTechs.startAccel);
    const cc: number = getCritChance(this.save.upgrades.critChance, this.save.prestigeTechs.critOverflow);
    const cm: number = getCritMultiplier(this.save.upgrades.critMultiplier);
    const critRes = rollCrit(cc, cm, this.nextRand());
    const variance: number = rollDamageVariance(this.nextRand());
    const overMult: number = overActive ? this.getOverdriveDamageMult() : 1.0;
    const prodBuff: number = this.events.getAllProductionMultiplier() * overMult;
    const totalDmg: number = baseDmg * weapon.damageMultiplier * critRes.multiplier * prodBuff * variance;

    const projTarget = this.planet.localToWorld3D(hit.vx, hit.vy, hit.vz, this.viewport.planetCx, this.viewport.planetCy, drawR);
    const turretBaseX: number = this.viewport.planetCx;
    const turretBaseY: number = this.viewport.height - 14;
    const aimAng: number = Math.atan2(projTarget.y - turretBaseY, projTarget.x - turretBaseX);
    this.launcherAimAngle = Math.max(-Math.PI + 0.25, Math.min(-0.25, aimAng));
    this.launcherRecoil = weapon.id === 'meteor' ? 3 : (weapon.id === 'singularity' ? 8 : 5.5);

    const muzzleX: number = turretBaseX + Math.cos(this.launcherAimAngle) * 24;
    const muzzleY: number = turretBaseY + Math.sin(this.launcherAimAngle) * 24;
    const duration: number = this.getWeaponFlightDuration(weapon);
    // Continuous curvature proportional to horizontal offset from planet center
    const arcSide: number = Math.max(-1, Math.min(1, (wx - this.viewport.planetCx) / Math.max(40, drawR)));

    // Meteor drops from upper deep space guided by a brief target-designation pixel laser!
    const isMeteor: boolean = weapon.id === 'meteor';
    const meteorSide: number = arcSide >= 0 ? Math.max(0.4, arcSide) : Math.min(-0.4, arcSide);
    const spawnX: number = isMeteor
      ? Math.max(30, Math.min(this.viewport.width - 30, projTarget.x + meteorSide * 135))
      : muzzleX;
    const spawnY: number = isMeteor ? -42 : muzzleY;
    if (isMeteor) {
      this.pushBeam(muzzleX, muzzleY, projTarget.x, projTarget.y, 0.22, '#FF5D73', 2.5);
    }

    // Launching a throw keeps heat warm during flight; charge still builds only on impact.
    this.idleSinceManualHitSec = 0;

    const lx: number = hit.vx - (VOXEL_HALF - 0.5);
    const ly: number = hit.vy - (VOXEL_HALF - 0.5);
    const lz: number = hit.vz - (VOXEL_HALF - 0.5);
    const lLen: number = Math.sqrt(lx * lx + ly * ly + lz * lz) || 1;

    this.projectileSeq += 1;
    const projectile: ActiveProjectile = {
      id: this.projectileSeq,
      weapon,
      startX: spawnX,
      startY: spawnY,
      arcSide,
      targetVx: hit.vx,
      targetVy: hit.vy,
      targetVz: hit.vz,
      planetIndex: this.save.planetIndex,
      elapsed: 0,
      duration,
      phase: 'flying',
      phaseElapsed: 0,
      phaseDuration: 0,
      isSubMunition: false,
      hasSplit: false,
      originKind: isMeteor ? 'space' : 'turret',
      localDirX: lx / lLen,
      localDirY: ly / lLen,
      localDirZ: lz / lLen,
      damage: totalDmg,
      isCrit: critRes.isCrit,
      isSuperCrit: critRes.isSuperCrit,
      isOverdrive: overActive,
      screenX: spawnX,
      screenY: spawnY,
      prevScreenX: spawnX,
      prevScreenY: spawnY,
      angle: isMeteor ? Math.atan2(projTarget.y - spawnY, projTarget.x - spawnX) : this.launcherAimAngle,
      scale: isMeteor ? 1.48 : 1.55,
      spinAngle: 0,
      trail: [{ x: spawnX, y: spawnY }],
      targetScreenX: projTarget.x,
      targetScreenY: projTarget.y,
      progress: 0
    };
    this.projectiles.push(projectile);

    this.bus.projectileLaunched.emit({
      weaponId: weapon.id,
      startX: spawnX,
      startY: spawnY,
      targetWorldX: projTarget.x,
      targetWorldY: projTarget.y,
      isOverdrive: overActive
    });
    this.bus.audioCue.emit({ cue: 'launch', gain: 0.55 });
    this.notifyHudNow();

    return {
      action: 'projectile_launched',
      weaponId: weapon.id,
      damage: totalDmg,
      isCrit: critRes.isCrit
    };
  }

  // ===== Progression Actions =====

  checkWeaponPrereq(id: WeaponId): PrereqCheck {
    if (this.save.unlockedWeapons.indexOf(id) >= 0) {
      return { met: true, label: '' };
    }
    const cfg: WeaponConfig = getWeaponConfig(id);
    if (cfg.prereqWeaponId && this.save.unlockedWeapons.indexOf(cfg.prereqWeaponId) < 0) {
      const pName: string = getWeaponConfig(cfg.prereqWeaponId).name;
      return { met: false, label: `需先解锁 ${pName}` };
    }
    const dmgLv: number = this.save.upgrades.manualDamage;
    const reqDmg: number = cfg.prereqManualDamageLv ?? 0;
    const reqPlanets: number = cfg.prereqPlanetsCleared ?? 0;
    if (reqPlanets > 0) {
      if (this.save.planetClearedCount >= reqPlanets || dmgLv >= reqDmg) {
        return { met: true, label: '' };
      }
      return { met: false, label: `需通关 ${reqPlanets} 星或炮击威力 Lv.${reqDmg} (${dmgLv}/${reqDmg})` };
    }
    if (reqDmg > 0 && dmgLv < reqDmg) {
      return { met: false, label: `需炮击威力 Lv.${reqDmg} (${dmgLv}/${reqDmg})` };
    }
    return { met: true, label: '' };
  }

  checkFacilityPrereq(id: FacilityId): PrereqCheck {
    const lv: number = getFacilityLevel(this.save.facilities, id);
    if (lv > 0) {
      return { met: true, label: '' };
    }
    const cfg = getFacilityConfig(id);
    if (!cfg.prereqFacilityId || !cfg.prereqLevel) {
      return { met: true, label: '' };
    }
    const pLv: number = getFacilityLevel(this.save.facilities, cfg.prereqFacilityId);
    if (pLv >= cfg.prereqLevel) {
      return { met: true, label: '' };
    }
    const pName: string = getFacilityConfig(cfg.prereqFacilityId).name;
    return { met: false, label: `需 ${pName} Lv.${cfg.prereqLevel} (${pLv}/${cfg.prereqLevel})` };
  }

  checkUpgradePrereq(id: UpgradeId): PrereqCheck {
    const lv: number = getUpgradeLevel(this.save.upgrades, id);
    if (lv > 0) {
      return { met: true, label: '' };
    }
    const cfg = getUpgradeConfig(id);
    if (!cfg.prereqUpgradeId || !cfg.prereqLevel) {
      return { met: true, label: '' };
    }
    const pLv: number = getUpgradeLevel(this.save.upgrades, cfg.prereqUpgradeId);
    if (pLv >= cfg.prereqLevel) {
      return { met: true, label: '' };
    }
    const pName: string = getUpgradeConfig(cfg.prereqUpgradeId).name;
    return { met: false, label: `需 ${pName} Lv.${cfg.prereqLevel} (${pLv}/${cfg.prereqLevel})` };
  }

  buyOrEquipWeapon(id: WeaponId): boolean {
    const cfg: WeaponConfig = getWeaponConfig(id);
    if (this.save.unlockedWeapons.indexOf(id) >= 0) {
      this.save.equippedWeapon = id;
      this.triggerSave();
      this.notifyHudNow();
      return true;
    }
    if (!this.checkWeaponPrereq(id).met) {
      return false;
    }
    if (this.save.gold < cfg.cost) {
      return false;
    }
    this.save.gold -= cfg.cost;
    this.save.unlockedWeapons.push(id);
    this.save.equippedWeapon = id;
    this.bus.weaponUnlocked.emit({ weaponId: cfg.id, weaponName: cfg.name });
    this.bus.audioCue.emit({ cue: 'milestone', gain: 0.85 });
    this.bus.hapticCue.emit({ tier: 'medium' });
    this.triggerSave();
    this.notifyHudNow();
    return true;
  }

  buyFacility(id: FacilityId, count: number = 1): number {
    if (!this.checkFacilityPrereq(id).met) {
      return 0;
    }
    const cfg = getFacilityConfig(id);
    const currentLv: number = getFacilityLevel(this.save.facilities, id);
    const bulk = getFacilityBulkBuy(cfg, currentLv, this.save.gold, count);
    if (bulk.levelsToBuy <= 0) {
      return 0;
    }
    const oldTier: number = getMilestoneTier(currentLv);
    this.save.gold -= bulk.totalCost;
    const newLv: number = currentLv + bulk.levelsToBuy;
    setFacilityLevel(this.save.facilities, id, newLv);
    const newTier: number = getMilestoneTier(newLv);
    if (newTier > oldTier) {
      this.bus.facilityMilestone.emit({
        facilityId: cfg.id,
        facilityName: cfg.name,
        level: newLv,
        tier: newTier,
        multiplier: getMilestoneMultiplier(newLv)
      });
      this.bus.audioCue.emit({ cue: 'milestone', gain: 0.95 });
      this.bus.hapticCue.emit({ tier: 'medium' });
    } else {
      this.bus.audioCue.emit({ cue: 'upgrade', gain: 0.65 });
      this.bus.hapticCue.emit({ tier: 'light' });
    }
    this.triggerSave();
    this.notifyHudNow();
    return bulk.levelsToBuy;
  }

  buyUpgrade(id: UpgradeId, count: number = 1): number {
    if (!this.checkUpgradePrereq(id).met) {
      return 0;
    }
    const cfg = getUpgradeConfig(id);
    const currentLv: number = getUpgradeLevel(this.save.upgrades, id);
    const maxCap: number = id === 'critChance'
      ? getCritChanceMaxLevel(this.save.prestigeTechs.critOverflow)
      : cfg.maxLevel;
    const bulk = getUpgradeBulkBuy(cfg, currentLv, maxCap, this.save.gold, count);
    if (bulk.levelsToBuy <= 0) {
      return 0;
    }
    const oldTier: number = cfg.hasMilestones ? getMilestoneTier(currentLv) : 0;
    this.save.gold -= bulk.totalCost;
    const newLv: number = currentLv + bulk.levelsToBuy;
    setUpgradeLevel(this.save.upgrades, id, newLv);
    if (id === 'ammoRegen') {
      this.ammo.syncLimits(this.save.planetClearedCount, newLv);
    } else if (id === 'veinProspecting') {
      this.planet.prospectSubsurfaceVein(newLv);
      this.syncPlanetStateIntoSave(this.planet);
    }
    if (cfg.hasMilestones && getMilestoneTier(newLv) > oldTier) {
      this.bus.audioCue.emit({ cue: 'milestone', gain: 0.9 });
      this.bus.hapticCue.emit({ tier: 'medium' });
    } else {
      this.bus.audioCue.emit({ cue: 'upgrade', gain: 0.65 });
      this.bus.hapticCue.emit({ tier: 'light' });
    }
    this.triggerSave();
    this.notifyHudNow();
    return bulk.levelsToBuy;
  }

  getPendingPrestigeStardust(): number {
    return calcPrestigeStardust(this.save.runGoldEarned, this.save.prestigeTechs.stardustResonance);
  }

  executePrestige(): number {
    const earned: number = this.getPendingPrestigeStardust();
    if (earned <= 0) return 0;
    this.save.stardust += earned;
    this.save.lifetimeStardust += earned;
    this.save.prestigeCount += 1;

    const startGold: number = calcStartingGoldOnPrestige(this.save.prestigeTechs.startAccel);
    this.save.gold = startGold;
    this.save.runGoldEarned = 0;
    this.save.planetIndex = 0;
    this.save.equippedWeapon = 'gravel';
    this.save.unlockedWeapons = ['gravel'];
    this.save.upgrades.manualDamage = 0;
    this.save.upgrades.ammoRegen = 0;
    this.save.upgrades.weaponCdr = 0;
    this.save.upgrades.critChance = 0;
    this.save.upgrades.critMultiplier = 0;
    this.save.upgrades.overdrivePower = 0;
    this.save.upgrades.rockRefining = 0;
    this.save.upgrades.veinProspecting = 0;
    this.save.upgrades.mineralValue = 0;
    this.save.facilities.surface_hive = 0;
    this.save.facilities.aero_carrier = 0;
    this.save.facilities.orbital_array = 0;
    this.save.facilities.dyson_siphon = 0;
    this.save.planetStates = [];
    this.planetCache.clear();
    this.clearPrewarm();
    this.projectiles.length = 0;
    this.clearActivePods();
    this.overdriveCharge = 0;
    this.overdriveActiveSec = 0;

    this.ammo.syncLimits(this.save.planetClearedCount, 0);
    this.ammo.refillFull();
    this.supernovaPhase = 'spawning';
    this.supernovaTimer = 0.45;
    this.planetSpawnScale = 0.1;
    this.planet = this.getOrCreatePlanetBody(0);

    this.bus.prestigeExecuted.emit({
      stardustEarned: earned,
      totalStardust: this.save.stardust,
      runCount: this.save.prestigeCount
    });
    this.bus.audioCue.emit({ cue: 'prestige', gain: 1.0 });
    this.bus.hapticCue.emit({ tier: 'heavy' });
    this.triggerSave();
    this.notifyHudNow();
    return earned;
  }

  buyPrestigeTech(id: PrestigeTechId): boolean {
    const cfg = getPrestigeTechConfig(id);
    const lv: number = getPrestigeTechLevel(this.save.prestigeTechs, id);
    if (lv >= cfg.maxLevel) return false;
    const cost: number = getPrestigeTechCost(cfg, lv);
    if (this.save.stardust < cost) return false;
    this.save.stardust -= cost;
    setPrestigeTechLevel(this.save.prestigeTechs, id, lv + 1);
    this.bus.audioCue.emit({ cue: 'milestone', gain: 0.9 });
    this.bus.hapticCue.emit({ tier: 'medium' });
    this.triggerSave();
    this.notifyHudNow();
    return true;
  }

  toggleSfx(): boolean {
    this.save.settings.sfxEnabled = !this.save.settings.sfxEnabled;
    this.triggerSave();
    this.notifyHudNow();
    return this.save.settings.sfxEnabled;
  }

  toggleHaptics(): boolean {
    this.save.settings.hapticsEnabled = !this.save.settings.hapticsEnabled;
    this.triggerSave();
    this.notifyHudNow();
    return this.save.settings.hapticsEnabled;
  }

  /**
   * Preserves 100% of current planet's carved 3D craters & restores target planet's saved progress!
   */
  jumpToPlanet(planetIndex: number): void {
    const clamped: number = Math.max(0, Math.floor(planetIndex));
    if (clamped === this.save.planetIndex) {
      return;
    }
    this.syncPlanetStateIntoSave(this.planet);
    this.planetCache.set(this.save.planetIndex, this.planet);
    this.clearPrewarm();
    this.projectiles.length = 0;
    this.clearActivePods();

    this.save.planetIndex = clamped;
    this.planet = this.getOrCreatePlanetBody(clamped);
    this.supernovaPhase = 'spawning';
    this.supernovaTimer = 0.35;
    this.planetSpawnScale = 0.28;
    this.triggerSave();
    this.notifyHudNow();
  }

  applyOfflineCalculation(nowMs: number): OfflineCalcResult {
    const combinedMult: number = getCombinedEconomyMultiplier(
      this.save.upgrades.rockRefining,
      this.save.upgrades.mineralValue,
      this.save.prestigeTechs.stardustResonance,
      this.save.upgrades.veinProspecting
    );
    const result: OfflineCalcResult = OfflineCalculator.calculate({
      lastSavedAtMs: this.save.savedAtMs,
      nowMs,
      autoDps: this.getAutoDps(),
      mineralValueMult: combinedMult,
      offlineBoostLevel: this.save.prestigeTechs.offlineBoost,
      planetIndex: this.save.planetIndex,
      currentPlanetRemainingHp: this.planet.remainingHp
    });
    this.lastOfflineResult = result;
    if (!result.tampered && result.goldEarned > 0) {
      this.addGold(result.goldEarned);
      this.bus.offlineReward.emit({
        elapsedSec: result.elapsedSec,
        cappedSec: result.cappedSec,
        goldEarned: result.goldEarned,
        planetsAdvanced: 0,
        tampered: false
      });
    } else if (result.tampered) {
      this.bus.offlineReward.emit({
        elapsedSec: 0,
        cappedSec: 0,
        goldEarned: 0,
        planetsAdvanced: 0,
        tampered: true
      });
    }
    this.save.savedAtMs = nowMs;
    this.notifyHudNow();
    return result;
  }

  getLastOfflineResult(): OfflineCalcResult | null {
    return this.lastOfflineResult;
  }

  exportSaveData(nowMs: number = Date.now()): GameSaveData {
    this.syncAllCachedPlanetsToSave();
    this.save.savedAtMs = nowMs;
    return JSON.parse(JSON.stringify(this.save)) as GameSaveData;
  }

  exportSaveJson(nowMs: number = Date.now()): string {
    return JSON.stringify(this.exportSaveData(nowMs));
  }

  importSaveJson(rawJson: string): boolean {
    const validated: GameSaveData | null = validateAndMigrateSave(rawJson);
    if (!validated) return false;
    this.save = validated;
    this.planetCache.clear();
    this.clearPrewarm();
    this.pendingDeferredSaveSec = -1;
    this.projectiles.length = 0;
    this.clearActivePods();
    this.ammo.syncLimits(this.save.planetClearedCount, this.save.upgrades.ammoRegen);
    this.ammo.refillFull();
    this.planet = this.getOrCreatePlanetBody(this.save.planetIndex);
    this.supernovaPhase = 'idle';
    this.planetSpawnScale = 1;
    this.notifyHudNow();
    return true;
  }

  triggerSave(): void {
    this.save.savedAtMs = Date.now();
    if (this.saveCallback) {
      this.saveCallback(this.exportSaveData(this.save.savedAtMs));
    }
  }

  buildHudSnapshot(): HudSnapshot {
    const cdrPct: number = getWeaponCooldownReduction(this.save.upgrades.weaponCdr);
    const overActive: boolean = this.overdriveActiveSec > 0;
    const overDur: number = this.getOverdriveDurationSec();
    const overDmgMult: number = this.getOverdriveDamageMult();

    const weapons: HudWeaponItem[] = [];
    for (let i = 0; i < WEAPONS_CONFIG.length; i++) {
      const w = WEAPONS_CONFIG[i];
      const unlocked: boolean = this.save.unlockedWeapons.indexOf(w.id) >= 0;
      const prereq: PrereqCheck = this.checkWeaponPrereq(w.id);
      weapons.push({
        id: w.id,
        name: w.name,
        shortName: w.shortName,
        hotkey: w.hotkey,
        cost: w.cost,
        baseGcdSec: w.gcdSec,
        gcdSec: getEffectiveWeaponGcd(w, this.save.upgrades.weaponCdr, overActive),
        damageMultiplier: w.damageMultiplier,
        unlocked,
        equipped: this.save.equippedWeapon === w.id,
        canAfford: !unlocked && prereq.met && this.save.gold >= w.cost,
        prereqMet: prereq.met,
        prereqLabel: prereq.label,
        accentColor: w.accentColor,
        summary: w.summary
      });
    }

    const cc: number = getCritChance(this.save.upgrades.critChance, this.save.prestigeTechs.critOverflow);
    const cm: number = getCritMultiplier(this.save.upgrades.critMultiplier);
    const critExpect: number = getExpectedCritFactor(cc, cm);
    const overSurge: number = overActive
      ? getOverdriveFacilitySurgeMultiplier(this.save.prestigeTechs.overdriveCore)
      : 1.0;
    const prodMult: number = this.events.getAllProductionMultiplier() * this.events.getFacilityOverclockMultiplier() * overSurge;

    const facilities: HudFacilityItem[] = [];
    for (let i = 0; i < FACILITIES_CONFIG.length; i++) {
      const f = FACILITIES_CONFIG[i];
      const lv: number = getFacilityLevel(this.save.facilities, f.id);
      const prereq: PrereqCheck = this.checkFacilityPrereq(f.id);
      const costNext: number = getFacilityCost(f, lv);
      const exact10 = getExactFacilityMultiCost(f, lv, 10);
      const dps: number = getFacilityDpsRaw(f, lv, this.save.prestigeTechs.startAccel) * critExpect * prodMult;
      const dpsNext: number = getFacilityDpsRaw(f, lv + 1, this.save.prestigeTechs.startAccel) * critExpect * prodMult;
      facilities.push({
        id: f.id,
        name: f.name,
        level: lv,
        unlocked: lv > 0,
        prereqMet: prereq.met,
        prereqLabel: prereq.label,
        costNext,
        cost10: exact10.totalCost,
        buy10Count: exact10.count,
        canAfford1: prereq.met && this.save.gold >= costNext,
        canAfford10: prereq.met && exact10.count > 0 && this.save.gold >= exact10.totalCost,
        dps,
        dpsPerNextLevel: dpsNext - dps,
        milestoneTier: getMilestoneTier(lv),
        nextMilestone: getNextMilestone(lv),
        visualCount: this.getVisualUnitCount(f.id),
        visualCap: f.visualCap,
        accentColor: f.accentColor,
        description: f.description
      });
    }

    const upgrades: HudUpgradeItem[] = [];
    for (let i = 0; i < UPGRADES_CONFIG.length; i++) {
      const u = UPGRADES_CONFIG[i];
      const lv: number = getUpgradeLevel(this.save.upgrades, u.id);
      const prereq: PrereqCheck = this.checkUpgradePrereq(u.id);
      const maxCap: number = u.id === 'critChance'
        ? getCritChanceMaxLevel(this.save.prestigeTechs.critOverflow)
        : u.maxLevel;
      const atMax: boolean = maxCap > 0 && lv >= maxCap;
      const costNext: number = atMax ? 0 : getUpgradeCost(u, lv);
      const exact10 = getExactUpgradeMultiCost(u, lv, maxCap, 10);
      let valLabel: string = '';
      let nextLabel: string = '';
      if (u.id === 'manualDamage') {
        const cur: number = getManualDamageBase(lv, this.save.prestigeTechs.startAccel);
        const nxt: number = getManualDamageBase(lv + 1, this.save.prestigeTechs.startAccel);
        valLabel = Math.round(cur).toString();
        nextLabel = Math.round(nxt).toString();
      } else if (u.id === 'weaponCdr') {
        valLabel = `-${(getWeaponCooldownReduction(lv) * 100).toFixed(1)}%`;
        nextLabel = atMax ? 'MAX' : `-${(getWeaponCooldownReduction(lv + 1) * 100).toFixed(1)}%`;
      } else if (u.id === 'ammoRegen') {
        valLabel = `${getAmmoRegenRate(lv).toFixed(3).replace(/0$/, '')}/s`;
        nextLabel = atMax ? 'MAX' : `${getAmmoRegenRate(lv + 1).toFixed(3).replace(/0$/, '')}/s`;
      } else if (u.id === 'rockRefining') {
        valLabel = `${(1 + 0.15 * lv).toFixed(2)}×`;
        nextLabel = `${(1 + 0.15 * (lv + 1)).toFixed(2)}×`;
      } else if (u.id === 'veinProspecting') {
        valLabel = `${getVeinProspectingMultiplier(lv).toFixed(2)}× (丰度Lv.${lv})`;
        nextLabel = atMax ? 'MAX' : `${getVeinProspectingMultiplier(lv + 1).toFixed(2)}× (丰度Lv.${lv + 1})`;
      } else if (u.id === 'mineralValue') {
        valLabel = `${(1 + 0.12 * lv).toFixed(2)}×`;
        nextLabel = `${(1 + 0.12 * (lv + 1)).toFixed(2)}×`;
      } else if (u.id === 'overdrivePower') {
        valLabel = `×${getOverdriveDamageMultiplier(lv).toFixed(2)} · ${getOverdriveDuration(lv, this.save.prestigeTechs.overdriveCore).toFixed(1)}s`;
        nextLabel = atMax ? 'MAX' : `×${getOverdriveDamageMultiplier(lv + 1).toFixed(2)} · ${getOverdriveDuration(lv + 1, this.save.prestigeTechs.overdriveCore).toFixed(1)}s`;
      } else if (u.id === 'critChance') {
        valLabel = `${Math.round((0.05 + 0.01 * lv) * 100)}%`;
        nextLabel = atMax ? 'MAX' : `${Math.round((0.05 + 0.01 * (lv + 1)) * 100)}%`;
      } else {
        valLabel = `${(1.8 + 0.1 * lv).toFixed(1)}×`;
        nextLabel = `${(1.8 + 0.1 * (lv + 1)).toFixed(1)}×`;
      }
      upgrades.push({
        id: u.id,
        name: u.name,
        category: u.category,
        tier: u.tier,
        prereqMet: prereq.met,
        prereqLabel: prereq.label,
        level: lv,
        maxLevel: maxCap,
        valueLabel: valLabel,
        nextValueLabel: nextLabel,
        costNext,
        cost10: exact10.totalCost,
        buy10Count: exact10.count,
        canAfford1: prereq.met && !atMax && this.save.gold >= costNext,
        canAfford10: prereq.met && !atMax && exact10.count > 0 && this.save.gold >= exact10.totalCost,
        milestoneTier: u.hasMilestones ? getMilestoneTier(lv) : 0,
        nextMilestone: u.hasMilestones ? getNextMilestone(lv) : 0,
        hasMilestones: u.hasMilestones,
        description: u.description
      });
    }

    const prestigeTechs: HudPrestigeTechItem[] = [];
    for (let i = 0; i < PRESTIGE_TECHS_CONFIG.length; i++) {
      const p = PRESTIGE_TECHS_CONFIG[i];
      const lv: number = getPrestigeTechLevel(this.save.prestigeTechs, p.id);
      const atMax: boolean = lv >= p.maxLevel;
      const costNext: number = atMax ? 0 : getPrestigeTechCost(p, lv);
      let bonusLabel: string = '';
      if (p.id === 'offlineBoost') {
        bonusLabel = `效率 ${Math.round((0.5 + 0.25 * lv) * 100)}%`;
      } else if (p.id === 'critOverflow') {
        bonusLabel = `上限 ${45 + 5 * lv}%`;
      } else if (p.id === 'startAccel') {
        bonusLabel = `伤+${lv * 25}%`;
      } else if (p.id === 'overdriveCore') {
        bonusLabel = `充能+${lv * 12}% · 设施+${lv * 20}%`;
      } else {
        bonusLabel = `岩矿+${lv * 20}% 尘+${lv * 12}%`;
      }
      prestigeTechs.push({
        id: p.id,
        name: p.name,
        level: lv,
        maxLevel: p.maxLevel,
        costNext,
        canAfford: !atMax && this.save.stardust >= costNext,
        bonusLabel,
        description: p.description
      });
    }

    const planetProgressList: HudPlanetProgressItem[] = [];
    for (let idx = 0; idx < 5; idx++) {
      const cached = this.planetCache.get(idx);
      if (cached) {
        planetProgressList.push({ planetIndex: idx, destroyedPct: cached.getTotalDestroyedRatio() * 100 });
      } else {
        let pct: number = 0;
        for (let j = 0; j < this.save.planetStates.length; j++) {
          if (this.save.planetStates[j].planetIndex === idx) {
            pct = this.save.planetStates[j].destroyedPct;
            break;
          }
        }
        planetProgressList.push({ planetIndex: idx, destroyedPct: pct });
      }
    }

    const autoDps: number = this.getAutoDps();
    const manualDpsEstimate: number = this.getManualDpsEstimate();
    const gcdProg: number = this.ammo.gcdDuration > 0
      ? Math.max(0, 1 - this.ammo.gcdRemaining / this.ammo.gcdDuration)
      : 1;
    const oreIdx: number = this.save.planetIndex % 5;
    const currentOreMined: number = this.save.oreMinedCounts.length > oreIdx
      ? this.save.oreMinedCounts[oreIdx]
      : 0;

    return {
      gold: this.save.gold,
      runGoldEarned: this.save.runGoldEarned,
      incomePerSec: this.incomePerSec,
      stardust: this.save.stardust,
      lifetimeStardust: this.save.lifetimeStardust,
      prestigePending: this.getPendingPrestigeStardust(),
      prestigeCount: this.save.prestigeCount,
      manualDpsEstimate,
      autoDps,
      totalDps: autoDps + manualDpsEstimate,
      planetIndex: this.save.planetIndex,
      planetName: this.planet.config.name,
      planetEnName: this.planet.config.enName,
      sectorLabel: this.planet.config.sectorLabel,
      currentOreName: this.planet.config.ore.oreName,
      currentOreColor: this.planet.config.ore.oreColor,
      currentOreUnitPrice: this.planet.config.ore.unitPrice * this.getMineralMultiplier(),
      currentOreMined,
      planetHpRemaining: this.planet.remainingHp,
      planetHpTotal: this.planet.config.totalHp,
      totalDestroyedPct: this.planet.getTotalDestroyedRatio() * 100,
      coreDestroyedPct: this.planet.getCoreDestroyedRatio() * 100,
      highestPlanetCleared: this.save.highestPlanetCleared,
      planetClearedCount: this.save.planetClearedCount,
      planetProgressList,
      ammoCurrent: this.ammo.currentAmmo,
      ammoFull: this.ammo.getFullCharges(),
      ammoMax: this.ammo.maxAmmo,
      ammoRegenRate: this.ammo.regenRate,
      ammoRegenProgress: this.ammo.getRegenProgress(),
      gcdProgress: gcdProg,
      equippedWeaponGcdRemaining: this.ammo.gcdRemaining,
      equippedWeaponGcdDuration: this.ammo.gcdDuration,
      weaponCdrPct: cdrPct * 100,
      comboCount: this.comboCount,
      overdriveCharge: this.overdriveCharge,
      overdriveActiveSec: this.overdriveActiveSec,
      overdriveDurationSec: overDur,
      overdriveDmgMult: overDmgMult,
      equippedWeapon: this.save.equippedWeapon,
      doubleProductionSec: Math.ceil(this.events.doubleProductionTimer),
      facilityOverclockSec: Math.ceil(this.events.facilityOverclockTimer),
      activeEventType: this.events.activeEvent ? this.events.activeEvent.type : null,
      activeEventHp: this.events.activeEvent ? this.events.activeEvent.hp : 0,
      activeEventMaxHp: this.events.activeEvent ? this.events.activeEvent.maxHp : 0,
      supernovaPhase: this.supernovaPhase,
      sfxEnabled: this.save.settings.sfxEnabled,
      hapticsEnabled: this.save.settings.hapticsEnabled,
      weapons,
      facilities,
      upgrades,
      prestigeTechs
    };
  }
}
