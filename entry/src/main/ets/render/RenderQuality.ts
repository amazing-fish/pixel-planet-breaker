export type QualityTier = 'high' | 'balanced' | 'performance';

export interface RenderQualityProfile {
  readonly tier: QualityTier;
  readonly planetRenderSize: number;
  readonly dysonSegments: number;
  readonly maxBrightStars: number;
  readonly particleScale: number;
  readonly raycastMinIntervalSec: number;
}

const HIGH_PROFILE: RenderQualityProfile = {
  tier: 'high',
  planetRenderSize: 176,
  dysonSegments: 18,
  maxBrightStars: 24,
  particleScale: 1.0,
  raycastMinIntervalSec: 0.015
};

const BALANCED_PROFILE: RenderQualityProfile = {
  tier: 'balanced',
  planetRenderSize: 128,
  dysonSegments: 14,
  maxBrightStars: 16,
  particleScale: 0.72,
  raycastMinIntervalSec: 0.015
};

const PERFORMANCE_PROFILE: RenderQualityProfile = {
  tier: 'performance',
  planetRenderSize: 120,
  dysonSegments: 10,
  maxBrightStars: 10,
  particleScale: 0.45,
  raycastMinIntervalSec: 0.024
};

export function getQualityProfile(tier: QualityTier): RenderQualityProfile {
  if (tier === 'high') {
    return HIGH_PROFILE;
  }
  if (tier === 'performance') {
    return PERFORMANCE_PROFILE;
  }
  return BALANCED_PROFILE;
}

/**
 * Hysteresis-protected frame-time governor keeping mobile and desktop rendering smooth.
 * Pure strict ArkTS with zero allocations in the hot path.
 */
export class AdaptiveQualityGovernor {
  private tier: QualityTier;
  private emaMs: number = 16.67;
  private slowStreak: number = 0;
  private fastStreak: number = 0;

  constructor(initialTier: QualityTier = 'balanced') {
    this.tier = initialTier;
  }

  getProfile(): RenderQualityProfile {
    return getQualityProfile(this.tier);
  }

  getTier(): QualityTier {
    return this.tier;
  }

  getEmaFrameMs(): number {
    return this.emaMs;
  }

  setTier(tier: QualityTier): void {
    this.tier = tier;
    this.slowStreak = 0;
    this.fastStreak = 0;
  }

  recordFrameDt(dtSec: number): RenderQualityProfile {
    const clampedMs: number = Math.max(4, Math.min(100, dtSec * 1000));
    this.emaMs = this.emaMs * 0.90 + clampedMs * 0.10;

    if (this.emaMs > 25.0) {
      this.slowStreak += 1;
      this.fastStreak = 0;
      if (this.slowStreak >= 30) {
        this.slowStreak = 0;
        if (this.tier === 'high') {
          this.tier = 'balanced';
        } else if (this.tier === 'balanced') {
          this.tier = 'performance';
        }
      }
    } else if (this.emaMs < 14.0) {
      this.fastStreak += 1;
      this.slowStreak = 0;
      if (this.fastStreak >= 120) {
        this.fastStreak = 0;
        if (this.tier === 'performance') {
          this.tier = 'balanced';
        } else if (this.tier === 'balanced') {
          this.tier = 'high';
        }
      }
    } else {
      this.slowStreak = Math.max(0, this.slowStreak - 1);
      this.fastStreak = Math.max(0, this.fastStreak - 1);
    }

    return getQualityProfile(this.tier);
  }
}
