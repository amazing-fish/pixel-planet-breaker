export type CosmicEventType = 'void_scavenger' | 'interstellar_comet';
export type CosmicRewardType = 'double_production' | 'ammo_refill' | 'facility_overclock';

export interface ActiveCosmicEvent {
  id: string;
  type: CosmicEventType;
  hp: number;
  maxHp: number;
  xNorm: number;
  yNorm: number;
  vxNorm: number;
  vyNorm: number;
  ageSec: number;
  lifeSec: number;
  rewardType: CosmicRewardType;
  hitFlashTimer: number;
}

export interface EventHitResult {
  hit: boolean;
  defeated: boolean;
  event?: ActiveCosmicEvent;
}

export class EventDirector {
  activeEvent: ActiveCosmicEvent | null = null;
  doubleProductionTimer: number = 0;
  facilityOverclockTimer: number = 0;
  nextSpawnCountdown: number;
  private rngState: number;
  private seq: number = 0;

  constructor(seed: number = 424242) {
    this.rngState = (seed >>> 0) || 424242;
    this.nextSpawnCountdown = 45 + this.nextRand() * 30;
  }

  private nextRand(): number {
    let x: number = this.rngState | 0;
    x ^= x << 13;
    x ^= x >>> 17;
    x ^= x << 5;
    this.rngState = x >>> 0;
    return this.rngState / 4294967296;
  }

  private rollNextInterval(): number {
    return 150 + this.nextRand() * 90;
  }

  tick(dt: number): { spawned: ActiveCosmicEvent | null; expired: ActiveCosmicEvent | null } {
    if (this.doubleProductionTimer > 0) {
      this.doubleProductionTimer = Math.max(0, this.doubleProductionTimer - dt);
    }
    if (this.facilityOverclockTimer > 0) {
      this.facilityOverclockTimer = Math.max(0, this.facilityOverclockTimer - dt);
    }

    let expired: ActiveCosmicEvent | null = null;
    let spawned: ActiveCosmicEvent | null = null;

    if (this.activeEvent) {
      const ev: ActiveCosmicEvent = this.activeEvent;
      ev.ageSec += dt;
      if (ev.hitFlashTimer > 0) {
        ev.hitFlashTimer = Math.max(0, ev.hitFlashTimer - dt);
      }
      if (ev.type === 'void_scavenger') {
        // Hover & drift near upper-right / upper-left rim of the planet
        const targetX: number = ev.vxNorm > 0 ? 0.72 : 0.28;
        ev.xNorm += (targetX - ev.xNorm) * Math.min(1, dt * 1.4);
        ev.yNorm = 0.28 + Math.sin(ev.ageSec * 2.1) * 0.04;
      } else {
        ev.xNorm += ev.vxNorm * dt;
        ev.yNorm += ev.vyNorm * dt;
      }
      if (ev.ageSec >= ev.lifeSec || ev.xNorm < -0.25 || ev.xNorm > 1.25 || ev.yNorm > 1.25) {
        expired = ev;
        this.activeEvent = null;
        this.nextSpawnCountdown = this.rollNextInterval();
      }
    } else {
      this.nextSpawnCountdown -= dt;
      if (this.nextSpawnCountdown <= 0) {
        spawned = this.spawnRandom();
      }
    }

    return { spawned, expired };
  }

  spawnRandom(): ActiveCosmicEvent {
    const pickComet: boolean = this.nextRand() > 0.55;
    return this.forceSpawn(pickComet ? 'interstellar_comet' : 'void_scavenger');
  }

  forceSpawn(type: CosmicEventType): ActiveCosmicEvent {
    this.seq += 1;
    if (type === 'void_scavenger') {
      const fromLeft: boolean = this.nextRand() < 0.5;
      const grantAmmo: boolean = this.nextRand() < 0.35;
      const ev: ActiveCosmicEvent = {
        id: `scav-${this.seq}`,
        type: 'void_scavenger',
        hp: 3,
        maxHp: 3,
        xNorm: fromLeft ? -0.05 : 1.05,
        yNorm: 0.28,
        vxNorm: fromLeft ? -1 : 1,
        vyNorm: 0,
        ageSec: 0,
        lifeSec: 20,
        rewardType: grantAmmo ? 'ammo_refill' : 'double_production',
        hitFlashTimer: 0
      };
      this.activeEvent = ev;
      this.nextSpawnCountdown = this.rollNextInterval();
      return ev;
    } else {
      const fromLeft: boolean = this.nextRand() < 0.5;
      const ev: ActiveCosmicEvent = {
        id: `comet-${this.seq}`,
        type: 'interstellar_comet',
        hp: 1,
        maxHp: 1,
        xNorm: fromLeft ? -0.08 : 1.08,
        yNorm: 0.14 + this.nextRand() * 0.22,
        vxNorm: fromLeft ? 0.115 : -0.115,
        vyNorm: 0.032,
        ageSec: 0,
        lifeSec: 12,
        rewardType: 'facility_overclock',
        hitFlashTimer: 0
      };
      this.activeEvent = ev;
      this.nextSpawnCountdown = this.rollNextInterval();
      return ev;
    }
  }

  tryHit(wx: number, wy: number, viewWidth: number, viewHeight: number): EventHitResult {
    if (!this.activeEvent) {
      return { hit: false, defeated: false };
    }
    const ev: ActiveCosmicEvent = this.activeEvent;
    const ex: number = ev.xNorm * viewWidth;
    const ey: number = ev.yNorm * viewHeight;
    const hitRadius: number = ev.type === 'void_scavenger' ? 38 : 42;
    const dx: number = wx - ex;
    const dy: number = wy - ey;
    if (dx * dx + dy * dy > hitRadius * hitRadius) {
      return { hit: false, defeated: false };
    }
    ev.hp -= 1;
    ev.hitFlashTimer = 0.14;
    if (ev.hp <= 0) {
      this.activeEvent = null;
      this.nextSpawnCountdown = this.rollNextInterval();
      if (ev.rewardType === 'double_production') {
        this.doubleProductionTimer = Math.max(this.doubleProductionTimer, 30);
      } else if (ev.rewardType === 'facility_overclock') {
        this.facilityOverclockTimer = Math.max(this.facilityOverclockTimer, 15);
      }
      return { hit: true, defeated: true, event: ev };
    }
    return { hit: true, defeated: false, event: ev };
  }

  getAllProductionMultiplier(): number {
    return this.doubleProductionTimer > 0 ? 2.0 : 1.0;
  }

  getFacilityOverclockMultiplier(): number {
    return this.facilityOverclockTimer > 0 ? 2.5 : 1.0;
  }
}
