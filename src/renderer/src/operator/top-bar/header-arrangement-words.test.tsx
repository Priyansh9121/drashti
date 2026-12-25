import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { endWindow, freshWindow } from '../../help/fresh-window';
import { topBarRoom, UNFOLD_MARGIN } from './top-bar-fold';
import type { ToolRailPlacement } from '../tools/tool-dock-navigation';

/*
 * The arranged top bar's words with the tools in it (SC-RUN1 RC8). From 1440 px header-arrangement.css gave every
 * arrangement the group's words (PARITY-PHOTOS, fit-checked at 1024 and 1280 only). With the tool chips in the top bar
 * the bar then wanted more than the window had: its tool row is centred in its track, so it spilled both ways, over the
 * Calendar and under Stream's group, and the states had no room (Picture in Picture under Stream, the OSC badge under
 * the tools: a28-ui-pip-window, osc, a28-a11y's lit opener). RC8 held them back to fixed widths worked out from
 * top-bar.ts's "fits" (the name, LIVE with the longest the stream says beside it, the network's badge while Phones is
 * on, at least 48 px of what is live, and the group). Since the lead's ruling of 16 Dec 2026 the bar measures instead
 * (top-bar-fold.ts topBarRoom, one rule): the words show where every tool and the whole of what is live fit beside
 * them. Here that rule meets RC8's parts: the words come back where RC8's bar fits with them, as RC8 found (2064 px,
 * 2256 with Phones on, on its 16 px steps), and not at 1440. tests/rules/look/top-bar-and-tools/header-arrangement-words-css.test.ts checks that
 * header-arrangement.css shows them only then.
 */

/** The arranged bar's parts, measured in Electron with the bundled fonts (Saral, SC-RUN1's header probe at 2fc2f717c). */
const PX = {
  /** Its sides (12 px each) and the grid's four 8 px gaps between brand, Calendar, states, tools and group. */
  frame: 2 * 12 + 4 * 8,
  /** "Drashti" in the widest of the three Layouts' title faces (top-bar.test.ts: 63.5, Rekha's Montserrat). */
  name: 64,
  /** દૃષ્ટિ and its 6 px gap: 100.9 px with the name, measured. */
  wordmark: 38,
  /** The Calendar with its date: 121.6 px for "Sabha · 16 Dec 2026", with room for the longest month ("Sept"). */
  calendar: 132,
  /** Ten tool chips of 60 px (BUILD-SPEC §2), the row's 6 px gap, Picture in Picture with its words and ↗ (170.0). */
  tools: { chips: 10 * 60 + 6, pipWords: 172, pipIcon: 32 },
  /** Stream, Phones, the screens, Audience, Stage and Simple Mode: 651.1 px with words, 268.9 px as icons, measured. */
  group: { words: 652, icons: 269 },
  /** top-bar.test.ts's states: the longest the stream says and its gap, LIVE's badge and its gap, 48 px of the line. */
  onAir: 216 + 16,
  live: 50 + 8,
  line: 48,
  /** Phones on: the network's badge and its gap, the states' gaps 10 px not 16, and the Windows allowance. */
  network: 174 + 16,
  crowdedStates: 2 * (16 - 10),
  crowdedAllowance: 6,
};

/** How wide the arranged bar with its tools must be, on air, with or without the group's words. */
function need(crowded: boolean, words: boolean): number {
  const states =
    PX.onAir + PX.live + PX.line + (crowded ? PX.network - PX.crowdedStates + PX.crowdedAllowance : 0);
  return (
    PX.frame +
    PX.name +
    // દૃષ્ટિ is shown from 1440 px with words or without (PARITY-PHOTOS; the owner's 1512 px: a28-owner-left).
    PX.wordmark +
    PX.calendar +
    PX.tools.chips +
    (words ? PX.tools.pipWords : PX.tools.pipIcon) +
    (words ? PX.group.words : PX.group.icons) +
    states
  );
}

/** The first 16 px step at or above a width (top-bar.ts's widths are all on them). */
const step = (width: number) => Math.ceil(width / 16) * 16;

/** The states as RC8's bar has them, on air, Phones off or on. */
const statesOf = (crowded: boolean) =>
  PX.onAir + PX.live + PX.line + (crowded ? PX.network - PX.crowdedStates + PX.crowdedAllowance : 0);

/** What the bar measures in a window `width` px wide, every tool in it, the group as icons now or with words. */
function measure(width: number, crowded: boolean, words: boolean, states = statesOf(crowded)) {
  const wordsRoom = PX.tools.pipWords - PX.tools.pipIcon + (PX.group.words - PX.group.icons);
  const icons = need(crowded, false) - statesOf(crowded);
  return {
    count: 10,
    folded: 0,
    words,
    chip: 60,
    // The 1fr states take what the other columns leave, were the group icons.
    has: width - icons,
    full: states,
    floor: states,
    badgeGives: 0,
    badgeIcon: false,
    wordsRoom,
  };
}

/** The narrowest window, from 1440 px, where the measured rule shows the words, shown now or not. */
function wordsFrom(crowded: boolean, shown: boolean): number {
  for (let width = 1440; width < 4096; width++)
    if (topBarRoom(measure(width, crowded, shown)).words) return width;
  return Infinity;
}

describe('the arranged top bar’s words with the tools in it', () => {
  it('come back where the bar fits with them, Phones off and on: RC8’s 2064 and 2256 px steps, measured', () => {
    expect(step(wordsFrom(false, true))).toBe(2064);
    expect(step(wordsFrom(true, true))).toBe(2256);
    for (const crowded of [false, true]) {
      // Shown, they stay down to exactly where the bar fits with them; hidden, they come back UNFOLD_MARGIN past it.
      expect(wordsFrom(crowded, true), `fits from ${String(need(crowded, true))}`).toBe(need(crowded, true));
      expect(wordsFrom(crowded, false)).toBe(need(crowded, true) + UNFOLD_MARGIN);
      // And with no tool folded for them: the words give way first.
      expect(topBarRoom(measure(need(crowded, true), crowded, true)).folds).toBe(0);
    }
  });

  it('do not fit at 1440 px, where PARITY-PHOTOS gave them back: the bar wants about 1720 px before any state', () => {
    expect(need(false, true) - (PX.onAir + PX.live + PX.line)).toBeGreaterThan(1440);
    // Without the words (દૃષ્ટિ still shown) the same bar keeps LIVE and 48 px of what is live at 1440, off air.
    expect(need(false, false) - PX.onAir).toBeLessThanOrEqual(1440);
    // So at 1440 the measured rule shows no words, and off air folds no tool.
    for (const crowded of [false, true]) expect(topBarRoom(measure(1440, crowded, true)).words).toBe(false);
    expect(topBarRoom(measure(1440, false, false, PX.live + PX.line))).toEqual({
      folds: 0,
      words: false,
      badgeIcon: false,
    });
  });
});

async function header(arranged: boolean, placement: ToolRailPlacement, phones: boolean) {
  freshWindow('pro', false);
  vi.doMock('../../network/network-store', async (original) => {
    const { create } = await import('zustand');
    return {
      ...(await original<object>()),
      useNetwork: create(() => ({
        status: phones
          ? {
              on: true,
              state: 'listening',
              port: 8787,
              message: null,
              addresses: [],
              localName: null,
              connected: 3,
              devices: [],
              pairing: null,
            }
          : null,
        open: false,
        error: null,
      })),
    };
  });
  const { Header } = await import('./Header');
  const html = renderToStaticMarkup(
    createElement(Header, {
      platform: 'win32',
      onOpenScreens: () => undefined,
      arranged,
      toolPlacement: placement,
      day: 'Sabha · 14 Dec 2026',
      tools: createElement('div', { 'data-testid': 'placeholder-canonical-tool-target' }),
    }),
  );
  return html.slice(html.indexOf('<header'), html.indexOf('>', html.indexOf('<header')) + 1);
}

afterEach(() => {
  vi.doUnmock('../../network/network-store');
  endWindow();
});

describe('the arranged Header says where its tools are and whether Phones is on', () => {
  it.each(['topbar', 'rail', 'grid'] as const)('arranged with the tools in the %s', async (placement) => {
    const tag = await header(true, placement, false);
    expect(tag).toContain(`data-header-tools="${placement}"`);
    expect(tag).not.toContain('data-header-crowded');
  });

  it('with Phones on', async () => {
    expect(await header(true, 'topbar', true)).toContain('data-header-crowded=""');
  });

  it('never in Simple Mode’s unarranged header', async () => {
    const tag = await header(false, 'topbar', true);
    expect(tag).not.toContain('data-header-tools');
    expect(tag).not.toContain('data-header-crowded');
  });
});
