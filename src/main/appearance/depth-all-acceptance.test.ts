import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { BUILT_IN } from '../../shared/appearance/appearances';
import { AppearanceService } from './appearance-service';

const fresh = () => mkdtempSync(join(tmpdir(), 'drashti-depth-all-'));

it.each(BUILT_IN)('alpha.25 item2/49: named $id uses Depth while retaining its own palette', (appearance) => {
  const service = new AppearanceService({ userData: fresh(), say: () => undefined, startIn: appearance.id });
  const now = service.now();
  expect(now.id).toBe(appearance.id);
  expect(now.base).toBe(appearance.base);
  expect(now.vars['--color-ink']).toBe(appearance.colours.ink);
  expect(now.vars['--color-live-edge']).toBe(appearance.colours['live-edge']);
  expect(now.look).toEqual(appearance.moving?.kinds ?? []);
  expect(now.depth).toBe(true);
});

it.each(['dark', 'light'] as const)('a genuinely created %s custom keeps its palette and Depth through restart', (base) => {
  const userData = fresh();
  const first = new AppearanceService({ userData, say: () => undefined });
  const created = first.make({ name: `Placeholder custom ${base}`, base, accent: base === 'dark' ? '#5aa2ff' : '#0b5c7a' });
  expect(created.ok).toBe(true);
  if (!created.ok) throw new Error(created.message);
  const before = first.now();
  expect(before).toMatchObject({ id: created.id, base, depth: true, look: [] });
  const restarted = new AppearanceService({ userData, say: () => undefined });
  expect(restarted.choice).toBe(created.id);
  expect(restarted.now()).toMatchObject({ id: created.id, base, depth: true, look: [] });
  expect(restarted.now().vars).toEqual(before.vars);
});
