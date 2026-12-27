import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { LIGHT_COMES_MS } from './lock-goes';

/** The page before Drashti, and what stands behind its card: what it weighs, and that the card never waits for it. */
const ACCESS = join(import.meta.dirname, '../../renderer/src/access');

it('keeps its pictures small: the still under 60 KB, the film of the Earth under 4 MB', () => {
  const size = (name: string) => statSync(join(ACCESS, 'world/pictures', name)).size;
  expect(size('still.webp')).toBeLessThanOrEqual(60 * 1024);
  expect(size('day.mp4')).toBeLessThanOrEqual(4 * 1024 * 1024);
});

it('is a chunk of its own: the card never waits for it', () => {
  const card = readFileSync(join(ACCESS, 'LockCard.tsx'), 'utf8');
  for (const ground of ['AccessWorld', 'AccessDoors']) {
    expect(card).toContain(`import('./${ground}')`);
    expect(card).not.toMatch(new RegExp(`^import (?!type\\b).*\\./${ground}'`, 'mu'));
  }
});

it('has its light up by the time Drashti’s own window comes in front of it', () => {
  for (const ground of ['access-world', 'access-doors']) {
    const css = readFileSync(join(ACCESS, `${ground}.css`), 'utf8');
    const [, lasts, after] = /transition: opacity (\d+)ms ease-in (\d+)ms/u.exec(css) ?? [];
    expect(Number(lasts) + Number(after), ground).toBeLessThanOrEqual(LIGHT_COMES_MS - 100);
  }
});
