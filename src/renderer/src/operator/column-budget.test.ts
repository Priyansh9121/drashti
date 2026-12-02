import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { COLUMN_SPLITTER_SPACE, Splitter } from '../ui/Splitter';
import { Columns } from './Layout';

/*
 * The columns' room for their content (alpha.27, U03: the ui1-depth review's F4). Layout.tsx gives each column its
 * width. The left column and the middle keep their last 4 px (pr-1) for the column splitter's 24 px target, which
 * reaches that far into them (ui/splitter-targets.css), so it is never over a row or a scrollbar. Depth
 * (styles/look-depth.css) sets each column's content in a square viewport 4 px in from its panel's every edge, so in
 * Depth that last edge is empty already: there the reserve and the inset must be the same 4 px, never 4 + 4.
 * Measured from the sources at 1280, 1024 and 1008 (the narrowest window Drashti allows: 1024 wide, 1008 inside
 * Windows' frame), with the columns at their first widths.
 */

/** The sources it reads, as text (a renderer's tests have no Node: Vite's raw import, as pip-preview.test.ts's). */
const SOURCES = import.meta.glob<string>(
  ['../ui/splitter-targets.css', '../styles/look-depth.css', '../gallery/Gallery.tsx'],
  { query: '?raw', import: 'default', eager: true },
);
const source = (path: string) => {
  const text = SOURCES[`../${path}`];
  if (text === undefined) throw new Error(`not read: ${path}`);
  return text;
};
const strip = (path: string) => source(path).replace(/\/\*[\s\S]*?\*\//gu, '');

afterEach(() => {
  vi.unstubAllGlobals();
});

/** Columns as Layout.tsx draws them in a window this wide (placeholder parts; the middle a main or a section). */
function columns(width: number, middle: 'main' | 'section' = 'main') {
  vi.stubGlobal('window', { innerWidth: width });
  return renderToStaticMarkup(
    createElement(Columns, {
      left: 'Placeholder left',
      middle: createElement(middle, null, 'Placeholder middle'),
      right: 'Placeholder right',
    }),
  );
}

/** The attributes of the one element with this test id. */
function tag(markup: string, id: string) {
  const all = [...markup.matchAll(new RegExp(`<div([^>]*data-testid="${id}"[^>]*)>`, 'gu'))];
  expect(all, id).toHaveLength(1);
  const attributes = all[0]?.[1] ?? '';
  const width = /style="width:(\d+)px"/u.exec(attributes)?.[1];
  return {
    classes: (/class="([^"]*)"/u.exec(attributes)?.[1] ?? '').split(' '),
    width: width === undefined ? null : Number(width),
  };
}

/** Tailwind's spacing step (--spacing, 0.25rem) in px, and the two utilities the columns use at the edge. */
const STEP = 4;
const reserveOf = (classes: string[]) => (classes.includes('pr-1') ? STEP : 0);
const marginEndOf = (classes: string[]) => (classes.includes('-mr-1') ? -STEP : 0);

/** The column splitter's target (ui/splitter-targets.css): its width, and how far it reaches back into the column before it. */
const target = (() => {
  const body = /\.splitter-column-target\s*\{([^}]*)\}/u.exec(strip('ui/splitter-targets.css'))?.[1] ?? '';
  const px = (prop: string) => Number(new RegExp(`${prop}:\\s*(-?\\d+)(?:px)?;`, 'u').exec(body)?.[1]);
  return { width: px('width'), reach: -px('margin-inline-start'), forward: px('margin-inline-end') };
})();

/** look-depth.css's rules, each with what it selects inside the Depth look's scope. */
const SCOPE = ":root[data-window-look='depth']";
const depthCss = strip('styles/look-depth.css');
/** Split at commas outside brackets. */
const topLevel = (list: string) => {
  const out: string[] = [];
  let depth = 0;
  let part = '';
  for (const ch of list) {
    if (ch === '(' || ch === '[') depth += 1;
    if (ch === ')' || ch === ']') depth -= 1;
    if (ch === ',' && depth === 0) {
      out.push(part.trim());
      part = '';
    } else part += ch;
  }
  if (part.trim() !== '') out.push(part.trim());
  return out;
};
/** The subjects of a Depth selector: `SCOPE :is(a, b)` → [a, b]; `SCOPE a` → [a]. */
const subjects = (selector: string) => {
  if (!selector.startsWith(`${SCOPE} `)) return [];
  const rest = selector.slice(SCOPE.length + 1);
  if (!rest.startsWith(':is(')) return [rest];
  let depth = 0;
  for (let i = 3; i < rest.length; i++) {
    if (rest[i] === '(') depth += 1;
    if (rest[i] === ')') depth -= 1;
    if (depth === 0) return i === rest.length - 1 ? topLevel(rest.slice(4, -1)) : [rest];
  }
  return [rest];
};
const depthRules = [...depthCss.matchAll(/([^{}]+)\{([^{}]*)\}/gu)].map((m) => ({
  subjects: subjects((m[1] ?? '').trim().replace(/\s+/gu, ' ')),
  decls: Object.fromEntries(
    (m[2] ?? '')
      .split(';')
      .map((d) => d.trim())
      .filter((d) => d !== '')
      .map((d) => [d.slice(0, d.indexOf(':')).trim(), d.slice(d.indexOf(':') + 1).trim()]),
  ),
}));
const gap = Number(/--depth-gap:\s*(\d+)px;/u.exec(depthCss)?.[1]);
/** The last value Depth gives any of these properties on any of these subjects (its rules are unlayered: they win over the utilities). */
const depthValue = (spellings: string[], props: string[]) => {
  let value: string | undefined;
  for (const rule of depthRules)
    if (rule.subjects.some((s) => spellings.includes(s)))
      for (const prop of props) if (rule.decls[prop] !== undefined) value = rule.decls[prop];
  return value;
};
const px = (value: string) => {
  if (value === 'var(--depth-gap)') return gap;
  const n = /^(-?\d+)(?:px)?$/u.exec(value)?.[1];
  if (n === undefined) throw new Error(`not a length this test reads: ${value}`);
  return Number(n);
};

/** How each column is spelt in look-depth.css, and its content's viewport. */
const MIDDLE = "[data-testid='column-middle']";
const SPELT = {
  left: { column: ["[data-testid='column-left']"], viewport: ['[data-depth-column-content]'] },
  middle: { column: [MIDDLE, `${MIDDLE}:has(> main)`], viewport: [`${MIDDLE} > main`] },
  right: { column: ["[data-testid='column-right']"], viewport: ['[data-depth-column-content]'] },
  // The practice show's middle is a section, not a main: no viewport of Depth's, and :has(> main) is not it.
  practice: { column: [MIDDLE], viewport: [] as string[] },
} as const;
const POP_PLACE = [
  "[data-testid='pop-place']",
  `${MIDDLE} > [data-testid='pop-place']`,
  `${MIDDLE}:has(> main) > [data-testid='pop-place']`,
];

/** The inner viewport's start and end margins in Depth (none where it has no viewport). */
function depthInset(viewport: readonly string[]) {
  if (viewport.length === 0) return { start: 0, end: 0 };
  const margin = depthValue([...viewport], ['margin']);
  const sides = margin === undefined ? [] : margin.split(' ');
  expect(sides.length, `one margin all round: ${margin}`).toBeLessThanOrEqual(1);
  const all = sides[0] === undefined ? 0 : px(sides[0]);
  const end = depthValue([...viewport], ['margin-right', 'margin-inline-end']);
  const start = depthValue([...viewport], ['margin-left', 'margin-inline-start']);
  return { start: start === undefined ? all : px(start), end: end === undefined ? all : px(end) };
}

type Look = 'flat' | 'depth';
type Zone = keyof typeof SPELT;
/** One column's box, what it keeps at its end, and the room left for its content, in this look. */
function room(markup: string, width: number, zone: Zone, look: Look) {
  const left = tag(markup, 'column-left').width ?? 0;
  const right = tag(markup, 'column-right').width ?? 0;
  const id = zone === 'practice' ? 'column-middle' : `column-${zone}`;
  const box =
    zone === 'left' ? left : zone === 'right' ? right : width - left - right - 2 * COLUMN_SPLITTER_SPACE;
  const own = reserveOf(tag(markup, id).classes);
  const depthReserve = depthValue([...SPELT[zone].column], ['padding-right', 'padding-inline-end']);
  const reserve = look === 'depth' && depthReserve !== undefined ? px(depthReserve) : own;
  const inset = look === 'depth' ? depthInset(SPELT[zone].viewport) : { start: 0, end: 0 };
  return {
    box,
    reserve,
    inset,
    content: box - reserve - inset.start - inset.end,
    emptyEnd: reserve + inset.end,
  };
}

const WIDTHS = [1280, 1024, 1008] as const;

describe('the columns’ room (U03): Layout.tsx’s widths, the splitter’s reserve and Depth’s inset', () => {
  it('the column splitter is a 24 px target, 20 px of its own between the columns and 4 px back into the one before', () => {
    expect(target).toEqual({ width: 24, reach: 4, forward: 0 });
    expect(target.width - target.reach).toBe(COLUMN_SPLITTER_SPACE);
    expect(gap).toBe(4);
  });

  it('Layout.tsx gives the columns these widths, the window’s least included (the fix changes none of them)', () => {
    const boxes = WIDTHS.map((w) => {
      const markup = columns(w);
      return (['left', 'middle', 'right'] as const).map((zone) => room(markup, w, zone, 'flat').box);
    });
    expect(boxes).toEqual([
      [300, 560, 380],
      [220, 400, 364],
      [220, 400, 348],
    ]);
  });

  it('in a flat look the left column and the middle keep the splitter’s 4 px, and nothing else', () => {
    for (const w of WIDTHS) {
      const markup = columns(w);
      for (const zone of ['left', 'middle'] as const) {
        const r = room(markup, w, zone, 'flat');
        expect(r.content, `${w} ${zone}`).toBe(r.box - target.reach);
        expect(
          r.emptyEnd,
          `${w} ${zone}: the splitter's reach is over its empty edge`,
        ).toBeGreaterThanOrEqual(target.reach);
      }
      const right = room(markup, w, 'right', 'flat');
      expect(right.content, `${w} right`).toBe(right.box);
    }
  });

  it('in Depth the inset is the only room taken: its own empty 4 px are the splitter’s, never 4 more', () => {
    const contents = WIDTHS.map((w) => {
      const markup = columns(w);
      return (['left', 'middle', 'right'] as const).map((zone) => {
        const r = room(markup, w, zone, 'depth');
        if (zone !== 'right')
          expect(
            r.emptyEnd,
            `${w} ${zone}: the splitter's reach is over its empty edge`,
          ).toBeGreaterThanOrEqual(target.reach);
        return r.box - r.content;
      });
    });
    expect(contents, 'what each column’s content loses to the edges, at 1280, 1024 and 1008').toEqual(
      WIDTHS.map(() => [2 * gap, 2 * gap, 2 * gap]),
    );
  });

  it('the practice show’s middle (a section: no viewport of Depth’s) keeps its 4 px in Depth', () => {
    for (const w of WIDTHS) {
      const r = room(columns(w, 'section'), w, 'practice', 'depth');
      expect(r.emptyEnd, `${w}: the splitter's reach is over its empty edge`).toBeGreaterThanOrEqual(
        target.reach,
      );
    }
  });

  it('the chat card’s place spans the whole middle, no more, in a flat look and in Depth', () => {
    for (const w of WIDTHS) {
      const markup = columns(w);
      const own = marginEndOf(tag(markup, 'pop-place').classes);
      const depthOwn = depthValue(POP_PLACE, ['margin-right', 'margin-inline-end']);
      for (const look of ['flat', 'depth'] as const) {
        const middle = room(markup, w, 'middle', look);
        const marginEnd = look === 'depth' && depthOwn !== undefined ? px(depthOwn) : own;
        expect(middle.box - middle.reserve - marginEnd, `${w} ${look}`).toBe(middle.box);
      }
    }
  });
});

describe('the column splitter’s geometry is asked for, never taken from the orientation (N19)', () => {
  const handle = (props: { orientation?: 'vertical' | 'horizontal'; variant?: 'column' }) =>
    renderToStaticMarkup(
      createElement(Splitter, {
        value: 240,
        onChange: () => undefined,
        min: 160,
        max: 480,
        defaultValue: 240,
        label: 'Resize placeholder',
        ...props,
      }),
    );

  it('only a splitter asked to be a column’s has the column target; Layout’s two are', () => {
    expect(handle({ variant: 'column' })).toContain('splitter-column-target');
    expect(handle({})).not.toContain('splitter-column-target');
    expect(handle({ orientation: 'horizontal' })).not.toContain('splitter-column-target');
    expect(columns(1280).match(/splitter-column-target/gu)).toHaveLength(2);
  });

  it('the gallery’s example keeps the 4 px its column splitter reaches over', () => {
    const gallery = source('gallery/Gallery.tsx');
    const section = /function SplitterSection\(\) \{[\s\S]*?\n\}\n/u.exec(gallery)?.[0] ?? '';
    const panel = /<div style=\{\{ width \}\} className="([^"]*)"/u.exec(section)?.[1]?.split(' ') ?? [];
    expect(section).toContain('variant="column"');
    expect(reserveOf(panel), 'the example panel’s reserve').toBe(target.reach);
  });
});
