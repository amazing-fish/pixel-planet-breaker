import { getAmmoRegenRate, getMaxAmmo } from './EconomyMath';

export class AmmoSystem {
  currentAmmo: number;
  maxAmmo: number;
  regenRate: number;
  gcdRemaining: number = 0;
  gcdDuration: number = 0.15;

  constructor(clearedPlanets: number = 0, ammoRegenLevel: number = 0) {
    this.maxAmmo = getMaxAmmo(clearedPlanets);
    this.regenRate = getAmmoRegenRate(ammoRegenLevel);
    this.currentAmmo = this.maxAmmo;
  }

  syncLimits(clearedPlanets: number, ammoRegenLevel: number): void {
    const newMax: number = getMaxAmmo(clearedPlanets);
    if (newMax > this.maxAmmo) {
      this.currentAmmo = Math.min(newMax, this.currentAmmo + (newMax - this.maxAmmo));
    }
    this.maxAmmo = newMax;
    this.regenRate = getAmmoRegenRate(ammoRegenLevel);
    if (this.currentAmmo > this.maxAmmo) {
      this.currentAmmo = this.maxAmmo;
    }
  }

  tick(dt: number, regenMult: number = 1.0): void {
    if (this.gcdRemaining > 0) {
      this.gcdRemaining = Math.max(0, this.gcdRemaining - dt);
    }
    if (this.currentAmmo < this.maxAmmo) {
      this.currentAmmo = Math.min(this.maxAmmo, this.currentAmmo + this.regenRate * Math.max(0, regenMult) * dt);
    }
  }

  canFire(): boolean {
    return this.gcdRemaining <= 0 && this.currentAmmo >= 1.0;
  }

  consume(effectiveGcdSec: number): boolean {
    if (!this.canFire()) {
      return false;
    }
    this.currentAmmo = Math.max(0, this.currentAmmo - 1.0);
    this.gcdDuration = Math.max(0.05, effectiveGcdSec);
    this.gcdRemaining = this.gcdDuration;
    return true;
  }

  grantBonusAmmo(amount: number): void {
    if (amount > 0) {
      this.currentAmmo = Math.min(this.maxAmmo, this.currentAmmo + amount);
    }
  }

  refund(amount: number): void {
    this.grantBonusAmmo(amount);
  }

  refillFull(): void {
    this.currentAmmo = this.maxAmmo;
    this.gcdRemaining = 0;
  }

  getRegenProgress(): number {
    if (this.currentAmmo >= this.maxAmmo) {
      return 1;
    }
    return this.currentAmmo - Math.floor(this.currentAmmo);
  }

  getFullCharges(): number {
    return Math.floor(this.currentAmmo);
  }
}
