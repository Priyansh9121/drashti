import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * The middle column's slide rows and the slide editor's canvas in every look (alpha.28 UI pass, P3; audit middle
 * M3–M9, J2, J5, E1, E2), read from the source as forced-colors.test.ts reads it: a state drawn in panel-2 or panel-3
 * alone does not show in White and its eight colour combos (one colour for all three), so each takes the look's state
 * colours. src/renderer/src/playlists/middle-states.test.ts reads rowClass and a row's trash; tests/e2e reads what the
 * window draws.
 */

const RENDERER = join(__dirname, '../renderer/src');
const read = (path: string): string => readFileSync(join(RENDERER, path), 'utf8');

describe('a slide row in an open playlist (audit middle M3–M8)', () => {
  const row = read('playlists/SlideRow.tsx');
  /** The class of the row's button, one string per state as SlideRow writes them. */
  const states = row.slice(
    row.indexOf("'group flex min-h-12"),
    row.indexOf('<span', row.indexOf("'group flex min-h-12")),
  );

  it('has no state drawn in a bare panel-2 or panel-3 (White draws those as its panel)', () => {
    for (const line of states.split('\n').filter((l) => /^\s*[?:]?\s*'/u.test(l)))
      expect(line, line.trim()).not.toMatch(/(?:hover:|active:|\s|')bg-panel-2(?:\s|')/u);
    expect(states).toContain("'border-warning bg-(--state-hover,var(--color-panel-2))'");
  });

  it('draws NEXT on its own wash, its edges inside the same 2 px box every row has (M4, M6)', () => {
    expect(states).toContain('bg-next-wash');
    expect(states).toMatch(/shadow-\[inset_3px_0_0_var\(--color-next\),inset_0_0_0_1px_/u);
    expect(states).not.toMatch(/'border-\[color-mix/u);
  });

  it('stands its number in the same column as a card’s, and nests its picture, not its number (M5)', () => {
    expect(row).toContain("'w-[33px] shrink-0 text-right text-xs tabular-nums'");
    expect(row).toContain('ml-(--slide-indent,0px)');
    // 27 px since the owner had the green and blue lines by the slides taken away (22 Dec 2026): the nesting alone says
    // whose slides they are.
    expect(read('playlists/OpenPlaylist.tsx')).toContain('[--slide-indent:27px]');
  });

  it('gives a slide’s group chip an edge, so it is a chip in White too (M3)', () => {
    expect(row).toMatch(
      /data-testid="slide-group"[\s\S]{0,400}shadow-\[inset_0_0_0_1px_var\(--color-line\)\]/u,
    );
  });

  // The art director (a28-design-type, ART-DIRECTION.md §7, from Codex's baseline): on White and its 8 combos panel-3 is
  // the panel, so the chip showed only its faint edge. Its ground is a resting row's --d-rest in every look and Layout;
  // its edge, corner, words and width as they were.
  it('grounds a slide’s group chip on a resting row’s --d-rest, never a bare panel-3', () => {
    const chip = /data-testid="slide-group"[\s\S]{0,400}?className="([^"]*)"/u.exec(row)?.[1] ?? '';
    expect(chip.split(' ')).toEqual([
      'max-w-[40%]',
      'shrink-0',
      'truncate',
      'rounded-sm',
      'bg-(--d-rest,var(--color-panel-3))',
      'px-1',
      'text-2xs',
      'font-bold',
      'text-muted',
      'shadow-[inset_0_0_0_1px_var(--color-line)]',
    ]);
  });

  it('marks where a slide lands with the one drop line, never a shadow of its own (J5)', () => {
    expect(row).not.toMatch(/shadow-\[0_-?2px_0_0_var\(--color-accent\)\]/u);
    expect(row).toContain("import '../ui/drop-line.css';");
  });
});

describe('a deck card’s trash in an open playlist (audit middle J2)', () => {
  it('is shown by the card alone, never by one of its slides', () => {
    expect(read('playlists/OpenPlaylist.tsx')).toMatch(/shownWith=\{CARD_UNDER_MOUSE\}/u);
  });
});

describe('the slides of a presentation not yet open (audit middle M9)', () => {
  it('dims at once, as a state: the slide grid has no fade', () => {
    const middle = read('operator/Middle.tsx');
    const grid = middle.slice(middle.lastIndexOf('<section', middle.indexOf('data-testid="slide-grid"')));
    expect(grid.slice(0, grid.indexOf('>'))).not.toContain('transition-opacity');
  });
});

describe('the slide editor’s canvas (audit middle E1, E2)', () => {
  const canvas = read('editor/Canvas.tsx');

  it('draws its rulers’ numbers in the look’s muted words (4.5:1), at 11 screen pixels', () => {
    expect(canvas).not.toContain('#c8d0e2');
    expect(canvas.match(/fill="var\(--color-muted\)"/gu)).toHaveLength(2);
    expect(canvas.match(/fontSize=\{11 \/ scale\}/gu)).toHaveLength(2);
  });

  it('draws a selection, its stems and a marquee in the selection colour, the accent being the focus ring’s', () => {
    expect(canvas).not.toContain('--color-accent');
    expect(canvas).toContain('var(--color-selection)');
  });
});

/*
 * Forced colours (Windows' contrast themes; codex-lead's Windows review of 8535a9a72): a mark drawn by its background
 * alone is repainted in the window's Canvas there and goes, unless it is taken out of the system's colouring. So each
 * mark P3 draws by a background (the editor's current-slide rail, the one drop line) keeps the system's Highlight
 * with forced-color-adjust: none, as ui/list-row-forced-colors.css does for a row's frame.
 */
describe('P3’s background-drawn marks in forced colours', () => {
  /** The declarations of the rule for this selector inside the sheet's forced-colours block. */
  const forced = (path: string, selector: string): string => {
    const sheet = read(path).replace(/\/\*[\s\S]*?\*\//gu, '');
    const block = sheet.slice(sheet.indexOf('@media (forced-colors: active)'));
    const at = block.indexOf(`${selector} {`);
    return at < 0 ? '' : block.slice(at, block.indexOf('}', at));
  };

  for (const [path, selector] of [
    ['editor/editor-looks.css', '[data-editor-slide][data-current]::before'],
    ['ui/drop-line.css', '[data-drop]::after'],
  ] as const)
    it(`keeps ${selector} in the system’s highlight (${path})`, () => {
      const rule = forced(path, selector);
      expect(rule).toMatch(/forced-color-adjust:\s*none;/u);
      expect(rule).toMatch(/background-color:\s*Highlight;/u);
    });
});

// The art director (ART-DIRECTION.md §7, 12 Dec 23:1x): in Rekha a title showing a name the operator typed is set in
// the words' face (Hind), not Montserrat, keeping its size, weight and Rekha's display tracking: the open playlist's
// (operator-fit.spec.ts:587 cut it by 3 px), the open presentation's and the slide editor's "Slides of “…”".
describe('a title that shows a typed name, in Rekha', () => {
  it.each([
    [
      'playlists/OpenPlaylist.tsx',
      "className={cx(\n              'flex-1 font-display text-base font-bold rekha:font-sans',\n              simple ? 'min-w-24 [overflow-wrap:anywhere]' : 'min-w-20 truncate',",
    ],
    [
      'operator/Middle.tsx',
      'className="min-w-24 flex-[1_1_6rem] font-display text-base font-bold xl:flex-[1_1_auto] rekha:font-sans"',
    ],
    [
      'editor/SlideEditor.tsx',
      'className="min-w-20 flex-[1_1_5rem] font-display text-sm font-bold rekha:font-sans"',
    ],
  ])('%s keeps the title face and its tracking, in Rekha the words’ face', (path, classes) => {
    expect(read(path)).toContain(classes);
  });
});
