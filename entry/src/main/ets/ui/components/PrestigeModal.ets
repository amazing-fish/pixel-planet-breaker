import { BigNum } from '../../core/math/BigNum';

@Component
export struct PrestigeModal {
  @Prop pendingStardust: number;
  onConfirm: () => void = () => {};
  onCancel: () => void = () => {};

  build() {
    Stack() {
      Column()
        .width('100%')
        .height('100%')
        .backgroundColor('rgba(8, 6, 20, 0.80)')

      Column({ space: 12 }) {
        Text('确认星核献祭')
          .fontSize(18)
          .fontWeight(FontWeight.Bold)
          .fontColor('#E5C5FF')
        Text('献祭将重置常规金币、武器、升级与设施等级，但永久保留已解锁的星系弹仓上限、星尘精华与星尘科技。')
          .fontSize(12)
          .fontColor('#B8B2DE')
        Text(`本次获得 +${BigNum.formatNumber(this.pendingStardust, 0)} ✦星尘`)
          .fontSize(22)
          .fontWeight(FontWeight.Bold)
          .fontColor('#D49BFF')
        Row({ space: 10 }) {
          Button('取消')
            .layoutWeight(1)
            .height(38)
            .backgroundColor('#251E47')
            .fontColor('#E8E4FF')
            .onClick(() => {
              this.onCancel();
            })
          Button('确认献祭')
            .layoutWeight(1)
            .height(38)
            .backgroundColor('#C975FF')
            .fontColor('#0E0B1E')
            .fontWeight(FontWeight.Bold)
            .onClick(() => {
              this.onConfirm();
            })
        }
        .width('100%')
      }
      .width('86%')
      .constraintSize({ maxWidth: 360 })
      .padding(20)
      .borderRadius(14)
      .backgroundColor('#1A1233')
    }
    .width('100%')
    .height('100%')
  }
}
