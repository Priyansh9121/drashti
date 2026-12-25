import { describe, expect, it, vi } from 'vitest';
import { copyCanvases, FRAME_DROPS, inCopy, LOOK_KEYS, sharedCorners } from '../movement/motion';

/*
 * Lead 2's item 3 for alpha.24 (the release lead's yes): a leaving copy (ui/movement/motion.ts, leave) draws in the window's look,
 * not only its colours. B · Depth's rules (styles/look-depth.css) key on <html>'s attributes
 * (`:root[data-window-look='depth']`, `[data-base]`) and on the columns, zones and rows the copied thing sat in
 * (`[data-zone]`, `[data-testid='live-rest'] > div > *`), none of which a shadow root's rules can see: in Depth a fold's
 * copy showed flat buttons with 8 px corners and an edge, and square corners on the rounded row, for its 0.19 s (lead 2's
 * hands-on pass of uilook, row 28). The copy's host carries what the looks key on, its rules take <html>'s part as the
 * host's, and it is drawn inside a frame of the node's ancestors that draws nothing. The styles' own guards (every key
 * Depth uses, nothing moving): tests/rules/look/colours-and-movement/copy-look-styles.test.ts.
 */

describe('a leaving copy’s host carries what the window’s looks key on', () => {
  it('B · Depth’s, its base, and the buttons’ keys hidden while Help is off', () => {
    // The appearance itself, and what every Layout's rules key on (alpha.28 UI pass, styles/layouts.css).
    expect([...LOOK_KEYS].sort()).toEqual([
      'data-appearance',
      'data-arrangement',
      'data-base',
      // Keys of the window's own tone, or of another (alpha.31, styles/glass-material.css).
      'data-key-tone',
      'data-keys-hidden',
      'data-layout',
      // Glass, or metal as before (alpha.31, styles/glass-material.css).
      'data-material',
      'data-window-look',
    ]);
  });
});

describe('a copy’s frame draws nothing of its own', () => {
  it('carries none of its ancestors’ ids, classes or styles', () => {
    for (const a of ['id', 'class', 'style']) expect(FRAME_DROPS, a).toContain(a);
  });
});

describe('a copy’s styles see <html>’s part of a look’s rules as their host’s', () => {
  it('takes a look’s <html> part as the host’s, as the browser writes it and as the source does', () => {
    expect(inCopy(':root[data-window-look="depth"] [data-zone="left"] [data-variant]')).toBe(
      ':host([data-window-look="depth"]) [data-zone="left"] [data-variant]',
    );
    expect(inCopy(":root[data-window-look='depth'][data-base='dark'] :is(body, [data-zone])")).toBe(
      ":host([data-window-look='depth'][data-base='dark']) :is(body, [data-zone])",
    );
    expect(inCopy(':root[data-arrangement="console"][data-window-look="depth"] .panel')).toBe(
      ':host([data-arrangement="console"][data-window-look="depth"]) .panel',
    );
    expect(inCopy(':root[data-base="light"]')).toBe(':host([data-base="light"])');
    expect(inCopy(':root[data-window-look="depth"], :root[data-base] > .x')).toBe(
      ':host([data-window-look="depth"]), :host([data-base]) > .x',
    );
  });

  it('leaves as it is every <html> part that names the interface motion, or more than attributes', () => {
    for (const sel of [
      ':root[data-interface-motion="lively"][data-chip="yes"] [data-lively="open"]',
      ':root[data-opened][data-chip="yes"] [data-variant]:not([data-show-control])',
      ':root[data-window-look="depth"][data-chip="yes"] .x',
      ':root',
      ':root .x',
      ':root:not([data-base]) .x',
      ':root[data-base="light"]:hover',
      ':root[data-base="light"]::after',
      '.a:root[data-base="light"]',
      ':where(:root[data-base="light"]) .x',
      '.a:root-ish',
    ])
      expect(inCopy(sel), sel).toBe(sel);
  });

  it('names a test id as the copy and its frame carry it, never inside a class name', () => {
    expect(inCopy(':root[data-window-look="depth"] [data-testid="live-rest"] > div > *')).toBe(
      ':host([data-window-look="depth"]) [data-copy-testid="live-rest"] > div > *',
    );
    expect(inCopy('[data-testid] .x, [ data-testid^="section-"]')).toBe(
      '[data-copy-testid] .x, [ data-copy-testid^="section-"]',
    );
    expect(inCopy('.\\[\\&_\\[data-testid\\=x\\]\\]\\:p-1 [data-testid="x"]')).toBe(
      '.\\[\\&_\\[data-testid\\=x\\]\\]\\:p-1 [data-copy-testid="x"]',
    );
    expect(inCopy('[data-testidx="y"]')).toBe('[data-testidx="y"]');
  });

  it('still keeps no :host part of the page’s own selectors', () => {
    expect(inCopy(':root, :host')).toBe(':root');
    expect(inCopy(':host')).toBe(':not(*)');
  });
});

describe('a fold’s copy has the corners of the row it folds out of', () => {
  const ROW = { top: 300, right: 1000, bottom: 420, left: 624 };
  const RADII = { topLeft: '8px', topRight: '8px', bottomRight: '8px', bottomLeft: '8px' };

  it('takes the row’s bottom corners where its insides meet them', () => {
    expect(sharedCorners({ top: 336, right: 1000, bottom: 420, left: 624 }, ROW, RADII)).toEqual({
      topLeft: '',
      topRight: '',
      bottomRight: '8px',
      bottomLeft: '8px',
    });
  });

  it('within a pixel, and all four for the whole row', () => {
    const whole = { top: 300.5, right: 999.2, bottom: 420.9, left: 624.4 };
    expect(sharedCorners(whole, ROW, RADII)).toEqual(RADII);
  });

  it('none where it meets no corner of the row', () => {
    expect(sharedCorners({ top: 336, right: 990, bottom: 400, left: 634 }, ROW, RADII)).toEqual({
      topLeft: '',
      topRight: '',
      bottomRight: '',
      bottomLeft: '',
    });
  });

  it('each corner its own radius', () => {
    const radii = { topLeft: '1px', topRight: '2px', bottomRight: '3px 4px', bottomLeft: '0px' };
    expect(sharedCorners({ top: 360, right: 1000, bottom: 420, left: 700 }, ROW, radii)).toEqual({
      topLeft: '',
      topRight: '',
      bottomRight: '3px 4px',
      bottomLeft: '',
    });
  });
});

/*
 * Lead 2's item 12 for alpha.24 (the release lead's review of uimotion, a NIT): a copy is made by cloneNode, which copies
 * a canvas's size but not what is drawn on it, so a fold's copy showed level meters and pictures blank for its 0.2 s.
 * Each copied canvas takes its original's picture, once, as it is.
 */
describe('a copy’s canvases show what their originals show', () => {
  const original = (width = 8, height = 8) => ({ localName: 'canvas', width, height }) as unknown as Element;
  const copied = (draw = vi.fn()) => ({ localName: 'canvas', getContext: () => ({ drawImage: draw }) });

  it('draws each original canvas on its copy, at its place in both lists', () => {
    const from = original();
    const draw = vi.fn();
    const other = { localName: 'div' } as unknown as Element;
    expect(copyCanvases([other, from], [other, copied(draw) as unknown as Element])).toBe(1);
    expect(draw).toHaveBeenCalledWith(from, 0, 0);
  });

  it('leaves alone what is not a canvas, an empty canvas, and one that cannot be read (a canvas a worker draws)', () => {
    const draw = vi.fn();
    const div = { localName: 'div' } as unknown as Element;
    expect(copyCanvases([div], [copied(draw) as unknown as Element])).toBe(0);
    expect(copyCanvases([original(0, 8)], [copied(draw) as unknown as Element])).toBe(0);
    expect(draw).not.toHaveBeenCalled();
    const refused = copied(
      vi.fn(() => {
        throw new DOMException('detached', 'InvalidStateError');
      }),
    );
    expect(copyCanvases([original()], [refused as unknown as Element])).toBe(0);
  });
});

describe('approved Console paint in a leaving copy', () => {
  it('translates only the exact authored html Console root', () => {
    const selector =
      "html[data-arrangement='console'][data-window-look='depth'][data-appearance] [data-zone] [data-variant='primary']:not(:disabled):hover";
    expect(inCopy(selector)).toBe(
      ":host([data-arrangement='console'][data-window-look='depth'][data-appearance]) [data-zone] [data-variant='primary']:not(:disabled):hover",
    );
    expect(inCopy('html[data-arrangement="console"][data-appearance] [data-header]')).toBe(
      ':host([data-arrangement="console"][data-appearance]) [data-header]',
    );
  });
  it('never adopts motion, another arrangement or extra root conditions through the Console path', () => {
    for (const selector of [
      "html[data-arrangement='night'][data-window-look='depth'][data-appearance] .x",
      "html[data-arrangement='console'][data-window-look='depth'][data-chip='yes'][data-appearance] .x",
      "html[data-arrangement='console'][data-window-look='depth'][data-appearance][data-interface-motion='lively'] .x",
      "html[data-arrangement='console'][data-window-look='depth'][data-appearance]:hover .x",
      "html[data-arrangement='console'][data-window-look='depth'][data-appearance]:is([data-interface-motion='calm'], [data-interface-motion='lively']) [data-variant='primary']",
      ":where(html[data-arrangement='console'][data-window-look='depth'][data-appearance]) .x",
    ])
      expect(inCopy(selector), selector).toBe(selector);
  });
});
