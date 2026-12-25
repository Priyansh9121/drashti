import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { endWindow, freshWindow } from '../../help/fresh-window';
import { topBarRoom, UNFOLD_MARGIN } from './top-bar-fold';

/*
 * The arranged top bar's words (SC-RUN1 RC8). Since the lead's ruling of 16 Dec 2026 the bar measures (top-bar-fold.ts
 * topBarRoom, one rule): the words show where the whole of what is live fits beside them. Here that rule meets the bar's
 * parts as measured: the words are there down to exactly where the bar fits with them.
 * tests/rules/look/top-bar-and-tools/header-arrangement-words-css.test.ts checks that header-arrangement.css shows them
 * only then.
 */

/** The arranged bar's parts, measured in Electron with the bundled fonts (Saral, SC-RUN1's header probe at 2fc2f717c). */
const PX = {
  /** Its sides (12 px each), the grid's three 8 px gaps and the group's own 8. */
  frame: 2 * 12 + 4 * 8,
  /** "Drashti" in the widest of the three Layouts' title faces (top-bar.test.ts: 63.5, Rekha's Montserrat). */
  name: 64,
  /** દૃષ્ટિ and its 6 px gap: 100.9 px with the name, measured. */
  wordmark: 38,
  /** The Calendar with its date: 121.6 px for "Sabha · 16 Dec 2026", with room for the longest month ("Sept"). */
  calendar: 132,
  /** Picture in Picture with its words and ↗ (170.0), and as its icon. */
  pip: { words: 172, icons: 32 },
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

/** How wide the arranged bar must be, on air, with or without the group's words. */
function need(crowded: boolean, words: boolean): number {
  const states =
    PX.onAir + PX.live + PX.line + (crowded ? PX.network - PX.crowdedStates + PX.crowdedAllowance : 0);
  return (
    PX.frame +
    PX.name +
    // દૃષ્ટિ is shown from 1440 px with words or without (PARITY-PHOTOS; the owner's 1512 px: a28-owner-left).
    PX.wordmark +
    PX.calendar +
    (words ? PX.pip.words : PX.pip.icons) +
    (words ? PX.group.words : PX.group.icons) +
    states
  );
}

/** The states as RC8's bar has them, on air, Phones off or on. */
const statesOf = (crowded: boolean) =>
  PX.onAir + PX.live + PX.line + (crowded ? PX.network - PX.crowdedStates + PX.crowdedAllowance : 0);

/** What the bar measures in a window `width` px wide, the group as icons now or with words. */
function measure(width: number, crowded: boolean, words: boolean) {
  const states = statesOf(crowded);
  const wordsRoom = PX.pip.words - PX.pip.icons + (PX.group.words - PX.group.icons);
  const icons = need(crowded, false) - statesOf(crowded);
  return {
    words,
    // The 1fr states take what the other columns leave, were the group icons.
    has: width - icons,
    full: states,
    floor: states,
    badgeGives: 0,
    badgeIcon: false,
    wordsRoom,
  };
}

/** The narrowest window where the measured rule shows the words, shown now or not. */
function wordsFrom(crowded: boolean, shown: boolean): number {
  for (let width = 1024; width < 4096; width++)
    if (topBarRoom(measure(width, crowded, shown)).words) return width;
  return Infinity;
}

describe('the arranged top bar’s words', () => {
  it.each([false, true])('come back where the bar fits with them (Phones on: %s)', (crowded) => {
    // Shown, they stay down to exactly where the bar fits with them; hidden, they come back UNFOLD_MARGIN past it.
    expect(wordsFrom(crowded, true)).toBe(need(crowded, true));
    expect(wordsFrom(crowded, false)).toBe(need(crowded, true) + UNFOLD_MARGIN);
  });
});

async function header(arranged: boolean, phones: boolean) {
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
    }),
  );
  return html.slice(html.indexOf('<header'), html.indexOf('>', html.indexOf('<header')) + 1);
}

afterEach(() => {
  vi.doUnmock('../../network/network-store');
  endWindow();
});

describe('the arranged Header says whether Phones is on', () => {
  it('with Phones off', async () => {
    expect(await header(true, false)).not.toContain('data-header-crowded');
  });

  it('with Phones on', async () => {
    expect(await header(true, true)).toContain('data-header-crowded=""');
  });

  it('never in Simple Mode’s unarranged header', async () => {
    expect(await header(false, true)).not.toContain('data-header-crowded');
  });
});
