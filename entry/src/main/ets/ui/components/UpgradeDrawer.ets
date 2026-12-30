import { BigNum } from '../../core/math/BigNum';
import {
  HudFacilityItem,
  HudPrestigeTechItem,
  HudSnapshot,
  HudUpgradeItem,
  HudWeaponItem
} from '../../core/model/GameState';
import { FACILITIES_CONFIG, FacilityId } from '../../core/config/FacilitiesConfig';
import {
  PrestigeTechId,
  UPGRADES_CONFIG,
  UpgradeCategory,
  UpgradeId
} from '../../core/config/UpgradesConfig';
import { WEAPONS_CONFIG, WeaponId } from '../../core/config/WeaponsConfig';

@Component
export struct UpgradeDrawer {
  @Prop hud: HudSnapshot;
  @State activeTab: number = 1;
  @State upgradeFilter: string = 'all';
  onSelectWeapon: (id: WeaponId) => void = () => {};
  onBuyFacility: (id: FacilityId, count: number) => void = () => {};
  onBuyUpgrade: (id: UpgradeId, count: number) => void = () => {};
  onBuyPrestigeTech: (id: PrestigeTechId) => void = () => {};
  onOpenPrestigeModal: () => void = () => {};
  onOpenRepo: () => void = () => {};

  private isUpgradeVisible(item: HudUpgradeItem): boolean {
    if (item.level > 0 || item.prereqMet) return true;
    const cfg = UPGRADES_CONFIG.find((c) => c.id === item.id);
    if (!cfg || !cfg.prereqUpgradeId) return true;
    const prereq = this.hud.upgrades.find((u) => u.id === cfg.prereqUpgradeId);
    return prereq ? (prereq.level > 0 || prereq.prereqMet) : true;
  }

  private visibleUpgrades(cat: UpgradeCategory): HudUpgradeItem[] {
    if (this.upgradeFilter !== 'all' && this.upgradeFilter !== cat) {
      return [];
    }
    return this.hud.upgrades.filter((u: HudUpgradeItem) => u.category === cat && this.isUpgradeVisible(u));
  }

  private visibleFacilities(): HudFacilityItem[] {
    return this.hud.facilities.filter((f: HudFacilityItem) => {
      if (f.level > 0 || f.prereqMet) return true;
      const cfg = FACILITIES_CONFIG.find((c) => c.id === f.id);
      if (!cfg || !cfg.prereqFacilityId) return true;
      const prereq = this.hud.facilities.find((x) => x.id === cfg.prereqFacilityId);
      return prereq ? (prereq.level > 0 || prereq.prereqMet) : true;
    });
  }

  private visibleWeapons(): HudWeaponItem[] {
    return this.hud.weapons.filter((w: HudWeaponItem) => {
      if (w.unlocked || w.prereqMet) return true;
      const cfg = WEAPONS_CONFIG.find((c) => c.id === w.id);
      if (!cfg || !cfg.prereqWeaponId) return true;
      const prereq = this.hud.weapons.find((x) => x.id === cfg.prereqWeaponId);
      return prereq ? (prereq.unlocked || prereq.prereqMet) : true;
    });
  }

  build() {
    Column({ space: 0 }) {
      Row({ space: 4 }) {
        this.TabButton(0, '武器')
        this.TabButton(1, '设施')
        this.TabButton(2, '强化')
        this.TabButton(3, '献祭')
      }
      .width('100%')
      .padding({ left: 10, right: 10, top: 8, bottom: 8 })
      .backgroundColor('#120E26')

      if (this.activeTab === 2) {
        Row({ space: 4 }) {
          this.FilterPill('all', '全部')
          this.FilterPill('firepower', '火力')
          this.FilterPill('burst', '暴击超载')
          this.FilterPill('mining', '采矿精炼')
        }
        .width('100%')
        .padding({ left: 10, right: 10, top: 6, bottom: 2 })
      }

      Scroll() {
        Column({ space: 8 }) {
          if (this.activeTab === 0) {
            ForEach(this.visibleWeapons(), (item: HudWeaponItem) => {
              this.WeaponRow(item)
            }, (item: HudWeaponItem) => `${item.id}_${item.unlocked ? 1 : 0}_${item.equipped ? 1 : 0}_${item.prereqMet ? 1 : 0}_${item.canAfford ? 1 : 0}_${item.prereqLabel}_${Math.round(item.gcdSec * 100)}`)
          } else if (this.activeTab === 1) {
            ForEach(this.visibleFacilities(), (item: HudFacilityItem) => {
              this.FacilityRow(item)
            }, (item: HudFacilityItem) => `${item.id}_${item.level}_${item.unlocked ? 1 : 0}_${item.prereqMet ? 1 : 0}_${item.canAfford1 ? 1 : 0}_${item.canAfford10 ? 1 : 0}_${item.visualCount}_${item.milestoneTier}_${item.prereqLabel}_${BigNum.formatNumber(item.dps)}`)
          } else if (this.activeTab === 2) {
            if (this.visibleUpgrades('firepower').length > 0) {
              Text('火力与弹道')
                .fontSize(11)
                .fontWeight(FontWeight.Bold)
                .fontColor('#6EF2D6')
                .width('100%')
              ForEach(this.visibleUpgrades('firepower'), (item: HudUpgradeItem) => {
                this.UpgradeRow(item)
              }, (item: HudUpgradeItem) => `${item.id}_${item.level}_${item.maxLevel}_${item.prereqMet ? 1 : 0}_${item.canAfford1 ? 1 : 0}_${item.canAfford10 ? 1 : 0}_${item.buy10Count}_${item.prereqLabel}_${item.valueLabel}`)
            }
            if (this.visibleUpgrades('burst').length > 0) {
              Text('暴击与超载')
                .fontSize(11)
                .fontWeight(FontWeight.Bold)
                .fontColor('#FF9B70')
                .width('100%')
                .margin({ top: 4 })
              ForEach(this.visibleUpgrades('burst'), (item: HudUpgradeItem) => {
                this.UpgradeRow(item)
              }, (item: HudUpgradeItem) => `${item.id}_${item.level}_${item.maxLevel}_${item.prereqMet ? 1 : 0}_${item.canAfford1 ? 1 : 0}_${item.canAfford10 ? 1 : 0}_${item.buy10Count}_${item.prereqLabel}_${item.valueLabel}`)
            }
            if (this.visibleUpgrades('mining').length > 0) {
              Text('采矿与精炼')
                .fontSize(11)
                .fontWeight(FontWeight.Bold)
                .fontColor('#FFE56E')
                .width('100%')
                .margin({ top: 4 })
              ForEach(this.visibleUpgrades('mining'), (item: HudUpgradeItem) => {
                this.UpgradeRow(item)
              }, (item: HudUpgradeItem) => `${item.id}_${item.level}_${item.maxLevel}_${item.prereqMet ? 1 : 0}_${item.canAfford1 ? 1 : 0}_${item.canAfford10 ? 1 : 0}_${item.buy10Count}_${item.prereqLabel}_${item.valueLabel}`)
            }
          } else {
            this.PrestigePanel()
          }
        }
        .padding({ left: 10, right: 10, top: 8, bottom: 16 })
        .width('100%')
      }
      .layoutWeight(1)
      .width('100%')

      Row({ space: 8 }) {
        Text('像素碎星 v6.0 · MIT · by amazing-fish')
          .fontSize(10)
          .fontColor('#9096BE')
          .layoutWeight(1)
          .maxLines(1)
        Button('★ Star')
          .height(24)
          .fontSize(11)
          .fontWeight(FontWeight.Bold)
          .fontColor('#100D1C')
          .backgroundColor('#F7D774')
          .borderRadius(6)
          .padding({ left: 8, right: 8 })
          .onClick(() => {
            this.onOpenRepo();
          })
      }
      .width('100%')
      .padding({ left: 10, right: 10, top: 6, bottom: 6 })
      .backgroundColor('#0C0A1D')
    }
    .width('100%')
    .height('100%')
    .backgroundColor('#15112B')
  }

  @Builder
  TabButton(index: number, label: string) {
    Button(label)
      .layoutWeight(1)
      .height(34)
      .fontSize(13)
      .fontWeight(this.activeTab === index ? FontWeight.Bold : FontWeight.Normal)
      .fontColor(this.activeTab === index ? '#0E0B1E' : '#C6C2EA')
      .backgroundColor(this.activeTab === index ? '#6EF2D6' : '#221C42')
      .borderRadius(8)
      .onClick(() => {
        this.activeTab = index;
      })
  }

  @Builder
  FilterPill(id: string, label: string) {
    Button(label)
      .layoutWeight(1)
      .height(26)
      .fontSize(11)
      .fontWeight(this.upgradeFilter === id ? FontWeight.Bold : FontWeight.Normal)
      .fontColor(this.upgradeFilter === id ? '#0E0B1E' : '#A8A4CC')
      .backgroundColor(this.upgradeFilter === id ? '#FFE56E' : '#1E1938')
      .borderRadius(6)
      .onClick(() => {
        this.upgradeFilter = id;
      })
  }

  @Builder
  WeaponRow(item: HudWeaponItem) {
    Row({ space: 10 }) {
      Column({ space: 3 }) {
        Row({ space: 6 }) {
          Text(item.name)
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .fontColor(item.prereqMet || item.unlocked ? item.accentColor : '#8C88B4')
          Text(`×${item.damageMultiplier.toFixed(1)} · ${item.gcdSec.toFixed(2)}s`)
            .fontSize(11)
            .fontColor('#A8A4CC')
        }
        Text(!item.unlocked && !item.prereqMet ? `🔒 ${item.prereqLabel}` : item.summary)
          .fontSize(11)
          .fontColor(!item.unlocked && !item.prereqMet ? '#FFE56E' : '#8C88B4')
      }
      .alignItems(HorizontalAlign.Start)
      .layoutWeight(1)

      Button(item.equipped ? '已装备' : (item.unlocked ? '切换' : (!item.prereqMet ? '未解锁' : BigNum.formatCost(item.cost))))
        .height(34)
        .fontSize(12)
        .fontColor(item.equipped ? '#0E0B1E' : (item.unlocked || item.canAfford ? '#E8E4FF' : '#6A658A'))
        .backgroundColor(item.equipped ? '#6EF2D6' : (item.unlocked ? '#312960' : (item.canAfford ? '#4E3F8A' : '#1E1936')))
        .enabled(item.unlocked || item.canAfford)
        .borderRadius(8)
        .onClick(() => {
          this.onSelectWeapon(item.id);
        })
    }
    .width('100%')
    .padding(10)
    .borderRadius(10)
    .opacity(item.unlocked || item.prereqMet ? 1.0 : 0.72)
    .backgroundColor('#1E1938')
  }

  @Builder
  FacilityRow(item: HudFacilityItem) {
    Column({ space: 6 }) {
      Row({ space: 8 }) {
        Column({ space: 2 }) {
          Row({ space: 6 }) {
            Text(item.name)
              .fontSize(14)
              .fontWeight(FontWeight.Bold)
              .fontColor(item.prereqMet || item.unlocked ? item.accentColor : '#8C88B4')
            Text(`产能 Lv.${item.level}`)
              .fontSize(11)
              .fontColor('#E8E4FF')
            if (item.milestoneTier > 0) {
              Text(`T${item.milestoneTier}`)
                .fontSize(10)
                .fontColor('#0E0B1E')
                .padding({ left: 4, right: 4, top: 1, bottom: 1 })
                .borderRadius(4)
                .backgroundColor('#FFE56E')
            }
          }
          Text(!item.unlocked && !item.prereqMet
            ? `🔒 ${item.prereqLabel}`
            : `DPS ${BigNum.formatNumber(item.dps)} · 活跃子体 ${item.visualCount}/${item.visualCap}`)
            .fontSize(11)
            .fontColor(!item.unlocked && !item.prereqMet ? '#FFE56E' : '#9EA4D6')
        }
        .alignItems(HorizontalAlign.Start)
        .layoutWeight(1)

        Button({ type: ButtonType.Normal }) {
          if (!item.unlocked && !item.prereqMet) {
            Text('未解锁')
              .fontSize(11)
              .fontWeight(FontWeight.Medium)
              .fontColor('#9C97BD')
              .maxLines(1)
          } else {
            Column({ space: 1 }) {
              Text(item.unlocked ? '+1' : '解锁')
                .fontSize(10)
                .fontWeight(FontWeight.Bold)
                .fontColor(item.canAfford1 ? '#0E0B1E' : '#9C97BD')
                .maxLines(1)
              Text(BigNum.formatCost(item.costNext))
                .fontSize(10)
                .fontWeight(FontWeight.Medium)
                .fontColor(item.canAfford1 ? '#0E0B1E' : '#8A84B0')
                .maxLines(1)
            }
          }
        }
        .constraintSize({ minWidth: 56 })
        .height(38)
        .padding({ left: 8, right: 8 })
        .backgroundColor(item.canAfford1 ? '#F6C453' : '#252042')
        .enabled(item.canAfford1)
        .borderRadius(8)
        .onClick(() => {
          this.onBuyFacility(item.id, 1);
        })

        Button({ type: ButtonType.Normal }) {
          Column({ space: 1 }) {
            Text(`+${item.buy10Count}`)
              .fontSize(10)
              .fontWeight(FontWeight.Bold)
              .fontColor(item.canAfford10 ? '#0E0B1E' : '#9C97BD')
              .maxLines(1)
            Text(BigNum.formatCost(item.cost10))
              .fontSize(10)
              .fontWeight(FontWeight.Medium)
              .fontColor(item.canAfford10 ? '#0E0B1E' : '#8A84B0')
              .maxLines(1)
          }
        }
        .constraintSize({ minWidth: 56 })
        .height(38)
        .padding({ left: 8, right: 8 })
        .backgroundColor(item.canAfford10 ? '#6EF2D6' : '#252042')
        .enabled(item.canAfford10)
        .borderRadius(8)
        .onClick(() => {
          this.onBuyFacility(item.id, item.buy10Count);
        })
      }
      .width('100%')

      Text(`下阶里程碑 Lv.${item.nextMilestone} · ${item.description}`)
        .fontSize(10)
        .fontColor('#827DA8')
        .width('100%')
    }
    .width('100%')
    .padding(10)
    .borderRadius(10)
    .opacity(item.unlocked || item.prereqMet ? 1.0 : 0.78)
    .backgroundColor('#1E1938')
  }

  @Builder
  UpgradeRow(item: HudUpgradeItem) {
    Row({ space: 8 }) {
      Column({ space: 3 }) {
        Row({ space: 6 }) {
          Text(item.name)
            .fontSize(14)
            .fontWeight(FontWeight.Bold)
            .fontColor(item.prereqMet || item.level > 0 ? '#E8E4FF' : '#8C88B4')
          Text(`T${item.tier}`)
            .fontSize(9)
            .fontColor('#0E0B1E')
            .padding({ left: 4, right: 4, top: 1, bottom: 1 })
            .borderRadius(3)
            .backgroundColor(item.category === 'firepower' ? '#6EF2D6' : (item.category === 'burst' ? '#FF9B70' : '#FFE56E'))
          Text(`Lv.${item.level}${item.maxLevel > 0 ? '/' + item.maxLevel : ''}`)
            .fontSize(11)
            .fontColor('#A8A4CC')
        }
        Text(!item.prereqMet && item.level === 0
          ? `🔒 ${item.prereqLabel}`
          : `${item.valueLabel} → ${item.nextValueLabel}`)
          .fontSize(11)
          .fontColor(!item.prereqMet && item.level === 0 ? '#FFE56E' : '#6EF2D6')
      }
      .alignItems(HorizontalAlign.Start)
      .layoutWeight(1)

      Button({ type: ButtonType.Normal }) {
        if (item.maxLevel > 0 && item.level >= item.maxLevel) {
          Text('MAX')
            .fontSize(11)
            .fontWeight(FontWeight.Bold)
            .fontColor('#6EF2D6')
            .maxLines(1)
        } else if (!item.prereqMet && item.level === 0) {
          Text('未解锁')
            .fontSize(11)
            .fontWeight(FontWeight.Medium)
            .fontColor('#9C97BD')
            .maxLines(1)
        } else {
          Column({ space: 1 }) {
            Text('+1')
              .fontSize(10)
              .fontWeight(FontWeight.Bold)
              .fontColor(item.canAfford1 ? '#0E0B1E' : '#9C97BD')
              .maxLines(1)
            Text(BigNum.formatCost(item.costNext))
              .fontSize(10)
              .fontWeight(FontWeight.Medium)
              .fontColor(item.canAfford1 ? '#0E0B1E' : '#8A84B0')
              .maxLines(1)
          }
        }
      }
      .constraintSize({ minWidth: 56 })
      .height(38)
      .padding({ left: 8, right: 8 })
      .backgroundColor(item.canAfford1 ? '#F6C453' : '#252042')
      .enabled(item.canAfford1)
      .borderRadius(8)
      .onClick(() => {
        this.onBuyUpgrade(item.id, 1);
      })

      Button({ type: ButtonType.Normal }) {
        if (item.buy10Count > 0) {
          Column({ space: 1 }) {
            Text(`+${item.buy10Count}`)
              .fontSize(10)
              .fontWeight(FontWeight.Bold)
              .fontColor(item.canAfford10 ? '#0E0B1E' : '#9C97BD')
              .maxLines(1)
            Text(BigNum.formatCost(item.cost10))
              .fontSize(10)
              .fontWeight(FontWeight.Medium)
              .fontColor(item.canAfford10 ? '#0E0B1E' : '#8A84B0')
              .maxLines(1)
          }
        } else {
          Text('MAX')
            .fontSize(11)
            .fontWeight(FontWeight.Bold)
            .fontColor('#6EF2D6')
            .maxLines(1)
        }
      }
      .constraintSize({ minWidth: 56 })
      .height(38)
      .padding({ left: 8, right: 8 })
      .backgroundColor(item.canAfford10 ? '#6EF2D6' : '#252042')
      .enabled(item.canAfford10)
      .borderRadius(8)
      .onClick(() => {
        if (item.buy10Count > 0) {
          this.onBuyUpgrade(item.id, item.buy10Count);
        }
      })
    }
    .width('100%')
    .padding(10)
    .borderRadius(10)
    .opacity(item.prereqMet || item.level > 0 ? 1.0 : 0.78)
    .backgroundColor('#1E1938')
  }

  @Builder
  PrestigePanel() {
    Column({ space: 10 }) {
      Column({ space: 6 }) {
        Text(`星核献祭 · 预计 +${BigNum.formatSig(this.hud.prestigePending, 4)} ✦星尘`)
          .fontSize(14)
          .fontWeight(FontWeight.Bold)
          .fontColor('#E5C5FF')
        Text(`本轮累计金币 ${BigNum.formatSig(this.hud.runGoldEarned, 4)} · 已转生 ${this.hud.prestigeCount} 次`)
          .fontSize(11)
          .fontColor('#A8A4CC')
        Button(this.hud.prestigePending > 0 ? '执行星核献祭' : '需累计 ≥ 100K 金币')
          .width('100%')
          .height(38)
          .fontSize(13)
          .fontWeight(FontWeight.Bold)
          .fontColor(this.hud.prestigePending > 0 ? '#0E0B1E' : '#9C97BD')
          .backgroundColor(this.hud.prestigePending > 0 ? '#C975FF' : '#252042')
          .borderRadius(8)
          .enabled(this.hud.prestigePending > 0)
          .onClick(() => {
            this.onOpenPrestigeModal();
          })
      }
      .width('100%')
      .padding(12)
      .borderRadius(10)
      .backgroundColor('#22173F')

      ForEach(this.hud.prestigeTechs, (tech: HudPrestigeTechItem) => {
        Row({ space: 8 }) {
          Column({ space: 2 }) {
            Text(`${tech.name} Lv.${tech.level}/${tech.maxLevel}`)
              .fontSize(13)
              .fontWeight(FontWeight.Bold)
              .fontColor('#E5C5FF')
            Text(`${tech.bonusLabel} · ${tech.description}`)
              .fontSize(10)
              .fontColor('#A8A4CC')
          }
          .alignItems(HorizontalAlign.Start)
          .layoutWeight(1)

          Button(tech.level >= tech.maxLevel ? 'MAX' : `✦${tech.costNext}`)
            .height(34)
            .fontSize(12)
            .fontColor(tech.canAfford ? '#0E0B1E' : '#9C97BD')
            .backgroundColor(tech.canAfford ? '#D49BFF' : '#252042')
            .enabled(tech.canAfford)
            .borderRadius(8)
            .onClick(() => {
              this.onBuyPrestigeTech(tech.id);
            })
        }
        .width('100%')
        .padding(10)
        .borderRadius(10)
        .backgroundColor('#1E1938')
      }, (tech: HudPrestigeTechItem) => `${tech.id}_${tech.level}_${tech.canAfford ? 1 : 0}_${tech.costNext}`)
    }
    .width('100%')
  }
}
