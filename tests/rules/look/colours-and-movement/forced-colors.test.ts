import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * Windows' contrast themes (forced colours) for the shared controls whose state a background alone drew (the
 * splitter's line is splitter-contrast.test.ts). The system paints every background in the theme's Canvas, so each
 * control's forced-colours sheet takes those marks out of that (forced-color-adjust: none) and paints them in the
 * theme's own colours, the system colours alone. Read here from the source, as splitter-contrast.test.ts reads
 * splitter-forced-colors.css; tests/e2e/access-for-all/a11y-gaps.spec.ts reads what the window draws.
 */

const RENDERER = join(__dirname, '../../../../src/renderer/src');
const read = (path: string): string => {
  const file = join(RENDERER, path);
  return existsSync(file) ? readFileSync(file, 'utf8') : '';
};

type Rules = { selector: string; decls: Record<string, string> }[];

const OUTER = '@media (forced-colors: active)';
/** The rules inside a sheet's one forced-colours block, or none when the sheet is not that block alone. */
function forcedRules(path: string): Rules {
  const sheet = read(path)
    .replace(/\/\*[\s\S]*?\*\//gu, '')
    .trim();
  if (!sheet.startsWith(OUTER) || !sheet.endsWith('}')) return [];
  const inner = sheet.slice(sheet.indexOf('{') + 1, -1);
  return [...inner.matchAll(/([^{}]+)\{([^{}]*)\}/gu)].map((m) => ({
    selector: (m[1] ?? '').trim().replace(/\s+/gu, ' '),
    decls: Object.fromEntries(
      (m[2] ?? '')
        .split(';')
        .map((d) => d.trim())
        .filter((d) => d !== '')
        .map((d): [string, string] => [
          d.slice(0, d.indexOf(':')).trim(),
          d.slice(d.indexOf(':') + 1).trim(),
        ]),
    ),
  }));
}

/** What one selector declares, its rules in order. */
function block(rules: Rules, selector: string): Record<string, string> {
  const declared: Record<string, string> = {};
  for (const r of rules) if (r.selector === selector) Object.assign(declared, r.decls);
  return declared;
}

// CSS Color 4's system colours: what a contrast theme sets and the system keeps.
const SYSTEM = new Set(
  [
    'AccentColor',
    'AccentColorText',
    'ActiveText',
    'ButtonBorder',
    'ButtonFace',
    'ButtonText',
    'Canvas',
    'CanvasText',
    'Field',
    'FieldText',
    'GrayText',
    'Highlight',
    'HighlightText',
    'LinkText',
    'Mark',
    'MarkText',
    'SelectedItem',
    'SelectedItemText',
    'VisitedText',
  ].map((name) => name.toLowerCase()),
);

/** The declarations that carry a colour (or none); the colour is the value's last word (`1px solid CanvasText`). */
const COLOURED = new Set([
  'background-color',
  'color',
  'fill',
  'stroke',
  'outline',
  'outline-color',
  'border',
  'border-color',
  'box-shadow',
]);
const colourOf = (value: string): string => value.split(/\s+/u).at(-1) ?? '';

/**
 * The checks every sheet shares: its component loads it (as Splitter.tsx loads its own), it lies outside any cascade
 * layer (so it wins over the Tailwind utilities that paint the control), it is one forced-colours block, and every
 * colour in it is a system colour.
 */
function sheetChecks(component: string, sheet: string, rules: Rules): void {
  const name = sheet.split('/').at(-1) ?? sheet;
  it(`${component} loads ${name}, outside any cascade layer, in system colours alone`, () => {
    expect(read(component)).toMatch(new RegExp(`^import '\\./${name.replace(/\./gu, '\\.')}';$`, 'mu'));
    expect(read(sheet)).not.toMatch(/@layer/u);
    expect(rules.length, 'one forced-colours block of rules').toBeGreaterThan(0);
    const wrong = rules.flatMap((r) =>
      Object.entries(r.decls)
        .filter(([property, value]) => COLOURED.has(property) && value !== 'none')
        .filter(([, value]) => !SYSTEM.has(colourOf(value).toLowerCase()))
        .map(([property, value]) => `${r.selector} { ${property}: ${value} }`),
    );
    expect(wrong).toEqual([]);
  });
}

/*
 * F5 · Progress: the track was a background and the fill another, no edge, so the whole bar went (its value reached a
 * screen reader alone). In forced colours the track has an edge in the theme's text colour and the fill is the
 * theme's highlight, kept out of the Canvas.
 */
/*
 * Words on the theme's highlight (alpha.31): the system lays the theme's ground (a "backplate") behind words it colours
 * itself, so HighlightText on a highlight left to it was white on white: the playlist's row on the screens and the lit
 * Wallpaper had no words at all. Whatever says HighlightText leaves the system's colouring.
 */
describe('words on the highlight in forced colours', () => {
  const said = /(?<![-\w])color:\s*HighlightText/u;
  const sheets = readdirSync(RENDERER, { recursive: true, encoding: 'utf8' }).filter(
    (path) => path.endsWith('.css') && said.test(read(path)),
  );
  it('leave the system’s colouring, wherever they are', () => {
    expect(sheets.length).toBeGreaterThan(2);
    for (const path of sheets) {
      const sheet = read(path).replace(/\/\*[\s\S]*?\*\//gu, '');
      for (const found of sheet.matchAll(new RegExp(said, 'gu'))) {
        // Its rule, or the rule that rule stands in: back to where the nearest one inside the @media starts.
        const before = sheet.slice(Math.max(0, sheet.lastIndexOf('\n  }', found.index)), found.index + 200);
        expect(before, `${path}: ${found[0]}`).toContain('forced-color-adjust: none');
      }
    }
  });

  it('keep the keyboard’s ring seen: the lit Wallpaper’s lies outside it, on the window’s ground, so in its words’ colour', () => {
    const sheet = read('wallpapers/wallpaper-row.css').replace(/\/\*[\s\S]*?\*\//gu, '');
    const lit = /\.arrangement-wallpaper-main\[data-lit='true'\] \{\s*forced-color-adjust: none;[^}&]*/u.exec(
      sheet,
    )?.[0];
    expect(lit).toContain('outline-color: ButtonText;');
  });
});

/*
 * What alpha.31 draws on a ground of its own: the system takes that ground and leaves a drawing (SVG) its colours, so the
 * four-colour switch's signs and the chosen slide change's tick could be black on black or white on white, and the colours
 * to make a background in were empty rings.
 */
describe('drawings and colours that lose their ground in forced colours (alpha.31)', () => {
  const forced = (path: string): string =>
    read(path)
      .replace(/\/\*[\s\S]*?\*\//gu, '')
      .split('@media (forced-colors: active) {')
      .slice(1)
      .map((block) => block.slice(0, block.indexOf('\n}')).replace(/\s+/gu, ' '))
      .join(' ');

  it('the four-colour switch: its plain key has an edge, its signs the theme’s words’ colour, those on glass their own', () => {
    const day = forced('ui/switches/day-switch.css');
    expect(day).toContain('--day-plain-ink: CanvasText;');
    expect(day).toContain('--day-bead: CanvasText;');
    expect(day).toContain("[data-day-part='plain'] { border: 1px solid CanvasText; }");
    expect(day).toContain("[data-day-part='far'], [data-day-part='bead']) { forced-color-adjust: none; }");
  });

  it('the chosen slide change’s tick is the theme’s words’ colour', () => {
    expect(forced('editor/tools/transition-gallery.css')).toContain(
      '.tg-plain [data-chosen-mark] svg { stroke: CanvasText; }',
    );
  });

  it('whatever is there to show a colour, or how the hall will see something, keeps its own', () => {
    expect(forced('styles/app.css')).toMatch(
      /\[data-own-colours\] \{ border-color: CanvasText; outline-color: CanvasText; forced-color-adjust: none; \}/u,
    );
    const marked = {
      'appearance/AppearanceDialog.tsx': 1,
      'appearance/OwnAppearanceForm.tsx': 1,
      'editor/SlideList.tsx': 1,
      'editor/canvas/SlidePanel.tsx': 1,
      'lower-thirds/studio/StudioPreview.tsx': 1,
      'operator/tools/StageControls.tsx': 1,
      'pip-layouts/PipLayoutEditor.tsx': 2,
      'pip-layouts/PipLayoutMini.tsx': 1,
      'playlists/panel/OpenPlaylist.tsx': 1,
      'wallpapers/make/MakeBackground.tsx': 2,
    };
    for (const [path, times] of Object.entries(marked))
      expect(read(path).match(/data-own-colours=/gu), path).toHaveLength(times);
  });

  it('the top bar’s key whose panel is open, and today in the calendar, are marked', () => {
    expect(forced('operator/top-bar/top-cards.css')).toContain(
      '[data-top-keys] [data-chosen]:not(:focus-visible) { outline: 2px solid Highlight; outline-offset: -3px; }',
    );
    expect(forced('ui/numbers/date-input.css')).toContain(
      "[data-day][aria-current='date'] { text-decoration: underline 2px;",
    );
  });
});

describe('a progress bar in forced colours (F5)', () => {
  const rules = forcedRules('ui/numbers/progress-forced-colors.css');
  sheetChecks('ui/numbers/Progress.tsx', 'ui/numbers/progress-forced-colors.css', rules);

  it('marks its track, decorative or not, for the sheet to find', () => {
    expect(read('ui/numbers/Progress.tsx')).toMatch(/<div\s+data-progress=""\s/u);
  });

  it('draws the track’s edge in the theme’s text colour and the part done in its highlight', () => {
    const track = block(rules, '[data-progress]');
    const done = block(rules, '[data-progress] > div');
    expect(track['border']).toBe('1px solid CanvasText');
    expect(done['forced-color-adjust'], 'the part done is kept out of the Canvas').toBe('none');
    expect(done['background-color']).toBe('Highlight');
  });
});

/*
 * F6 · the time bar: its rail, the part played, the dimmed parts outside the start and end points, the points and the
 * markers were backgrounds alone, so only the head stayed, a hollow ring on nothing. In forced colours the rail is the
 * theme's ground inside an edge of its text colour; the part played is its highlight, the parts outside the points its
 * grey; the points and markers its text colour; the head a dot of its text colour edged in its ground.
 */
describe('the time bar in forced colours (F6)', () => {
  const rules = forcedRules('ui/numbers/time-bar-forced-colors.css');
  sheetChecks('ui/numbers/TimeBar.tsx', 'ui/numbers/time-bar-forced-colors.css', rules);

  it('names its rail, the parts outside its points, the part played and its head', () => {
    const tsx = read('ui/numbers/TimeBar.tsx');
    const hooks = [...tsx.matchAll(/data-time-bar="([a-z]+)"/gu)].map((m) => m[1]);
    expect(hooks).toEqual(['rail', 'outside', 'outside', 'played', 'head']);
    // The points and markers, beside the rail, have their names already.
    expect(tsx).toMatch(/data-point=\{point\.which\}/u);
    expect(tsx).toMatch(/data-marker=\{m\.id\}/u);
  });

  it('draws each part in its own system colour, kept out of the Canvas', () => {
    const parts = {
      rail: block(rules, "[data-time-bar='rail']"),
      outside: block(rules, "[data-time-bar='outside']"),
      played: block(rules, "[data-time-bar='played']"),
      'points and markers': block(rules, "[data-time-bar='rail'] ~ :is([data-point], [data-marker])"),
      head: block(rules, "[data-time-bar='head']"),
    };
    for (const [part, decls] of Object.entries(parts))
      expect(decls['forced-color-adjust'], `${part}: kept out of the Canvas`).toBe('none');
    expect(parts.rail['background-color']).toBe('Canvas');
    expect(parts.rail['outline'], 'the rail’s edge, outside it, so the parts inside never cover it').toBe(
      '1px solid CanvasText',
    );
    expect(parts.outside['background-color']).toBe('GrayText');
    expect(parts.played['background-color']).toBe('Highlight');
    expect(parts['points and markers']['background-color']).toBe('CanvasText');
    expect(parts.head['background-color']).toBe('CanvasText');
    expect(parts.head['border-color'], 'the head stands off the highlight it sits on').toBe('Canvas');
  });
});

/*
 * F7 · Adjust the picture…'s corner handles: Tab reaches each, and its focus was a change of stroke between two of the
 * appearance's colours with the outline taken away (focus:outline-none), so in a contrast theme the keyboard's place
 * on a corner could not be told. In forced colours the handles are drawn in the theme's colours, and the one the
 * keyboard is on has a thicker stroke in the theme's highlight and an outline of it round it: three signs, never the
 * colour alone (2.4.7).
 */
describe('Adjust the picture…’s corner handles in forced colours (F7)', () => {
  const rules = forcedRules('screens/adjust-picture-forced-colors.css');
  sheetChecks('screens/AdjustPicture.tsx', 'screens/adjust-picture-forced-colors.css', rules);
  const HANDLE = "circle[data-corner][role='button']";

  it('finds the handles by what they already are: circles with a corner, reached with Tab', () => {
    expect(read('screens/AdjustPicture.tsx')).toMatch(
      /<circle[^>]*\sdata-corner=\{i\}\s+role="button"\s+tabIndex=\{0\}/u,
    );
  });

  it('draws them in the theme’s colours, the focused one thicker, in its highlight and outlined', () => {
    const rest = block(rules, HANDLE);
    const focused = { ...rest, ...block(rules, `${HANDLE}:focus-visible`) };
    expect(rest['forced-color-adjust']).toBe('none');
    expect([rest['fill'], rest['stroke']]).toEqual(['Canvas', 'CanvasText']);
    expect(focused['stroke']).toBe('Highlight');
    expect(Number(focused['stroke-width']), 'thicker than the 3 of AdjustPicture.tsx').toBeGreaterThan(3);
    expect(focused['outline']).toBe('2px solid Highlight');
    expect(focused['outline-offset']).toBe('2px');
  });
});

/*
 * F1 · the switch (ui/buttons/Toggle.tsx, role "switch"): on and off were its track's fill and its knob's, backgrounds alone,
 * so in a contrast theme both were the same empty outline and the label beside it does not say which. In forced
 * colours the track is the theme's ground with a knob of its text colour when off, its highlight with a knob of its
 * highlight's text when on, and its grey when it cannot be used. (The screen switches, which say On and Off in words,
 * are not Toggle and are left as they are: the sheet finds the track by its own mark.)
 */
describe('the switch in forced colours (F1)', () => {
  const rules = forcedRules('ui/buttons/toggle-forced-colors.css');
  sheetChecks('ui/buttons/Toggle.tsx', 'ui/buttons/toggle-forced-colors.css', rules);
  const TRACK = '[data-toggle-track]';
  const KNOB = `${TRACK} > span`;
  const ON = "[aria-checked='true']";
  /** A state's track and knob: the base rules, then each state's over them (the sheet's own order). */
  const drawn = (...states: string[]) => {
    const of = (part: string): Record<string, string> => {
      const declared = block(rules, part);
      for (const s of states) Object.assign(declared, block(rules, `${s} > ${part}`));
      return declared;
    };
    return { track: of(TRACK), knob: of(KNOB) };
  };

  it('marks its track for the sheet to find; the knob is the one span inside it', () => {
    expect(read('ui/buttons/Toggle.tsx')).toMatch(/<span\s+aria-hidden="true"\s+data-toggle-track=""\s/u);
  });

  it('draws off, on and not usable each in the theme’s own colours, kept out of the Canvas', () => {
    const off = drawn();
    const on = drawn(ON);
    expect(off.track['forced-color-adjust']).toBe('none');
    expect([off.track['background-color'], off.track['border-color']]).toEqual(['Canvas', 'CanvasText']);
    expect(off.knob['background-color']).toBe('CanvasText');
    expect(off.knob['box-shadow'], 'no shadow in the appearance’s colour').toBe('none');
    expect([on.track['background-color'], on.track['border-color']]).toEqual(['Highlight', 'Highlight']);
    expect(on.knob['background-color']).toBe('HighlightText');
    const offDisabled = drawn(':disabled');
    const onDisabled = drawn(ON, ':disabled', `${ON}:disabled`);
    expect([offDisabled.track['border-color'], offDisabled.knob['background-color']]).toEqual([
      'GrayText',
      'GrayText',
    ]);
    expect([onDisabled.track['background-color'], onDisabled.knob['background-color']]).toEqual([
      'GrayText',
      'Canvas',
    ]);
  });
});

/*
 * F2 · a row in a list (ui/lists/ListRow.tsx's rowClass, which every list's rows use: presentations, playlists, media,
 * music, search, …): the one shown, the ones marked and the one a drag would land on were an edge and a fill in the
 * appearance's colours, so in a contrast theme every row had the same system edge and Canvas and the three were lost.
 * In forced colours each of those rows draws its own frame, a ring inside its edge, which moves nothing and leaves the
 * focus ring (an outline) its own: the theme's highlight for the one shown, its text colour for the marked, and a
 * dashed highlight for a drop. Only the row itself leaves the system's colouring: what is inside it is left to it.
 */
describe('a row in a list in forced colours (F2)', () => {
  const rules = forcedRules('ui/lists/list-row-forced-colors.css');
  sheetChecks('ui/lists/ListRow.tsx', 'ui/lists/list-row-forced-colors.css', rules);
  const ROW = ':is(.list-row-selected, .list-row-marked, .list-row-drop)';

  it('rowClass marks each state with a class of its own, and a plain row with none', () => {
    const tsx = read('ui/lists/ListRow.tsx');
    expect(tsx).toMatch(/dropTarget\s*\?\s*'list-row-drop /u);
    expect(tsx).toMatch(/selected\s*\?\s*'list-row-selected /u);
    expect(tsx).toMatch(/marked\s*\?\s*'list-row-marked /u);
    expect(tsx).toMatch(/:\s*'border-transparent hover:bg-\(--state-hover,var\(--color-panel-2\)\)'/u);
  });

  it('takes the row alone out of the system’s colouring, its insides left to the system', () => {
    const row = block(rules, ROW);
    expect(row['forced-color-adjust']).toBe('none');
    expect([row['background-color'], row['color']]).toEqual(['Canvas', 'CanvasText']);
    expect(row['outline-color'], 'the focus ring in the theme’s colour').toBe('CanvasText');
    expect(block(rules, `${ROW} > *`)['forced-color-adjust']).toBe('auto');
  });

  it('frames the one shown, the marked and a drop each its own way, inside the edge', () => {
    const frame = (state: string) => {
      const decls = block(rules, `.list-row-${state}`);
      return [decls['border-style'] ?? 'solid', decls['border-color'], decls['box-shadow']];
    };
    expect(frame('selected')).toEqual(['solid', 'Highlight', 'inset 0 0 0 2px Highlight']);
    expect(frame('marked')).toEqual(['solid', 'CanvasText', 'inset 0 0 0 2px CanvasText']);
    expect(frame('drop')).toEqual(['dashed', 'Highlight', 'inset 0 0 0 2px Highlight']);
  });
});
