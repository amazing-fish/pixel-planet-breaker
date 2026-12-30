import './style.css';
import { FACILITIES_CONFIG, FacilityId } from '@core/config/FacilitiesConfig';
import { LAUNCH_PLANETS } from '@core/config/PlanetsConfig';
import {
  PrestigeTechId,
  UPGRADES_CONFIG,
  UpgradeCategory,
  UpgradeId
} from '@core/config/UpgradesConfig';
import { WEAPONS_CONFIG, WeaponId } from '@core/config/WeaponsConfig';
import { BigNum } from '@core/math/BigNum';
import {
  HudFacilityItem,
  HudSnapshot,
  HudUpgradeItem,
  HudWeaponItem
} from '@core/model/GameState';
import { GameEngine } from '@core/simulation/GameEngine';
import { PixelCanvasRenderer } from '@render/PixelCanvasRenderer';
import {
  WebAudioSynth,
  WebSaveStorage,
  createWebOffscreenCanvas,
  wrapWebCanvasContext
} from './WebPlatformAdapter';

type TabId = 'weapons' | 'facilities' | 'upgrades' | 'prestige';
type UpgradeFilter = 'all' | UpgradeCategory;

const storage = new WebSaveStorage();
const audio = new WebAudioSynth();
const saved = storage.load();
const engine = new GameEngine(saved ?? undefined, 987654321, true);
const renderer = new PixelCanvasRenderer(createWebOffscreenCanvas, 'high');
renderer.attachEngineEvents(engine);

engine.setSaveCallback((data) => storage.save(data));
engine.bus.audioCue.on((p) => audio.play(p.cue, p.gain));
audio.setEnabled(engine.save.settings.sfxEnabled);

let currentTab: TabId = 'facilities';
let upgradeFilter: UpgradeFilter = 'all';
let renderedTab: TabId | null = null;
let lastDeckKey = '';
let latestHud: HudSnapshot = engine.buildHudSnapshot();
let lastGoldDisplay = 0;

// DOM references
const canvasWrap = document.getElementById('canvas-wrap') as HTMLDivElement;
const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const rawCtx = canvas.getContext('2d');
if (!rawCtx) {
  throw new Error('Canvas 2D context unavailable');
}
const wrappedCtx = wrapWebCanvasContext(rawCtx);

const elGold = document.getElementById('hud-gold') as HTMLElement;
const elGoldRow = elGold.parentElement as HTMLElement;
const elIncome = document.getElementById('hud-income') as HTMLElement;
const elDps = document.getElementById('hud-dps') as HTMLElement;
const elAutoDps = document.getElementById('hud-auto-dps') as HTMLElement;
const elStardustChip = document.getElementById('hud-stardust-chip') as HTMLElement;
const elStardust = document.getElementById('hud-stardust') as HTMLElement;
const elOreBar = document.getElementById('ore-market-bar') as HTMLElement;
const elOreDot = document.getElementById('hud-ore-dot') as HTMLElement;
const elOreName = document.getElementById('hud-ore-name') as HTMLElement;
const elOrePrice = document.getElementById('hud-ore-price') as HTMLElement;
const elOreMined = document.getElementById('hud-ore-mined') as HTMLElement;

const elPlanetName = document.getElementById('hud-planet-name') as HTMLElement;
const elSector = document.getElementById('hud-sector') as HTMLElement;
const elDestroyStats = document.getElementById('hud-destroy-stats') as HTMLElement;
const elDestroyFill = document.getElementById('hud-destroy-fill') as HTMLElement;
const elWeaponHotbar = document.getElementById('weapon-hotbar') as HTMLElement;
const elAmmoText = document.getElementById('hud-ammo-text') as HTMLElement;
const elAmmoRegen = document.getElementById('hud-ammo-regen') as HTMLElement;
const elCdrPill = document.getElementById('hud-cdr-pill') as HTMLElement;
const elAmmoPips = document.getElementById('ammo-pips') as HTMLElement;
const elOverdriveLabel = document.getElementById('overdrive-label') as HTMLElement;
const elOverdriveFill = document.getElementById('overdrive-fill') as HTMLDivElement;
const elComboBadge = document.getElementById('combo-badge') as HTMLElement;
const elBuffDouble = document.getElementById('buff-double') as HTMLElement;
const elBuffOverclock = document.getElementById('buff-overclock') as HTMLElement;
const elEventBanner = document.getElementById('event-banner') as HTMLElement;
const elDeckBody = document.getElementById('deck-body') as HTMLElement;
const elBtnSfx = document.getElementById('btn-sfx') as HTMLButtonElement;

const modalAtlas = document.getElementById('modal-atlas') as HTMLElement;
const atlasList = document.getElementById('atlas-list') as HTMLElement;
const modalPrestige = document.getElementById('modal-prestige') as HTMLElement;
const elPrestigeVal = document.getElementById('prestige-preview-val') as HTMLElement;
const modalOffline = document.getElementById('modal-offline') as HTMLElement;
const elOfflineTitle = document.getElementById('offline-title') as HTMLElement;
const elOfflineDesc = document.getElementById('offline-desc') as HTMLElement;
const elOfflineVal = document.getElementById('offline-val') as HTMLElement;
const qaDrawer = document.getElementById('qa-drawer') as HTMLElement;

// Build persistent 5-slot Weapon Quick-Switch Hotbar once
for (let i = 0; i < WEAPONS_CONFIG.length; i++) {
  const w = WEAPONS_CONFIG[i];
  const slot = document.createElement('button');
  slot.type = 'button';
  slot.className = 'hotbar-slot';
  slot.dataset.wid = w.id;
  slot.innerHTML = `<span class="hotbar-cd-overlay"></span><span class="hotbar-key">${w.hotkey}</span><span class="hotbar-label"></span>`;
  slot.addEventListener('click', () => {
    audio.unlock();
    engine.buyOrEquipWeapon(w.id);
  });
  elWeaponHotbar.appendChild(slot);
}

function showOfflineModal(cappedSec: number, goldEarned: number, _planetsAdvanced: number, tampered: boolean): void {
  if (tampered) {
    elOfflineTitle.textContent = '检测到系统时间异常';
    elOfflineTitle.style.color = '#ff795c';
    elOfflineDesc.textContent = '系统时钟发生回拨，为保障经济平衡，本次离线收益已跳过。';
    elOfflineVal.textContent = '0 星币';
  } else {
    elOfflineTitle.textContent = '离线挂机结算';
    elOfflineTitle.style.color = '#ffe56e';
    const mins = Math.floor(cappedSec / 60);
    const hrs = Math.floor(mins / 60);
    const durText = hrs > 0 ? `${hrs} 小时 ${mins % 60} 分钟` : `${mins} 分钟`;
    elOfflineDesc.textContent = `离线时长 ${durText}（上限 12 小时）· 当前星体进度完整保留，不跨星跳过战斗`;
    elOfflineVal.textContent = `+${BigNum.formatSig(goldEarned, 4)} 星币`;
  }
  modalOffline.classList.remove('hidden');
}

function resizeCanvas(): void {
  const rect = canvasWrap.getBoundingClientRect();
  const w = Math.max(120, Math.floor(rect.width));
  const h = Math.max(180, Math.floor(rect.height));
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  canvas.width = Math.floor(w * dpr);
  canvas.height = Math.floor(h * dpr);
  canvas.style.width = `${w}px`;
  canvas.style.height = `${h}px`;
  rawCtx!.setTransform(dpr, 0, 0, dpr, 0, 0);

  const minDim = Math.min(w, h);
  const drawRadius = Math.max(72, Math.min(188, minDim * 0.34));
  engine.setViewport({
    width: w,
    height: h,
    planetCx: w * 0.5,
    planetCy: h * 0.47,
    planetDrawRadius: drawRadius,
    goldAnchorX: 82,
    goldAnchorY: 20
  });
}

window.addEventListener('resize', resizeCanvas);
resizeCanvas();

// 3D Trackball Gesture Arbitration + clean turret aiming (no hover/tap circles)
canvas.addEventListener('pointerdown', (e: PointerEvent) => {
  audio.unlock();
  canvas.setPointerCapture(e.pointerId);
  const rect = canvas.getBoundingClientRect();
  const px = e.clientX - rect.left;
  const py = e.clientY - rect.top;
  engine.aimLauncherAt(px, py);
  engine.onPointerDown(e.pointerId, px, py);
});

canvas.addEventListener('pointermove', (e: PointerEvent) => {
  const rect = canvas.getBoundingClientRect();
  const px = e.clientX - rect.left;
  const py = e.clientY - rect.top;
  engine.aimLauncherAt(px, py);
  engine.onPointerMove(e.pointerId, px, py);
});

canvas.addEventListener('pointerup', (e: PointerEvent) => {
  const rect = canvas.getBoundingClientRect();
  engine.onPointerUp(e.pointerId, e.clientX - rect.left, e.clientY - rect.top);
});

canvas.addEventListener('pointerleave', () => {
  engine.setHoverPosition(0, 0, false);
});

canvas.addEventListener('pointercancel', () => {
  engine.onPointerCancel();
});

// Keyboard shortcuts 1-5 for instant weapon switching
window.addEventListener('keydown', (e: KeyboardEvent) => {
  if (e.key >= '1' && e.key <= '5') {
    const idx = Number(e.key) - 1;
    if (idx >= 0 && idx < WEAPONS_CONFIG.length) {
      audio.unlock();
      engine.buyOrEquipWeapon(WEAPONS_CONFIG[idx].id);
    }
  }
});

// Tab switching
const tabButtons = document.querySelectorAll<HTMLButtonElement>('.deck-tab');
tabButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    audio.unlock();
    const tab = btn.dataset.tab as TabId | undefined;
    if (!tab) return;
    currentTab = tab;
    tabButtons.forEach((b) => b.classList.toggle('active', b === btn));
    renderDeck(latestHud);
  });
});

// Top bar actions
document.getElementById('btn-atlas')?.addEventListener('click', () => {
  renderAtlas(latestHud);
  modalAtlas.classList.remove('hidden');
});
document.getElementById('atlas-close')?.addEventListener('click', () => {
  modalAtlas.classList.add('hidden');
});
modalAtlas.addEventListener('click', (e) => {
  if (e.target === modalAtlas) modalAtlas.classList.add('hidden');
});

elBtnSfx.addEventListener('click', () => {
  audio.unlock();
  const enabled = engine.toggleSfx();
  audio.setEnabled(enabled);
});

document.getElementById('btn-qa')?.addEventListener('click', () => {
  qaDrawer.classList.toggle('hidden');
});
document.getElementById('qa-close')?.addEventListener('click', () => {
  qaDrawer.classList.add('hidden');
});

// Prestige modal
document.getElementById('prestige-cancel')?.addEventListener('click', () => {
  modalPrestige.classList.add('hidden');
});
document.getElementById('prestige-confirm')?.addEventListener('click', () => {
  engine.executePrestige();
  modalPrestige.classList.add('hidden');
});
document.getElementById('offline-close')?.addEventListener('click', () => {
  modalOffline.classList.add('hidden');
});

// QA buttons
document.getElementById('qa-gold-1k')?.addEventListener('click', () => {
  engine.save.gold += 1000;
  engine.save.runGoldEarned += 1000;
  engine.save.lifetimeGoldEarned += 1000;
  engine.notifyHudNow();
});
document.getElementById('qa-gold-150k')?.addEventListener('click', () => {
  engine.save.gold += 150000;
  engine.save.runGoldEarned += 150000;
  engine.save.lifetimeGoldEarned += 150000;
  engine.notifyHudNow();
});
document.getElementById('qa-overdrive')?.addEventListener('click', () => {
  engine.overdriveCharge = 100;
  engine.activateOverdrive();
});
document.getElementById('qa-scavenger')?.addEventListener('click', () => {
  engine.events.forceSpawn('void_scavenger');
  engine.notifyHudNow();
});
document.getElementById('qa-comet')?.addEventListener('click', () => {
  engine.events.forceSpawn('interstellar_comet');
  engine.notifyHudNow();
});
document.getElementById('qa-ammo')?.addEventListener('click', () => {
  engine.ammo.refillFull();
  engine.notifyHudNow();
});
document.getElementById('qa-offline')?.addEventListener('click', () => {
  engine.save.savedAtMs = Date.now() - 2 * 3600 * 1000;
  const off = engine.applyOfflineCalculation(Date.now());
  showOfflineModal(off.cappedSec, off.goldEarned, off.planetsAdvanced, off.tampered);
});
document.getElementById('qa-rollback')?.addEventListener('click', () => {
  engine.save.savedAtMs = Date.now() + 3600 * 1000;
  const off = engine.applyOfflineCalculation(Date.now());
  showOfflineModal(off.cappedSec, off.goldEarned, off.planetsAdvanced, off.tampered);
});
document.getElementById('qa-reset')?.addEventListener('click', () => {
  localStorage.removeItem('ppb_v2_save_primary');
  localStorage.removeItem('ppb_v2_save_backup');
  location.reload();
});
document.querySelectorAll<HTMLButtonElement>('[data-jump]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const idx = Number(btn.dataset.jump ?? '0');
    engine.jumpToPlanet(idx);
  });
});

function renderAtlas(hud: HudSnapshot): void {
  atlasList.innerHTML = '';
  for (const p of LAUNCH_PLANETS) {
    const cleared = p.index <= hud.highestPlanetCleared;
    const isCurrent = p.index === hud.planetIndex;
    const unlocked = p.index <= hud.highestPlanetCleared + 1;
    const savedPctObj = hud.planetProgressList.find((x) => x.planetIndex === p.index);
    const savedPct = savedPctObj ? savedPctObj.destroyedPct : 0;
    const statusLabel = isCurrent
      ? '攻克中'
      : (cleared ? '已征服' : (savedPct > 0 ? '进度已留存' : '未解锁'));

    const item = document.createElement('div');
    item.className = `atlas-item${isCurrent ? ' current' : ''}${!unlocked && savedPct <= 0 ? ' locked' : ''}`;
    item.innerHTML = `
      <div>
        <div style="font-weight:700;font-size:14px">${p.index + 1}. ${p.name} · <span style="color:${p.ore.oreColor}">◆ ${p.ore.oreName}</span></div>
        <div class="card-sub">单价 ${BigNum.formatSig(p.ore.unitPrice, 4)} · 弹仓+1 · HP ${BigNum.formatCost(p.totalHp)} · 进度 ${savedPct.toFixed(1)}%</div>
      </div>
      <span class="card-tag${cleared || savedPct > 0 ? ' gold' : ''}">${statusLabel}</span>
    `;
    if (unlocked || savedPct > 0) {
      item.addEventListener('click', () => {
        engine.jumpToPlanet(p.index);
        modalAtlas.classList.add('hidden');
      });
    }
    atlasList.appendChild(item);
  }
}

function renderHud(hud: HudSnapshot): void {
  latestHud = hud;

  // 4-sig-fig Credits with subtle pop on increase
  elGold.textContent = BigNum.formatSig(hud.gold, 4);
  if (hud.gold > lastGoldDisplay + 0.5) {
    elGoldRow.classList.add('pop');
    setTimeout(() => elGoldRow.classList.remove('pop'), 90);
  }
  lastGoldDisplay = hud.gold;

  elIncome.textContent = BigNum.formatSig(hud.incomePerSec, 4);
  elDps.textContent = BigNum.formatSig(hud.totalDps, 4);
  elAutoDps.textContent = BigNum.formatSig(hud.autoDps, 4);

  // Planetary Ore Market strip
  elOreDot.style.background = hud.currentOreColor;
  elOreDot.style.boxShadow = `0 0 8px ${hud.currentOreColor}`;
  elOreName.textContent = hud.currentOreName;
  elOreName.style.color = hud.currentOreColor;
  elOrePrice.textContent = BigNum.formatSig(hud.currentOreUnitPrice, 4);
  elOreMined.textContent = BigNum.formatSig(hud.currentOreMined, 4);
  elOreBar.style.borderColor = `${hud.currentOreColor}44`;

  if (hud.stardust > 0 || hud.prestigePending > 0 || hud.prestigeCount > 0) {
    elStardustChip.classList.remove('hidden');
    elStardust.textContent = BigNum.formatSig(hud.stardust, 4);
  } else {
    elStardustChip.classList.add('hidden');
  }

  elBtnSfx.textContent = hud.sfxEnabled ? '音效开' : '静音';
  elBtnSfx.classList.toggle('active', hud.sfxEnabled);

  elPlanetName.textContent = hud.planetName;
  elSector.textContent = hud.sectorLabel;
  elDestroyStats.textContent = `摧毁 ${Math.min(100, hud.totalDestroyedPct).toFixed(1)}% · 星核 ${Math.min(100, hud.coreDestroyedPct).toFixed(0)}%`;
  elDestroyFill.style.width = `${Math.min(100, hud.totalDestroyedPct)}%`;

  // Update Quick-Switch Weapon Hotbar
  for (let i = 0; i < hud.weapons.length; i++) {
    const w = hud.weapons[i];
    const slot = elWeaponHotbar.children[i] as HTMLButtonElement;
    const prereqLocked = !w.unlocked && !w.prereqMet;
    slot.className = `hotbar-slot${w.equipped ? ' equipped' : ''}${!w.unlocked ? ' locked' : ''}${prereqLocked ? ' prereq-locked' : ''}${!w.unlocked && w.canAfford ? ' can-buy' : ''}`;
    slot.style.borderColor = w.equipped ? w.accentColor : '';
    slot.title = w.unlocked ? w.summary : (prereqLocked ? w.prereqLabel : `解锁 ${w.name} (${BigNum.formatCost(w.cost)})`);
    const label = slot.querySelector('.hotbar-label') as HTMLElement;
    label.textContent = w.unlocked ? w.shortName : (prereqLocked ? '🔒' : BigNum.formatCost(w.cost));
    label.style.color = w.unlocked ? w.accentColor : (w.canAfford ? '#ffe56e' : '');
  }

  elAmmoText.textContent = `${hud.ammoFull}/${hud.ammoMax}`;
  elAmmoRegen.textContent = `+${hud.ammoRegenRate.toFixed(3).replace(/0$/, '')}/s`;
  elCdrPill.classList.toggle('hidden', hud.weaponCdrPct <= 0.1);
  if (hud.weaponCdrPct > 0.1) {
    elCdrPill.textContent = `CD-${hud.weaponCdrPct.toFixed(1).replace(/\.0$/, '')}%`;
  }

  if (elAmmoPips.children.length !== hud.ammoMax) {
    elAmmoPips.innerHTML = '';
    for (let i = 0; i < hud.ammoMax; i++) {
      const pip = document.createElement('div');
      pip.className = 'ammo-pip';
      const fill = document.createElement('div');
      fill.className = 'ammo-pip-fill';
      pip.appendChild(fill);
      elAmmoPips.appendChild(pip);
    }
  }
  const overActive = hud.overdriveActiveSec > 0;
  for (let i = 0; i < hud.ammoMax; i++) {
    const fill = elAmmoPips.children[i].firstChild as HTMLDivElement;
    if (i < hud.ammoFull) {
      fill.style.width = '100%';
      fill.style.background = overActive ? '#ffe56e' : '';
      fill.classList.remove('partial');
    } else if (i === hud.ammoFull) {
      fill.style.width = `${Math.round(hud.ammoRegenProgress * 100)}%`;
      fill.style.background = overActive ? '#b59b3b' : '';
      fill.classList.add('partial');
    } else {
      fill.style.width = '0%';
      fill.style.background = '';
      fill.classList.remove('partial');
    }
  }

  // Auto-Trigger Overdrive Heat & Combo Meter
  if (overActive) {
    elOverdriveLabel.textContent = `⚡ 超载爆发 ${hud.overdriveActiveSec.toFixed(1)}s（×${hud.overdriveDmgMult.toFixed(2)}伤 · CD-20% · 回弹加速）`;
    elOverdriveLabel.classList.add('ready');
    elOverdriveFill.style.width = `${(hud.overdriveActiveSec / Math.max(1, hud.overdriveDurationSec)) * 100}%`;
    elOverdriveFill.classList.add('frenzy');
  } else {
    elOverdriveLabel.textContent = `自动超载充能 ${Math.round(hud.overdriveCharge)}%（满 100% 自动爆发 · 弱点+12%）`;
    elOverdriveLabel.classList.toggle('ready', hud.overdriveCharge >= 75);
    elOverdriveFill.style.width = `${Math.min(100, hud.overdriveCharge)}%`;
    elOverdriveFill.classList.remove('frenzy');
  }

  elComboBadge.classList.toggle('hidden', hud.comboCount < 2);
  if (hud.comboCount >= 2) {
    elComboBadge.classList.toggle('hot', hud.comboCount >= 5);
    elComboBadge.textContent = hud.comboCount >= 5 ? `连击 ×${hud.comboCount} +35%` : `连击 ×${hud.comboCount}`;
  }

  elBuffDouble.classList.toggle('hidden', hud.doubleProductionSec <= 0);
  if (hud.doubleProductionSec > 0) {
    elBuffDouble.textContent = `双倍产能 ${hud.doubleProductionSec}s`;
  }
  elBuffOverclock.classList.toggle('hidden', hud.facilityOverclockSec <= 0);
  if (hud.facilityOverclockSec > 0) {
    elBuffOverclock.textContent = `全设施超频 ${hud.facilityOverclockSec}s`;
  }

  if (hud.activeEventType) {
    elEventBanner.classList.remove('hidden');
    elEventBanner.textContent = hud.activeEventType === 'void_scavenger'
      ? `点击击爆虚空拾荒者 (${hud.activeEventHp}/${hud.activeEventMaxHp})`
      : '快点星际彗星! 超频15s';
  } else {
    elEventBanner.classList.add('hidden');
  }

  renderDeck(hud);
}

function isUpgradeVisible(hud: HudSnapshot, u: HudUpgradeItem): boolean {
  if (u.level > 0 || u.prereqMet) return true;
  const cfg = UPGRADES_CONFIG.find((c) => c.id === u.id);
  if (!cfg || !cfg.prereqUpgradeId) return true;
  const prereq = hud.upgrades.find((x) => x.id === cfg.prereqUpgradeId);
  return prereq ? (prereq.level > 0 || prereq.prereqMet) : true;
}

function isFacilityVisible(hud: HudSnapshot, f: HudFacilityItem): boolean {
  if (f.level > 0 || f.prereqMet) return true;
  const cfg = FACILITIES_CONFIG.find((c) => c.id === f.id);
  if (!cfg || !cfg.prereqFacilityId) return true;
  const prereq = hud.facilities.find((x) => x.id === cfg.prereqFacilityId);
  return prereq ? (prereq.level > 0 || prereq.prereqMet) : true;
}

function isWeaponVisible(hud: HudSnapshot, w: HudWeaponItem): boolean {
  if (w.unlocked || w.prereqMet) return true;
  const cfg = WEAPONS_CONFIG.find((c) => c.id === w.id);
  if (!cfg || !cfg.prereqWeaponId) return true;
  const prereq = hud.weapons.find((x) => x.id === cfg.prereqWeaponId);
  return prereq ? (prereq.unlocked || prereq.prereqMet) : true;
}

function parsePrereqProgress(label: string): number {
  const m = /\((\d+)\/(\d+)\)/.exec(label);
  if (!m) return 0;
  const cur = Number(m[1]);
  const req = Math.max(1, Number(m[2]));
  return Math.max(0, Math.min(100, (cur / req) * 100));
}

function createUpgradeCard(u: HudUpgradeItem): HTMLDivElement {
  const card = document.createElement('div');
  card.className = 'deck-card';
  card.dataset.uid = u.id;
  card.innerHTML = `
    <div class="deck-card-row">
      <div class="deck-card-info">
        <div class="card-title-line">
          <span class="u-name"></span>
          <span class="tier-chip ${u.category}">T${u.tier}</span>
          <span class="card-tag u-lv"></span>
          <span class="card-tag gold u-tier hidden"></span>
        </div>
        <div class="card-sub u-sub"></div>
        <div class="prereq-row u-prereq hidden">
          <div class="prereq-text u-prereq-text"></div>
          <div class="prereq-track"><div class="prereq-fill u-prereq-fill"></div></div>
        </div>
        <div class="card-desc u-desc"></div>
      </div>
      <div class="btn-group">
        <button class="deck-btn primary btn-u1" type="button"></button>
        <button class="deck-btn cyan btn-u10" type="button"></button>
      </div>
    </div>
  `;
  const uId = u.id as UpgradeId;
  (card.querySelector('.btn-u1') as HTMLButtonElement).addEventListener('click', () => engine.buyUpgrade(uId, 1));
  (card.querySelector('.btn-u10') as HTMLButtonElement).addEventListener('click', () => {
    const item = latestHud.upgrades.find((x) => x.id === uId);
    if (item && item.buy10Count > 0) {
      engine.buyUpgrade(uId, item.buy10Count);
    }
  });
  return card;
}

function patchUpgradeCard(card: HTMLDivElement, u: HudUpgradeItem): void {
  const atMax = u.maxLevel > 0 && u.level >= u.maxLevel;
  const locked = !u.prereqMet && u.level === 0;
  card.classList.toggle('prereq-locked', locked);
  (card.querySelector('.u-name') as HTMLElement).textContent = u.name;
  (card.querySelector('.u-lv') as HTMLElement).textContent = `Lv.${u.level}${u.maxLevel > 0 ? '/' + u.maxLevel : ''}`;
  const tierEl = card.querySelector('.u-tier') as HTMLElement;
  tierEl.classList.toggle('hidden', u.milestoneTier <= 0);
  if (u.milestoneTier > 0) tierEl.textContent = `M${u.milestoneTier}`;

  const subEl = card.querySelector('.u-sub') as HTMLElement;
  const prereqEl = card.querySelector('.u-prereq') as HTMLElement;
  subEl.classList.toggle('hidden', locked);
  prereqEl.classList.toggle('hidden', !locked);
  if (locked) {
    (card.querySelector('.u-prereq-text') as HTMLElement).textContent = `🔒 ${u.prereqLabel}`;
    (card.querySelector('.u-prereq-fill') as HTMLDivElement).style.width = `${parsePrereqProgress(u.prereqLabel)}%`;
  } else {
    subEl.textContent = `${u.valueLabel} → ${u.nextValueLabel}`;
  }
  (card.querySelector('.u-desc') as HTMLElement).textContent = u.description;

  const b1 = card.querySelector('.btn-u1') as HTMLButtonElement;
  b1.disabled = !u.canAfford1;
  const b1Text = atMax ? 'MAX' : (locked ? '未解锁' : `+1\n${BigNum.formatCost(u.costNext)}`);
  if (b1.dataset.label !== b1Text) {
    b1.dataset.label = b1Text;
    b1.innerHTML = atMax ? 'MAX' : (locked ? '未解锁' : `+1<br/>${BigNum.formatCost(u.costNext)}`);
  }

  const b10 = card.querySelector('.btn-u10') as HTMLButtonElement;
  b10.disabled = !u.canAfford10;
  const b10Text = locked ? '—' : (u.buy10Count > 0 ? `+${u.buy10Count}\n${BigNum.formatCost(u.cost10)}` : 'MAX');
  if (b10.dataset.label !== b10Text) {
    b10.dataset.label = b10Text;
    b10.innerHTML = locked ? '—' : (u.buy10Count > 0 ? `+${u.buy10Count}<br/>${BigNum.formatCost(u.cost10)}` : 'MAX');
  }
}

function renderDeck(hud: HudSnapshot): void {
  let deckKey: string = currentTab;
  let visibleWeapons: HudWeaponItem[] = [];
  let visibleFacilities: HudFacilityItem[] = [];
  let visibleUpgrades: HudUpgradeItem[] = [];

  if (currentTab === 'weapons') {
    visibleWeapons = hud.weapons.filter((w) => isWeaponVisible(hud, w));
    deckKey = `weapons:${visibleWeapons.map((w) => w.id).join(',')}`;
  } else if (currentTab === 'facilities') {
    visibleFacilities = hud.facilities.filter((f) => isFacilityVisible(hud, f));
    deckKey = `facilities:${visibleFacilities.map((f) => f.id).join(',')}`;
  } else if (currentTab === 'upgrades') {
    visibleUpgrades = hud.upgrades.filter(
      (u) => (upgradeFilter === 'all' || u.category === upgradeFilter) && isUpgradeVisible(hud, u)
    );
    deckKey = `upgrades:${upgradeFilter}:${visibleUpgrades.map((u) => u.id).join(',')}`;
  } else {
    deckKey = `prestige:${hud.prestigeTechs.length}`;
  }

  const rebuild = renderedTab !== currentTab || lastDeckKey !== deckKey || elDeckBody.children.length === 0;
  if (rebuild) {
    elDeckBody.innerHTML = '';
    renderedTab = currentTab;
    lastDeckKey = deckKey;
  }

  if (currentTab === 'weapons') {
    for (let i = 0; i < visibleWeapons.length; i++) {
      const w = visibleWeapons[i];
      let card = elDeckBody.children[i] as HTMLDivElement | undefined;
      if (!card) {
        card = document.createElement('div');
        card.innerHTML = `
          <div class="deck-card-row">
            <div class="deck-card-info">
              <div class="card-title-line">
                <span class="w-name"></span>
                <span class="card-tag w-mult"></span>
                <span class="card-tag w-gcd"></span>
              </div>
              <div class="prereq-row w-prereq hidden">
                <div class="prereq-text w-prereq-text"></div>
                <div class="prereq-track"><div class="prereq-fill w-prereq-fill"></div></div>
              </div>
              <div class="card-desc w-desc"></div>
            </div>
            <button class="deck-btn w-btn" type="button"></button>
          </div>
        `;
        const wId = w.id as WeaponId;
        (card.querySelector('.w-btn') as HTMLButtonElement).addEventListener('click', () => engine.buyOrEquipWeapon(wId));
        elDeckBody.appendChild(card);
      }
      const locked = !w.unlocked && !w.prereqMet;
      card.className = `deck-card${w.equipped ? ' highlight' : ''}${locked ? ' prereq-locked' : ''}`;
      const nameEl = card.querySelector('.w-name') as HTMLElement;
      nameEl.textContent = `[${w.hotkey}] ${w.name}`;
      nameEl.style.color = locked ? '#9892c2' : w.accentColor;
      (card.querySelector('.w-mult') as HTMLElement).textContent = `×${w.damageMultiplier.toFixed(1)}`;
      (card.querySelector('.w-gcd') as HTMLElement).textContent = w.gcdSec < w.baseGcdSec - 0.005
        ? `${w.gcdSec.toFixed(2)}s CD (原${w.baseGcdSec.toFixed(2)}s)`
        : `${w.gcdSec.toFixed(2)}s CD`;
      const prereqEl = card.querySelector('.w-prereq') as HTMLElement;
      prereqEl.classList.toggle('hidden', !locked);
      if (locked) {
        (card.querySelector('.w-prereq-text') as HTMLElement).textContent = `🔒 ${w.prereqLabel}`;
        (card.querySelector('.w-prereq-fill') as HTMLDivElement).style.width = `${parsePrereqProgress(w.prereqLabel)}%`;
      }
      (card.querySelector('.w-desc') as HTMLElement).textContent = w.summary;
      const btn = card.querySelector('.w-btn') as HTMLButtonElement;
      btn.className = `deck-btn w-btn ${w.equipped ? 'cyan' : (w.unlocked ? 'secondary' : 'primary')}`;
      btn.disabled = !w.unlocked && !w.canAfford;
      btn.textContent = w.equipped ? '已装备' : (w.unlocked ? '切换' : (locked ? '未解锁' : BigNum.formatCost(w.cost)));
    }
    return;
  }

  if (currentTab === 'facilities') {
    for (let i = 0; i < visibleFacilities.length; i++) {
      const f = visibleFacilities[i];
      let card = elDeckBody.children[i] as HTMLDivElement | undefined;
      if (!card) {
        card = document.createElement('div');
        card.className = 'deck-card';
        card.innerHTML = `
          <div class="deck-card-row">
            <div class="deck-card-info">
              <div class="card-title-line">
                <span class="f-name"></span>
                <span class="card-tag f-lv"></span>
                <span class="card-tag gold f-tier hidden"></span>
              </div>
              <div class="card-sub f-sub"></div>
              <div class="prereq-row f-prereq hidden">
                <div class="prereq-text f-prereq-text"></div>
                <div class="prereq-track"><div class="prereq-fill f-prereq-fill"></div></div>
              </div>
            </div>
            <div class="btn-group">
              <button class="deck-btn primary btn-b1" type="button"></button>
              <button class="deck-btn cyan btn-b10" type="button"></button>
            </div>
          </div>
          <div class="milestone-bar f-mbar"><div class="milestone-bar-fill f-bar"></div></div>
          <div class="card-desc f-desc"></div>
        `;
        const fId = f.id as FacilityId;
        (card.querySelector('.btn-b1') as HTMLButtonElement).addEventListener('click', () => engine.buyFacility(fId, 1));
        (card.querySelector('.btn-b10') as HTMLButtonElement).addEventListener('click', () => engine.buyFacility(fId, 10));
        elDeckBody.appendChild(card);
      }
      const locked = !f.unlocked && !f.prereqMet;
      card.classList.toggle('prereq-locked', locked);
      const prevM = f.level >= 100 ? 100 : (f.level >= 50 ? 50 : (f.level >= 25 ? 25 : 0));
      const pct = f.level >= 100 ? 100 : Math.max(0, Math.min(100, ((f.level - prevM) / Math.max(1, f.nextMilestone - prevM)) * 100));
      const nameEl = card.querySelector('.f-name') as HTMLElement;
      nameEl.textContent = f.name;
      nameEl.style.color = locked ? '#9892c2' : f.accentColor;
      (card.querySelector('.f-lv') as HTMLElement).textContent = `产能 Lv.${f.level}`;
      const tierEl = card.querySelector('.f-tier') as HTMLElement;
      tierEl.classList.toggle('hidden', f.milestoneTier <= 0);
      if (f.milestoneTier > 0) tierEl.textContent = `M${f.milestoneTier}`;

      const subEl = card.querySelector('.f-sub') as HTMLElement;
      const prereqEl = card.querySelector('.f-prereq') as HTMLElement;
      subEl.classList.toggle('hidden', locked);
      prereqEl.classList.toggle('hidden', !locked);
      (card.querySelector('.f-mbar') as HTMLElement).classList.toggle('hidden', locked);
      if (locked) {
        (card.querySelector('.f-prereq-text') as HTMLElement).textContent = `🔒 ${f.prereqLabel}`;
        (card.querySelector('.f-prereq-fill') as HTMLDivElement).style.width = `${parsePrereqProgress(f.prereqLabel)}%`;
      } else {
        subEl.textContent = `DPS ${BigNum.formatSig(f.dps, 4)} · 活跃子体 ${f.visualCount}/${f.visualCap}`;
      }

      const b1 = card.querySelector('.btn-b1') as HTMLButtonElement;
      b1.disabled = !f.canAfford1;
      const b1Text = locked ? '未解锁' : `${f.unlocked ? '+1' : '解锁'}\n${BigNum.formatCost(f.costNext)}`;
      if (b1.dataset.label !== b1Text) {
        b1.dataset.label = b1Text;
        b1.innerHTML = locked ? '未解锁' : `${f.unlocked ? '+1' : '解锁'}<br/>${BigNum.formatCost(f.costNext)}`;
      }
      const b10 = card.querySelector('.btn-b10') as HTMLButtonElement;
      b10.disabled = !f.canAfford10;
      const b10Text = locked ? '—' : `+${f.buy10Count}\n${BigNum.formatCost(f.cost10)}`;
      if (b10.dataset.label !== b10Text) {
        b10.dataset.label = b10Text;
        b10.innerHTML = locked ? '—' : `+${f.buy10Count}<br/>${BigNum.formatCost(f.cost10)}`;
      }
      (card.querySelector('.f-bar') as HTMLDivElement).style.width = `${pct}%`;
      (card.querySelector('.f-desc') as HTMLElement).textContent = locked ? f.description : `下阶里程碑 Lv.${f.nextMilestone} · ${f.description}`;
    }
    return;
  }

  if (currentTab === 'upgrades') {
    if (rebuild) {
      const filterBar = document.createElement('div');
      filterBar.className = 'upgrade-filter-bar';
      const filters: { id: UpgradeFilter; label: string }[] = [
        { id: 'all', label: '全部' },
        { id: 'firepower', label: '火力' },
        { id: 'burst', label: '暴击超载' },
        { id: 'mining', label: '采矿精炼' }
      ];
      for (const fl of filters) {
        const pill = document.createElement('button');
        pill.type = 'button';
        pill.className = `filter-pill${upgradeFilter === fl.id ? ' active' : ''}`;
        pill.textContent = fl.label;
        pill.addEventListener('click', () => {
          upgradeFilter = fl.id;
          renderDeck(latestHud);
        });
        filterBar.appendChild(pill);
      }
      elDeckBody.appendChild(filterBar);

      const pillars: { cat: UpgradeCategory; title: string; cls: string }[] = [
        { cat: 'firepower', title: '火力与弹道', cls: 'upgrade-section-title' },
        { cat: 'burst', title: '暴击与超载', cls: 'upgrade-section-title burst' },
        { cat: 'mining', title: '采矿与精炼', cls: 'upgrade-section-title mining' }
      ];
      for (const p of pillars) {
        const list = visibleUpgrades.filter((u) => u.category === p.cat);
        if (list.length === 0) continue;
        const h = document.createElement('div');
        h.className = p.cls;
        h.textContent = p.title;
        elDeckBody.appendChild(h);
        for (const u of list) {
          elDeckBody.appendChild(createUpgradeCard(u));
        }
      }
    }
    for (let i = 0; i < elDeckBody.children.length; i++) {
      const el = elDeckBody.children[i] as HTMLDivElement;
      const uid = el.dataset.uid;
      if (!uid) continue;
      const u = hud.upgrades.find((x) => x.id === uid);
      if (u) patchUpgradeCard(el, u);
    }
    return;
  }

  // Prestige tab
  let hero = elDeckBody.children[0] as HTMLDivElement | undefined;
  if (!hero) {
    hero = document.createElement('div');
    hero.className = 'prestige-hero';
    hero.innerHTML = `
      <div class="prestige-hero-title p-title"></div>
      <div class="card-sub p-sub"></div>
      <div class="card-desc">公式：ΔP = ⌊(G_run / 10⁵)^0.35⌋（永久保留星图弹仓上限与星尘科技）</div>
      <button class="deck-btn prestige p-btn" style="width:100%" type="button"></button>
    `;
    (hero.querySelector('.p-btn') as HTMLButtonElement).addEventListener('click', () => {
      elPrestigeVal.textContent = `+${BigNum.formatSig(latestHud.prestigePending, 4)} ✦星尘`;
      modalPrestige.classList.remove('hidden');
    });
    elDeckBody.appendChild(hero);
  }
  (hero.querySelector('.p-title') as HTMLElement).textContent = `星核献祭 · 预计 +${BigNum.formatSig(hud.prestigePending, 4)} ✦星尘`;
  (hero.querySelector('.p-sub') as HTMLElement).textContent = `本轮累计星币 ${BigNum.formatSig(hud.runGoldEarned, 4)} · 已转生 ${hud.prestigeCount} 次`;
  const pBtn = hero.querySelector('.p-btn') as HTMLButtonElement;
  pBtn.disabled = hud.prestigePending <= 0;
  pBtn.textContent = hud.prestigePending > 0 ? '执行星核献祭' : '需本轮累计 ≥ 100.0K 星币';

  for (let i = 0; i < hud.prestigeTechs.length; i++) {
    const t = hud.prestigeTechs[i];
    let card = elDeckBody.children[i + 1] as HTMLDivElement | undefined;
    if (!card) {
      card = document.createElement('div');
      card.className = 'deck-card';
      card.innerHTML = `
        <div class="deck-card-row">
          <div class="deck-card-info">
            <div class="card-title-line">
              <span class="pt-name" style="color:var(--accent-purple)"></span>
              <span class="card-tag pt-lv"></span>
            </div>
            <div class="card-sub pt-sub"></div>
            <div class="card-desc pt-desc"></div>
          </div>
          <button class="deck-btn prestige pt-btn" type="button"></button>
        </div>
      `;
      const tId = t.id as PrestigeTechId;
      (card.querySelector('.pt-btn') as HTMLButtonElement).addEventListener('click', () => engine.buyPrestigeTech(tId));
      elDeckBody.appendChild(card);
    }
    const atMax = t.level >= t.maxLevel;
    (card.querySelector('.pt-name') as HTMLElement).textContent = t.name;
    (card.querySelector('.pt-lv') as HTMLElement).textContent = `Lv.${t.level}/${t.maxLevel}`;
    (card.querySelector('.pt-sub') as HTMLElement).textContent = t.bonusLabel;
    (card.querySelector('.pt-desc') as HTMLElement).textContent = t.description;
    const btn = card.querySelector('.pt-btn') as HTMLButtonElement;
    btn.disabled = !t.canAfford;
    btn.textContent = atMax ? 'MAX' : `✦${t.costNext}`;
  }
}

engine.onHudUpdate(renderHud);

// Main 60Hz+ loop (hold-to-fire runs inside GameEngine for all 5 weapons)
let lastFrameMs = performance.now();
function loop(nowMs: number): void {
  const dtSec = Math.max(0.001, Math.min(0.1, (nowMs - lastFrameMs) / 1000));
  lastFrameMs = nowMs;

  if (!renderer.vfx.consumeHitstop(dtSec)) {
    engine.stepFrame(dtSec);
  }
  renderer.renderFrame(wrappedCtx, engine, dtSec);

  // Smooth 60Hz GCD sweep on equipped hotbar slot
  const cdPct = engine.ammo.gcdDuration > 0 && engine.ammo.gcdRemaining > 0
    ? Math.max(0, Math.min(100, (engine.ammo.gcdRemaining / engine.ammo.gcdDuration) * 100))
    : 0;
  for (let i = 0; i < elWeaponHotbar.children.length; i++) {
    const slot = elWeaponHotbar.children[i] as HTMLButtonElement;
    const overlay = slot.firstChild as HTMLSpanElement;
    overlay.style.width = slot.dataset.wid === engine.save.equippedWeapon ? `${cdPct.toFixed(1)}%` : '0%';
  }

  requestAnimationFrame(loop);
}

const elBootLoader = document.getElementById('boot-loader');
const elLoaderStage = document.getElementById('loader-stage');
const elLoaderFill = document.getElementById('loader-bar-fill') as HTMLDivElement | null;
const elLoaderPct = document.getElementById('loader-pct');

function updateBootUi(pct: number, text: string): void {
  const clamped = Math.max(0, Math.min(100, Math.round(pct)));
  if (elLoaderFill) elLoaderFill.style.width = `${clamped}%`;
  if (elLoaderPct) elLoaderPct.textContent = `${clamped}%`;
  if (elLoaderStage) elLoaderStage.textContent = text;
}

function stepBoot(): void {
  if (!engine.planet.isGenerationComplete()) {
    const progress = engine.stepInitialPlanetLoad(12);
    const pct = 20 + progress * 75;
    updateBootUi(pct, `构建 3D 体素星球... ${Math.round(progress * 100)}%`);
    requestAnimationFrame(stepBoot);
    return;
  }

  if (saved) {
    const off = engine.applyOfflineCalculation(Date.now());
    if (off.tampered || off.goldEarned > 0) {
      showOfflineModal(off.cappedSec, off.goldEarned, off.planetsAdvanced, off.tampered);
    }
  }
  latestHud = engine.buildHudSnapshot();
  renderHud(latestHud);
  updateBootUi(100, '进入星域...');
  if (elBootLoader) {
    elBootLoader.classList.add('hidden');
    let fallbackTimer = 0;
    const onTransitionEnd = (ev: TransitionEvent): void => {
      if (ev.target === elBootLoader && ev.propertyName === 'opacity') {
        removeLoader();
      }
    };
    const removeLoader = (): void => {
      elBootLoader.removeEventListener('transitionend', onTransitionEnd);
      if (fallbackTimer !== 0) {
        window.clearTimeout(fallbackTimer);
        fallbackTimer = 0;
      }
      if (elBootLoader.parentElement) {
        elBootLoader.remove();
      }
    };
    elBootLoader.addEventListener('transitionend', onTransitionEnd);
    fallbackTimer = window.setTimeout(removeLoader, 450);
  }
  lastFrameMs = performance.now();
  requestAnimationFrame(loop);
}
requestAnimationFrame(stepBoot);
