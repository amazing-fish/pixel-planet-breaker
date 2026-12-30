import { BigNum } from '../../core/math/BigNum';
import { HudSnapshot } from '../../core/model/GameState';

@Component
export struct TopHudBar {
  @Prop hud: HudSnapshot;
  onOpenAtlas: () => void = () => {};
  onToggleSfx: () => void = () => {};

  build() {
    Column({ space: 6 }) {
      // Prominent Resource Vault Row
      Row({ space: 10 }) {
        Column({ space: 2 }) {
          Row({ space: 6 }) {
            Text('◆')
              .fontSize(14)
              .fontColor('#FFE56E')
            Text(BigNum.formatSig(this.hud.gold, 4))
              .fontSize(24)
              .fontWeight(FontWeight.Bold)
              .fontColor('#FFE56E')
          }
          Row({ space: 8 }) {
            Text(`+${BigNum.formatSig(this.hud.incomePerSec, 4)}/s`)
              .fontSize(11)
              .fontColor('#6EF2D6')
            Text(`DPS ${BigNum.formatSig(this.hud.totalDps, 4)}`)
              .fontSize(11)
              .fontColor('#9EA4D6')
          }
        }
        .alignItems(HorizontalAlign.Start)

        Blank()

        if (this.hud.stardust > 0 || this.hud.prestigePending > 0) {
          Row({ space: 4 }) {
            Text('✦')
              .fontSize(12)
              .fontColor('#D49BFF')
            Text(BigNum.formatSig(this.hud.stardust, 4))
              .fontSize(13)
              .fontWeight(FontWeight.Bold)
              .fontColor('#E5C5FF')
          }
          .padding({ left: 8, right: 8, top: 4, bottom: 4 })
          .borderRadius(8)
          .backgroundColor('#251A42')
        }

        Button('星图')
          .height(30)
          .fontSize(12)
          .fontColor('#E6E2FF')
          .backgroundColor('#211B40')
          .borderRadius(8)
          .onClick(() => {
            this.onOpenAtlas();
          })

        Button(this.hud.sfxEnabled ? '音效开' : '静音')
          .height(30)
          .fontSize(12)
          .fontColor(this.hud.sfxEnabled ? '#6EF2D6' : '#7E7A9E')
          .backgroundColor('#211B40')
          .borderRadius(8)
          .onClick(() => {
            this.onToggleSfx();
          })
      }
      .width('100%')

      // Planetary Ore Market Row
      Row({ space: 8 }) {
        Text(`◆ ${this.hud.currentOreName}`)
          .fontSize(11)
          .fontWeight(FontWeight.Bold)
          .fontColor(this.hud.currentOreColor)
        Text(`单价 ${BigNum.formatSig(this.hud.currentOreUnitPrice, 4)} 星币`)
          .fontSize(11)
          .fontColor('#E8E4FF')
        Blank()
        Text(`已采 ${BigNum.formatSig(this.hud.currentOreMined, 4)}`)
          .fontSize(11)
          .fontColor('#9EA4D6')
      }
      .width('100%')
      .padding({ left: 10, right: 10, top: 4, bottom: 4 })
      .borderRadius(6)
      .backgroundColor('rgba(28, 22, 56, 0.92)')

      // Planet Progress Row
      Column({ space: 3 }) {
        Row() {
          Text(`${this.hud.planetName} · ${this.hud.sectorLabel}`)
            .fontSize(12)
            .fontWeight(FontWeight.Medium)
            .fontColor('#E8E4FF')
          Blank()
          Text(`摧毁 ${Math.min(100, this.hud.totalDestroyedPct).toFixed(1)}% | 星核 ${Math.min(100, this.hud.coreDestroyedPct).toFixed(0)}%`)
            .fontSize(11)
            .fontColor('#8CE8D8')
        }
        .width('100%')

        Progress({
          value: Math.min(100, this.hud.totalDestroyedPct),
          total: 100,
          type: ProgressType.Linear
        })
          .width('100%')
          .height(6)
          .color('#6EF2D6')
          .backgroundColor('#1E1938')
      }
      .width('100%')
    }
    .padding({ left: 14, right: 14, top: 10, bottom: 8 })
    .width('100%')
    .backgroundColor('rgba(15, 11, 32, 0.92)')
  }
}
