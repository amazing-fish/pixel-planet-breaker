import { media } from '@kit.MediaKit';
import { vibrator } from '@kit.SensorServiceKit';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { AudioCueId, HapticTier } from '../core/events/EventBus';

const TAG: string = 'AudioHaptics';
const AUDIO_COOLDOWN_MS: number = 40;
const HAPTIC_COOLDOWN_MS: number = 60;

/**
 * Rate-limited HarmonyOS NEXT AudioKit/MediaKit sound pool & SensorServiceKit haptics.
 * Guarantees 40ms per-cue audio cooldown and 60ms vibration cooldown to prevent
 * saturation during rapid auto-facility bursts or fast tapping.
 */
export class AudioHapticsAdapter {
  private soundPool: media.SoundPool | null = null;
  private soundIdMap: Map<AudioCueId, number> = new Map<AudioCueId, number>();
  private lastAudioPlayMs: Map<AudioCueId, number> = new Map<AudioCueId, number>();
  private lastHapticMs: number = 0;
  private sfxEnabled: boolean = true;
  private hapticsEnabled: boolean = true;

  async init(): Promise<void> {
    try {
      this.soundPool = await media.createSoundPool(6, {
        usage: 1,
        rendererFlags: 0
      });
    } catch (err) {
      hilog.warn(0x0000, TAG, 'SoundPool init fallback: %{public}s', JSON.stringify(err));
      this.soundPool = null;
    }
  }

  setSfxEnabled(enabled: boolean): void {
    this.sfxEnabled = enabled;
  }

  setHapticsEnabled(enabled: boolean): void {
    this.hapticsEnabled = enabled;
  }

  playCue(cue: AudioCueId, gain: number = 0.8): void {
    if (!this.sfxEnabled) {
      return;
    }
    const now: number = Date.now();
    const last: number = this.lastAudioPlayMs.get(cue) ?? 0;
    if (now - last < AUDIO_COOLDOWN_MS) {
      return;
    }
    this.lastAudioPlayMs.set(cue, now);

    const soundId: number | undefined = this.soundIdMap.get(cue);
    if (this.soundPool !== null && soundId !== undefined) {
      this.soundPool.play(soundId, {
        loop: 0,
        leftVolume: gain,
        rightVolume: gain,
        priority: 1,
        rate: 1.0
      }).catch(() => {});
    }
  }

  triggerHaptic(tier: HapticTier): void {
    if (!this.hapticsEnabled) {
      return;
    }
    const now: number = Date.now();
    if (now - this.lastHapticMs < HAPTIC_COOLDOWN_MS) {
      return;
    }
    this.lastHapticMs = now;

    const durationMs: number = tier === 'heavy' ? 45 : (tier === 'medium' ? 24 : 12);
    try {
      vibrator.startVibration(
        {
          type: 'time',
          duration: durationMs
        },
        {
          id: 0,
          usage: 'touch'
        }
      ).catch(() => {});
    } catch (err) {
      hilog.warn(0x0000, TAG, 'Vibration skipped: %{public}s', JSON.stringify(err));
    }
  }

  async release(): Promise<void> {
    if (this.soundPool !== null) {
      try {
        await this.soundPool.release();
      } catch (_err) {
        // Ignore release errors during teardown
      }
      this.soundPool = null;
    }
  }
}
