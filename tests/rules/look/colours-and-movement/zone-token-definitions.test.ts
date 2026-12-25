import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { APPROVED_APPEARANCES_30 } from '../../../../src/shared/appearance/colours/approved-appearance';
import { DRAFT_ARRANGEMENTS } from '../../../../src/shared/appearance/combinations/combination-manifest';
import { appearanceVars } from '../../../../src/shared/appearance/colours/vars';
import { ownCombinationVars } from '../../../../src/shared/appearance/colours/own-combination-vars';

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (/fixtures|__snapshots__/.test(path) || /\.(test|spec)\./.test(path)) return [];
    return entry.isDirectory()
      ? sources(path)
      : /\.(css|tsx?|json)$/.test(path)
        ? [readFileSync(path, 'utf8')]
        : [];
  });
}

it('defines every zone variable consumed by the app in production sources, not test fixtures', () => {
  const renderer = sources(join(__dirname, '../../../../src/renderer/src')).join('\n');
  const declarations = new Set([...renderer.matchAll(/(--zone-[\w-]+)\s*:/g)].map((match) => match[1]));
  for (const appearance of APPROVED_APPEARANCES_30) {
    for (const key of Object.keys(appearanceVars(appearance))) declarations.add(key);
    for (const arrangement of DRAFT_ARRANGEMENTS)
      for (const key of Object.keys(ownCombinationVars(appearance, arrangement))) declarations.add(key);
  }
  const uses = [...new Set([...renderer.matchAll(/var\((--zone-[\w-]+)/g)].map((match) => match[1]))];
  expect(uses.length).toBeGreaterThan(50);
  expect(uses.filter((key) => !declarations.has(key))).toEqual([]);
  expect(uses.filter((key) => key?.startsWith('--zone-desk-'))).toEqual([]);
});
