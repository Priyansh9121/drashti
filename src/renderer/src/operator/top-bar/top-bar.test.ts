import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OFFLINE_SHORT_ROOM, OFFLINE_SHORT_TEXT } from '../../../../shared/access/access';
import type { NetworkStatus } from '../../../../shared/phones/network';
import { GUJARATI_NAME } from '../../../../shared/appearance/drawing/wordmark';
import { endWindow, freshWindow } from '../../help/fresh-window';
import { SWITCH_SIZE } from './ScreenSwitches';
import {
  COMPACT_HEADER_GAP,
  CROWDED_STATES_GAP,
  GROUP_BUTTON,
  GROUP_WORDS,
  SMALL_WORDS_BELOW,
  iconClass,
  MAY_SHOW_ICON_ALONE,
  type IconAloneButton,
  WORDMARK_FROM,
  wordmarkClass,
  WORDS_FROM,
  WORDS_IF_NARROWER,
  wordsClass,
} from './top-bar';

/*
 * The top bar's words (alpha.24, uitop; the owner's "too congested"): Stream, Phones, Picture in Picture, Screens,
 * Audience, Stage and Simple Mode are one quiet group (alpha.27: Picture in Picture in Ready?'s place, items 9 and 10), and each of its ghost buttons keeps its words wherever the bar
 * still fits with them, from CI's 1024 px to 1680 px, giving them up one at a time as the window narrows, the least
 * used first. Before alpha.24, with Phones on, all of them showed their icon alone below 1680 px, wherever they fitted.
 * Announcements' button, beside Phones while Phones was on, was taken out after alpha.25.
 *
 * The widths below are the bar's parts as drawn at 1280 × 720 (docs/screenshots/operator-1280x720.png, phones-panel.png
 * and simple-mode-on-air.png, alpha.22, read to a pixel or two); "On air · reconnecting" and the Audience and Stage
 * dots are worked out from the same letters. The real bar is checked at 1024 and 1280 by
 * audience-stage.spec.ts (Phones on, on air) and simple-mode-switch.spec.ts / operator-fit.spec.ts (Phones off).
 */

const PX = {
  /**
   * The bar's sides (2 × 16), the name, and the gaps either side of the states (2 × 16). The name alone since 11 Dec 2026
   * (the owner, of the diya before it: "Both of those"): 61, its mark's 24 px and their 10 px gap gone (95 before). Since
   * the alpha.28 UI pass (P1), 64: the widest of the three Layouts' title faces at 16 px bold with the name's 0.025em,
   * Rekha's Montserrat 63.5 (Saral's Noto Serif 63.2, Noto Sans 61.1, Ek's Baloo 2 55.7), measured in Electron with the
   * bundled fonts.
   */
  frame: 32 + 64 + 32,
  /** Phones on below 1280 px: two 12 px outer gaps give the live states 8 px more; the button group is unchanged. */
  compactFrame: 32 + 64 + 24,
  /** The longest the stream says beside LIVE ("On air · reconnecting" and REC) and the gap after it. */
  onAir: 216 + 16,
  /**
   * Phones on: the states' two gaps (after what the stream says, and after the network's badge) 10 px instead of 16
   * (alpha.28 UI pass, P1; the lead's ruling of 12 Dec, step 2: tighten the gaps, so Phones keeps its words as far down
   * as before with the group's switches at 13 px, and the art director's of the same day: Picture in Picture keeps its
   * words at the owner's 1410 px with દૃષ્ટિ beside the name), so 12 px less.
   */
  crowdedStates: 2 * (16 - 10),
  /** The network's badge ("Network on · 3 devices"; its count alone below 1280 px) and the gap after it. */
  network: { full: 174 + 16, compact: 36 + 16 },
  /** LIVE's badge and the gap before what is live. */
  live: 50 + 8,
  /**
   * Phones on, with the held LIVE/Off room: Windows 46034661877 measured 42.296875 px for the live line at 1536 px,
   * reconnecting + REC, where this old screenshot-based budget promised 48. Reserve the missing 5.703125 px, rounded
   * up, in the crowded budget. Quiet breakpoints passed that run and keep their measured budget.
   */
  crowdedAllowance: 6,
  /** What is live ("Live: … · slide 2 of 5"): at least this much of it is always in sight. */
  line: 48,
  /**
   * Each ghost button with its words; any of them with its icon alone (square). Picture in Picture's (alpha.27): 16 px
   * icon, 6 px gap, 24 px padding and 2 px edge, and its words at 14 px in Noto Sans 500 (114.4 px from the bundled
   * font's advance widths), rounded up with a pixel to spare. Since alpha.28 (P6, Design A) each of them and Screens
   * has GROUP_BUTTON's spacing, Audience and Stage's: 4 px gap and 16 px padding, so 10 px narrower each (before:
   * Simple Mode 134, Picture in Picture 164, Phones 98, Stream 96, Screens 100); and Picture in Picture has its ↗ after
   * its words (P6), 14 px and that 4 px gap (the red dot that takes its icon's place while the box is up is the icon's
   * 16 px room).
   */
  words: { simple: 125, pip: 172, phones: 88, stream: 87 } as Record<IconAloneButton, number>,
  /**
   * Below SMALL_WORDS_BELOW the whole group's words at 13 px together (alpha.28 UI pass, P1; the lead's ruling of
   * 12 Dec, so દૃષ્ટિ shows from 1280): each part as above with its words at 13/14 of their 14 px width (Noto Sans
   * 500 at 14 px, measured in Electron with the bundled fonts: Stream 48.0, Phones 49.5, Picture in Picture 113.9,
   * Screens 51.9, Simple Mode 87.0), so 82.6, 84.0, 161.7, 86.2 and 118.8, each rounded up with a pixel to spare. Since
   * the UI pass Simple Mode and Stream at 14 px are their measured 125.0 and 86.0, rounded up (124 and 86 before,
   * from screenshots).
   */
  smallWords: { simple: 120, pip: 163, phones: 85, stream: 84 } as Record<IconAloneButton, number>,
  icon: 32,
  /**
   * Screens since alpha.28.1, when the status bar went: the screens' count before it in its icon's place (24 px, its
   * button's and pill's least width, one digit in it; operator/notices/StatusLine.tsx), then its words with 2 px before them and 8 after, and
   * its 2 px edge (no icon, no gap): 51.9 + 12 at 14 px and 48.2 + 12 at 13 px, rounded up with a pixel to spare, so
   * with the gap between the two the group is as wide as before (Screens 90 and 88 with its icon until then).
   */
  screensCount: 24,
  screens: 64,
  smallScreens: 62,
  /**
   * Audience On and Stage On, each with its dot, and the gap between them. Their words at the group's 14 px since the
   * alpha.28 UI pass (P1: audit topbar T1; 103 and 82 at 12 px before): a 6 px dot, two 4 px gaps, the name and the
   * held Off (Noto Sans 500 and 700 at 14 px: Audience 62.1, Stage 37.8, Off 21.9, measured in Electron with the bundled
   * fonts), 16 px padding and a 2 px edge, so 116.0 and 91.7, each rounded up with a pixel to spare.
   */
  switches: 117 + 2 + 93,
  /** The same at 13 px below SMALL_WORDS_BELOW: 110.0 and 87.4, each rounded up with a pixel to spare. */
  smallSwitches: 112 + 2 + 89,
  /** A hairline between the group's parts. */
  divider: 1,
  /**
   * The Gujarati name after "Drashti" (alpha.28, Signature 3): a 10 px gap, then 31.7 px with its 10 px padding and
   * 1 px rule (દૃષ્ટિ at 14 px in Noto Sans Gujarati 400, measured in Electron with the bundled fonts), rounded up with
   * a pixel to spare.
   */
  wordmark: 43,
  /** The gap between the group's parts. */
  gap: 2,
  /**
   * The access list not answering (AccessOfflineNotice.tsx), last of the states since the status bar went (alpha.28.1,
   * the owner's "also remove this line from bottom"): its warning sign (13 px), a 4 px gap, "No access list · 59 minutes",
   * the widest of its time left (OFFLINE_SHORT_ROOM), at 14 px in Noto Sans 400 with its digits tabular (172.3 px from
   * the bundled font's advance widths), and its 4 px sides: 197.3 px, rounded up with a pixel to spare. The states' gap
   * before it is apart (16 px, or CROWDED_STATES_GAP's 10 with Phones on).
   */
  access: 199,
  /** The group's edge and the room inside it. */
  edge: 2 + 4,
};

/** Whether a button shows its words at this width. */
const shows = (b: IconAloneButton, width: number, crowded: boolean) =>
  width >= WORDS_FROM[b][crowded ? 'crowded' : 'quiet'];

/** How wide the group is at this width (`force`: that button with its words whatever the rule says). */
function groupWidth(width: number, crowded: boolean, force?: IconAloneButton): number {
  const small = width < SMALL_WORDS_BELOW;
  const words = small ? PX.smallWords : PX.words;
  const button = (b: IconAloneButton) => (b === force || shows(b, width, crowded) ? words[b] : PX.icon);
  // No ? beside Stream and Phones since alpha.27 (ui-top11, the lead's call A): they are in their panels' headers.
  const parts = [
    button('stream'),
    button('phones'),
    PX.divider,
    button('pip'),
    PX.divider,
    PX.screensCount,
    small ? PX.smallScreens : PX.screens,
    small ? PX.smallSwitches : PX.switches,
    PX.divider,
    button('simple'),
  ];
  return parts.reduce((a, b) => a + b, 0) + PX.gap * (parts.length - 1) + PX.edge;
}

/** Whether the Gujarati name is shown at this width. */
const named = (width: number, crowded: boolean) => width >= WORDMARK_FROM[crowded ? 'crowded' : 'quiet'];

/** How wide the whole bar must be at this width, on air (the longest), with LIVE and at least PX.line of its line. */
function need(
  width: number,
  crowded: boolean,
  force?: IconAloneButton,
  name = named(width, crowded),
): number {
  const network = crowded ? (width < 1280 ? PX.network.compact : PX.network.full) : 0;
  const frame = crowded && width < 1280 ? PX.compactFrame : PX.frame;
  return (
    -(crowded ? PX.crowdedStates : 0) +
    frame +
    (name ? PX.wordmark : 0) +
    PX.onAir +
    network +
    PX.live +
    PX.line +
    (crowded ? PX.crowdedAllowance : 0) +
    groupWidth(width, crowded, force)
  );
}

const MODES = [
  { crowded: false, words: 'Phones off' },
  { crowded: true, words: 'Phones on' },
] as const;

describe('the top bar’s words', () => {
  it('Screens, Audience and Stage always keep their words: only Simple Mode, Picture in Picture, Phones and Stream may show an icon alone', () => {
    expect([...MAY_SHOW_ICON_ALONE]).toEqual(['simple', 'pip', 'phones', 'stream']);
  });

  it('give up their words one at a time as the window narrows, the least used first, in that order', () => {
    for (const { crowded } of MODES) {
      const from = MAY_SHOW_ICON_ALONE.map((b) => WORDS_FROM[b][crowded ? 'crowded' : 'quiet']);
      expect(from).toEqual([...from].sort((a, b) => b - a));
      // One at a time within the window's sizes: two may share only the least, 1024 px, where both keep their words to
      // the narrowest window (Stream and Phones with Phones off, since the diya left the bar on 11 Dec 2026).
      const giving = from.filter((w) => w > 1024);
      expect(new Set(giving).size).toBe(giving.length);
      expect(from.filter((w) => w <= 1024).every((w) => w === 1024)).toBe(true);
    }
  });

  it('with Phones on, each keeps its words below 1680 px, where before alpha.24 all five showed their icon alone; with Phones off, from no wider than with it on', () => {
    for (const b of MAY_SHOW_ICON_ALONE) {
      expect(WORDS_FROM[b].crowded, b).toBeLessThanOrEqual(1680);
      expect(WORDS_FROM[b].quiet, b).toBeLessThanOrEqual(WORDS_FROM[b].crowded);
      expect(WORDS_FROM[b].quiet, b).toBeGreaterThanOrEqual(1024);
    }
    expect(WORDS_FROM.stream.crowded).toBeLessThan(1680);
    expect(WORDS_FROM.stream.crowded).toBeLessThan(WORDS_FROM.simple.crowded);
  });

  it('with Phones off, every button keeps its words at 1280 px (alpha.28, Design A, P6: Stream, Phones, Picture in Picture, Screens, Audience On, Stage On and Simple Mode, all with words at 1280)', () => {
    for (const b of MAY_SHOW_ICON_ALONE) expect(WORDS_FROM[b].quiet, b).toBeLessThanOrEqual(1280);
  });

  it('below 1376 px the whole group says its words at 13 px together, never two sizes in it; from there 14 px (the lead, 12 Dec: દૃષ્ટિ from 1280)', () => {
    expect(SMALL_WORDS_BELOW).toBe(1376);
    expect(SMALL_WORDS_BELOW % 16).toBe(0);
    expect(GROUP_WORDS).toBe(`max-[${String(SMALL_WORDS_BELOW)}px]:text-[13px]!`);
    expect(SWITCH_SIZE.split(' ')).toEqual(['h-8!', 'text-sm!', GROUP_WORDS]);
    expect(GROUP_BUTTON.split(' ')).toContain(GROUP_WORDS);
  });

  it('with Phones off, every button keeps its words at 1280 px beside દૃષ્ટિ (the lead, 12 Dec)', () => {
    expect(need(1280, false, undefined, true)).toBeLessThanOrEqual(1280);
    for (const b of MAY_SHOW_ICON_ALONE) expect(WORDS_FROM[b].quiet, b).toBeLessThanOrEqual(1280);
  });

  it('Phones and Picture in Picture show their icon alone no sooner than before the UI pass, but Picture in Picture with Phones on, which keeps its words at the owner’s 1410 px (the lead and the art director, 12 Dec)', () => {
    // alpha.28 before the UI pass (11 Dec 2026, the diya gone): Picture in Picture 1152 and 1344, Phones 1024 and 1056.
    // With Phones on, Picture in Picture's words give way before દૃષ્ટિ (the art director), and stay at 1410 px wide.
    const before = { pip: { quiet: 1152, crowded: 1410 }, phones: { quiet: 1024, crowded: 1056 } };
    for (const b of ['pip', 'phones'] as const)
      for (const { crowded, words } of MODES) {
        const mode = crowded ? 'crowded' : 'quiet';
        expect(WORDS_FROM[b][mode], `${words}: ${b}`).toBeLessThanOrEqual(before[b][mode]);
      }
  });

  it('Phones on, the states’ gaps are 10 px, never less than the focus ring’s 4 px of room (the lead, 12 Dec, step 2)', () => {
    expect(CROWDED_STATES_GAP).toBe('[&_[data-header-states]]:gap-2.5');
    expect(16 - PX.crowdedStates / 2).toBe(10);
    expect(16 - PX.crowdedStates / 2).toBeGreaterThanOrEqual(4);
  });

  it('each says its width in whole class names Tailwind finds: its words for screen readers only, and its button square, below it', () => {
    for (const b of MAY_SHOW_ICON_ALONE)
      for (const { crowded } of MODES) {
        const from = String(WORDS_FROM[b][crowded ? 'crowded' : 'quiet']);
        expect(wordsClass(b, crowded)).toBe(`max-[${from}px]:sr-only`);
        // Its sides 0 when square, important over GROUP_BUTTON's (alpha.28, P6).
        expect(iconClass(b, crowded)).toBe(`${GROUP_BUTTON} max-[${from}px]:w-8 max-[${from}px]:px-0!`);
      }
    // Audience and Stage's spacing (Button's sm), important over Button's md (alpha.28, P6), and the group's words at
    // 13 px together below SMALL_WORDS_BELOW (alpha.28 UI pass, P1).
    expect(GROUP_BUTTON).toBe(`px-2! gap-1! ${GROUP_WORDS}`);
    // Below 1280 px with Phones on, the network's badge says its count alone, as before.
    expect(WORDS_IF_NARROWER).toBe('max-[1280px]:sr-only');
  });

  it('at every width from 1024 to 1920 px the bar fits: the name, LIVE on air, the network, 48 px of what is live and the group', () => {
    for (const { crowded, words } of MODES)
      for (let width = 1024; width <= 1920; width++)
        expect(need(width, crowded), `${words} at ${String(width)} px`).toBeLessThanOrEqual(width);
  });

  it('with the access list not answering, its line fits whole last of the states beside 48 px of what is live, from 1024 to 1920 px, Phones off and on, while the stream is off air (alpha.29 docs pass, scope row 8)', () => {
    // The words the room above was measured for.
    expect([OFFLINE_SHORT_TEXT, ...OFFLINE_SHORT_ROOM]).toEqual([
      'No access list',
      '15 days',
      '23 hours',
      '59 minutes',
    ]);
    for (const { crowded, words } of MODES)
      for (let width = 1024; width <= 1920; width++) {
        const access = PX.access + (crowded ? 10 : 16);
        expect(
          need(width, crowded) - PX.onAir + access,
          `${words} at ${String(width)} px`,
        ).toBeLessThanOrEqual(width);
      }
    // On air at its longest ("On air · reconnecting" and REC, as a stream is while the internet is gone) the line does
    // not fit this bar below 1523 px (Phones off) and 1701 px (Phones on) beside 48 px of what is live, 206 px over at
    // 1024 with Phones off; with what is live given up to 0 px, still not below 1475 and 1653 px (158 px over at 1024).
    // That is left for the lead's ruling (SC-DOCS-REPORT.md, row 8), not promised here.
  });

  it('the Gujarati name (alpha.28, Signature 3) is shown at 1280 px and wider, Phones off and on, and the bar fits with it there; it may give way only below 1280 (the lead’s ruling of 12 Dec: before it, it gave way before any button gave up its words)', () => {
    for (const { crowded, words } of MODES) {
      const from: number = WORDMARK_FROM[crowded ? 'crowded' : 'quiet'];
      expect(from, words).toBe(1280);
      expect(wordmarkClass(crowded)).toBe('max-[1280px]:hidden');
      for (let width = from; width <= 1920; width++)
        expect(
          need(width, crowded, undefined, true),
          `${words} at ${String(width)} px, with it`,
        ).toBeLessThanOrEqual(width);
    }
  });

  it('and each button’s words come back at the first 16 px step where they fit, never later', () => {
    for (const { crowded, words } of MODES)
      for (const b of MAY_SHOW_ICON_ALONE) {
        const from = WORDS_FROM[b][crowded ? 'crowded' : 'quiet'];
        expect(from % 16, `${words}: ${b}`).toBe(0);
        const before = from - 16;
        if (before < 1024) continue;
        expect(need(before, crowded, b), `${words}: ${b}'s words at ${String(before)} px`).toBeGreaterThan(
          before,
        );
      }
  });
});

/**
 * The top bar as a new start of the operator window draws it in Pro Mode, Help on or off, Phones off or on (a network
 * on, three devices): the whole bar, and its group of buttons (Stream to Simple Mode) alone. Drawn to markup: unit
 * tests run without a page, so the group's room is read as what it is drawn from. A server drawing reads each store
 * as it began, so the network's begins on or off (help/fresh-window.ts does the same for the mode).
 */
async function topBar(helpOn: boolean, crowded: boolean): Promise<{ bar: string; group: string }> {
  freshWindow('pro', helpOn);
  const status: NetworkStatus = {
    on: true,
    state: 'listening',
    port: 8787,
    message: null,
    addresses: [],
    localName: null,
    connected: 3,
    devices: [],
    pairing: null,
  };
  vi.doMock('../../network/network-store', async (original) => {
    const { create } = await import('zustand');
    return {
      ...(await original<object>()),
      useNetwork: create(() => ({ status: crowded ? status : null, open: false, error: null })),
    };
  });
  const { Header } = await import('./Header');
  const bar = renderToStaticMarkup(
    createElement(Header, { platform: 'win32', onOpenScreens: () => undefined }),
  );
  // From the group's opening tag to its own closing one, counting the divs inside it.
  const start = bar.lastIndexOf('<div', bar.indexOf('data-top-group=""'));
  let depth = 0;
  let end = start;
  for (const tag of bar.slice(start).matchAll(/<div\b|<\/div>/gu)) {
    depth += tag[0] === '</div>' ? -1 : 1;
    if (depth === 0) {
      end = start + tag.index + tag[0].length;
      break;
    }
  }
  return { bar, group: bar.slice(start, end) };
}

describe('the top bar holding still (topbar, alpha.24)', () => {
  afterEach(() => {
    vi.doUnmock('../../network/network-store');
    endWindow();
  });

  it('the group’s buttons with words, Stream, Phones, Picture in Picture, Screens and Simple Mode, have Audience and Stage’s spacing, as the widths above are measured (alpha.28, Design A, P6)', async () => {
    for (const { crowded, words } of MODES) {
      const { group } = await topBar(false, crowded);
      const all = [...group.matchAll(/<button\b[^>]*>/gu)].map((m) => m[0]);
      // The screens' count before Screens (alpha.28.1, the status bar's summary until then): a button of its own, as tall
      // as the group's (32 px) and 24 px wide at least, its 24 px pill inside.
      const count = all.filter((b) => b.includes('data-testid="screens-summary"'));
      expect(count, `${words}: the screens’ count`).toHaveLength(1);
      expect(count[0], words).toContain('inline-flex h-8 min-w-6 shrink-0');
      expect(count[0], words).not.toContain(GROUP_BUTTON);
      expect(group, words).toContain(
        'inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full',
      );
      const buttons = all.filter((b) => !b.includes('data-testid="screens-summary"'));
      const switches = buttons.filter((b) => b.includes('role="switch"'));
      const worded = buttons.filter((b) => !b.includes('role="switch"'));
      expect(switches, `${words}: Audience and Stage`).toHaveLength(2);
      expect(worded, `${words}: the others`).toHaveLength(5);
      // Screens with its words alone (its icon's place the count's), in the middle of its key: a button with an edge since
      // alpha.31's (the owner, 23 Dec 2026), as wide as with the 2 px and 8 px round them it had without one.
      expect(
        worded.filter((b) => b.includes(`${GROUP_BUTTON} px-1.25!`)),
        `${words}: Screens`,
      ).toHaveLength(1);
      for (const b of worded) expect(b, words).toContain(GROUP_BUTTON);
      // Audience and Stage have it as Button's sm size, not from here.
      for (const b of switches) expect(b, words).not.toContain(GROUP_BUTTON);
      // Every button in the group, the switches too, with its words at 13 px below SMALL_WORDS_BELOW: one size.
      for (const b of buttons) expect(b, words).toContain(GROUP_WORDS);
    }
  });

  it('the Gujarati name follows the heading “Drashti”, outside it, hidden from screen readers, and gives way where top-bar.ts says (alpha.28, Signature 3)', async () => {
    for (const { crowded, words } of MODES) {
      const { bar } = await topBar(false, crowded);
      const heading = /<h1\b[^>]*>([\s\S]*?)<\/h1>/u.exec(bar);
      // The heading still reads "Drashti" alone (appearance-drawing.spec.ts reads its text).
      expect(heading?.[1]?.replace(/<[^>]*>/gu, ''), words).toBe('Drashti');
      const span = /<span\b[^>]*data-wordmark=""[^>]*>([^<]*)<\/span>/u.exec(bar);
      expect(span?.[1], words).toBe(GUJARATI_NAME);
      expect(span?.index, words).toBeGreaterThan(
        (heading?.index ?? Infinity) + (heading?.[0].length ?? 0) - 1,
      );
      // Straight after the heading, in its group, 10 px on: the room top-bar.ts measured.
      expect(bar.slice((heading?.index ?? 0) + (heading?.[0].length ?? 0), span?.index), words).toBe('');
      // The approved Console adds its decorative letter tile before the existing heading.
      // The Gujarati wordmark still follows Drashti immediately, in the same measured group.
      expect(bar.slice(0, heading?.index), words).toMatch(
        /<div class="flex shrink-0 items-center gap-2\.5"><span class="console-brand-tile" data-console-brand-tile="" aria-hidden="true">દ<\/span>$/u,
      );
      expect(span?.[0], words).toContain('aria-hidden="true"');
      expect(span?.[0], words).toContain('lang="gu"');
      expect(span?.[0], words).toContain(wordmarkClass(crowded));
    }
  });

  it('Phones on below 1280 px gives the live states 8 px more with two 12 px outer gaps; the button group’s target sizes and spacing stay as they were', () => {
    expect(COMPACT_HEADER_GAP).toBe('max-[1280px]:gap-3');
    expect(PX.frame - PX.compactFrame).toBe(8);
  });

  it('the header tightens the states’ gaps with Phones on only (CROWDED_STATES_GAP), as it does its outer gaps', async () => {
    for (const { crowded, words } of MODES) {
      const { bar } = await topBar(false, crowded);
      // Markup writes the class's & as &amp;.
      const header = (/<header\b[^>]*>/u.exec(bar)?.[0] ?? '').replaceAll('&amp;', '&');
      expect(header.includes(COMPACT_HEADER_GAP), words).toBe(crowded);
      expect(header.includes(CROWDED_STATES_GAP), words).toBe(crowded);
      expect(bar, words).toContain('data-header-states=""');
    }
  });

  it('nothing in the bar moves as Help comes and goes: no ? and no ?’s room beside Stream or Phones (theirs are in their panels’ headers since alpha.27, ui-top11, the lead’s call A), and the group drawn the same with Help on as off, Phones off and on, so its width is the same (a25 list item 6)', async () => {
    for (const { crowded, words } of MODES) {
      const off = await topBar(false, crowded);
      const on = await topBar(true, crowded);
      for (const [help, drawn] of [
        ['off', off],
        ['on', on],
      ] as const) {
        const at = `${words}, Help ${help}`;
        expect(drawn.group, `${at}: the group, Stream and Phones in it`).toMatch(
          /^<div\b[^>]*data-top-group=""[\s\S]*data-testid="open-stream"[\s\S]*data-testid="open-network"[\s\S]*<\/div>$/u,
        );
        expect(drawn.group.includes('data-crowded="true"'), `${at}: the group's Phones`).toBe(crowded);
        expect(drawn.bar, `${at}: a ? or a ?'s room in the bar`).not.toMatch(
          /data-what-is-this|what-is-this-(stream|network|phones)/u,
        );
      }
      expect(on.group, `${words}: the group, Help on against off`).toBe(off.group);
      expect(on.bar, `${words}: the bar, Help on against off`).toBe(off.bar);
    }
  });
});
