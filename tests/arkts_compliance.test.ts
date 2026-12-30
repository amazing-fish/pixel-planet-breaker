import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

function walkFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = join(dir, entry);
    const st = statSync(full);
    if (st.isDirectory()) {
      out.push(...walkFiles(full));
    } else if (full.endsWith('.ts') || full.endsWith('.ets')) {
      out.push(full);
    }
  }
  return out;
}

describe('ArkTS strict-mode and architectural decoupling compliance', () => {
  const etsRoot = resolve(__dirname, '../entry/src/main/ets');
  const coreRoot = resolve(etsRoot, 'core');
  const renderRoot = resolve(etsRoot, 'render');

  it('has zero `any` types across all HarmonyOS .ts/.ets source files', () => {
    const files = walkFiles(etsRoot);
    expect(files.length).toBeGreaterThan(10);
    const violations: string[] = [];
    for (const file of files) {
      const content = readFileSync(file, 'utf8');
      const stripped = content.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
      if (/:\s*any\b|\bas\s+any\b|<any>|Array<any>/.test(stripped)) {
        violations.push(file);
      }
    }
    expect(violations).toEqual([]);
  });

  it('keeps core/ and render/ 100% free of @kit.* and ArkUI/DOM dependencies', () => {
    const pureFiles = [...walkFiles(coreRoot), ...walkFiles(renderRoot)];
    const forbidden = [/@kit\./, /@ohos\./, /\bdocument\b/, /\bwindow\b/, /\blocalStorage\b/, /@Component/, /@State/];
    const violations: string[] = [];
    for (const file of pureFiles) {
      const content = readFileSync(file, 'utf8');
      const stripped = content.replace(/\/\/.*$/gm, '').replace(/\/\*[\s\S]*?\*\//g, '');
      for (const rx of forbidden) {
        if (rx.test(stripped)) {
          violations.push(`${file} matched ${rx}`);
        }
      }
    }
    expect(violations).toEqual([]);
  });
});
