import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { BUILT_IN, FOLLOW } from '../../shared/appearance/appearances';
import { APPROVED_APPEARANCES_30 } from '../../shared/appearance/approved-appearance30';
import { drawAppearance, type AppearanceRoot } from '../../shared/appearance/draw';
import { type AppearanceDeps, AppearanceService, createConsoleAppearanceService } from './appearance-service';

const fresh = () => mkdtempSync(join(tmpdir(), 'drashti-depth-all-'));

it.each([...BUILT_IN, ...APPROVED_APPEARANCES_30])(
  'alpha.25 item2/49: named $id uses Depth while retaining its own palette',
  (appearance) => {
    // Black and White as they are; the owner's 55 as Main starts the service (alpha.31).
    const start = BUILT_IN.includes(appearance)
      ? (deps: AppearanceDeps) => new AppearanceService(deps)
      : createConsoleAppearanceService;
    const service = start({ userData: fresh(), say: () => undefined, startIn: appearance.id });
    const now = service.now();
    expect(now.id).toBe(appearance.id);
    expect(now.base).toBe(appearance.base);
    expect(now.vars['--color-ink']).toBe(appearance.colours.ink);
    expect(now.vars['--color-live-edge']).toBe(appearance.colours['live-edge']);
    expect(now.look).toEqual(appearance.moving?.kinds ?? []);
    expect(now.depth).toBe(true);
  },
);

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
    // A coloured one, dark and light: not Black or White, which keep their legacy paints.
    for (const [from, accent] of [
      ['dark', '#16a3a0'],
      ['light', '#0b5c7a'],
    ] as const) {
      const service = new AppearanceService({ userData: fresh(), say: () => undefined });
      service.start({ themeSource: 'system', shouldUseDarkColors: dark, on: () => undefined });
      const made = service.make({ name: 'Placeholder switching custom', base: from, accent });
      expect(made.ok).toBe(true);
      if (!made.ok) throw new Error(made.message);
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
