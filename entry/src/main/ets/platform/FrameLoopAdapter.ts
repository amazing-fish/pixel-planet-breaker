import { displaySync } from '@kit.ArkGraphics2D';

export type FrameCallback = (dtSec: number) => void;

/**
 * HarmonyOS NEXT DisplaySync 60/120Hz frame loop adapter.
 * Clamps frame delta <= 0.1s and pauses cleanly when entering background.
 */
export class FrameLoopAdapter {
  private sync: displaySync.DisplaySync | null = null;
  private running: boolean = false;
  private lastTimestampNs: number = 0;
  private callback: FrameCallback;

  constructor(callback: FrameCallback) {
    this.callback = callback;
  }

  start(): void {
    if (this.running) {
      return;
    }
    this.running = true;
    this.lastTimestampNs = 0;
    this.sync = displaySync.create();
    this.sync.setExpectedFrameRateRange({
      expected: 60,
      min: 30,
      max: 120
    });
    this.sync.on('frame', (frameInfo: displaySync.IntervalInfo) => {
      if (!this.running) {
        return;
      }
      const nowNs: number = frameInfo.timestamp;
      if (this.lastTimestampNs === 0) {
        this.lastTimestampNs = nowNs;
        this.callback(1 / 60);
        return;
      }
      const rawDt: number = (nowNs - this.lastTimestampNs) / 1000000000;
      this.lastTimestampNs = nowNs;
      const clampedDt: number = Math.max(0.001, Math.min(0.1, rawDt));
      this.callback(clampedDt);
    });
    this.sync.start();
  }

  stop(): void {
    if (!this.running) {
      return;
    }
    this.running = false;
    if (this.sync !== null) {
      this.sync.stop();
      this.sync.off('frame');
      this.sync = null;
    }
    this.lastTimestampNs = 0;
  }

  isRunning(): boolean {
    return this.running;
  }
}
