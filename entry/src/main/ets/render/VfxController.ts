export interface ShakeOffset {
  x: number;
  y: number;
  angle: number;
}

export class VfxController {
  trauma: number = 0;
  hitFlashTimer: number = 0;
  hitstopTimer: number = 0;
  supernovaFlashAlpha: number = 0;

  // Damped spring recoil offset for the 3D planet on directional impacts
  planetOffsetX: number = 0;
  planetOffsetY: number = 0;
  private planetVelX: number = 0;
  private planetVelY: number = 0;

  private phase: number = 0;

  addTrauma(amount: number): void {
    this.trauma = Math.min(0.85, this.trauma + Math.max(0, amount));
  }

  addPlanetImpulse(ix: number, iy: number): void {
    this.planetVelX = Math.max(-140, Math.min(140, this.planetVelX + ix));
    this.planetVelY = Math.max(-140, Math.min(140, this.planetVelY + iy));
  }

  triggerHitFlash(durationSec: number = 0.065): void {
    this.hitFlashTimer = Math.max(this.hitFlashTimer, durationSec);
  }

  triggerHitstop(durationSec: number): void {
    if (durationSec > 0) {
      this.hitstopTimer = Math.max(this.hitstopTimer, Math.min(0.05, durationSec));
    }
  }

  triggerSupernovaFlash(): void {
    this.supernovaFlashAlpha = 0.85;
    this.addTrauma(0.62);
  }

  consumeHitstop(dt: number): boolean {
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      return true;
    }
    return false;
  }

  update(dt: number): void {
    this.phase += dt * 38;
    this.trauma = Math.max(0, this.trauma - dt * 3.4);
    this.hitFlashTimer = Math.max(0, this.hitFlashTimer - dt);
    this.supernovaFlashAlpha = Math.max(0, this.supernovaFlashAlpha - dt * 1.6);

    // Critically damped crisp recoil spring (k=240, c=22)
    const k: number = 240;
    const c: number = 22;
    const ax: number = -k * this.planetOffsetX - c * this.planetVelX;
    const ay: number = -k * this.planetOffsetY - c * this.planetVelY;
    this.planetVelX += ax * dt;
    this.planetVelY += ay * dt;
    this.planetOffsetX = Math.max(-6, Math.min(6, this.planetOffsetX + this.planetVelX * dt));
    this.planetOffsetY = Math.max(-6, Math.min(6, this.planetOffsetY + this.planetVelY * dt));
    if (Math.abs(this.planetOffsetX) < 0.04 && Math.abs(this.planetVelX) < 0.2) {
      this.planetOffsetX = 0;
      this.planetVelX = 0;
    }
    if (Math.abs(this.planetOffsetY) < 0.04 && Math.abs(this.planetVelY) < 0.2) {
      this.planetOffsetY = 0;
      this.planetVelY = 0;
    }
  }

  getShakeOffset(): ShakeOffset {
    const shake: number = this.trauma * this.trauma;
    if (shake <= 0.001) {
      return { x: 0, y: 0, angle: 0 };
    }
    const maxOffset: number = 5.5;
    const x: number = Math.sin(this.phase * 1.7 + 0.3) * maxOffset * shake;
    const y: number = Math.cos(this.phase * 2.3 + 1.1) * maxOffset * shake;
    const angle: number = Math.sin(this.phase * 1.3) * 0.008 * shake;
    return { x, y, angle };
  }
}
