import { EventEmitter } from 'node:events';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { ARRANGEMENT_IDS } from '../../shared/appearance/arrangements/arrangements';
import { APPROVED_APPEARANCES_30 } from '../../shared/appearance/colours/approved-appearance';
import { deriveAppearance } from '../../shared/appearance/colours/derive';
import {
  CLEAR_COLOUR_IDS,
  clearTokenName,
  COMBINATION_TOOL_IDS,
  FRAME_ON_CARD_TOKENS,
  GROUP_COLOUR_CONTEXTS,
  GROUP_COLOUR_SLUGS,
  groupTokenName,
  TOOL_COLOUR_CONTEXTS,
  toolTokenName,
  WALLPAPER_COLOUR_TOKENS,
} from '../../shared/appearance/combinations/combination-contract';
import { contrastRatio } from '../../shared/words/contrast';
import { APPEARANCE_FILE } from './appearance-file';
import { createConsoleAppearanceService, type ComputerTheme } from './appearance-service';

/*
 * The appearance service over a data folder alpha.29 or alpha.30 left: what it lists and remembers, how it follows the
 * computer, and one's own colours, painted and readable whichever of the twenty arrangements the folder was left in.
 */

const own = { id: 'own-abc123', name: 'સાંજની સભા', base: 'dark' as const, accent: '#5aa2ff' };
const seeded = (arrangement = 'console', selections: Record<string, unknown> = {}) => ({
  version: 1,
  choice: 'follow',
  arrangement,
  motion: 'off',
  layout: 'rekha',
  moving: false,
  own: [own],
  seconds: { [own.id]: '#e0a040' },
  favourites: ['black', own.id],
  colourState: { version: 1, selections: { [arrangement]: { mode: 'system' }, ...selections } },
});
class Computer extends EventEmitter implements ComputerTheme {
  themeSource: 'system' | 'light' | 'dark' = 'system';
  constructor(public shouldUseDarkColors: boolean) {
    super();
  }
}
const opened = (dir: string, dark: boolean) => {
  const service = createConsoleAppearanceService({ userData: dir, say: () => undefined });
  const computer = new Computer(dark);
  service.start(computer);
  return { service, computer };
};
const start = (data: unknown, dark: boolean) => {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-own-and-computer-'));
  writeFileSync(join(dir, APPEARANCE_FILE), JSON.stringify(data));
  return { dir, ...opened(dir, dark) };
};

/** The colour roles one's own colour paints: every zone's seven, what one zone alone draws, a card's frames, the picker's. */
const zone = (name: string, role: string) => `--zone-${name}-${role}`;
const ZONES = ['top', 'left', 'middle', 'right', 'desk', 'bar'];
const PAINTED: readonly string[] = [
  ...ZONES.flatMap((name) =>
    ['surface', 'band', 'text', 'muted', 'on-band', 'edge', 'line'].map((role) => zone(name, role)),
  ),
  ...['selected', 'selected-edge'].map((role) => zone('left', role)),
  ...['card', 'on-card'].map((role) => zone('middle', role)),
  ...['live-edge', 'next-text', 'live-label', 'on-live-label'].map((role) => zone('right', role)),
  ...['blackout', 'on-blackout'].map((role) => zone('bar', role)),
  ...['meter', 'meter-hot'].map((role) => zone('desk', role)),
  ...Object.values(FRAME_ON_CARD_TOKENS),
  ...Object.values(WALLPAPER_COLOUR_TOKENS),
];
/** What is drawn on what, and the least contrast it may have there: words 4.5:1, marks 3:1. */
const PAIRS: readonly (readonly [string, string, number])[] = [
  ...ZONES.flatMap((name) => [
    [zone(name, 'text'), zone(name, 'surface'), 4.5] as const,
    [zone(name, 'muted'), zone(name, 'surface'), 4.5] as const,
    [zone(name, 'on-band'), zone(name, 'band'), 4.5] as const,
    [zone(name, 'edge'), zone(name, 'surface'), 3] as const,
  ]),
  [zone('left', 'text'), zone('left', 'selected'), 4.5],
  [zone('left', 'muted'), zone('left', 'selected'), 4.5],
  [zone('left', 'selected-edge'), zone('left', 'selected'), 3],
  [zone('left', 'muted'), zone('left', 'band'), 4.5],
  [zone('middle', 'on-card'), zone('middle', 'card'), 4.5],
  [zone('right', 'live-edge'), zone('right', 'surface'), 3],
  [zone('right', 'next-text'), zone('right', 'surface'), 4.5],
  [zone('right', 'live-label'), zone('right', 'surface'), 3],
  [zone('right', 'on-live-label'), zone('right', 'live-label'), 4.5],
  [zone('right', 'surface'), zone('right', 'text'), 4.5],
  [zone('bar', 'on-blackout'), zone('bar', 'blackout'), 4.5],
  [zone('desk', 'meter'), zone('desk', 'surface'), 3],
  [zone('desk', 'meter-hot'), zone('desk', 'surface'), 3],
  ...Object.values(FRAME_ON_CARD_TOKENS).map((role) => [role, zone('middle', 'card'), 3] as const),
  [WALLPAPER_COLOUR_TOKENS.edge, zone('left', 'surface'), 3],
  [WALLPAPER_COLOUR_TOKENS.chosenEdge, zone('left', 'surface'), 3],
  [WALLPAPER_COLOUR_TOKENS.onChosen, WALLPAPER_COLOUR_TOKENS.chosenEdge, 4.5],
  [WALLPAPER_COLOUR_TOKENS.toggleFill, zone('left', 'surface'), 3],
  [WALLPAPER_COLOUR_TOKENS.onToggle, WALLPAPER_COLOUR_TOKENS.toggleFill, 4.5],
];
/** No mark of a tool, a group or a clear, as in the approved colours (approved-look-runtime.test.ts). */
const NO_PAINT: readonly string[] = [
  ...COMBINATION_TOOL_IDS.flatMap((id) => TOOL_COLOUR_CONTEXTS.map((context) => toolTokenName(id, context))),
  ...CLEAR_COLOUR_IDS.map(clearTokenName),
  ...Object.values(GROUP_COLOUR_SLUGS).flatMap((slug) =>
    GROUP_COLOUR_CONTEXTS.map((context) => groupTokenName(slug, context)),
  ),
];

describe('the appearance service over a data folder an earlier Drashti left', () => {
  it.each(ARRANGEMENT_IDS)('%s: lists the approved colours and one’s own, and follows the computer', (id) => {
    for (const dark of [false, true]) {
      const { service } = start(seeded(id), dark);
      expect(service.list().map((entry) => entry.id)).toEqual([
        ...APPROVED_APPEARANCES_30.map((entry) => entry.id),
        own.id,
      ]);
      expect(service.shown().base).toBe(dark ? 'dark' : 'light');
      expect(service.now()).toMatchObject({
        arrangement: 'console',
        motion: 'off',
        moving: false,
        layout: 'saral',
      });
      for (const gone of ['black', 'white']) expect(service.choose(gone)).toBe(false);
    }
  });

  it('keeps Console and what is chosen, whatever another arrangement remembers', () => {
    const { service, dir } = start(
      seeded('console', { 'video-watch': { mode: 'chosen', id: 'white' } }),
      false,
    );
    expect(service.choose('arrangement:video-watch')).toBe(false);
    expect(service.choice).toBe('follow');
    expect(service.now().arrangement).toBe('console');
    expect(service.choose('s31')).toBe(true);
    const again = opened(dir, true).service;
    expect(again.choice).toBe('s31');
    expect(again.shown().id).toBe('s31');
  });

  it('follows later OS changes only in system mode, preserving an explicit own choice', () => {
    const { service, computer } = start(seeded('mirror'), false);
    computer.shouldUseDarkColors = true;
    computer.emit('updated');
    expect(service.shown().base).toBe('dark');
    const light = APPROVED_APPEARANCES_30.find((entry) => entry.base === 'light');
    if (!light) throw new Error('No approved light palette');
    expect(service.choose(light.id)).toBe(true);
    computer.shouldUseDarkColors = true;
    computer.emit('updated');
    expect(service.shown().id).toBe(light.id);
    expect(computer.themeSource).toBe('light');
  });

  it('keeps custom, density, Motion, Moving, seconds and favourites, and clears the roles only the old colours had', () => {
    const { service, dir } = start(seeded('video-watch'), true);
    expect(service.choose(own.id)).toBe(true);
    expect(service.shown()).toEqual(deriveAppearance({ ...own, second: '#e0a040' }));
    expect(service.now().vars['--zone-right-next-edge']).toBe('initial');
    expect(service.view()).toMatchObject({
      layout: 'saral',
      motion: 'off',
      moving: false,
      favourites: [own.id],
    });
    const disk = JSON.parse(readFileSync(join(dir, APPEARANCE_FILE), 'utf8')) as Record<string, unknown>;
    expect(disk).toMatchObject({
      version: 1,
      own: [own],
      seconds: { [own.id]: '#e0a040' },
      layout: 'saral',
      moving: false,
    });
  });

  it('keeps one’s own colours painted and readable, whichever arrangement they were left in', () => {
    for (const base of ['dark', 'light'] as const) {
      const custom = { ...own, base };
      const appearance = deriveAppearance({ ...custom, second: '#e0a040' });
      for (const arrangement of ARRANGEMENT_IDS) {
        const { service } = start({ ...seeded(arrangement), own: [custom] }, base === 'dark');
        expect(service.choose(custom.id)).toBe(true);
        const { vars } = service.now();
        expect(vars['--zone-left-surface']).toBe(appearance.zones.left.panel);
        expect(vars['--zone-right-surface']).toBe(appearance.zones.right.panel);
        expect(vars['--zone-left-selected-edge']).toBe(appearance.decoration.second);
        expect(vars['--zone-left-on-band']).toBe(appearance.decoration.heading);
        for (const role of NO_PAINT) expect(vars[role], `${arrangement}/${role}`).toBe('initial');
        for (const role of PAINTED) expect(vars[role], `${arrangement}/${role}`).toMatch(/^#[0-9a-f]{6}$/iu);
        for (const [on, under, least] of PAIRS)
          expect(
            contrastRatio(vars[on] ?? '', vars[under] ?? ''),
            `${base}/${arrangement}: ${on} on ${under}`,
          ).toBeGreaterThanOrEqual(least);
      }
    }
  });
});
