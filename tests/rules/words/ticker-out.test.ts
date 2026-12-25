import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseEngineCommand } from '../../../src/shared/engine/commands';
import { emptyLayers, LAYER_NAMES, nothingUp } from '../../../src/shared/engine/state';
import { actionFor, KEY_GROUPS, KEYMAP, SHOW_F_KEYS } from '../../../src/shared/controls/keymap';
import { GROUP_LAYERS } from '../../../src/shared/controls/looks';
import { PANEL_HELP } from '../../../src/shared/help/panel-help';
import { recoveryText } from '../../../src/shared/library/recovery';
import { WINDOW_KEYS } from '../../../src/shared/controls/window-keys';
import { mapOsc } from '../../../src/main/osc/mapping';

/*
 * The ticker taken out (after alpha.25, with announcements from phones: the owner's "remove announcements on top near
 * stream, and mobile logo, the whole feature"): no Clear ticker and F7 does nothing, no layer of it for a command,
 * OSC or the API to clear, nothing of it on the screens, in a help card or in the window's keys. The engine's state
 * keeps `layers.ticker` as null on the wire, so an alpha.25 node or page reads nothing up there.
 */

const press = (key: string) => ({ key, metaKey: false, ctrlKey: false, altKey: false, shiftKey: false });
const TICKER = /\b[Tt]icker\b/u;

describe('the ticker taken out (after alpha.25)', () => {
  it('the keys: no Clear ticker, and F7 does nothing', () => {
    expect(KEYMAP.map((b) => b.action as string)).not.toContain('clearTicker');
    expect(KEYMAP.filter((b) => TICKER.test(b.label))).toEqual([]);
    expect(KEY_GROUPS.flatMap((g) => g.actions) as readonly string[]).not.toContain('clearTicker');
    for (const platform of ['darwin', 'win32']) expect(actionFor(press('F7'), platform), platform).toBeNull();
    expect(SHOW_F_KEYS).not.toContain('F7');
  });

  it('no layer of it: a command, OSC and the API (one route, the command) cannot clear it', () => {
    expect(LAYER_NAMES as readonly string[]).not.toContain('ticker');
    expect(GROUP_LAYERS as readonly string[]).not.toContain('ticker');
    expect(parseEngineCommand({ type: 'clearLayer', layer: 'ticker' }).ok).toBe(false);
    expect(parseEngineCommand({ type: 'clearLayer', layer: 'messages' }).ok).toBe(true);
    expect(mapOsc({ address: '/drashti/clear/ticker', arguments: [], timetag: 1n })).toBeNull();
    expect(mapOsc({ address: '/drashti/clear/messages', arguments: [], timetag: 1n })).not.toBeNull();
  });

  it('the state keeps it null, and one an alpha.25 Main sends (a node following it) counts as nothing up', () => {
    expect(emptyLayers().ticker).toBeNull();
    const old = { items: [{ id: 'a1', text: 'Placeholder announcement' }], startedAt: 1 } as unknown as null;
    expect(nothingUp({ ...emptyLayers(), ticker: old })).toBe(true);
  });

  it('no help card, window key or recovery notice names it', () => {
    for (const [name, card] of Object.entries(PANEL_HELP)) expect(card.text, name).not.toMatch(TICKER);
    expect(WINDOW_KEYS.filter((k) => TICKER.test(k.what))).toEqual([]);
    // An older notice (as alpha.25 told it) that counted the ticker: never said now.
    const old = { savedAt: '', slide: null, slideGone: false, background: false, blackout: false, ticker: 2 };
    expect(recoveryText(old as Parameters<typeof recoveryText>[0])).not.toMatch(TICKER);
  });

  // A source guard: the bands live captions keep clear of are those some screen still draws (its .tsx writes
  // the attribute), so none of them is the ticker's, which nothing draws now.
  it('caption avoidance keeps clear only of bands a screen draws, and no ticker band among them', () => {
    const renderer = join(__dirname, '../../../src/renderer/src');
    const avoidance = readFileSync(join(renderer, 'render/captions-line/caption-avoidance.ts'), 'utf8');
    const selector = /const OCCUPIED =\s*'([^']+)'/u.exec(avoidance)?.[1] ?? '';
    const terms = selector.split(',').map((term) => term.trim());
    expect(terms, 'the selector is read').toContain('[data-layer="messages"]');
    const drawn = readdirSync(renderer, { recursive: true, encoding: 'utf8' })
      .filter((file) => file.endsWith('.tsx') && !file.endsWith('.test.tsx'))
      .map((file) => readFileSync(join(renderer, file), 'utf8'))
      .join('\n');
    const attribute = (term: string) => /^\[([^\]]+)\]$/u.exec(term)?.[1] ?? term;
    const undrawn = terms.filter((term) => !drawn.includes(attribute(term)));
    expect(undrawn, 'kept clear of, drawn by no screen').toEqual([]);
    expect(terms.filter((term) => TICKER.test(term))).toEqual([]);
  });
});
