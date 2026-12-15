import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { endWindow, freshWindow } from '../help/fresh-window';
import { ARRANGED_TOPBAR_WORDS_FROM } from './top-bar';
import type { ToolRailPlacement } from './tool-dock-navigation';

/*
 * The arranged top bar's words with the tools in it (SC-RUN1 RC8). From 1440 px header-arrangement.css gave every
 * arrangement the group's words (PARITY-PHOTOS, fit-checked at 1024 and 1280 only). With the tool chips in the top bar
 * the bar then wanted more than the window had: its tool row is centred in its track, so it spilled both ways, over the
 * Calendar and under Stream's group, and the states had no room (Picture in Picture under Stream, the OSC badge under
 * the tools: a28-ui-pip-window, osc, a28-a11y's lit opener). top-bar.ts's "fits" (the name, LIVE with the longest the
 * stream says beside it, the network's badge while Phones is on, at least 48 px of what is live, and the group), with
 * the arranged bar's own parts, says where the words may come back. src/main/header-arrangement-words-css.test.ts
 * checks that header-arrangement.css holds them back to there.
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

describe('the arranged top bar’s words with the tools in it', () => {
  it('come back at the first 16 px step where the bar fits with them, Phones off and on', () => {
    expect(ARRANGED_TOPBAR_WORDS_FROM.quiet).toBe(step(need(false, true)));
    expect(ARRANGED_TOPBAR_WORDS_FROM.crowded).toBe(step(need(true, true)));
    for (const crowded of [false, true]) {
      const from = ARRANGED_TOPBAR_WORDS_FROM[crowded ? 'crowded' : 'quiet'];
      expect(need(crowded, true), `fits from ${String(from)}`).toBeLessThanOrEqual(from);
      expect(need(crowded, true), `not one step sooner`).toBeGreaterThan(from - 16);
    }
  });

  it('do not fit at 1440 px, where PARITY-PHOTOS gave them back: the bar wants about 1720 px before any state', () => {
    expect(need(false, true) - (PX.onAir + PX.live + PX.line)).toBeGreaterThan(1440);
    // Without the words (દૃષ્ટિ still shown) the same bar keeps LIVE and 48 px of what is live at 1440, off air.
    expect(need(false, false) - PX.onAir).toBeLessThanOrEqual(1440);
  });
});

async function header(arranged: boolean, placement: ToolRailPlacement, phones: boolean) {
  freshWindow('pro', false);
  vi.doMock('../network/network-store', async (original) => {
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
  vi.doUnmock('../network/network-store');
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
