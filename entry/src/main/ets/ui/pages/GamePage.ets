import { common } from '@kit.AbilityKit';
import { hilog } from '@kit.PerformanceAnalysisKit';
import { FacilityId } from '../../core/config/FacilitiesConfig';
import { PrestigeTechId, UpgradeId } from '../../core/config/UpgradesConfig';
import { WeaponId } from '../../core/config/WeaponsConfig';
import { GameSaveData, HudSnapshot } from '../../core/model/GameState';
import { GameEngine } from '../../core/simulation/GameEngine';
import { OfflineCalcResult } from '../../core/simulation/OfflineCalculator';
import { AudioHapticsAdapter } from '../../platform/AudioHapticsAdapter';
import { FrameLoopAdapter } from '../../platform/FrameLoopAdapter';
import { createArkOffscreenCanvas, wrapArkCanvasContext } from '../../platform/HarmonyCanvasAdapter';
import { SaveStorage } from '../../platform/SaveStorage';
import { PixelCanvasRenderer } from '../../render/PixelCanvasRenderer';
import { ICanvas2D } from '../../render/RenderTypes';
import { AmmoBar } from '../components/AmmoBar';
import { GalaxyAtlasModal } from '../components/GalaxyAtlasModal';
import { OfflineModal } from '../components/OfflineModal';
import { PrestigeModal } from '../components/PrestigeModal';
import { TopHudBar } from '../components/TopHudBar';
import { UpgradeDrawer } from '../components/UpgradeDrawer';

function yieldUiFrame(delayMs: number = 0): Promise<void> {
  return new Promise<void>((resolve) => {
    setTimeout((): void => {
      resolve();
    }, delayMs);
  });
}

@Entry
@Component
struct GamePage {
  private canvasSettings: RenderingContextSettings = new RenderingContextSettings(false);
  private canvasCtx: CanvasRenderingContext2D = new CanvasRenderingContext2D(this.canvasSettings);
  private wrappedCanvas: ICanvas2D = wrapArkCanvasContext(this.canvasCtx);
  private engine: GameEngine | null = null;
  private renderer: PixelCanvasRenderer | null = null;
  private storage: SaveStorage = new SaveStorage();
  private audioHaptics: AudioHapticsAdapter = new AudioHapticsAdapter();
  private frameLoop: FrameLoopAdapter | null = null;
  private loaderTimerId: number = -1;
  private detachEvents: (() => void) | null = null;
  private unsubHud: (() => void) | null = null;
  private canvasWidthVp: number = 390;
  private canvasHeightVp: number = 460;
  private pendingViewportW: number = 0;
  private pendingViewportH: number = 0;
  private disposed: boolean = false;

  @State isLoading: boolean = true;
  @State loadProgress: number = 8;
  @State loadStage: string = '启动星域引擎...';
  @State loaderAngle: number = 0;
  @State loaderPulse: number = 1;
  @State hud: HudSnapshot | null = null;
  @State isWideLayout: boolean = false;
  @State showAtlas: boolean = false;
  @State showPrestigeModal: boolean = false;
  @State showOfflineModal: boolean = false;
  @State offlineCappedSec: number = 0;
  @State offlineGold: number = 0;
  @State offlinePlanets: number = 0;
  @State offlineTampered: boolean = false;

  @StorageProp('appInForeground') @Watch('onLifecycleChange') appInForeground: boolean = true;

  aboutToAppear(): void {
    this.startLoaderAnimation();
    this.initPlatformAsync();
  }

  aboutToDisappear(): void {
    this.disposed = true;
    this.stopLoaderAnimation();
    if (this.frameLoop !== null) {
      this.frameLoop.stop();
      this.frameLoop = null;
    }
    if (this.detachEvents !== null) {
      this.detachEvents();
      this.detachEvents = null;
    }
    if (this.unsubHud !== null) {
      this.unsubHud();
      this.unsubHud = null;
    }
    if (this.engine !== null && !this.isLoading) {
      this.engine.triggerSave();
    }
    this.audioHaptics.release().catch(() => {});
  }

  private startLoaderAnimation(): void {
    if (this.loaderTimerId !== -1) {
      return;
    }
    let tick: number = 0;
    this.loaderTimerId = setInterval((): void => {
      tick += 1;
      // 1800 is the LCM of 360 and 360/1.4 so both outer and inner rings wrap seamlessly
      this.loaderAngle = (this.loaderAngle + 10) % 1800;
      this.loaderPulse = 0.92 + 0.10 * Math.sin(tick * 0.25);
    }, 33);
  }

  private stopLoaderAnimation(): void {
    if (this.loaderTimerId !== -1) {
      clearInterval(this.loaderTimerId);
      this.loaderTimerId = -1;
    }
  }

  private cleanupPartialInit(): void {
    if (this.detachEvents !== null) {
      this.detachEvents();
      this.detachEvents = null;
    }
    if (this.unsubHud !== null) {
      this.unsubHud();
      this.unsubHud = null;
    }
    if (this.frameLoop !== null) {
      this.frameLoop.stop();
      this.frameLoop = null;
    }
    this.engine = null;
    this.renderer = null;
  }

  private async initPlatformAsync(): Promise<void> {
    try {
      // Yield immediately so ArkUI paints the animated loading screen on Frame 1
      await yieldUiFrame(16);
      if (this.disposed) {
        return;
      }

      let loaded: GameSaveData | null = null;
      let storageReadFailed: boolean = false;
      this.loadProgress = 18;
      this.loadStage = '初始化本地存档...';
      try {
        const context = getContext(this) as common.UIAbilityContext;
        await this.storage.init(context);
        if (this.disposed) {
          return;
        }
        this.loadProgress = 34;
        this.loadStage = '读取星域探索记录...';
        loaded = await this.storage.load();
      } catch (storageErr) {
        storageReadFailed = true;
        loaded = null;
        hilog.error(0x0000, 'GamePage', 'Storage init/load failed, keeping existing data safe: %{public}s', JSON.stringify(storageErr));
      }
      if (this.disposed) {
        return;
      }

      // Initialize audio separately so a synchronous audio error never skips loading saves
      try {
        this.audioHaptics.init().catch(() => {});
      } catch (audioErr) {
        hilog.warn(0x0000, 'GamePage', 'Audio init skipped: %{public}s', JSON.stringify(audioErr));
      }

      const engine: GameEngine = new GameEngine(loaded ?? undefined, 987654321, true);
      const renderer: PixelCanvasRenderer = new PixelCanvasRenderer(createArkOffscreenCanvas, 'balanced');

      // Chunked non-blocking 3D voxel planet build updating the progress bar each slice batch
      while (!engine.planet.isGenerationComplete()) {
        const progress: number = engine.stepInitialPlanetLoad(6);
        this.loadProgress = 38 + Math.round(progress * 54);
        this.loadStage = `构建 3D 体素星球... ${Math.round(progress * 100)}%`;
        await yieldUiFrame(0);
        if (this.disposed) {
          return;
        }
      }

      if (loaded !== null) {
        const offline: OfflineCalcResult = engine.applyOfflineCalculation(Date.now());
        if (offline.tampered || offline.goldEarned > 0) {
          this.offlineCappedSec = offline.cappedSec;
          this.offlineGold = offline.goldEarned;
          this.offlinePlanets = offline.planetsAdvanced;
          this.offlineTampered = offline.tampered;
          this.showOfflineModal = true;
        }
      }

      this.audioHaptics.setSfxEnabled(engine.save.settings.sfxEnabled);
      this.audioHaptics.setHapticsEnabled(engine.save.settings.hapticsEnabled);

      // Avoid overwriting persisted user data if initial storage read failed transiently
      if (!storageReadFailed) {
        engine.setSaveCallback((data) => {
          this.storage.save(data).catch(() => {});
        });
      }

      this.detachEvents = renderer.attachEngineEvents(engine);
      engine.bus.audioCue.on((p) => {
        this.audioHaptics.playCue(p.cue, p.gain);
      });
      engine.bus.hapticCue.on((p) => {
        this.audioHaptics.triggerHaptic(p.tier);
      });

      // Strict ArkUI state isolation: ONLY update @State from 150ms throttled snapshot
      this.unsubHud = engine.onHudUpdate((snap: HudSnapshot) => {
        this.hud = snap;
      });

      if (this.pendingViewportW > 20 && this.pendingViewportH > 20) {
        const minDim: number = Math.min(this.pendingViewportW, this.pendingViewportH);
        const drawRadius: number = Math.max(76, Math.min(168, minDim * 0.30));
        engine.setViewport({
          width: this.pendingViewportW,
          height: this.pendingViewportH,
          planetCx: this.pendingViewportW * 0.5,
          planetCy: this.pendingViewportH * 0.5,
          planetDrawRadius: drawRadius,
          goldAnchorX: 60,
          goldAnchorY: 20
        });
      }

      this.hud = engine.buildHudSnapshot();
      this.loadProgress = 100;
      this.loadStage = '进入星域...';
      await yieldUiFrame(16);
      if (this.disposed) {
        this.cleanupPartialInit();
        return;
      }

      // Expose engine & renderer only once completely initialized
      this.engine = engine;
      this.renderer = renderer;
      this.isLoading = false;
      this.stopLoaderAnimation();

      this.frameLoop = new FrameLoopAdapter((dtSec: number) => {
        if (this.engine === null || this.renderer === null) {
          return;
        }
        if (!this.renderer.vfx.consumeHitstop(dtSec)) {
          this.engine.stepFrame(dtSec);
        }
        this.renderer.renderFrame(this.wrappedCanvas, this.engine, dtSec);
      });
      if (this.appInForeground) {
        this.frameLoop.start();
      }
    } catch (err) {
      hilog.error(0x0000, 'GamePage', 'initPlatformAsync failed: %{public}s', JSON.stringify(err));
      this.cleanupPartialInit();
      this.stopLoaderAnimation();
      this.loadStage = '启动遇到异常，请重新打开应用';
    }
  }

  private openGithubRepo(): void {
    try {
      const context = getContext(this) as common.UIAbilityContext;
      context.startAbility({
        action: 'ohos.want.action.viewData',
        entities: ['entity.system.browsable'],
        uri: 'https://github.com/amazing-fish/pixel-planet-breaker'
      }).catch(() => {});
    } catch (_err) {
      // Ignore if system browser handler is unavailable
    }
  }

  private onLifecycleChange(): void {
    if (this.engine === null || this.isLoading) {
      return;
    }
    if (this.appInForeground) {
      const offline: OfflineCalcResult = this.engine.applyOfflineCalculation(Date.now());
      if (offline.tampered || offline.goldEarned > 0) {
        this.offlineCappedSec = offline.cappedSec;
        this.offlineGold = offline.goldEarned;
        this.offlinePlanets = offline.planetsAdvanced;
        this.offlineTampered = offline.tampered;
        this.showOfflineModal = true;
      }
      if (this.frameLoop !== null) {
        this.frameLoop.start();
      }
    } else {
      if (this.frameLoop !== null) {
        this.frameLoop.stop();
      }
      this.engine.triggerSave();
    }
  }

  private updateCanvasViewport(w: number, h: number): void {
    this.canvasWidthVp = w;
    this.canvasHeightVp = h;
    if (this.engine === null) {
      this.pendingViewportW = w;
      this.pendingViewportH = h;
      return;
    }
    const minDim: number = Math.min(w, h);
    const drawRadius: number = Math.max(76, Math.min(168, minDim * 0.30));
    this.engine.setViewport({
      width: w,
      height: h,
      planetCx: w * 0.5,
      planetCy: h * 0.5,
      planetDrawRadius: drawRadius,
      goldAnchorX: 60,
      goldAnchorY: 20
    });
  }

  private handleCanvasTouch(event: TouchEvent): void {
    if (this.engine === null) {
      return;
    }
    if (event.touches.length === 0 && event.changedTouches.length === 0) {
      return;
    }
    const touch: TouchObject = event.changedTouches.length > 0 ? event.changedTouches[0] : event.touches[0];
    if (event.type === TouchType.Down) {
      this.engine.onPointerDown(touch.id, touch.x, touch.y);
    } else if (event.type === TouchType.Move) {
      this.engine.onPointerMove(touch.id, touch.x, touch.y);
    } else if (event.type === TouchType.Up) {
      this.engine.onPointerUp(touch.id, touch.x, touch.y);
    } else if (event.type === TouchType.Cancel) {
      this.engine.onPointerCancel();
    }
  }

  @Builder
  LoadingOverlay() {
    Column({ space: 18 }) {
      Stack() {
        Circle()
          .width(92)
          .height(92)
          .fill('rgba(110, 242, 214, 0.06)')
          .stroke('#6EF2D6')
          .strokeWidth(2)
          .strokeDashArray([18, 12])
          .rotate({ angle: this.loaderAngle })

        Circle()
          .width(66)
          .height(66)
          .fill('rgba(255, 229, 110, 0.08)')
          .stroke('#FFE56E')
          .strokeWidth(1.5)
          .strokeDashArray([10, 10])
          .rotate({ angle: -this.loaderAngle * 1.4 })

        Rect()
          .width(34)
          .height(34)
          .radius(6)
          .fill('#3AA884')
          .shadow({ radius: 18, color: 'rgba(110, 242, 214, 0.55)', offsetX: 0, offsetY: 0 })
          .scale({ x: this.loaderPulse, y: this.loaderPulse })

        Rect()
          .width(14)
          .height(14)
          .radius(3)
          .fill('#FFE56E')
          .scale({ x: this.loaderPulse, y: this.loaderPulse })
      }
      .width(104)
      .height(104)

      Text('像素碎星')
        .fontSize(22)
        .fontWeight(FontWeight.Bold)
        .fontColor('#F2EEFF')
        .letterSpacing(2)

      Text(this.loadStage)
        .fontSize(12)
        .fontColor('rgba(200, 198, 238, 0.80)')

      Column({ space: 6 }) {
        Stack({ alignContent: Alignment.Start }) {
          Row()
            .width('100%')
            .height(8)
            .borderRadius(4)
            .backgroundColor('#1A1733')
          Row()
            .width(`${Math.max(4, Math.min(100, this.loadProgress))}%`)
            .height(8)
            .borderRadius(4)
            .linearGradient({
              angle: 90,
              colors: [['#6EF2D6', 0.0], ['#FFE56E', 1.0]]
            })
        }
        .width(220)
        .height(8)

        Text(`${this.loadProgress}%`)
          .fontSize(11)
          .fontWeight(FontWeight.Medium)
          .fontColor('#FFE56E')
      }
    }
    .width('100%')
    .height('100%')
    .justifyContent(FlexAlign.Center)
    .alignItems(HorizontalAlign.Center)
    .backgroundColor('#0B0918')
  }

  @Builder
  GameStage(snap: HudSnapshot) {
    Column({ space: 0 }) {
      TopHudBar({
        hud: snap,
        onOpenAtlas: () => {
          this.showAtlas = true;
        },
        onToggleSfx: () => {
          if (this.engine !== null) {
            const enabled: boolean = this.engine.toggleSfx();
            this.audioHaptics.setSfxEnabled(enabled);
          }
        }
      })

      Stack() {
        Canvas(this.canvasCtx)
          .width('100%')
          .height('100%')
          .onReady(() => {
            const cw: number = this.canvasCtx.width > 20 ? this.canvasCtx.width : this.canvasWidthVp;
            const ch: number = this.canvasCtx.height > 20 ? this.canvasCtx.height : this.canvasHeightVp;
            this.updateCanvasViewport(cw, ch);
            if (this.engine !== null && this.renderer !== null) {
              this.renderer.renderFrame(this.wrappedCanvas, this.engine, 1 / 60);
            }
          })
          .onAreaChange((_oldVal: Area, newVal: Area) => {
            const w: number = Number(newVal.width);
            const h: number = Number(newVal.height);
            if (w > 20 && h > 20) {
              this.updateCanvasViewport(w, h);
            }
          })
          .onTouch((event: TouchEvent) => {
            this.handleCanvasTouch(event);
          })

        Text('轻点/按住任意武器连发 · 拖拽 3D 旋转星球')
          .fontSize(11)
          .fontColor('rgba(200, 198, 238, 0.55)')
          .position({ x: 14, y: 10 })
          .hitTestBehavior(HitTestMode.None)
      }
      .layoutWeight(1)
      .width('100%')

      AmmoBar({
        hud: snap,
        onSelectWeapon: (id: WeaponId) => {
          if (this.engine !== null) {
            this.engine.buyOrEquipWeapon(id);
          }
        }
      })
    }
    .width('100%')
    .height('100%')
  }

  @Builder
  ControlDeck(snap: HudSnapshot) {
    UpgradeDrawer({
      hud: snap,
      onSelectWeapon: (id: WeaponId) => {
        if (this.engine !== null) {
          this.engine.buyOrEquipWeapon(id);
        }
      },
      onBuyFacility: (id: FacilityId, count: number) => {
        if (this.engine !== null) {
          this.engine.buyFacility(id, count);
        }
      },
      onBuyUpgrade: (id: UpgradeId, count: number) => {
        if (this.engine !== null) {
          this.engine.buyUpgrade(id, count);
        }
      },
      onBuyPrestigeTech: (id: PrestigeTechId) => {
        if (this.engine !== null) {
          this.engine.buyPrestigeTech(id);
        }
      },
      onOpenPrestigeModal: () => {
        this.showPrestigeModal = true;
      },
      onOpenRepo: () => {
        this.openGithubRepo();
      }
    })
  }

  build() {
    Stack() {
      if (!this.isLoading && this.hud !== null) {
        if (this.isWideLayout) {
          Row({ space: 0 }) {
            Column() {
              this.GameStage(this.hud!)
            }
            .layoutWeight(1)
            .height('100%')

            Column() {
              this.ControlDeck(this.hud!)
            }
            .width(360)
            .height('100%')
          }
          .width('100%')
          .height('100%')
        } else {
          Column({ space: 0 }) {
            Column() {
              this.GameStage(this.hud!)
            }
            .layoutWeight(1.18)
            .width('100%')

            Column() {
              this.ControlDeck(this.hud!)
            }
            .layoutWeight(1)
            .width('100%')
          }
          .width('100%')
          .height('100%')
        }

        if (this.showAtlas) {
          GalaxyAtlasModal({
            highestPlanetCleared: this.hud!.highestPlanetCleared,
            currentPlanetIndex: this.hud!.planetIndex,
            planetProgressList: this.hud!.planetProgressList,
            onSelectPlanet: (index: number) => {
              if (this.engine !== null) {
                this.engine.jumpToPlanet(index);
              }
            },
            onClose: () => {
              this.showAtlas = false;
            }
          })
        }

        if (this.showPrestigeModal) {
          PrestigeModal({
            pendingStardust: this.hud!.prestigePending,
            onConfirm: () => {
              if (this.engine !== null) {
                this.engine.executePrestige();
              }
              this.showPrestigeModal = false;
            },
            onCancel: () => {
              this.showPrestigeModal = false;
            }
          })
        }

        if (this.showOfflineModal) {
          OfflineModal({
            cappedSec: this.offlineCappedSec,
            goldEarned: this.offlineGold,
            planetsAdvanced: this.offlinePlanets,
            tampered: this.offlineTampered,
            onClose: () => {
              this.showOfflineModal = false;
            }
          })
        }
      } else {
        this.LoadingOverlay()
      }
    }
    .width('100%')
    .height('100%')
    .backgroundColor('#0B0918')
    .onAreaChange((_oldVal: Area, newVal: Area) => {
      const w: number = Number(newVal.width);
      this.isWideLayout = w >= 600;
    })
  }
}
