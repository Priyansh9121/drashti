import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ArrowUpRight, PictureInPicture2 } from '../ui/drawing/icons';
import * as layerBarModule from './live/LayerBar';
import { LayerBar } from './live/LayerBar';

/*
 * The bar along the bottom keeps only what clears the screens, plus Lower Thirds as a marked opener (alpha.28, P7 of
 * the ui29 audit, R9: the openers had looked exactly like the clears beside them, though one opens a studio and the
 * others take something off the screens). Picture in Picture left it: it lives in the top bar alone, opening its own
 * window (the owner, 10 Dec: "a button in the top bar only"; P8). Lower Thirds stands after a divider, plain (no edge,
 * no fill, the muted words) with ↗ after its words, as the top bar's windows are marked. Pro Mode's only: Simple Mode
 * has it not. Before alpha.28 (alpha.27, the owner's review of 8 Dec, items 11 and 12) Picture in Picture sat beside it,
 * opening its panel or taking the box off.
 */

const bar = (simple = false): string =>
  renderToStaticMarkup(createElement(LayerBar, { platform: 'darwin', run: () => undefined, simple }));

/** The opening tag of the element with this test id, whatever the order of its attributes. */
const opening = (markup: string, testId: string): string => {
  const tag = new RegExp(`<[^>]*data-testid="${testId}"[^>]*>`, 'u').exec(markup)?.[0];
  if (!tag) throw new Error(`Not drawn: ${testId}`);
  return tag;
};

/** What is inside the button with this test id, as markup (up to its closing tag). */
const inside = (markup: string, testId: string): string => {
  const start = markup.indexOf(opening(markup, testId));
  return markup.slice(start, markup.indexOf('</button>', start));
};
/** Its words as read and copied: the text inside it, tags taken out. */
const textOf = (markup: string): string => markup.replace(/<[^>]*>/gu, '');
/** Each line its words take below 1280 px (OpenerLook: a span shown as a block there), as written. */
const linesOf = (markup: string): string[] =>
  [...markup.matchAll(/<span class="max-\[1280px\]:block(?: max-\[1025px\]:hidden)?">([^<]*)<\/span>/gu)].map(
    (m) => m[1] ?? '',
  );
/** Its short name at 1024 px and narrower (alpha.28; OpenerLook's `short`), if it has one. */
const shortOf = (markup: string): string | undefined =>
  /<span class="hidden max-\[1025px\]:inline">([^<]*)<\/span>/u.exec(markup)?.[1];
const classOf = (tag: string): string[] => (/\sclass="([^"]*)"/u.exec(tag)?.[1] ?? '').split(/\s+/u);
/** An icon's drawing (its paths, without its own svg tag), to find it in the bar's markup. */
const drawingOf = (icon: typeof ArrowUpRight): string => {
  const svg = renderToStaticMarkup(createElement(icon));
  return svg.slice(svg.indexOf('>') + 1, svg.lastIndexOf('</svg>'));
};

describe('Lower Thirds in the bar along the bottom, and no Picture in Picture there (alpha.28 P7)', () => {
  it('Pro Mode has Lower Thirds after the clears and a divider, before the covers; Simple Mode has it not', () => {
    const pro = bar();
    expect(opening(pro, 'bar-lower-thirds')).toContain('aria-label="Lower Thirds"');
    const order = [
      'data-clear-room="messages"',
      'data-bar-divider=""',
      'data-testid="bar-lower-thirds"',
      'data-testid="wallpaper-button"',
    ];
    const at = order.map((mark) => pro.indexOf(mark));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    // The divider: a line, nothing to read or press (22 px tall, as the bar's mock-up draws it).
    const divider = /<span[^>]*data-bar-divider=""[^>]*>/u.exec(pro)?.[0] ?? '';
    expect(divider).toContain('aria-hidden="true"');
    expect(classOf(divider)).toEqual(expect.arrayContaining(['w-px', 'h-5.5', 'bg-line', 'shrink-0']));
    const simple = bar(true);
    expect(simple).not.toContain('bar-lower-thirds');
    expect(simple).not.toContain('data-bar-divider');
  });

  it('Picture in Picture is not in the bar at all: no button, room, group, words or icon of it', () => {
    for (const simple of [false, true]) {
      const markup = bar(simple);
      expect(markup).not.toContain('bar-pip');
      expect(markup).not.toContain('data-bar-room="pip"');
      expect(markup).not.toMatch(/Picture in Picture|Take off Picture/u);
      expect(markup).not.toContain(drawingOf(PictureInPicture2));
    }
    // Nor its button for a test to draw.
    expect(Object.keys(layerBarModule)).not.toContain('PipOpenerButton');
    expect(Object.keys(layerBarModule)).not.toContain('PIP_SHORT');
  });

  it('Lower Thirds is marked as an opener: ↗ after its words, plain (no edge, no fill, muted words), not a clear’s or a cover’s look', () => {
    const markup = bar();
    const tag = opening(markup, 'bar-lower-thirds');
    expect(tag).toContain('data-opener=""');
    const own = classOf(tag);
    expect(own).toEqual(expect.arrayContaining(['border-transparent', 'bg-transparent', 'text-muted']));
    // A cover's off look (border-field, text-faint) and a clear's (border-layer-edge, border-live-edge) are not its.
    for (const name of ['border-field', 'text-faint', 'border-layer-edge', 'border-live-edge', 'bg-layer'])
      expect(own, name).not.toContain(name);
    // No look changes while the pointer rests on it, as the bar's other buttons (alpha.24, the a25 list's item 28).
    expect(own.some((n) => n.startsWith('hover:'))).toBe(false);
    // ↗ once, after its words, at every width, for the eye only.
    const body = inside(markup, 'bar-lower-thirds');
    const arrows = [...body.matchAll(/<svg[^>]*data-opens-window=""[^>]*>/gu)].map((m) => m[0]);
    expect(arrows).toHaveLength(1);
    const arrow = arrows[0] ?? '';
    expect(arrow).toContain('aria-hidden="true"');
    // It is the ↗ drawn (ArrowUpRight), not another shape.
    expect(
      body.slice(body.indexOf(arrow) + arrow.length).startsWith(`${drawingOf(ArrowUpRight)}</svg>`),
    ).toBe(true);
    expect(arrow).not.toContain('max-[1280px]:hidden');
    expect(arrow).not.toContain('max-[1025px]');
    expect(body.indexOf(arrow)).toBeGreaterThan(body.lastIndexOf('Thirds</span>'));
    // Its name stays its own: the ↗ is not read out.
    expect(tag).toContain('aria-label="Lower Thirds"');
  });

  it('shows its words at every width (alpha.27, the owner: "full name rather than just symbols"): two lines in small type and no icon below 1280 px, its icon and one line from 1280 px', () => {
    const markup = bar();
    const tag = opening(markup, 'bar-lower-thirds');
    const own = inside(markup, 'bar-lower-thirds');
    // The bar's 32 px tall, no longer a 32 px square with its words for screen readers only.
    expect(tag).toContain('h-8');
    expect(tag).not.toContain('w-8');
    expect(tag).toContain('max-[1280px]:px-1');
    expect(own).not.toContain('sr-only');
    // Its words in sight at every width: small type, a line each, below 1280 px; read and copied as one line.
    expect(own).toMatch(
      /<span data-console-label30="" data-console-motion-paint30="" class="[^"]*max-\[1280px\]:text-xs[^"]*max-\[1280px\]:leading-3\.5/u,
    );
    expect(linesOf(own)).toEqual(['Lower', ' Thirds']);
    expect(textOf(own)).toBe(`Lower Thirds${shortOf(own) ?? ''}`);
    // Its own icon from 1280 px only (the ↗ is at every width).
    expect(own).toMatch(/<svg[^>]*class="[^"]*max-\[1280px\]:hidden/u);
    expect(`${tag}${own}`).not.toContain('1440');
  });

  it('at 1024 px and narrower it shows a short name on one line, a word of its name (alpha.28, the owner on 10 Dec)', () => {
    const own = inside(bar(), 'bar-lower-thirds');
    expect(shortOf(own)).toBe('Thirds');
    for (const line of own.matchAll(/<span class="(max-\[1280px\]:block[^"]*)">/gu))
      expect(line[1]?.split(' ')).toContain('max-[1025px]:hidden');
    // Its name for screen readers and voice control is the whole name, and holds the word seen (WCAG 2.5.3).
    expect(opening(bar(), 'bar-lower-thirds')).toContain('aria-label="Lower Thirds"');
  });

  it('the bar keeps 6 px at its start and 12 px at its end (alpha.28 P7: Black-out no longer meets the window’s corner)', () => {
    for (const simple of [false, true]) {
      const section = /<section[^>]*aria-label="Show controls"[^>]*>/u.exec(bar(simple))?.[0] ?? '';
      expect(classOf(section)).toEqual(expect.arrayContaining(['pl-1.5', 'pr-3']));
      expect(classOf(section)).not.toContain('px-1.5');
    }
  });
});

// The operator window's own files, as text (a renderer test reads no files: Vite hands them over).
const operatorSources = import.meta.glob<string>(
  ['./**/*.tsx', './**/*.ts', '!./**/*.test.ts', '!./**/*.test.tsx'],
  {
    query: '?raw',
    import: 'default',
    eager: true,
  },
);

describe('one Take off Picture in Picture in the operator window (rc1 join of rev8-layout and rev8-pip-library)', () => {
  it('only pip-store sends hidePip; the bar along the bottom neither takes the box off nor reads it any more', () => {
    const senders = Object.entries(operatorSources)
      .filter(([, text]) => /type:\s*'hidePip'/u.test(text))
      .map(([file]) => file);
    expect(senders).toEqual(['./pip/pip-store.ts']);
    const layerBar = operatorSources['./live/LayerBar.tsx'] ?? '';
    expect(layerBar).not.toMatch(/takeOffPip|usePipBox|openPip|PictureInPicture2/u);
  });
});
