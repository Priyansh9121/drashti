import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * The columns' room in Depth (alpha.27, U03: the ui1-depth review's F4), the stylesheets' half, read from the source
 * (as look-depth.test.ts reads look-depth.css: a renderer's tests have no Node). The left column and the middle keep
 * their last 4 px (pr-1, operator/Layout.tsx) for the column splitter's 24 px target, which reaches that far back into
 * them (ui/splitter-targets.css), so it is never over a row or a scrollbar. Depth (styles/look-depth.css) sets each
 * column's content in a square viewport 4 px in from its panel's every edge, so in Depth that end is empty already:
 * there the reserve and the inset must be the same 4 px, never 4 + 4. The widths are Layout.tsx's, at 1280, 1024 and
 * 1008 (the narrowest window Drashti allows), as src/renderer/src/operator/column-budget.test.ts renders and pins them.
 */

const renderer = join(__dirname, '..', 'renderer', 'src');
const text = (path: string) => readFileSync(join(renderer, path), 'utf8');
const strip = (path: string) => text(path).replace(/\/\*[\s\S]*?\*\//gu, '');

/** Layout.tsx's boxes (left, middle, right) at each window width: column-budget.test.ts renders them from Columns. */
const BOXES = {
  1280: [300, 560, 380],
  1024: [220, 400, 364],
  1008: [220, 400, 348],
} as const;
const WIDTHS = [1280, 1024, 1008] as const;

/** The classes Layout.tsx gives the element with this test id (its className sits just before its test id). */
const layout = text('operator/Layout.tsx');
const classesOf = (id: string) => {
  const found = new RegExp(`className="([^"]*)"\\s*data-testid="${id}"`, 'u').exec(layout)?.[1];
  expect(found, id).toBeDefined();
  return (found ?? '').split(' ');
};
/** Tailwind's spacing step (--spacing, 0.25rem) in px, and the two utilities the columns use at the edge. */
const STEP = 4;
const reserveOf = (id: string) => (classesOf(id).includes('pr-1') ? STEP : 0);
const POP_MARGIN = classesOf('pop-place').includes('-mr-1') ? -STEP : 0;

/** The column splitter's target: its width, and how far it reaches back into the column before it (and forward). */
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
/** The last value Depth gives any of these properties on any of these subjects (unlayered: it wins over the utilities). */
const depthValue = (spellings: readonly string[], props: readonly string[]) => {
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

/** How each column is spelt in look-depth.css, its content's viewport, and its index in BOXES. */
const MIDDLE = "[data-testid='column-middle']";
const ZONES = {
  left: {
    id: 'column-left',
    at: 0,
    column: ["[data-testid='column-left']"],
    viewport: ['[data-depth-column-content]'],
  },
  middle: {
    id: 'column-middle',
    at: 1,
    column: [MIDDLE, `${MIDDLE}:has(> main)`],
    viewport: [`${MIDDLE} > main`],
  },
  right: {
    id: 'column-right',
    at: 2,
    column: ["[data-testid='column-right']"],
    viewport: ['[data-depth-column-content]'],
  },
  // The practice show's middle is a section, not a main (practice/PracticeShow.tsx): no viewport of Depth's, and
  // :has(> main) is not it.
  practice: { id: 'column-middle', at: 1, column: [MIDDLE], viewport: [] },
} as const;
type Zone = keyof typeof ZONES;
const POP_PLACE = [
  "[data-testid='pop-place']",
  `${MIDDLE} > [data-testid='pop-place']`,
  `${MIDDLE}:has(> main) > [data-testid='pop-place']`,
];

/** The inner viewport's start and end margins in Depth (none where it has no viewport). */
function depthInset(viewport: readonly string[]) {
  if (viewport.length === 0) return { start: 0, end: 0 };
  const margin = depthValue(viewport, ['margin']);
  const sides = margin === undefined ? [] : margin.split(' ');
  expect(sides.length, `one margin all round: ${String(margin)}`).toBeLessThanOrEqual(1);
  const all = sides[0] === undefined ? 0 : px(sides[0]);
  const end = depthValue(viewport, ['margin-right', 'margin-inline-end']);
  const start = depthValue(viewport, ['margin-left', 'margin-inline-start']);
  return { start: start === undefined ? all : px(start), end: end === undefined ? all : px(end) };
}

/** One column's box, what it keeps at its end, and the room left for its content, in this look. */
function room(width: (typeof WIDTHS)[number], zone: Zone, look: 'flat' | 'depth') {
  const z = ZONES[zone];
  const box = BOXES[width][z.at];
  const own = reserveOf(z.id);
  const depthReserve = depthValue(z.column, ['padding-right', 'padding-inline-end']);
  const reserve = look === 'depth' && depthReserve !== undefined ? px(depthReserve) : own;
  const inset = look === 'depth' ? depthInset(z.viewport) : { start: 0, end: 0 };
  return { box, reserve, content: box - reserve - inset.start - inset.end, emptyEnd: reserve + inset.end };
}

describe('the columns’ room in Depth (U03): the splitter’s reserve and Depth’s inset', () => {
  it('the column splitter is a 24 px target, 20 px of its own between the columns and 4 px back into the one before', () => {
    expect(target).toEqual({ width: 24, reach: 4, forward: 0 });
    expect(gap).toBe(4);
  });

  it('in a flat look the left column and the middle keep the splitter’s 4 px, and nothing else', () => {
    for (const w of WIDTHS) {
      for (const zone of ['left', 'middle'] as const) {
        const r = room(w, zone, 'flat');
        expect(r.content, `${String(w)} ${zone}`).toBe(r.box - target.reach);
        expect(
          r.emptyEnd,
          `${String(w)} ${zone}: the splitter's reach over its empty end`,
        ).toBeGreaterThanOrEqual(target.reach);
      }
      const right = room(w, 'right', 'flat');
      expect(right.content, `${String(w)} right`).toBe(right.box);
    }
  });

  it('in Depth the inset is the only room taken: its own empty 4 px are the splitter’s, never 4 more', () => {
    const lost = WIDTHS.map((w) =>
      (['left', 'middle', 'right'] as const).map((zone) => {
        const r = room(w, zone, 'depth');
        if (zone !== 'right')
          expect(
            r.emptyEnd,
            `${String(w)} ${zone}: the splitter's reach over its empty end`,
          ).toBeGreaterThanOrEqual(target.reach);
        return r.box - r.content;
      }),
    );
    expect(lost, 'what each column’s content loses to its edges, at 1280, 1024 and 1008').toEqual(
      WIDTHS.map(() => [2 * gap, 2 * gap, 2 * gap]),
    );
  });

  it('the practice show’s middle (a section: no viewport of Depth’s) keeps its 4 px in Depth', () => {
    for (const w of WIDTHS)
      expect(
        room(w, 'practice', 'depth').emptyEnd,
        `${String(w)}: the splitter's reach over its empty end`,
      ).toBe(target.reach);
  });

  it('the chat card’s place spans the whole middle, no more, in a flat look and in Depth', () => {
    const depthOwn = depthValue(POP_PLACE, ['margin-right', 'margin-inline-end']);
    for (const w of WIDTHS)
      for (const look of ['flat', 'depth'] as const) {
        const middle = room(w, 'middle', look);
        const marginEnd = look === 'depth' && depthOwn !== undefined ? px(depthOwn) : POP_MARGIN;
        expect(middle.box - middle.reserve - marginEnd, `${String(w)} ${look}`).toBe(middle.box);
      }
  });
});
