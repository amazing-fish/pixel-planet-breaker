import { AbilityConstant, ConfigurationConstant, UIAbility, Want } from '@kit.AbilityKit';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { window } from '@kit.ArkUI';

const DOMAIN: number = 0x0000;
const TAG: string = 'PixelPlanetEntry';

export default class EntryAbility extends UIAbility {
  onCreate(want: Want, launchParam: AbilityConstant.LaunchParam): void {
    this.context.getApplicationContext().setColorMode(ConfigurationConstant.ColorMode.COLOR_MODE_DARK);
    hilog.info(DOMAIN, TAG, 'EntryAbility onCreate: %{public}s %{public}d', want.bundleName ?? '', launchParam.launchReason);
  }

  onDestroy(): void {
    hilog.info(DOMAIN, TAG, 'EntryAbility onDestroy');
  }

  onWindowStageCreate(windowStage: window.WindowStage): void {
    hilog.info(DOMAIN, TAG, 'EntryAbility onWindowStageCreate');
    windowStage.loadContent('ui/pages/GamePage', (err) => {
      if (err.code) {
        hilog.error(DOMAIN, TAG, 'Failed to load GamePage. Cause: %{public}s', JSON.stringify(err));
        return;
      }
      windowStage.getMainWindow().then((win: window.Window) => {
        win.setWindowLayoutFullScreen(false).catch(() => {});
        win.setWindowSystemBarProperties({
          statusBarColor: '#0B0918',
          navigationBarColor: '#0B0918',
          statusBarContentColor: '#E8E4FF',
          navigationBarContentColor: '#E8E4FF'
        }).catch(() => {});
      }).catch(() => {});
    });
  }

  onWindowStageDestroy(): void {
    hilog.info(DOMAIN, TAG, 'EntryAbility onWindowStageDestroy');
  }

  onForeground(): void {
    AppStorage.setOrCreate<number>('appLifecycleTick', Date.now());
    AppStorage.setOrCreate<boolean>('appInForeground', true);
  }

  onBackground(): void {
    AppStorage.setOrCreate<boolean>('appInForeground', false);
    AppStorage.setOrCreate<number>('appBackgroundTick', Date.now());
  }
}
