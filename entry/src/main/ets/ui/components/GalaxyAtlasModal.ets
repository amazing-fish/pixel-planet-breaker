import { LAUNCH_PLANETS, PlanetConfig } from '../../core/config/PlanetsConfig';
import { BigNum } from '../../core/math/BigNum';
import { HudPlanetProgressItem } from '../../core/model/GameState';

@Component
export struct GalaxyAtlasModal {
  @Prop highestPlanetCleared: number;
  @Prop currentPlanetIndex: number;
  @Prop planetProgressList: HudPlanetProgressItem[];
  onSelectPlanet: (index: number) => void = () => {};
  onClose: () => void = () => {};

  private getSavedPct(idx: number): number {
    for (let i = 0; i < this.planetProgressList.length; i++) {
      if (this.planetProgressList[i].planetIndex === idx) {
        return this.planetProgressList[i].destroyedPct;
      }
    }
    return 0;
  }

  build() {
    Stack() {
      Column()
        .width('100%')
        .height('100%')
        .backgroundColor('rgba(8, 6, 20, 0.78)')
        .onClick(() => {
          this.onClose();
        })

      Column({ space: 12 }) {
        Row() {
          Text('星系图谱（进度自动保留）')
            .fontSize(17)
            .fontWeight(FontWeight.Bold)
            .fontColor('#FFE56E')
          Blank()
          Button('关闭')
            .height(30)
            .fontSize(12)
            .backgroundColor('#28214A')
            .fontColor('#E8E4FF')
            .onClick(() => {
              this.onClose();
            })
        }
        .width('100%')

        ForEach(LAUNCH_PLANETS, (p: PlanetConfig) => {
          Row({ space: 10 }) {
            Column({ space: 2 }) {
              Text(`${p.index + 1}. ${p.name} · ◆ ${p.ore.oreName}`)
                .fontSize(14)
                .fontWeight(FontWeight.Bold)
                .fontColor(p.index <= this.highestPlanetCleared + 1 ? p.ore.oreColor : '#706B92')
              Text(`单价 ${BigNum.formatSig(p.ore.unitPrice, 4)} · 弹仓+1 · HP ${BigNum.formatCost(p.totalHp)} · 进度 ${this.getSavedPct(p.index).toFixed(1)}%`)
                .fontSize(11)
                .fontColor('#9EA4D6')
            }
            .alignItems(HorizontalAlign.Start)
            .layoutWeight(1)

            Text(p.index === this.currentPlanetIndex ? '攻克中' : (p.index <= this.highestPlanetCleared ? '已征服' : (this.getSavedPct(p.index) > 0 ? '已留存' : '未解锁')))
              .fontSize(11)
              .fontColor(p.index === this.currentPlanetIndex || p.index <= this.highestPlanetCleared ? '#6EF2D6' : '#A8A4CC')
          }
          .width('100%')
          .padding(10)
          .borderRadius(8)
          .backgroundColor(p.index === this.currentPlanetIndex ? '#2A2252' : '#1A1533')
          .onClick(() => {
            if (p.index <= this.highestPlanetCleared + 1 || this.getSavedPct(p.index) > 0) {
              this.onSelectPlanet(p.index);
              this.onClose();
            }
          })
        }, (p: PlanetConfig) => `${p.id}_${p.index === this.currentPlanetIndex ? 1 : 0}_${p.index <= this.highestPlanetCleared ? 1 : 0}_${Math.round(this.getSavedPct(p.index) * 10)}`)
      }
      .width('90%')
      .constraintSize({ maxWidth: 420 })
      .padding(16)
      .borderRadius(14)
      .backgroundColor('#141029')
    }
    .width('100%')
    .height('100%')
  }
}
