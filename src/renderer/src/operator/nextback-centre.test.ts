import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Button } from '../ui/Button';
import { NextBack, NOTHING_NEXT, Oops } from './NextBack';

/*
 * Back's and Next's words centred (alpha.27, the owner's review of 8 Dec, item 2: "Back/Next UI is not properly
 * centered"). Each button keeps its key's room after its words while the key is see-through (Help off, Alt not held),
 * so a button that centred its words, chevron and key together drew the words a key's room left of its middle. The
 * button's start padding is its end padding plus the key and the gap before it, so the words and chevron sit in the
 * middle; showing the key moves nothing. Since alpha.28 (UI P5) the keys stay at every width: Back is narrower (Next is
 * 1.8 times as wide), so under 17.5rem its gap and padding are less, and under 21.25rem its chevron goes.
 */

const markup = (oops = true): string =>
  renderToStaticMarkup(createElement(NextBack, { platform: 'darwin', run: () => undefined, oops }));
// The files that place Oops (a renderer test reads no files: Vite hands them over).
const sources = import.meta.glob<string>(
  [
    './LivePreview.tsx',
    './App.tsx',
    '../practice/PracticeShow.tsx',
    './ArrangementLive.tsx',
    './NextBack.tsx',
    './arrangement-live.css',
  ],
  {
    query: '?raw',
    import: 'default',
    eager: true,
  },
);
const here = (file: string): string => {
  const text = sources[`./${file}`] ?? sources[file];
  if (text === undefined) throw new Error(`Not read: ${file}`);
  return text;
};
/** Simple Mode's NextBack, its words line drawn (SimpleApp passes caption). */
const simpleMarkup = (): string =>
  renderToStaticMarkup(
    createElement(NextBack, { platform: 'darwin', run: () => undefined, oops: false, caption: true }),
  );
/** Oops alone: beside the LIVE word since alpha.28 (UI P5), given to LivePreview. */
const oopsMarkup = (): string =>
  renderToStaticMarkup(createElement(Oops, { platform: 'darwin', run: () => undefined }));

/** The class names of the element whose opening tag this is. */
const classOf = (tag: string): string => {
  const names = /\sclass="([^"]*)"/u.exec(tag)?.[1];
  if (names === undefined) throw new Error(`No class names: ${tag}`);
  return names;
};

/** The button with this test id: its own class names and its key's. */
const button = (html: string, testId: string): { own: string; key: string } => {
  const at = html.indexOf(`data-testid="${testId}"`);
  if (at < 0) throw new Error(`Not drawn: ${testId}`);
  const start = html.lastIndexOf('<button', at);
  const end = html.indexOf('</button>', at);
  const own = /^<button[^>]*>/u.exec(html.slice(start, end))?.[0];
  const key = /<kbd[^>]*>/u.exec(html.slice(start, end))?.[0];
  if (own === undefined || key === undefined) throw new Error(`No button or key: ${testId}`);
  return { own: classOf(own), key: classOf(key) };
};

const has = (classes: string, name: string): boolean => classes.split(/\s+/u).includes(name);

/** A spacing utility's size in px (Tailwind's 4 px step), under this prefix; null when there is none. */
const size = (classes: string, prefix: string, utility: string): number | null => {
  for (const name of classes.split(/\s+/u)) {
    if (!name.startsWith(`${prefix}${utility}-`)) continue;
    const step = Number(name.slice(prefix.length + utility.length + 1));
    if (Number.isFinite(step)) return step * 4;
  }
  return null;
};

/** A button's start and end padding, gap and key room under this width query, and its key's own classes. */
const balance = (html: string, id: string, query: string) => {
  const { own, key } = button(html, id);
  return {
    own,
    key,
    start: size(own, query, 'pl'),
    end: size(own, query, 'pr'),
    gap: size(own, query, 'gap'),
    // The key's own width, whatever its letters': a fixed room, so the balance holds on every system's font.
    keyWidth: size(key, '', 'w'),
  };
};

/** Both sides of 17.5rem, where Back's padding narrows: together they are every width of the row. */
const QUERIES = ['@min-[17.5rem]/nextback:', '@max-[17.5rem]/nextback:'] as const;
/**
 * The room each needs, against what it has (alpha.28 UI P5): the row less its 8 px gap shared 1 : 1.8, so Back has a
 * 2.8th. A word ("Back", "Next" at the lg size's 16 px) is taken at 38 px at most, a chevron at 18, the button's border
 * at 1 px a side. Back's chevron shows from 21.25rem; its word and key at every width, down to the row in LIVE's least
 * column with a thin scrollbar's gutter (300 less the row's 24 px padding and 15 px: 261).
 */
const WORD = 38;
const CHEVRON = 18;
const BORDERS = 2;
const LEAST_ROW = 300 - 24 - 15;

describe("Back's and Next's words in the middle of their buttons, their keys at every width (P5)", () => {
  it("gives the key's room back at the start, so the words and chevron are centred, in Pro and Simple Mode alike", () => {
    for (const html of [markup(), markup(false)])
      for (const id of ['show-back', 'show-next'])
        for (const query of QUERIES) {
          const { own, key, start, end, gap, keyWidth } = balance(html, id, query);
          expect(
            [start, end, gap, keyWidth].every((n) => n !== null),
            `${id} ${query}: ${own} / ${key}`,
          ).toBe(true);
          // No margin before the key besides the gap: the start padding answers exactly for what follows the words.
          expect(
            key.split(/\s+/u).some((n) => /(^|:)m[lrx]?-/u.test(n)),
            key,
          ).toBe(false);
          expect(start, `${id} ${query}`).toBe((end ?? 0) + (gap ?? 0) + (keyWidth ?? 0));
          // The key at every width: never hidden by a width query.
          expect(
            key.split(/\s+/u).some((n) => n.endsWith(':hidden')),
            key,
          ).toBe(false);
          // No plain padding: the button's own px-4 is overridden only where the query says.
          expect(
            own.split(/\s+/u).some((n) => /^p[lr]-/u.test(n)),
            own,
          ).toBe(false);
        }
  });

  it("Next's key is Space, the key the operators press (P5), in a 40 px room; Back's is ←, in 20", () => {
    const keyOf = (html: string, id: string) => {
      const at = html.indexOf(`data-testid="${id}"`);
      return /<kbd[^>]*>([^<]*)<\/kbd>/u.exec(html.slice(at, html.indexOf('</button>', at)))?.[1];
    };
    for (const html of [markup(), markup(false)]) {
      expect([keyOf(html, 'show-back'), keyOf(html, 'show-next')]).toEqual(['←', 'Space']);
      expect(balance(html, 'show-back', QUERIES[0]).keyWidth).toBe(20);
      expect(balance(html, 'show-next', QUERIES[0]).keyWidth).toBe(40);
    }
  });

  it('each has the room its words, chevron and key take, at the widths they show (P5)', () => {
    const html = markup();
    const needs = (id: string, query: string, chevron: boolean) => {
      const { start, end, gap, keyWidth } = balance(html, id, query);
      return (
        BORDERS +
        (start ?? Infinity) +
        (end ?? Infinity) +
        WORD +
        (gap ?? Infinity) +
        (keyWidth ?? Infinity) +
        (chevron ? (gap ?? Infinity) + CHEVRON : 0)
      );
    };
    const back = (row: number) => (row - 8) / 2.8;
    // Back with its chevron from 21.25rem; without it from 17.5rem, and with less padding under that, to the least row.
    expect(needs('show-back', QUERIES[0], true)).toBeLessThanOrEqual(back(21.25 * 16));
    expect(needs('show-back', QUERIES[0], false)).toBeLessThanOrEqual(back(17.5 * 16));
    expect(needs('show-back', QUERIES[1], false)).toBeLessThanOrEqual(back(LEAST_ROW));
    // Next always with its chevron, at the least row.
    for (const query of QUERIES)
      expect(needs('show-next', query, true)).toBeLessThanOrEqual(1.8 * back(LEAST_ROW));
    // Back's chevron leaves the row under 21.25rem.
    const chevron =
      /<button[^>]*data-testid="show-back"[^>]*>\s*<svg[^>]*class="([^"]*)"/u.exec(html)?.[1] ?? '';
    expect(chevron.split(/\s+/u)).toContain('@max-[21.25rem]/nextback:hidden');
  });

  it("a button's key keeps its 4 px margin unless the caller places the key itself", () => {
    const plain = renderToStaticMarkup(createElement(Button, { kbd: 'F9' }, 'Oops'));
    expect(has(classOf(/<kbd[^>]*>/u.exec(plain)?.[0] ?? ''), 'ml-1')).toBe(true);
    const placed = renderToStaticMarkup(createElement(Button, { kbd: '→', kbdClassName: 'w-5' }, 'Next'));
    const key = classOf(/<kbd[^>]*>/u.exec(placed)?.[0] ?? '');
    expect(has(key, 'ml-1')).toBe(false);
    expect(has(key, 'w-5')).toBe(true);
  });
});

/*
 * Oops's words centred too (alpha.27, the owner's "i still see a lot of UI mis-center in the app", 9 Dec; ui-live11's
 * audit: its see-through F9 kept its room after the words, "Oops" 15 px left of its middle). As Back's and Next's: the
 * key in a fixed room, no margin before it but the button's gap, and the same room again before the icon.
 */
describe("Oops's words in the middle of its button", () => {
  it("gives the key's room back at the start, so its icon and word are centred", () => {
    const { own, key } = button(oopsMarkup(), 'show-oops');
    const start = size(own, '', 'pl');
    const end = size(own, '', 'pr');
    const gap = size(own, '', 'gap');
    const keyWidth = size(key, '', 'w');
    expect(
      [start, end, gap, keyWidth].every((n) => n !== null),
      `${own} / ${key}`,
    ).toBe(true);
    expect(
      key.split(/\s+/u).some((n) => /(^|:)m[lrx]?-/u.test(n)),
      key,
    ).toBe(false);
    expect(start).toBe((end ?? 0) + (gap ?? 0) + (keyWidth ?? 0));
  });
});

/*
 * The row in line with LIVE's picture (alpha.27, the owner's review of 8 Dec, item 2: "align both buttons/next-preview/
 * Oops with the LIVE preview"): Back starts at the picture's left edge and Next ends at its right; LIVE's picture and the
 * lines under it have the same side padding (px-3), so their edges meet (the e2e specs measure them: look-depth,
 * video-cue-still).
 *
 * alpha.28 UI P5 (Direction A; the owner's "B, picture below", 11 Dec): Back and Next alone, Next 1.8 times as wide, in
 * Pro and Simple Mode alike; the next picture first on the line under them (Pro Mode's Up next line, in the line Oops
 * had; Simple Mode's words line), neither line taller than before; Oops beside the LIVE word.
 */
describe("Back and Next in line with LIVE's picture, the next picture under them, Oops beside the LIVE word", () => {
  /** Where the element whose test id this is opens, in the markup. */
  const at = (html: string, testId: string): number => {
    const i = html.indexOf(`data-testid="${testId}"`);
    if (i < 0) throw new Error(`Not drawn: ${testId}`);
    return i;
  };
  /** The opening tag of the div this test id is on or in. */
  const divOf = (html: string, testId: string): string => {
    const i = at(html, testId);
    const start = html.lastIndexOf('<div', i);
    return /^<div[^>]*>/u.exec(html.slice(start))?.[0] ?? '';
  };

  it('is Back and Next alone, Next 1.8 times as wide, in Pro and Simple Mode alike (P5)', () => {
    for (const [html, line] of [
      [markup(), 'up-next'],
      [markup(false), 'next-line'],
    ] as const) {
      const row = classOf(divOf(html, 'show-back'));
      expect(has(row, 'grid-cols-[minmax(0,1fr)_minmax(0,1.8fr)]'), row).toBe(true);
      // Its top 8 px (pt-2) as LIVE's block gives nothing, less what it gives where LIVE's room is short (p4i).
      expect(has(row, 'operator-next-actions') && has(row, '@container/nextback'), row).toBe(true);
      expect(here('arrangement-live.css')).toContain('gap: var(--room-gap, 8px);');
      expect(here('arrangement-live.css')).toContain(
        'padding: var(--room-gap, calc(0.5rem - var(--live-give-next, 0px))) var(--room-panel, 12px) 0;',
      );
      expect(at(html, 'show-back')).toBeLessThan(at(html, 'show-next'));
      // The next picture is the first thing on the line under the row.
      expect(at(html, 'show-next')).toBeLessThan(at(html, line));
      expect(html.indexOf('<span', at(html, line))).toBe(html.lastIndexOf('<span', at(html, 'next-up')));
      const own = classOf(divOf(html, line));
      expect(has(own, 'px-3'), own).toBe(true);
    }
  });

  it("keeps the next picture's size, 26 px high (16:9), and its words for screen readers", () => {
    for (const html of [markup(), markup(false)]) {
      const tag = /<span[^>]*data-testid="next-up"[^>]*>/u.exec(html)?.[0] ?? '';
      const own = classOf(tag);
      expect(has(own, 'h-6.5') && has(own, 'aspect-video') && has(own, 'shrink-0'), own).toBe(true);
      expect(tag).toMatch(/role="img"/u);
      expect(tag).toMatch(/aria-label="Next up: [^"]+"/u);
    }
    // Pro Mode's seen words say what the picture's name says: hidden from screen readers, so they are not read twice.
    expect(/<p[^>]*data-testid="up-next-words"[^>]*>/u.exec(markup())?.[0]).toMatch(/aria-hidden="true"/u);
  });

  it('is no taller than the line before it (P5: the block keeps its height for P4e)', () => {
    // Pro Mode: Up next's line is exactly Oops's line's 34 px (pt-1.5 and its 28 px button): h-8.5 with its 6 px over,
    // the picture (26) and the zoom's buttons and the ? (24) inside.
    const pro = classOf(divOf(markup(), 'up-next'));
    expect(
      ['flex', 'h-8.5', 'pt-1.5', 'items-center'].every((c) => has(pro, c)),
      pro,
    ).toBe(true);
    // Simple Mode (Codex's UI review of 11 Dec, P2): the words as they would lie at the line's whole width, before P5
    // (pt-1.5, text-sm, 20 px lines, break-words), drawn unseen as the line's ::before, set its height, so the line is
    // exactly as high as before for the same words; at least the picture's 26 px (one line). The seen words, beside the
    // picture, lie over it (absolute, inset-0) and keep to that height (overflow-hidden): narrower, they never grow it.
    // Their own box is the line's height too (self-stretch, overflow-hidden): what is not seen takes no room, so a check
    // for what lies over the words (missing-sound-file's music strip) measures only what is seen.
    const html = simpleMarkup();
    const line = divOf(html, 'next-line');
    const simple = classOf(line);
    expect(
      [
        'relative',
        'px-3',
        'text-sm',
        'min-h-6.5',
        'before:invisible',
        'before:block',
        'before:pt-1.5',
        'before:break-words',
        'before:content-[attr(data-words)]',
      ].every((c) => has(simple, c)),
      simple,
    ).toBe(true);
    expect(
      simple.split(/\s+/u).some((c) => /^(p[tby]?|h|max-h)-/u.test(c)),
      simple,
    ).toBe(false);
    expect(line).toContain(`data-words="${NOTHING_NEXT}"`);
    const over = classOf(
      /^<div[^>]*>/u.exec(html.slice(html.indexOf('>', html.indexOf('data-testid="next-line"')) + 1))?.[0] ??
        '',
    );
    expect(
      ['absolute', 'inset-0', 'overflow-hidden', 'flex', 'items-start', 'px-3'].every((c) => has(over, c)),
      over,
    ).toBe(true);
    const seen = classOf(/<p [^>]*data-testid="next-caption"[^>]*>/u.exec(html)?.[0] ?? '');
    expect(
      ['min-w-0', 'flex-1', 'self-stretch', 'overflow-hidden', 'pt-1.5', 'break-words'].every((c) =>
        has(seen, c),
      ),
      seen,
    ).toBe(true);
  });

  it("Simple Mode says the next words once to a screen reader, in the picture's name (Codex's review, P3)", () => {
    const html = simpleMarkup();
    const words = /<p [^>]*data-testid="next-caption"[^>]*>/u.exec(html)?.[0] ?? '';
    expect(words).toMatch(/aria-hidden="true"/u);
    expect(html).toContain(`aria-label="Next up: ${NOTHING_NEXT}"`);
    // next-caption is the words alone, as before P5 (the missing-file specs read its text whole): not the line, whose
    // picture has words of its own.
    expect(html).toMatch(new RegExp(`<p [^>]*data-testid="next-caption"[^>]*>${NOTHING_NEXT}</p>`, 'u'));
    expect(html).not.toMatch(/<div[^>]*data-testid="next-caption"/u);
    // The unseen copy is CSS's (::before, from data-words): no second text in the markup.
    expect(html.split(`>${NOTHING_NEXT}<`).length - 1).toBe(1);
  });

  it('says "Nothing next · Choose a row" when nothing follows, in Pro and Simple Mode (P5)', () => {
    expect(NOTHING_NEXT).toBe('Nothing next · Choose a row');
    const html = markup();
    const line = html.slice(at(html, 'up-next'));
    const words = /<p[^>]*data-testid="up-next-words"[^>]*>([\s\S]*?)<\/p>/u
      .exec(line)?.[1]
      ?.replace(/<[^>]*>/gu, '');
    expect(words).toBe(`Up next ${NOTHING_NEXT}`);
    expect(line).toContain(`aria-label="Next up: ${NOTHING_NEXT}"`);
    const simple = renderToStaticMarkup(
      createElement(NextBack, { platform: 'darwin', run: () => undefined, oops: false, caption: true }),
    );
    expect(simple).toContain(`>${NOTHING_NEXT}</p>`);
  });

  it('Oops: beside the LIVE word in the practice show (P5); with Back and Next in arranged Pro Mode (alpha.29)', () => {
    expect(markup()).not.toContain('show-oops');
    expect(markup(false)).not.toContain('show-oops');
    const preview = here('LivePreview.tsx');
    // In the LIVE word's line, at its end: after the word, Black-out and the ?, so the ? coming with Help (and Black-out)
    // never moves it (help-switch: nothing moves as Help turns on or off).
    const line = preview.slice(
      preview.indexOf('id="live-preview-title"'),
      preview.indexOf('data-testid="live-preview"'),
    );
    expect(line).toMatch(/\{blackout && <Badge[^}]*\}\s*\{help\.button\}\s*\{oops\}\s*<\/div>/u);
    // The practice show keeps Oops beside the LIVE word, as in alpha.28.
    expect(here('../practice/PracticeShow.tsx')).toMatch(
      /<LivePreview oops=\{<Oops platform=\{platform\} run=\{run\} \/>\} \/>/u,
    );
    // alpha.29 (owner-approved BUILD-SPEC: "Back · Next · Oops" under the program): Pro Mode's arranged LIVE gives
    // Oops to NextBack's arranged transport, and its LIVE picture carries none.
    const arranged = here('ArrangementLive.tsx');
    expect(arranged).toMatch(/program=\{<LivePreview \/>\}/u);
    expect(arranged).not.toMatch(/<LivePreview oops=/u);
    expect(arranged).toMatch(/<NextBack\s+platform=\{platform\}\s+run=\{run\}\s+arranged\b/u);
    expect(here('NextBack.tsx')).toMatch(
      /if \(arranged\)\s*return \(\s*<ArrangementTransport[^]*?oops=\{<Oops platform=\{platform\} run=\{run\} \/>\}/u,
    );
    expect(here('App.tsx')).not.toMatch(/<LivePreview oops=/u);
    // Oops there is 24 px high, as the ? beside it, so the LIVE word's line (h-6) never grows.
    expect(button(oopsMarkup(), 'show-oops').own.split(/\s+/u)).toContain('h-6');
  });
});
