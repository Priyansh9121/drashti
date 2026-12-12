import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PipLayer } from '../../../shared/engine/state';
import { initialEngineState } from '../../../shared/engine/state';
import { DEFAULT_PIP_PLACE } from '../../../shared/pip';
import type { VideoInput } from '../../../shared/video-inputs';
import type * as EngineStore from '../engine/engine-store';
import { useEngine } from '../engine/engine-store';
import type * as LibraryStore from '../library/library-store';
import { useMedia } from '../library/library-store';
import type * as PracticeStore from '../practice/practice-store';
import { usePractice } from '../practice/practice-store';
import type * as InputsStore from '../video-inputs/video-inputs-store';
import { useVideoInputs } from '../video-inputs/video-inputs-store';
import { PRACTICE_LINE } from './pip-panel';
import { PipPanel } from './PipPanel';

// Read the stores' current state in server rendering, where Zustand normally uses its initial snapshot.
const { now } = vi.hoisted(() => ({
  now: <T extends { getState: () => unknown }>(hook: T) =>
    Object.assign(
      (selector: (state: ReturnType<T['getState']>) => unknown) => selector(hook.getState() as never),
      hook,
    ),
}));
vi.mock('../engine/engine-store', async (importOriginal) => {
  const actual = await importOriginal<typeof EngineStore>();
  return { ...actual, useEngine: now(actual.useEngine) };
});
vi.mock('../library/library-store', async (importOriginal) => {
  const actual = await importOriginal<typeof LibraryStore>();
  return { ...actual, useMedia: now(actual.useMedia) };
});
vi.mock('../practice/practice-store', async (importOriginal) => {
  const actual = await importOriginal<typeof PracticeStore>();
  return { ...actual, usePractice: now(actual.usePractice) };
});
vi.mock('../video-inputs/video-inputs-store', async (importOriginal) => {
  const actual = await importOriginal<typeof InputsStore>();
  return { ...actual, useVideoInputs: now(actual.useVideoInputs) };
});
// The preview draws stills of the screens: not what these tests look at.
vi.mock('./PipPreview', () => ({ PipSectionPreview: () => null }));

/*
 * Picture in Picture's panel beside LIVE as it is drawn (alpha.27, pipux10): what a first-time volunteer sees, the box
 * up, and the practice show (rc4 review 9: nothing that reaches the hall can be pressed, one line saying why).
 * Placeholder names only.
 */

const CAMERA = { id: 'in-1', name: 'Placeholder camera' } as VideoInput;
const BOX: PipLayer = {
  source: { kind: 'input', inputId: 'in-1', name: 'Placeholder camera', device: 'fake' },
  place: DEFAULT_PIP_PLACE,
  swapped: false,
  shownAt: 1,
};

function withBox(pip: PipLayer | null): void {
  const state = initialEngineState();
  useEngine.setState({ state: { ...state, layers: { ...state.layers, pip } }, rev: 0 });
}

const g = globalThis as { window?: unknown };
let before: unknown;

beforeEach(() => {
  before = g.window;
  g.window = { drashti: {} };
  withBox(null);
  usePractice.setState({ on: false });
  useVideoInputs.setState({ inputs: [CAMERA], chosenId: null });
  useMedia.setState({ media: [], loaded: true });
});

afterEach(() => {
  g.window = before;
});

const html = () => renderToStaticMarkup(createElement(PipPanel));
/** The disabled attribute itself (not a class name's disabled: variant). */
const DISABLED = /\sdisabled=""/u;
/** The opening tag of the element with this test id. */
const tag = (markup: string, testId: string) => {
  const at = markup.indexOf(`data-testid="${testId}"`);
  return at < 0 ? '' : markup.slice(markup.lastIndexOf('<', at), markup.indexOf('>', at) + 1);
};

describe('Picture in Picture’s panel', () => {
  it('a first time with a camera: the camera chosen, Show on the screens to press, the hint, nothing on the screens', () => {
    const page = html();
    expect(tag(page, 'pip-panel-kind-input')).toContain('aria-checked="true"');
    expect(tag(page, 'pip-panel-kind-slides')).toContain('aria-checked="false"');
    expect(tag(page, 'pip-panel-show')).not.toMatch(DISABLED);
    expect(page).toContain('Show on the screens');
    // The first time the line under Show says what to do, with Got it (alpha.27 A: the hint folded into the line); its
    // usual words (pip-panel.test.ts) come back after Got it or the first box.
    expect(tag(page, 'pip-panel-hint')).not.toBe('');
    expect(page.indexOf('data-testid="pip-panel-hint"')).toBeGreaterThan(
      page.indexOf('data-testid="pip-panel-line"'),
    );
    expect(page.indexOf('data-testid="pip-panel-hint-ok"')).toBeGreaterThan(
      page.indexOf('data-testid="pip-panel-hint"'),
    );
    expect(page).not.toContain('Not on the screens yet');
    // The line inside the live region that is always there (review12).
    expect(page).toMatch(
      /<div role="status" class="min-w-0 flex-1"><p id="[^"]+" data-testid="pip-panel-line"/u,
    );
    // Got it, a button a newcomer can hit: 24 px tall (h-6, WCAG 2.5.8's least), edged in the hint's accent.
    expect(tag(page, 'pip-panel-hint-ok')).toMatch(
      /^<button[^>]* class="[^"]*\bh-6\b[^"]*\bborder-accent\b/u,
    );
    expect(tag(page, 'pip-panel-on')).toBe('');
    expect(page).toContain('Where: press a corner');
    // Each corner and size a choice of its own, the remembered one (bottom right, Medium) chosen.
    expect(tag(page, 'pip-panel-corner-bottom-right')).toContain('aria-checked="true"');
    expect(tag(page, 'pip-panel-size-medium')).toContain('aria-checked="true"');
    expect(page).toContain('More choices…');
  });

  it('a box up: On the screens now first, with Swap and Take off; the corner and size say they move it at once', () => {
    withBox(BOX);
    const page = html();
    const on = page.indexOf('data-testid="pip-panel-on"');
    expect(on).toBeGreaterThan(-1);
    expect(on).toBeLessThan(page.indexOf('data-testid="pip-panel-kind"'));
    expect(page).toContain('On the screens now');
    expect(page).toContain('Placeholder camera · bottom right, Medium');
    expect(tag(page, 'pip-panel-swap')).not.toMatch(DISABLED);
    expect(tag(page, 'pip-section-take-off')).toContain('aria-label="Take off Picture in Picture"');
    // What is in the box chosen: no button to put it up again, no hint, and no line (On the screens now says it).
    expect(tag(page, 'pip-panel-show')).toBe('');
    expect(tag(page, 'pip-panel-hint')).toBe('');
    expect(tag(page, 'pip-panel-line')).toBe('');
    // Its live region stays, empty, so a line that comes back is read out (review12).
    expect(page).toContain('<div class="sr-only"><div role="status" class="min-w-0 flex-1"></div></div>');
    expect(page).toContain('Where: moves it on the screens at once');
    expect(page).toContain('Size: changes it at once');
  });

  it('practising: Show, Swap, Take off and every corner and size are off, one line saying why', () => {
    usePractice.setState({ on: true });
    let page = html();
    expect(tag(page, 'pip-panel-show')).toMatch(DISABLED);
    expect(page).toContain(PRACTICE_LINE);
    withBox(BOX);
    page = html();
    for (const id of [
      'pip-panel-swap',
      'pip-section-take-off',
      'pip-panel-corner-top-left',
      'pip-panel-corner-bottom-right',
      'pip-panel-size-small',
      'pip-panel-size-large',
    ])
      expect(tag(page, id), id).toMatch(DISABLED);
    expect(page.split(PRACTICE_LINE).length - 1, 'said once').toBe(1);
  });
});

const panelSource = Object.values(
  import.meta.glob<string>('./PipPanel.tsx', { query: '?raw', import: 'default', eager: true }),
)[0];

describe('Picture in Picture’s panel and the show’s keys', () => {
  it('its rows of choices take the arrows only when the keyboard put the focus there (keyboardOnly)', () => {
    expect(panelSource).toMatch(/onKeyDown=\{keyboardOnly\(\s*isKeyboardFocused,\s*radioKeys\(/u);
    expect(panelSource?.match(/radioKeys\(/gu)).toHaveLength(1);
  });

  it('its camera and its picture drop-downs let the focus go after a mouse’s choice', () => {
    expect(panelSource?.match(/letGoAfterPointer\(e\.target, isKeyboardFocused\)/gu)).toHaveLength(2);
  });
});

describe('Picture in Picture’s panel: where the keyboard goes after Show on the screens', () => {
  const src = panelSource ?? '';
  const at = src.indexOf('const show = async');
  const show = src.slice(at, src.indexOf('setHintDone(true);', at));

  it('on to Swap only once the box is up; refused, it stays on the button beside the problem (review11 PX4)', () => {
    const sent = show.indexOf("dispatch({ type: 'showPip'");
    const swap = show.indexOf('if (result.ok) focusNext.current = \'[data-testid="pip-panel-swap"]\';');
    expect(sent).toBeGreaterThan(0);
    expect(swap).toBeGreaterThan(sent);
    expect(show.split('focusNext.current =').length - 1, 'set once, after the answer').toBe(1);
  });

  it('kept focused while sending: busy is said (aria-disabled), not a disabled button that drops the focus', () => {
    expect(show).toMatch(/\|\| busy\) return;/u);
    expect(panelSource).toMatch(
      /disabled=\{!action\.enabled\}\s*\/\/[^\n]*\n\s*aria-disabled=\{busy \|\| undefined\}/u,
    );
  });
});

describe('Picture in Picture’s panel in a short window (CI’s Windows at 1024 × 645, run 48200991210)', () => {
  const src = panelSource ?? '';

  it('its first part, and only that, must be seen whole under LIVE, or the whole column scrolls (live-stand.ts)', () => {
    const page = html();
    expect(page.match(/data-live-whole=""/gu), 'one part').toHaveLength(1);
    const whole = page.indexOf('data-live-whole=""');
    // The tiles, Show on the screens and its line inside it; the corners after it.
    expect(whole).toBeLessThan(page.indexOf('data-testid="pip-panel-kind"'));
    expect(page.indexOf('data-testid="pip-panel-line"')).toBeGreaterThan(whole);
    expect(page.indexOf('data-testid="pip-panel-corner"')).toBeGreaterThan(
      page.indexOf('data-testid="pip-panel-line"'),
    );
  });

  it('that part has no scroll margin: LIVE judges its own height only, so a margin would cut its line where it stands', () => {
    const page = html();
    const whole = page.indexOf('data-live-whole=""');
    const own = page.slice(page.lastIndexOf('<', whole), page.indexOf('>', whole) + 1);
    expect(own).toMatch(/^<div /u);
    expect(own).not.toMatch(/scroll-m|scroll-p/u);
  });

  it('brings that part into view as it opens or is asked for, after a box goes up from here, and as LIVE’s column flips', () => {
    expect(src).toMatch(
      /top\.current\?\.scrollIntoView\(\{ block: 'nearest' \}\);\s*\}\);\s*return \(\) => \{\s*cancelAnimationFrame\(frame\);\s*\};\s*\}, \[asked, openedAt, shownAt, chosenAt, standing\]\);/u,
    );
    // As it opens: from the rail's tool since alpha.28 (P8), where nothing asks for it (the top bar and the Tools menu
    // open its own window), so the panel's own first moment counts as the ask did.
    expect(src).toMatch(/const \[openedAt\] = useState\(\(\) => Date\.now\(\)\);/u);
    const at = src.indexOf('const show = async');
    const show = src.slice(at, src.indexOf('\n  };', at));
    expect(show.indexOf('setShownAt(Date.now());')).toBeGreaterThan(show.indexOf('if (!result.ok)'));
    // And after a tile is chosen: the part's height changes with the choice (Show beside a list, or under a line).
    expect(src).toMatch(/setPicked\(next\);\s*setProblem\(null\);\s*setChosenAt\(Date\.now\(\)\);/u);
    expect(src).toMatch(
      /if \(Date\.now\(\) - Math\.max\(asked, openedAt, shownAt, chosenAt\) > 2000\) return;/u,
    );
  });

  it('a corner’s picture above its name, so the name has the button’s width: whole, never cut short with “…”', () => {
    // Beside a 32 px picture, at LIVE's least (300 px) "Bottom" alone was wider than its room: cut short in CI's Black
    // run 48226821880 (operator-fit.spec.ts:289 and :302). Above it, as Size's, the name has about 80 px.
    expect(src).toMatch(
      /testId="pip-panel-corner"\s*(?:\/\/[^\n]*\n\s*)+className="grid-cols-2 \[&>button\]:h-auto \[&>button\]:min-h-11 \[&>button\]:flex-col \[&>button\]:justify-center \[&>button\]:gap-0\.5 \[&>button\]:py-1 \[&>button\]:text-center \[&>button>span\]:whitespace-normal"/u,
    );
  });

  it('Where and Size are groups named by their headings, not sections: no landmarks of their own in one tool', () => {
    // A named <section> is a region landmark, and help-targets.spec.ts reads each section in LIVE as a tool's root:
    // "Where" and "SizeSmallMediumLarge" were two more tools (CI's Black run 48226821880, help-targets.spec.ts:189).
    const page = html();
    expect(page).not.toContain('<section');
    const groups = [...page.matchAll(/<div role="group" aria-labelledby="([^"]+)"/gu)].map((m) => m[1] ?? '');
    expect(groups).toHaveLength(2);
    for (const [i, id] of groups.entries()) {
      const heading = new RegExp(
        `<h3 id="${id.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')}"[^>]*>([^<]*)</h3>`,
        'u',
      ).exec(page);
      expect(heading?.[1], id).toBe(['Where: press a corner', 'Size'][i]);
    }
  });
});

describe('Picture in Picture’s panel: the keyboard’s next place, when the box comes up late', () => {
  it('goes on from the panel, from nowhere, or from what holds the panel (where the focus keeper puts it)', () => {
    expect(panelSource).toMatch(
      /if \(at === null \|\| at === document\.body \|\| \(panel !== null && \(panel\.contains\(at\) \|\| at\.contains\(panel\)\)\)\)\s*next\.focus\(\);/u,
    );
  });
});

describe('Picture in Picture’s panel: one width whether LIVE stands or the whole column scrolls', () => {
  it('keeps the drawer’s scrollbar’s room at its right only while LIVE does not stand in a short window (none as it stands, none in a tall window: review12 E1)', () => {
    expect(tag(html(), 'pip-panel')).not.toContain('style=');
    expect(panelSource).toMatch(
      /const short = useShortWindow\(\);\s*const \[bar\] = useState\(\(\) => \(typeof document === 'undefined' \? 0 : thinBarWidth\(document\)\)\);\s*const gutter = gutterWhileScrolling\(standing, short, bar\);/u,
    );
    // Read as each render is made (LIVE's verdict comes in the same render), and heard as the window crosses the line.
    expect(panelSource).toMatch(
      /function useShortWindow\(\): boolean \{\s*return useSyncExternalStore\(hearShortWindow, isShortWindow, \(\) => false\);/u,
    );
    expect(panelSource).toMatch(/matchMedia\(SHORT_WINDOW\)\.matches/u);
    expect(panelSource).toMatch(/style=\{gutter > 0 \? \{ paddingRight: gutter \} : undefined\}/u);
  });
});

describe('Picture in Picture’s panel, compact first part (alpha.27 A, S/drafts/a28-pip-compact.md)', () => {
  const src = panelSource ?? '';

  it('the panel is the width its parts ask: under 16 rem (LIVE at its least, about 200 px) they stack as before', () => {
    // At LIVE's least (300 px) a word beside its icon has about 34 px, less than "Camera" (CI's Black run 48226821880
    // cut "Bottom", beside a corner's picture, at about 41): there the tiles and Show stack as they did before alpha.27 A
    // (fit at the least, operator-fit.spec.ts). At 1280 wide LIVE is 380 and the panel about 300: side by side.
    expect(tag(html(), 'pip-panel')).toContain('class="@container/pip-panel space-y-3"');
  });

  it('the tiles: each icon beside its word in one short row where there is room, above it where not, never cut short', () => {
    expect(src).toMatch(
      /testId="pip-panel-kind"\s*(?:\/\/[^\n]*\n\s*)+className="grid-cols-3 \[&>button\]:h-auto \[&>button\]:min-h-9 \[&>button\]:justify-center \[&>button\]:gap-1 \[&>button\]:px-1 \[&>button\]:py-1 \[&>button>span\]:whitespace-normal @max-\[16rem\]\/pip-panel:\[&>button\]:flex-col @max-\[16rem\]\/pip-panel:\[&>button\]:gap-0\.5"/u,
    );
    // Beside unless narrow: no column of its own on the button.
    expect(tag(html(), 'pip-panel-kind-input')).not.toMatch(/(?<![\w:/-])flex-col/u);
  });

  it('a camera to choose: Show on the screens beside its list, its words whole, the list taking what is left', () => {
    const page = html();
    expect(tag(page, 'pip-panel-pick')).toContain(
      'class="flex items-center gap-2 @max-[16rem]/pip-panel:flex-col @max-[16rem]/pip-panel:items-stretch"',
    );
    const pick = page.indexOf('data-testid="pip-panel-pick"');
    expect(page.indexOf('data-testid="pip-panel-input"')).toBeGreaterThan(pick);
    expect(page.indexOf('data-testid="pip-panel-show"')).toBeGreaterThan(
      page.indexOf('data-testid="pip-panel-input"'),
    );
    expect(page.indexOf('data-testid="pip-panel-line"')).toBeGreaterThan(
      page.indexOf('data-testid="pip-panel-show"'),
    );
    expect(tag(page, 'pip-panel-show')).toMatch(
      /shrink-0 whitespace-nowrap @max-\[16rem\]\/pip-panel:w-full/u,
    );
    // Full width only where narrow (under the list there).
    expect(tag(page, 'pip-panel-show')).not.toMatch(/(?<![\w:/-])w-full/u);
  });

  it('no camera yet: Show on the screens stays under the row, full width, as before', () => {
    useVideoInputs.setState({ inputs: [], chosenId: null });
    const page = html();
    expect(tag(page, 'pip-panel-pick')).toContain('class="space-y-2"');
    expect(tag(page, 'pip-panel-show')).toMatch(/w-full/u);
  });

  it('a box up with the same thing chosen: no Show, the row alone', () => {
    withBox(BOX);
    const page = html();
    expect(tag(page, 'pip-panel-show')).toBe('');
    expect(tag(page, 'pip-panel-pick')).toContain('class="space-y-2"');
  });
});

describe('Picture in Picture’s panel, short words (alpha.27 A, the owner’s yes)', () => {
  it('the tiles show Camera, Picture and Slides, their full names heard and in the tooltip', () => {
    const page = html();
    expect(tag(page, 'pip-panel-kind-media')).toContain('aria-label="Picture or video"');
    expect(tag(page, 'pip-panel-kind-media')).toContain(
      'title="Picture or video: From Media in the Library.',
    );
    expect(tag(page, 'pip-panel-kind-slides')).toContain('aria-label="The slides"');
    const kinds = page.slice(
      page.indexOf('data-testid="pip-panel-kind"'),
      page.indexOf('data-testid="pip-panel-pick"'),
    );
    expect(kinds.match(/<span[^>]*>([^<]*)<\/span>/gu)?.map((m) => m.replace(/<[^>]+>/gu, ''))).toEqual([
      'Camera',
      'Picture',
      'Slides',
    ]);
  });

  it('a box up: On the screens now is one row, its heading heard, Swap and Take off by short words', () => {
    withBox(BOX);
    const page = html();
    expect(tag(page, 'pip-panel-on')).toMatch(/class="flex items-center gap-1\.5 /u);
    expect(page).toContain('<span class="sr-only">On the screens now: </span>');
    expect(tag(page, 'pip-panel-on-line')).toContain('title="Placeholder camera · bottom right, Medium"');
    expect(tag(page, 'pip-panel-on-line')).toMatch(/\btruncate\b/u);
    expect(tag(page, 'pip-panel-swap')).toContain('aria-label="Swap big and small"');
    const swap = page.slice(
      page.indexOf('data-testid="pip-panel-swap"'),
      page.indexOf('</button>', page.indexOf('data-testid="pip-panel-swap"')),
    );
    expect(swap).toMatch(/>Swap$/u);
  });
});
