import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

/** The page before Drashti, its sky and Earth: what they weigh, and that the card never waits for them. */
const ACCESS = join(import.meta.dirname, '../../renderer/src/access');

it('keeps its pictures small: the still under 60 KB, all of them under 2 MB', () => {
  const size = (name: string) => statSync(join(ACCESS, 'world/pictures', `${name}.webp`)).size;
  expect(size('still')).toBeLessThanOrEqual(60 * 1024);
  const all = ['still', 'land', 'lights', 'clouds'].reduce((sum, name) => sum + size(name), 0);
  expect(all).toBeLessThanOrEqual(2 * 1024 * 1024);
});

it('is a chunk of its own: the card never waits for the world', () => {
  const page = readFileSync(join(ACCESS, 'AccessWorld.tsx'), 'utf8');
  expect(page).toContain("import('./world/world-play')");
  expect(page).not.toMatch(/^import (?!type\b).*\.\/world\/(?!pictures\/still)/mu);
});
