import { WeaponId } from '../../core/config/WeaponsConfig';
import { BigNum } from '../../core/math/BigNum';
import { HudSnapshot, HudWeaponItem } from '../../core/model/GameState';

@Component
export struct AmmoBar {
  @Prop hud: HudSnapshot;
  onSelectWeapon: (id: WeaponId) => void = () => {};

  private pipIndices(): number[] {
    const arr: number[] = [];
    for (let i = 0; i < this.hud.ammoMax; i++) {
      arr.push(i);
    }
    return arr;
  }

  private getPipFillWidth(idx: number): number {
    if (idx < this.hud.ammoFull) {
      return 16;
    }
    if (idx === this.hud.ammoFull) {
      return Math.max(0, Math.min(16, 16 * this.hud.ammoRegenProgress));
    }
    return 0;
  }

  private getPipFillColor(idx: number): string {
    if (idx < this.hud.ammoFull) {
      return this.hud.overdriveActiveSec > 0 ? '#FFE56E' : '#6EF2D6';
    }
    return this.hud.overdriveActiveSec > 0 ? '#B59B3B' : '#3A8B84';
  }

  build() {
    Column({ space: 6 }) {
      // Quick-switch weapon hotbar (1-5)
      Row({ space: 5 }) {
        ForEach(this.hud.weapons, (w: HudWeaponItem) => {
          Button(w.unlocked ? `${w.hotkey} ${w.shortName}` : (!w.prereqMet ? `${w.hotkey} 🔒` : `${w.hotkey} ${BigNum.formatCost(w.cost)}`))
            .layoutWeight(1)
            .height(28)
            .fontSize(10)
            .fontWeight(w.equipped ? FontWeight.Bold : FontWeight.Normal)
            .fontColor(w.equipped ? '#0B0918' : (w.unlocked ? w.accentColor : (w.canAfford ? '#FFE56E' : '#6A658A')))
            .backgroundColor(w.equipped ? w.accentColor : (w.unlocked ? '#211B40' : '#16122B'))
            .opacity(w.unlocked || w.prereqMet ? 1.0 : 0.55)
            .borderRadius(6)
            .onClick(() => {
              this.onSelectWeapon(w.id);
            })
        }, (w: HudWeaponItem) => `${w.id}_${w.unlocked ? 1 : 0}_${w.equipped ? 1 : 0}_${w.prereqMet ? 1 : 0}_${w.canAfford ? 1 : 0}`)
      }
      .width('100%')

      Row({ space: 6 }) {
        Text(`弹仓 ${this.hud.ammoFull}/${this.hud.ammoMax}`)
          .fontSize(12)
          .fontWeight(FontWeight.Medium)
          .fontColor('#E8E4FF')
        Text(`+${this.hud.ammoRegenRate.toFixed(3).replace(/0$/, '')}/s`)
          .fontSize(11)
          .fontColor('#6EF2D6')
        if (this.hud.weaponCdrPct > 0) {
          Text(`CD-${Math.round(this.hud.weaponCdrPct)}%`)
            .fontSize(10)
            .fontColor('#FFE56E')
        }
        Blank()
        if (this.hud.doubleProductionSec > 0) {
          Text(`双倍产能 ${this.hud.doubleProductionSec}s`)
            .fontSize(10)
            .fontWeight(FontWeight.Bold)
            .fontColor('#FFE56E')
            .padding({ left: 6, right: 6, top: 2, bottom: 2 })
            .borderRadius(6)
            .backgroundColor('#3A2E14')
        }
        if (this.hud.facilityOverclockSec > 0) {
          Text(`超频 ${this.hud.facilityOverclockSec}s`)
            .fontSize(10)
            .fontWeight(FontWeight.Bold)
            .fontColor('#6EF2D6')
            .padding({ left: 6, right: 6, top: 2, bottom: 2 })
            .borderRadius(6)
            .backgroundColor('#12323A')
        }
      }
      .width('100%')

      Flex({ wrap: FlexWrap.Wrap, justifyContent: FlexAlign.Start }) {
        ForEach(this.pipIndices(), (idx: number) => {
          Stack({ alignContent: Alignment.Start }) {
            Row()
              .width(16)
              .height(8)
              .borderRadius(2)
              .backgroundColor('#1E1A38')
            Row()
              .width(this.getPipFillWidth(idx))
              .height(8)
              .borderRadius(2)
              .backgroundColor(this.getPipFillColor(idx))
          }
          .width(16)
          .height(8)
          .margin({ right: 4, bottom: 2 })
        }, (idx: number) => `${idx}`)
      }
      .width('100%')

      // Auto-Trigger Solar Overdrive Heat & Combo Meter (No Manual Button)
      Column({ space: 2 }) {
        Row() {
          Text(this.hud.overdriveActiveSec > 0
            ? `⚡ 超载爆发 ${this.hud.overdriveActiveSec.toFixed(1)}s（×${this.hud.overdriveDmgMult.toFixed(2)}伤 · CD-20% · 回弹加速）`
            : `自动超载充能 ${Math.round(this.hud.overdriveCharge)}%（满 100% 自动触发）`)
            .fontSize(10)
            .fontColor(this.hud.overdriveActiveSec > 0 ? '#FFE56E' : '#A8A4CC')
          Blank()
          if (this.hud.comboCount >= 2) {
            Text(`连击 ×${this.hud.comboCount}${this.hud.comboCount >= 5 ? ' (+35%充能)' : ''}`)
              .fontSize(10)
              .fontWeight(FontWeight.Bold)
              .fontColor('#6EF2D6')
          }
        }
        .width('100%')

        Progress({
          value: this.hud.overdriveActiveSec > 0
            ? (this.hud.overdriveActiveSec / Math.max(1, this.hud.overdriveDurationSec)) * 100
            : this.hud.overdriveCharge,
          total: 100,
          type: ProgressType.Linear
        })
          .width('100%')
          .height(6)
          .color('#FFE56E')
          .backgroundColor('#1E1938')
      }
      .width('100%')
    }
    .padding({ left: 14, right: 14, top: 8, bottom: 8 })
    .width('100%')
    .backgroundColor('rgba(16, 13, 34, 0.9)')
  }
}
