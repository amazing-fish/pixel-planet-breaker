import { BigNum } from '../../core/math/BigNum';

@Component
export struct OfflineModal {
  @Prop cappedSec: number;
  @Prop goldEarned: number;
  @Prop planetsAdvanced: number;
  @Prop tampered: boolean;
  onClose: () => void = () => {};

  build() {
    Stack() {
      Column()
        .width('100%')
        .height('100%')
        .backgroundColor('rgba(8, 6, 20, 0.80)')

      Column({ space: 12 }) {
        Text(this.tampered ? '检测到系统时间异常' : '离线挂机结算')
          .fontSize(18)
          .fontWeight(FontWeight.Bold)
          .fontColor(this.tampered ? '#FF795C' : '#FFE56E')

        if (this.tampered) {
          Text('系统时钟发生回拨，为保障经济平衡，本次离线收益已跳过。')
            .fontSize(13)
            .fontColor('#C6C2EA')
        } else {
          Text(`离线时长 ${Math.floor(this.cappedSec / 60)} 分钟（上限 12 小时）`)
            .fontSize(12)
            .fontColor('#A8A4CC')
          Text(`+${BigNum.formatNumber(this.goldEarned, 0)} 星币`)
            .fontSize(26)
            .fontWeight(FontWeight.Bold)
            .fontColor('#FFE56E')
          Text('当前星体进度完整保留，不跨星跳过战斗')
            .fontSize(11)
            .fontColor('#6EF2D6')
        }

        Button('确认领取')
          .width('100%')
          .height(40)
          .fontSize(14)
          .fontWeight(FontWeight.Bold)
          .fontColor('#0E0B1E')
          .backgroundColor('#6EF2D6')
          .borderRadius(8)
          .onClick(() => {
            this.onClose();
          })
      }
      .width('86%')
      .constraintSize({ maxWidth: 360 })
      .padding(20)
      .borderRadius(14)
      .backgroundColor('#16122E')
    }
    .width('100%')
    .height('100%')
  }
}
