import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { FOLLOW } from '../../shared/appearance/colours/appearances';
import { APPROVED_APPEARANCES_30 } from '../../shared/appearance/colours/approved-appearance';
import { drawAppearance, type AppearanceRoot } from '../../shared/appearance/colours/draw';
import { createConsoleAppearanceService } from './appearance-service';

const fresh = () => mkdtempSync(join(tmpdir(), 'drashti-depth-all-'));

it.each(APPROVED_APPEARANCES_30)(
  'alpha.25 item2/49: named $id uses Depth while retaining its own palette',
  (appearance) => {
    const service = createConsoleAppearanceService({
      userData: fresh(),
      say: () => undefined,
      startIn: appearance.id,
    });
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
    const first = createConsoleAppearanceService({ userData, say: () => undefined });
    const created = first.make({
      name: `Placeholder custom ${base}`,
      base,
      accent: base === 'dark' ? '#5aa2ff' : '#0b5c7a',
    });
    expect(created.ok).toBe(true);
    if (!created.ok) throw new Error(created.message);
    const before = first.now();
    expect(before).toMatchObject({ id: created.id, base, depth: true, look: ['sweep'] });
    const restarted = createConsoleAppearanceService({ userData, say: () => undefined });
    expect(restarted.choice).toBe(created.id);
    expect(restarted.now()).toMatchObject({ id: created.id, base, depth: true, look: ['sweep'] });
    expect(restarted.now().vars).toEqual(before.vars);
  },
);

/** The approved colour Follow the computer shows, dark and light. */
const plain = (base: 'dark' | 'light') => APPROVED_APPEARANCES_30.find((a) => a.base === base)?.id ?? '';

it.each([
  { choice: plain('dark'), dark: true, shown: plain('dark') },
  { choice: plain('light'), dark: false, shown: plain('light') },
  { choice: FOLLOW, dark: true, shown: plain('dark') },
  { choice: FOLLOW, dark: false, shown: plain('light') },
])(
  'switching one’s own colour to $choice ($shown) leaves none of its paints on the same real page',
  ({ choice, dark, shown }) => {
    for (const [from, accent] of [
      ['dark', '#16a3a0'],
      ['light', '#0b5c7a'],
    ] as const) {
      const service = createConsoleAppearanceService({ userData: fresh(), say: () => undefined });
      service.start({ themeSource: 'system', shouldUseDarkColors: dark, on: () => undefined });
      const made = service.make({ name: 'Placeholder switching custom', base: from, accent });
      expect(made.ok).toBe(true);
      if (!made.ok) throw new Error(made.message);
      const page = () => {
        const props: Record<string, string> = {};
        const root: AppearanceRoot = {
          dataset: {},
          style: {
            setProperty: (name, value) => {
              props[name] = value;
            },
          },
        };
        return { props, root };
      };
      const used = page();
      const before = service.now();
      drawAppearance(used.root, before);
      expect(service.choose(choice)).toBe(true);
      const after = service.now();
      drawAppearance(used.root, after);
      expect(used.root.dataset).toMatchObject({ appearance: shown, windowLook: 'depth' });
      // The same names in both, so every paint is said again; what the page is left with is a fresh page's.
      expect(Object.keys(before.vars).filter((name) => !(name in after.vars))).toEqual([]);
      const fresher = page();
      drawAppearance(fresher.root, after);
      expect(used.props).toEqual(fresher.props);
    }
  },
);
