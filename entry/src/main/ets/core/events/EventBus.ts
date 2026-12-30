export type GameEventType =
  | 'CRATER_CARVED'
  | 'PROJECTILE_LAUNCHED'
  | 'WEAKPOINT_HIT'
  | 'LAYER_BREAKTHROUGH'
  | 'OVERDRIVE_ACTIVATED'
  | 'GEM_DROP'
  | 'FLOATING_DEBRIS_DETACHED'
  | 'CORE_SHATTERED'
  | 'PLANET_CLEARED'
  | 'FACILITY_MILESTONE'
  | 'WEAPON_UNLOCKED'
  | 'COSMIC_EVENT_SPAWNED'
  | 'COSMIC_EVENT_TRIGGERED'
  | 'PRESTIGE_EXECUTED'
  | 'OFFLINE_REWARD'
  | 'CRIT_HIT'
  | 'AUDIO_CUE'
  | 'HAPTIC_CUE';

export type AudioCueId =
  | 'launch'
  | 'fire_gravel'
  | 'fire_cluster'
  | 'fire_drill'
  | 'fire_meteor'
  | 'fire_singularity'
  | 'weakpoint'
  | 'layer_break'
  | 'overdrive'
  | 'crit'
  | 'gem'
  | 'upgrade'
  | 'milestone'
  | 'event_spawn'
  | 'event_hit'
  | 'core_shatter'
  | 'prestige';

export type HapticTier = 'light' | 'medium' | 'heavy';

export interface ProjectileLaunchedPayload {
  weaponId: string;
  startX: number;
  startY: number;
  targetWorldX: number;
  targetWorldY: number;
  isOverdrive: boolean;
}

export interface CraterCarvedPayload {
  localX: number;
  localY: number;
  localZ: number;
  worldX: number;
  worldY: number;
  radius: number;
  weaponId: string;
  pixelsRemoved: number;
  damageDealt: number;
  goldEarned: number;
  rockGoldEarned: number;
  mineralGoldEarned: number;
  worldNx: number;
  worldNy: number;
  worldNz: number;
  richLayer: 'none' | 'gem' | 'mantle' | 'core';
  isCrit: boolean;
  isWeakpoint: boolean;
  isManual: boolean;
  sampleColorRgb: number;
  recoilTorque: number;
  hitstopSec: number;
}

export interface WeakpointHitPayload {
  worldX: number;
  worldY: number;
  bonusGold: number;
  ammoRefund: number;
}

export interface LayerBreakthroughPayload {
  planetIndex: number;
  layer: 'rock' | 'mantle' | 'core';
  label: string;
  worldX: number;
  worldY: number;
}

export interface OverdrivePayload {
  durationSec: number;
}

export interface GemDropPayload {
  worldX: number;
  worldY: number;
  goldValue: number;
  colorRgb: number;
  isCoreGem: boolean;
  instantVacuum: boolean;
}

export interface FloatingDebrisPayload {
  count: number;
  totalGold: number;
  sampleWorldX: number;
  sampleWorldY: number;
  sampleColorRgb: number;
}

export interface CoreShatteredPayload {
  planetIndex: number;
  planetName: string;
  trigger: 'core_80' | 'total_75';
  coreBonusGold: number;
}

export interface PlanetClearedPayload {
  planetIndex: number;
  newMaxAmmo: number;
}

export interface FacilityMilestonePayload {
  facilityId: string;
  facilityName: string;
  level: number;
  tier: number;
  multiplier: number;
}

export interface WeaponUnlockedPayload {
  weaponId: string;
  weaponName: string;
}

export interface CosmicEventPayload {
  eventId: string;
  eventType: 'void_scavenger' | 'interstellar_comet';
  rewardType: 'double_production' | 'ammo_refill' | 'facility_overclock';
  durationSec: number;
  worldX: number;
  worldY: number;
}

export interface PrestigePayload {
  stardustEarned: number;
  totalStardust: number;
  runCount: number;
}

export interface OfflineRewardPayload {
  elapsedSec: number;
  cappedSec: number;
  goldEarned: number;
  planetsAdvanced: number;
  tampered: boolean;
}

export interface CritHitPayload {
  worldX: number;
  worldY: number;
  damage: number;
  isSuperCrit: boolean;
}

export interface AudioCuePayload {
  cue: AudioCueId;
  gain: number;
}

export interface HapticCuePayload {
  tier: HapticTier;
}

export type EventListener<T> = (payload: T) => void;

class TypedChannel<T> {
  private listeners: EventListener<T>[] = [];

  on(listener: EventListener<T>): () => void {
    this.listeners.push(listener);
    return (): void => {
      const idx: number = this.listeners.indexOf(listener);
      if (idx >= 0) {
        this.listeners.splice(idx, 1);
      }
    };
  }

  emit(payload: T): void {
    const snapshot: EventListener<T>[] = this.listeners.slice();
    for (let i = 0; i < snapshot.length; i++) {
      snapshot[i](payload);
    }
  }

  clear(): void {
    this.listeners = [];
  }
}

export class EventBus {
  readonly projectileLaunched: TypedChannel<ProjectileLaunchedPayload> = new TypedChannel<ProjectileLaunchedPayload>();
  readonly craterCarved: TypedChannel<CraterCarvedPayload> = new TypedChannel<CraterCarvedPayload>();
  readonly weakpointHit: TypedChannel<WeakpointHitPayload> = new TypedChannel<WeakpointHitPayload>();
  readonly layerBreakthrough: TypedChannel<LayerBreakthroughPayload> = new TypedChannel<LayerBreakthroughPayload>();
  readonly overdriveActivated: TypedChannel<OverdrivePayload> = new TypedChannel<OverdrivePayload>();
  readonly gemDrop: TypedChannel<GemDropPayload> = new TypedChannel<GemDropPayload>();
  readonly floatingDebrisDetached: TypedChannel<FloatingDebrisPayload> = new TypedChannel<FloatingDebrisPayload>();
  readonly coreShattered: TypedChannel<CoreShatteredPayload> = new TypedChannel<CoreShatteredPayload>();
  readonly planetCleared: TypedChannel<PlanetClearedPayload> = new TypedChannel<PlanetClearedPayload>();
  readonly facilityMilestone: TypedChannel<FacilityMilestonePayload> = new TypedChannel<FacilityMilestonePayload>();
  readonly weaponUnlocked: TypedChannel<WeaponUnlockedPayload> = new TypedChannel<WeaponUnlockedPayload>();
  readonly cosmicEventSpawned: TypedChannel<CosmicEventPayload> = new TypedChannel<CosmicEventPayload>();
  readonly cosmicEventTriggered: TypedChannel<CosmicEventPayload> = new TypedChannel<CosmicEventPayload>();
  readonly prestigeExecuted: TypedChannel<PrestigePayload> = new TypedChannel<PrestigePayload>();
  readonly offlineReward: TypedChannel<OfflineRewardPayload> = new TypedChannel<OfflineRewardPayload>();
  readonly critHit: TypedChannel<CritHitPayload> = new TypedChannel<CritHitPayload>();
  readonly audioCue: TypedChannel<AudioCuePayload> = new TypedChannel<AudioCuePayload>();
  readonly hapticCue: TypedChannel<HapticCuePayload> = new TypedChannel<HapticCuePayload>();

  clearAll(): void {
    this.projectileLaunched.clear();
    this.craterCarved.clear();
    this.weakpointHit.clear();
    this.layerBreakthrough.clear();
    this.overdriveActivated.clear();
    this.gemDrop.clear();
    this.floatingDebrisDetached.clear();
    this.coreShattered.clear();
    this.planetCleared.clear();
    this.facilityMilestone.clear();
    this.weaponUnlocked.clear();
    this.cosmicEventSpawned.clear();
    this.cosmicEventTriggered.clear();
    this.prestigeExecuted.clear();
    this.offlineReward.clear();
    this.critHit.clear();
    this.audioCue.clear();
    this.hapticCue.clear();
  }
}
