import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * alpha.29 Pro: the playlists' column even at both ends, 8 px (the approved mock's list head, `.lhead` 8 px; the lead's
 * ruling of 16 Dec, option 2). The divider after the list keeps no 24 px empty end in the column. Its target, still
 * 24 px, straddles the line: 8 px back over the list, whose body ends 8 px short of the line with nothing to press or
 * scroll there (its scrollers' scrollbars off the line), and 16 px on, over the next slot's start, which keeps that
 * clear, so the middle gives up only 4 px (the lead's ruling of 16 Dec: option 2 in alpha.29). The list's parts give
 * up their own 8 px end, so they still read 8 px from the line; the banded strips and the sheets over the list reach
 * back over the 8 px, edge to edge as the mock's bands, what is on them still 8 px in (renderer/src/operator/
 * arrangement-list-inset.test.tsx marks the slots; tests/e2e/a29-left-even.spec.ts presses beside it). Read here, as
 * middle-words-contrast.test.ts reads the renderer's CSS. Not where the tool rail meets the line (R, T): the list keeps
 * the gutter there (the lead's ruling of 16 Dec).
 */
const operator = join(__dirname, '..', 'renderer', 'src', 'operator');
const strip = (name: string) => readFileSync(join(operator, name), 'utf8').replace(/\/\*[\s\S]*?\*\//gu, '');
const grid = strip('arrangement-grid.css');
const left = strip('arrangement-left.css');

/** A selector as written, whatever its line breaks (none just inside its brackets). */
const plain = (selector: string) =>
  selector.replace(/\s+/gu, ' ').replace(/\(\s/gu, '(').replace(/\s\)/gu, ')').trim();

/** The declarations of the one rule with exactly this selector. */
function rule(css: string, selector: string): Record<string, string> {
  const found = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/gu)].filter(
    (match) => plain(match[1] ?? '') === plain(selector),
  );
  expect(found, selector).toHaveLength(1);
  return Object.fromEntries(
    (found[0]?.[2] ?? '')
      .split(';')
      .map((decl) => decl.trim())
      .filter(Boolean)
      .map((decl) => {
        const at = decl.indexOf(':');
        return [decl.slice(0, at).trim(), decl.slice(at + 1).trim()];
      }),
  );
}
const px = (value: string | undefined) => {
  if (value === '0') return 0;
  const n = /^(-?\d+(?:\.\d+)?)px$/u.exec(value ?? '')?.[1];
  if (n === undefined) throw new Error(`not px: ${String(value)}`);
  return Number(n);
};

const ARRANGED = ".arrangement-grid[data-arrangement-resizable='true']";
const TARGET = '.arrangement-divider[data-arrangement-past-line] .splitter-column-target';

const BODY = '[data-arrangement-before-line] .arrangement-list-column';

describe('the playlists’ column, even at both ends in Pro', () => {
  const head = rule(left, '.arrangement-list-head');
  const headPadding = head['padding']?.replace(/^var\(--room-list-head-pad, (.*)\)$/u, '$1');
  const inset = px(headPadding?.split(/\s+/u)[1]);
  const target = rule(grid, TARGET);
  const reach = 0 - px(target['margin-inline-start']) || 0;
  const width = px(target['width']);

  it('the list head is 8 px in at both ends, the mock’s', () => {
    expect(head['padding']).toBe('var(--room-list-head-pad, 4px 8px)');
    expect(headPadding).toBe('4px 8px');
    expect(inset).toBe(8);
  });

  it('the divider after the list keeps a 24 px target that straddles its line, 8 px back over the list', () => {
    expect(width).toBe(24);
    expect(reach).toBe(inset);
    // Its line on the divider's own pixel, as before: 0.5 px past the reach, the 1 px line centred there.
    expect(rule(grid, `${TARGET} > span`)).toEqual({ left: `${String(reach + 0.5)}px` });
  });

  it('the slot after the divider keeps its start clear for the rest of the target: the middle gives up 4 px', () => {
    // The next slot's own first control is 12 px in (SC-RUN1's probe of every arrangement at 82cb90494d); 4 px more
    // makes 16, where the target ends.
    const start = px(rule(grid, `${ARRANGED} [data-arrangement-after-list]`)['padding-inline-start']);
    expect(12 + start).toBe(width - reach);
    expect(start).toBe(4);
    // Big live's and Video watch's filmstrip starts 8 px into its slot (arrangement-playlists.css): after the list, 12,
    // so its first slide is past the target too, and so is a slide brought into view.
    expect(
      rule(
        grid,
        `${ARRANGED}:is([data-arrangement='big-live'], [data-arrangement='video-watch']) [data-arrangement-after-list] [data-playlist-filmstrip='compact'] :is([data-testid='slide-list'], [data-testid='slide-rows'])`,
      ),
    ).toEqual({ 'padding-inline-start': '12px', 'scroll-padding-inline-start': '12px' });
  });

  it('the list’s body ends where the target begins, and its parts give up their own end, still 8 px from the line', () => {
    expect(rule(left, `${BODY} > [data-left-column]`)).toEqual({
      'padding-inline-end': `${String(reach)}px`,
    });
    // The head, the playlists, the empty list's note, the open playlist's rows, the folders and the library's rows:
    // their own end follows the approved Console room; the body's 8 px still clears the divider.
    expect(
      rule(
        left,
        `${BODY} :is(.arrangement-list-head, [data-testid='playlist-tree'], .playlist-empty, [data-testid='playlist-folders'] > ul, [data-testid='library-drop'] > div)`,
      ),
    ).toEqual({
      'padding-inline-start': 'var(--room-panel, 8px)',
      'padding-inline-end': 'calc(var(--room-panel, 8px) - 8px)',
    });
    expect(rule(left, `${BODY} .arrangement-playlist-queue li > button`)).toEqual({
      'padding-inline-end': '0',
    });
    // Keep the actual 8 px drag-to-choose strip inside the list at its start (owner D2 repair). At its end the list
    // reaches its panel's edge and no further (alpha.31: 8 px there made the panel scroll sideways in a small window),
    // so what it reaches is exactly the panel's own end, and its rows end where every other row does.
    expect(rule(left, `${BODY} [data-testid='presentation-list']`)).toEqual({
      'margin-inline': '-8px calc(8px - var(--room-panel, 8px))',
      '--presentation-row-end': 'calc(var(--room-panel, 8px) - 8px)',
      '--presentation-row-start': '8px',
    });
  });

  it('a row that runs to its scroller’s end keeps its keyboard ring inside it, whole, as LIVE’s does', () => {
    // The window's ring is 2 px wide and 2 px out (app.css): at a scroller's end it lost its 4 px end side (sc-specs3's
    // C027, 16 Dec). 2 px in, the whole of it is the row's own, its ground the row's (the lead's ruling).
    const app = readFileSync(join(__dirname, '..', 'renderer', 'src', 'styles', 'app.css'), 'utf8');
    expect(app).toMatch(
      /:focus-visible \{\s*outline: 2px solid var\(--color-accent\);\s*outline-offset: 2px;/u,
    );
    expect(
      rule(
        left,
        `${BODY} :is([data-testid='playlist-tree'], .playlist-empty, [data-testid='playlist-folders'] > ul, [data-testid='presentation-list']) :focus-visible`,
      ),
    ).toEqual({ 'outline-offset': '-2px' });
    // The open playlist's queue rows run their scroller's whole width in every arrangement, R, T and D too.
    expect(rule(left, '.arrangement-playlist-queue :focus-visible')).toEqual({ 'outline-offset': '-2px' });
  });

  it('the banded strips and the sheets over the list reach back over the body’s end, edge to edge, what is on them 8 px in', () => {
    // The playlists', the Library sheet's, the folders' and the Sabha flow's strips, and the open playlist's band:
    // each its column's own, in no scroller.
    expect(
      rule(
        left,
        `${BODY} :is([data-testid='playlists'], [data-testid='library-sheet'], [data-testid='playlist-folders'], [data-testid='sabha-flow']) > [data-strip], ${BODY} .arrangement-list-band`,
      ),
    ).toEqual({
      'margin-inline-end': `-${String(reach)}px`,
    });
    expect(rule(left, `${BODY} :is([data-testid='library-sheet'], [data-testid='sabha-flow'])`)).toEqual({
      'inset-inline-end': `-${String(reach)}px`,
      'padding-inline-end': `${String(reach)}px`,
    });
    // The Sabha flow's strip keeps 6 px of its own elsewhere; here 8, its Close button clear of the target.
    expect(rule(left, `${BODY} [data-testid='sabha-flow'] > header[data-strip]`)).toEqual({
      'padding-inline': 'var(--room-panel, 8px)',
    });
    // The folders' own line under their strip, edge to edge; its splitter's box stays in the body.
    expect(rule(left, `${BODY} [role='separator'][aria-orientation='horizontal'] > span`)).toEqual({
      'inset-inline-end': `-${String(reach)}px`,
    });
  });

  it('a divider one pixel back keeps a 24 px target in the column before’s empty 24 px, its line its last pixel', () => {
    expect(rule(grid, '.arrangement-divider[data-arrangement-line-back] .splitter-column-target')).toEqual({
      width: '24px',
      'margin-inline-start': '-23px',
    });
    // Its line stays the target's last pixel, the divider's own (ui/splitter-targets.css): no rule of its own here.
    expect(grid).not.toMatch(/data-arrangement-line-back\][^{]*> span/u);
  });

  it('no gutter rule of the list’s or the rail’s own: the end one only, which the list keeps beside the rail alone', () => {
    expect(rule(grid, `${ARRANGED} [data-arrangement-gutter='end']`)).toEqual({
      'padding-inline-end': '24px',
    });
    expect(grid).not.toMatch(/\[data-arrangement-slot='left'\][^{]*\{[^}]*padding-inline/u);
    // Nor does the rail take any room of its own for it.
    expect(grid).not.toMatch(/\[data-arrangement-slot='rail'\][^{]*\{[^}]*padding-inline/u);
  });
});
