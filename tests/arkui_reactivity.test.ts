import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

function walkEtsFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      out.push(...walkEtsFiles(full));
    } else if (full.endsWith('.ets')) {
      out.push(full);
    }
  }
  return out;
}

describe('HarmonyOS ArkUI reactivity and UI-wiring contracts', () => {
  const uiRoot = resolve(__dirname, '../entry/src/main/ets/ui');
  const gamePagePath = resolve(uiRoot, 'pages/GamePage.ets');
  const upgradeDrawerPath = resolve(uiRoot, 'components/UpgradeDrawer.ets');
  const ammoBarPath = resolve(uiRoot, 'components/AmmoBar.ets');
  const atlasModalPath = resolve(uiRoot, 'components/GalaxyAtlasModal.ets');

  it('forbids by-value HudSnapshot parameters on @Builder methods so @State updates propagate', () => {
    const etsFiles = walkEtsFiles(uiRoot);
    expect(etsFiles.length).toBeGreaterThanOrEqual(5);
    const offenders: string[] = [];
    for (const file of etsFiles) {
      const src = readFileSync(file, 'utf8');
      if (/@Builder\s+\w+\s*\([^)]*\bHudSnapshot\b/.test(src)) {
        offenders.push(file);
      }
    }
    expect(offenders).toEqual([]);
  });

  it('passes reactive `hud: this.hud!` directly to TopHudBar, AmmoBar, and UpgradeDrawer in GamePage.ets', () => {
    const src = readFileSync(gamePagePath, 'utf8');
    expect(src).toMatch(/\bTopHudBar\(\{\s*hud:\s*this\.hud!/);
    expect(src).toMatch(/\bAmmoBar\(\{\s*hud:\s*this\.hud!/);
    expect(src).toMatch(/\bUpgradeDrawer\(\{\s*hud:\s*this\.hud!/);
    expect(src).toMatch(/this\.GameStage\(\)/);
    expect(src).toMatch(/this\.ControlDeck\(\)/);
  });

  it('wires every interactive UI callback in GamePage.ets', () => {
    const src = readFileSync(gamePagePath, 'utf8');
    const callbacks = [
      'onOpenAtlas',
      'onToggleSfx',
      'onSelectWeapon',
      'onBuyFacility',
      'onBuyUpgrade',
      'onBuyPrestigeTech',
      'onOpenPrestigeModal',
      'onOpenRepo',
      'onSelectPlanet',
      'onConfirm',
      'onCancel',
      'onClose'
    ];
    for (const cb of callbacks) {
      expect(src, `missing callback wiring for ${cb}`).toMatch(new RegExp(`\\b${cb}:\\s*\\(`));
    }
  });

  it('keeps UpgradeDrawer ForEach key generators inclusive of affordance, prereqs, and dynamic stats', () => {
    const src = readFileSync(upgradeDrawerPath, 'utf8');
    // Weapons ForEach key
    const weaponKey = src.match(/\(item:\s*HudWeaponItem\)\s*=>\s*`[^`]*`/)?.[0] ?? '';
    expect(weaponKey).toContain('item.unlocked');
    expect(weaponKey).toContain('item.equipped');
    expect(weaponKey).toContain('item.canAfford');
    expect(weaponKey).toContain('item.prereqMet');
    expect(weaponKey).toContain('item.prereqLabel');
    expect(weaponKey).toContain('item.gcdSec');
    // Facilities ForEach key
    const facilityKey = src.match(/\(item:\s*HudFacilityItem\)\s*=>\s*`[^`]*`/)?.[0] ?? '';
    expect(facilityKey).toContain('item.level');
    expect(facilityKey).toContain('item.unlocked');
    expect(facilityKey).toContain('item.visualCount');
    expect(facilityKey).toContain('item.milestoneTier');
    expect(facilityKey).toContain('item.canAfford1');
    expect(facilityKey).toContain('item.canAfford10');
    expect(facilityKey).toContain('item.prereqMet');
    expect(facilityKey).toContain('item.prereqLabel');
    expect(facilityKey).toContain('item.dps');
    // Upgrades ForEach keys (all 3 pillars)
    const upKeys = src.match(/\(item:\s*HudUpgradeItem\)\s*=>\s*`[^`]*`/g) ?? [];
    expect(upKeys.length).toBe(3);
    for (const keyExpr of upKeys) {
      expect(keyExpr).toContain('item.level');
      expect(keyExpr).toContain('item.canAfford1');
      expect(keyExpr).toContain('item.canAfford10');
      expect(keyExpr).toContain('item.prereqMet');
      expect(keyExpr).toContain('item.prereqLabel');
      expect(keyExpr).toContain('item.valueLabel');
      expect(keyExpr).toContain('item.buy10Count');
      expect(keyExpr).toContain('item.maxLevel');
    }
    // Prestige tech button enabled guard & key
    expect(src).toMatch(/\.enabled\(tech\.canAfford\)/);
    expect(src).toMatch(/\(tech:\s*HudPrestigeTechItem\)\s*=>\s*`[^`]*tech\.level[^`]*tech\.canAfford[^`]*tech\.costNext/);
  });

  it('binds AmmoBar overdrive charge, active timer, and left-aligned ammo pips cleanly', () => {
    const src = readFileSync(ammoBarPath, 'utf8');
    expect(src).toContain('this.hud.overdriveCharge');
    expect(src).toContain('this.hud.overdriveActiveSec');
    expect(src).toContain('this.hud.ammoFull');
    expect(src).toContain('this.hud.ammoRegenProgress');
    expect(src).toContain('Stack({ alignContent: Alignment.Start })');
    expect(src).toContain('this.getPipFillWidth(idx)');
    expect(src).toContain('this.getPipFillColor(idx)');
  });

  it('allows revisiting saved planets with progress > 0 in GalaxyAtlasModal.ets', () => {
    const src = readFileSync(atlasModalPath, 'utf8');
    expect(src).toMatch(/p\.index\s*<=\s*this\.highestPlanetCleared\s*\+\s*1\s*\|\|\s*this\.getSavedPct\(p\.index\)\s*>\s*0/);
  });
});
