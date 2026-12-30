import { preferences } from '@kit.ArkData';
import { common } from '@kit.AbilityKit';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { GameSaveData, validateAndMigrateSave } from '../core/model/GameState';

const TAG: string = 'SaveStorage';
const STORE_NAME: string = 'pixel_planet_breaker_v2';
const KEY_PRIMARY: string = 'save_primary';
const KEY_BACKUP: string = 'save_backup';

/**
 * HarmonyOS NEXT preferences incremental auto-storage with JSON Schema validation
 * and automatic backup slot recovery if the primary JSON payload is corrupted.
 */
export class SaveStorage {
  private prefs: preferences.Preferences | null = null;

  async init(context: common.UIAbilityContext): Promise<void> {
    try {
      this.prefs = await preferences.getPreferences(context, STORE_NAME);
    } catch (err) {
      hilog.error(0x0000, TAG, 'Failed to open preferences: %{public}s', JSON.stringify(err));
      this.prefs = null;
    }
  }

  async load(): Promise<GameSaveData | null> {
    if (this.prefs === null) {
      return null;
    }
    try {
      const primaryRaw: string = await this.prefs.get(KEY_PRIMARY, '') as string;
      if (primaryRaw.length > 0) {
        const parsed: GameSaveData | null = validateAndMigrateSave(primaryRaw);
        if (parsed !== null) {
          return parsed;
        }
        hilog.warn(0x0000, TAG, 'Primary save failed schema validation; falling back to backup');
      }
      const backupRaw: string = await this.prefs.get(KEY_BACKUP, '') as string;
      if (backupRaw.length > 0) {
        return validateAndMigrateSave(backupRaw);
      }
    } catch (err) {
      hilog.error(0x0000, TAG, 'Failed to read save: %{public}s', JSON.stringify(err));
    }
    return null;
  }

  async save(data: GameSaveData): Promise<void> {
    if (this.prefs === null) {
      return;
    }
    try {
      const serialized: string = JSON.stringify(data);
      const prevPrimary: string = await this.prefs.get(KEY_PRIMARY, '') as string;
      if (prevPrimary.length > 0 && validateAndMigrateSave(prevPrimary) !== null) {
        await this.prefs.put(KEY_BACKUP, prevPrimary);
      }
      await this.prefs.put(KEY_PRIMARY, serialized);
      await this.prefs.flush();
    } catch (err) {
      hilog.error(0x0000, TAG, 'Failed to save state: %{public}s', JSON.stringify(err));
    }
  }
}
