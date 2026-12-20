import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { APPROVED_APPEARANCES_30 } from '../shared/appearance/approved-appearance30';
import { DRAFT_ARRANGEMENTS } from '../shared/appearance/combination-manifest';
import { appearanceVars } from '../shared/appearance/vars';
import { ownCombinationVars } from '../shared/appearance/own-combination-vars';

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
  const renderer = sources(join(__dirname, '../renderer/src')).join('\n');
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
