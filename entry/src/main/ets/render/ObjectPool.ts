export interface ParticleItem {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  colorRgb: number;
  gravity: number;
  drag: number;
  additive: boolean;
}

export interface FloatingTextItem {
  active: boolean;
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  scale: number;
  life: number;
  maxLife: number;
  isCrit: boolean;
}

export interface GemItem {
  active: boolean;
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  size: number;
  colorRgb: number;
  isCoreGem: boolean;
  instantVacuum: boolean;
}

export interface ShockwaveItem {
  active: boolean;
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  life: number;
  maxLife: number;
  color: string;
  lineWidth: number;
}

export const PARTICLE_POOL_SIZE: number = 300;
export const FLOATING_TEXT_POOL_SIZE: number = 80;
export const GEM_POOL_SIZE: number = 120;
export const SHOCKWAVE_POOL_SIZE: number = 32;

export class ObjectPool {
  readonly particles: ParticleItem[] = [];
  readonly texts: FloatingTextItem[] = [];
  readonly gems: GemItem[] = [];
  readonly shockwaves: ShockwaveItem[] = [];

  private pCursor: number = 0;
  private tCursor: number = 0;
  private gCursor: number = 0;
  private sCursor: number = 0;

  constructor() {
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      this.particles.push({
        active: false, x: 0, y: 0, vx: 0, vy: 0, size: 2,
        life: 0, maxLife: 1, colorRgb: 0xffffff, gravity: 0, drag: 0.96, additive: false
      });
    }
    for (let i = 0; i < FLOATING_TEXT_POOL_SIZE; i++) {
      this.texts.push({
        active: false, x: 0, y: 0, vy: -40, text: '', color: '#FFFFFF',
        scale: 1, life: 0, maxLife: 0.8, isCrit: false
      });
    }
    for (let i = 0; i < GEM_POOL_SIZE; i++) {
      this.gems.push({
        active: false, x: 0, y: 0, vx: 0, vy: 0, age: 0,
        size: 4, colorRgb: 0x5cf0e8, isCoreGem: false, instantVacuum: false
      });
    }
    for (let i = 0; i < SHOCKWAVE_POOL_SIZE; i++) {
      this.shockwaves.push({
        active: false, x: 0, y: 0, radius: 2, maxRadius: 40,
        life: 0, maxLife: 0.35, color: '#FFFFFF', lineWidth: 2
      });
    }
  }

  spawnParticle(
    x: number,
    y: number,
    vx: number,
    vy: number,
    size: number,
    maxLife: number,
    colorRgb: number,
    gravity: number = 0,
    drag: number = 0.95,
    additive: boolean = false
  ): void {
    const p: ParticleItem = this.particles[this.pCursor];
    this.pCursor = (this.pCursor + 1) % PARTICLE_POOL_SIZE;
    p.active = true;
    p.x = x;
    p.y = y;
    p.vx = vx;
    p.vy = vy;
    p.size = size;
    p.life = maxLife;
    p.maxLife = maxLife;
    p.colorRgb = colorRgb;
    p.gravity = gravity;
    p.drag = drag;
    p.additive = additive;
  }

  spawnText(
    x: number,
    y: number,
    text: string,
    color: string,
    scale: number = 1,
    maxLife: number = 0.85,
    isCrit: boolean = false
  ): void {
    const t: FloatingTextItem = this.texts[this.tCursor];
    this.tCursor = (this.tCursor + 1) % FLOATING_TEXT_POOL_SIZE;
    t.active = true;
    t.x = x;
    t.y = y;
    t.vy = isCrit ? -68 : -44;
    t.text = text;
    t.color = color;
    t.scale = scale;
    t.life = maxLife;
    t.maxLife = maxLife;
    t.isCrit = isCrit;
  }

  spawnGem(
    x: number,
    y: number,
    vx: number,
    vy: number,
    size: number,
    colorRgb: number,
    isCoreGem: boolean,
    instantVacuum: boolean
  ): void {
    const g: GemItem = this.gems[this.gCursor];
    this.gCursor = (this.gCursor + 1) % GEM_POOL_SIZE;
    g.active = true;
    g.x = x;
    g.y = y;
    g.vx = vx;
    g.vy = vy;
    g.age = 0;
    g.size = size;
    g.colorRgb = colorRgb;
    g.isCoreGem = isCoreGem;
    g.instantVacuum = instantVacuum;
  }

  spawnShockwave(
    x: number,
    y: number,
    startRadius: number,
    maxRadius: number,
    maxLife: number,
    color: string,
    lineWidth: number = 2
  ): void {
    const s: ShockwaveItem = this.shockwaves[this.sCursor];
    this.sCursor = (this.sCursor + 1) % SHOCKWAVE_POOL_SIZE;
    s.active = true;
    s.x = x;
    s.y = y;
    s.radius = startRadius;
    s.maxRadius = maxRadius;
    s.life = maxLife;
    s.maxLife = maxLife;
    s.color = color;
    s.lineWidth = lineWidth;
  }

  vacuumAllGems(): void {
    for (let i = 0; i < GEM_POOL_SIZE; i++) {
      if (this.gems[i].active) {
        this.gems[i].instantVacuum = true;
      }
    }
  }

  update(dt: number, anchorX: number, anchorY: number, planetCx: number = anchorX, planetCy: number = anchorY): void {
    const dragPow: number = dt * 60;
    for (let i = 0; i < PARTICLE_POOL_SIZE; i++) {
      const p: ParticleItem = this.particles[i];
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        continue;
      }
      const d: number = Math.pow(p.drag, dragPow);
      p.vx *= d;
      p.vy *= d;
      if (p.gravity > 0) {
        const dx: number = planetCx - p.x;
        const dy: number = planetCy - p.y;
        const dist: number = Math.sqrt(dx * dx + dy * dy);
        if (dist > 14) {
          p.vx += (dx / dist) * p.gravity * 3.2 * dt;
          p.vy += (dy / dist) * p.gravity * 3.2 * dt;
        }
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }

    for (let i = 0; i < FLOATING_TEXT_POOL_SIZE; i++) {
      const t: FloatingTextItem = this.texts[i];
      if (!t.active) continue;
      t.life -= dt;
      if (t.life <= 0) {
        t.active = false;
        continue;
      }
      t.y += t.vy * dt;
      t.vy *= Math.pow(0.94, dragPow);
    }

    for (let i = 0; i < GEM_POOL_SIZE; i++) {
      const g: GemItem = this.gems[i];
      if (!g.active) continue;
      g.age += dt;
      const delay: number = g.instantVacuum ? 0 : 0.22;
      if (g.age < delay) {
        g.vx *= Math.pow(0.92, dragPow);
        g.vy *= Math.pow(0.92, dragPow);
        g.x += g.vx * dt;
        g.y += g.vy * dt;
      } else {
        const dx: number = anchorX - g.x;
        const dy: number = anchorY - g.y;
        const dist: number = Math.sqrt(dx * dx + dy * dy);
        if (dist < 14 || g.age > 2.2) {
          g.active = false;
          continue;
        }
        const accel: number = g.instantVacuum ? 2400 : 1250;
        const ux: number = dx / dist;
        const uy: number = dy / dist;
        g.vx += ux * accel * dt;
        g.vy += uy * accel * dt;
        const damp: number = g.instantVacuum ? 0.88 : 0.92;
        g.vx *= Math.pow(damp, dragPow);
        g.vy *= Math.pow(damp, dragPow);
        g.x += g.vx * dt;
        g.y += g.vy * dt;
      }
    }

    for (let i = 0; i < SHOCKWAVE_POOL_SIZE; i++) {
      const s: ShockwaveItem = this.shockwaves[i];
      if (!s.active) continue;
      s.life -= dt;
      if (s.life <= 0) {
        s.active = false;
        continue;
      }
      const progress: number = 1 - s.life / s.maxLife;
      const eased: number = 1 - Math.pow(1 - progress, 3);
      s.radius = s.maxRadius * eased;
    }
  }
}
