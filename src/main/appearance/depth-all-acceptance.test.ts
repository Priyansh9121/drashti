import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { BUILT_IN, FOLLOW, onOwnGround } from '../../shared/appearance/appearances';
import { drawAppearance, type AppearanceRoot } from '../../shared/appearance/draw';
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

it.each(['dark', 'light'] as const)(
  'a genuinely created %s custom keeps its palette and Depth through restart',
  (base) => {
    const userData = fresh();
    const first = new AppearanceService({ userData, say: () => undefined });
    const created = first.make({
      name: `Placeholder custom ${base}`,
      base,
      accent: base === 'dark' ? '#5aa2ff' : '#0b5c7a',
    });
    expect(created.ok).toBe(true);
    if (!created.ok) throw new Error(created.message);
    const before = first.now();
    expect(before).toMatchObject({ id: created.id, base, depth: true, look: [] });
    const restarted = new AppearanceService({ userData, say: () => undefined });
    expect(restarted.choice).toBe(created.id);
    expect(restarted.now()).toMatchObject({ id: created.id, base, depth: true, look: [] });
    expect(restarted.now().vars).toEqual(before.vars);
  },
);

it.each([
  { choice: 'black', dark: true, shown: 'black' },
  { choice: 'white', dark: false, shown: 'white' },
  { choice: FOLLOW, dark: true, shown: 'black' },
  { choice: FOLLOW, dark: false, shown: 'white' },
])(
  'switching a coloured palette to $choice ($shown) resets the same real page to legacy states',
  ({ choice, dark, shown }) => {
    // A coloured one: not Black, White or one of their colour combos (alpha.28), which keep their legacy paints.
    const named = BUILT_IN.find((a) => !onOwnGround(a));
    if (!named) throw new Error('Missing named coloured appearance');
    for (const from of ['named', 'custom'] as const) {
      const service = new AppearanceService({ userData: fresh(), say: () => undefined, startIn: named.id });
      service.start({ themeSource: 'system', shouldUseDarkColors: dark, on: () => undefined });
      if (from === 'custom') {
        const made = service.make({ name: 'Placeholder switching custom', base: 'dark', accent: '#16a3a0' });
        expect(made.ok).toBe(true);
        if (!made.ok) throw new Error(made.message);
      }
      const props: Record<string, string> = {};
      const root: AppearanceRoot = {
        dataset: {},
        style: {
          setProperty: (name, value) => {
            props[name] = value;
          },
        },
      };
      const before = service.now();
      drawAppearance(root, before);
      const states = Object.keys(before.vars).filter((name) =>
        /^--depth-(?:(?:window|left|middle|right|bar)-state-|palette-live-tint$)/u.test(name),
      );
      expect(states, `${from}: real published states`).toHaveLength(26);
      for (const name of states)
        expect(props[name], `${from}: ${name} is initially a colour`).toMatch(
          /^#[0-9a-f]{6}(?:[0-9a-f]{2})?$/iu,
        );
      expect(service.choose(choice)).toBe(true);
      const after = service.now();
      drawAppearance(root, after);
      expect(root.dataset).toMatchObject({ appearance: shown, windowLook: 'depth' });
      expect(props['--color-ink']).toBe(after.vars['--color-ink']);
      for (const name of states)
        expect(props[name], `${from} → ${choice}/${shown}: no earlier inline state remains`).toBe('initial');
    }
  },
);
