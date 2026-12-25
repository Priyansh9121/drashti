import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * The columns' room in Depth (alpha.27, U03: the ui1-depth review's F4), the stylesheets' half, read from the source
 * (as look-depth.test.ts reads look-depth.css: a renderer's tests have no Node). The left column and the middle keep
 * their last 24 px (pr-6, operator/layout/Layout.tsx) for the column divider's 25 px target, which reaches that far back into
 * them (ui/panels/splitter-targets.css), so it is never over a row or a scrollbar. Since alpha.28's UI (Direction A, ui29 R3)
 * Depth draws full-bleed columns: no inset (--depth-gap 0), so in every look that reserve is the only room taken, once,
 * never 24 + an inset. The widths are Layout.tsx's, at 1280, 1024 and
 * 1008 (the narrowest window Drashti allows), as src/renderer/src/operator/layout/columns/column-budget.test.ts renders and pins them.
 */

const renderer = join(__dirname, '..', '..', '..', '..', 'src', 'renderer', 'src');
const text = (path: string) => readFileSync(join(renderer, path), 'utf8');
const strip = (path: string) => text(path).replace(/\/\*[\s\S]*?\*\//gu, '');

/**
 * Layout.tsx's boxes (left, middle, right) at each window width, as column-budget.test.ts renders Columns and pins them:
 * read from that file's source, where they are written once.
 */
const BOXES = new Map(
  [
    ...(
      /const BOXES = \{([^}]*)\} as const;/u.exec(
        text('operator/layout/columns/column-budget.test.ts'),
      )?.[1] ?? ''
    ).matchAll(/(\d+): \[(\d+), (\d+), (\d+)\]/gu),
  ].map((m) => [Number(m[1]), [Number(m[2]), Number(m[3]), Number(m[4])]] as const),
);
const WIDTHS = [1280, 1024, 1008] as const;

/** The classes Layout.tsx gives the element with this test id (its className sits just before its test id). */
const layout = text('operator/layout/Layout.tsx');
const classesOf = (id: string) => {
  const found = new RegExp(`className="([^"]*)"\\s*data-testid="${id}"`, 'u').exec(layout)?.[1];
  expect(found, id).toBeDefined();
  return (found ?? '').split(' ');
};
/** Tailwind's spacing step (--spacing, 0.25rem) in px, and the two utilities the columns use at the edge. */
const STEP = 4;
const reserveOf = (id: string) => (classesOf(id).includes('pr-6') ? 6 * STEP : 0);
/**
 * What the left column keeps at its start (Layout.tsx's leftColumnStart, its style): as much as the divider's 24 px at
 * its end where it has the room, so what it holds runs evenly to both edges (the owner, 11 Dec 2026: "the space on the
 * left side is uneven"), and none at its least (242, at 1024 and 1008), its content as before. The middle's none.
 */
const startOf = (zone: Zone, box: number) =>
  zone === 'left' ? Math.min(6 * STEP, Math.max(0, box - (BOXES.get(1024)?.[0] ?? Number.NaN))) : 0;
const POP_MARGIN = classesOf('pop-place').includes('-mr-6') ? -6 * STEP : 0;

/** The column splitter's target: its width, and how far it reaches back into the column before it (and forward). */
const target = (() => {
  const body =
    /\.splitter-column-target\s*\{([^}]*)\}/u.exec(strip('ui/panels/splitter-targets.css'))?.[1] ?? '';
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
/** A selector's alternatives when it is one `:is(a, b)` whole: [a, b]; anything else: itself. */
const alternativesOf = (selector: string) => {
  if (!selector.startsWith(':is(')) return [selector];
  let depth = 0;
  for (let i = 3; i < selector.length; i++) {
    if (selector[i] === '(') depth += 1;
    if (selector[i] === ')') depth -= 1;
    if (depth === 0) return i === selector.length - 1 ? topLevel(selector.slice(4, -1)) : [selector];
  }
  return [selector];
};
/** The subjects of one Depth selector: `SCOPE :is(a, b)` → [a, b]; `SCOPE a` → [a]; any other scope → none. */
const subjects = (complex: string) =>
  complex.startsWith(`${SCOPE} `) ? alternativesOf(complex.slice(SCOPE.length + 1)) : [];
/** A selector's compounds, split at its combinators outside brackets: the last is what it selects. */
const compounds = (complex: string) => {
  const out: string[] = [];
  let depth = 0;
  let part = '';
  for (const ch of complex) {
    if (ch === '(' || ch === '[') depth += 1;
    if (ch === ')' || ch === ']') depth -= 1;
    if (depth === 0 && (ch === ' ' || ch === '>' || ch === '+' || ch === '~')) {
      if (part !== '') out.push(part);
      part = '';
    } else part += ch;
  }
  if (part !== '') out.push(part);
  return out;
};
/** A stylesheet's rules (its innermost blocks: an at-rule's prelude is never read as a selector), with what each sets. */
const rulesOf = (css: string) =>
  [...css.matchAll(/([^{}]+)\{([^{}]*)\}/gu)].map((m) => {
    const before = m[1] ?? '';
    return {
      selector: before
        .slice(before.lastIndexOf(';') + 1)
        .trim()
        .replace(/\s+/gu, ' '),
      decls: Object.fromEntries(
        (m[2] ?? '')
          .split(';')
          .map((d) => d.trim())
          .filter((d) => d !== '')
          .map((d) => [d.slice(0, d.indexOf(':')).trim(), d.slice(d.indexOf(':') + 1).trim()]),
      ),
    };
  });
const depthRules = rulesOf(depthCss).map((rule) => ({
  ...rule,
  subjects: topLevel(rule.selector).flatMap(subjects),
}));
const gap = Number(/--depth-gap:\s*(\d+)px;/u.exec(depthCss)?.[1]);
/**
 * The last value Depth gives any of these properties on any of these subjects (unlayered: it wins over the utilities).
 * The cascade read only as far as look-depth.css needs it today: rules in Depth's plain scope (`SCOPE …`, never a
 * `[data-base]` or other variant of it), the last in source order winning, specificity not weighed, every rule as if
 * its @media held (Depth's one: not forced colours), and no other stylesheet over Layout.tsx's utilities. That is exact
 * while each side of each padding and margin on these elements is set by at most one rule, in that scope, in
 * look-depth.css: the last test below fails on any rule anywhere in the renderer's stylesheets that this would misread.
 */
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
/**
 * What a window puts in the middle is the middle's viewport in Depth: a main (the operator's, Simple Mode's) or the
 * practice show's section of slides (practice/PracticeShow.tsx). MIDDLES below reads each window's.
 */
const MIDDLE_CHILD = ':is(main, section)';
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
    column: [MIDDLE, `${MIDDLE}:has(> ${MIDDLE_CHILD})`],
    viewport: [`${MIDDLE} > ${MIDDLE_CHILD}`],
  },
  right: {
    id: 'column-right',
    at: 2,
    column: ["[data-testid='column-right']"],
    viewport: ['[data-depth-column-content]'],
  },
} as const;
type Zone = keyof typeof ZONES;
const POP_PLACE = [
  "[data-testid='pop-place']",
  `${MIDDLE} > [data-testid='pop-place']`,
  `${MIDDLE}:has(> ${MIDDLE_CHILD}) > [data-testid='pop-place']`,
];

/** Each spelling read above, and the element it is (the middle's two are one element, as are the pop place's three). */
const ELEMENT_OF = new Map<string, string>([
  ["[data-testid='column-left']", 'the left column'],
  [MIDDLE, 'the middle'],
  [`${MIDDLE}:has(> ${MIDDLE_CHILD})`, 'the middle'],
  ["[data-testid='column-right']", 'the live column'],
  ['[data-depth-column-content]', 'a column’s inner viewport'],
  [`${MIDDLE} > ${MIDDLE_CHILD}`, 'the middle’s inner viewport'],
  ...POP_PLACE.map((spelling) => [spelling, 'the chat card’s place'] as const),
]);
/**
 * Whether a selector may select one of those elements: what it selects (its last compound) names one, or is a main or
 * a section (or both).
 */
const touches = (complex: string) => {
  const last = compounds(complex).pop() ?? '';
  return (
    /^(?::is\()?(?:main|section)\b/u.test(last) ||
    ["'column-left'", "'column-middle'", "'column-right'", "'pop-place'", 'data-depth-column-content'].some(
      (name) => last.includes(name),
    )
  );
};
/** The resizable arrangement grid (operator/layout/arrangement-grid.css, alpha.29 Pro Mode), as its rules begin. */
const ARRANGED = ".arrangement-grid[data-arrangement-resizable='true']";
/** Every stylesheet in the renderer, by its path from src/renderer/src. */
const STYLESHEETS = readdirSync(renderer, { recursive: true, encoding: 'utf8' })
  .map((path) => path.replace(/\\/gu, '/'))
  .filter((path) => path.endsWith('.css'));
/** The tag of the element a component returns first. */
const rootTag = (source: string, name: string) =>
  new RegExp(`function ${name}\\b[\\s\\S]*?return \\(\\s*<(\\w+)`, 'u').exec(source)?.[1];
/** What a window puts in Columns' middle: the element's tag, or the tag the component it names returns. */
const middleTag = (path: string) => {
  const source = text(path);
  const named = /middle=\{(?:\s*\/\/[^\n]*)*\s*<(\w+)/u.exec(source)?.[1] ?? '';
  if (/^[a-z]/u.test(named)) return named;
  if (new RegExp(`function ${named}\\b`, 'u').test(source)) return rootTag(source, named);
  const from =
    new RegExp(`import \\{[^}]*\\b${named}\\b[^}]*\\} from '(\\.[^']+)'`, 'u').exec(source)?.[1] ?? '';
  return rootTag(text(join(dirname(path), `${from}.tsx`)), named);
};
/** Every window that lays out the columns (Columns, operator/layout/Layout.tsx), by its path, and what is in its middle. */
const MIDDLES = Object.fromEntries(
  readdirSync(renderer, { recursive: true, encoding: 'utf8' })
    .map((path) => path.replace(/\\/gu, '/'))
    .filter((path) => path.endsWith('.tsx') && !path.includes('.test.') && /<Columns\b/u.test(text(path)))
    .sort()
    .map((path) => [path, middleTag(path)]),
);

/**
 * The sides of its box each padding or margin property sets, by what follows its family's name: the shorthand all four,
 * a side or a logical one its own (inline start and end as in a left-to-right window: Drashti's are).
 */
const SIDES: Partial<Record<string, readonly string[]>> = {
  '': ['top', 'right', 'bottom', 'left'],
  '-top': ['top'],
  '-right': ['right'],
  '-bottom': ['bottom'],
  '-left': ['left'],
  '-inline': ['left', 'right'],
  '-inline-start': ['left'],
  '-inline-end': ['right'],
  '-block': ['top', 'bottom'],
  '-block-start': ['top'],
  '-block-end': ['bottom'],
};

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
  const box = BOXES.get(width)?.[z.at] ?? Number.NaN;
  const own = reserveOf(z.id);
  const depthReserve = depthValue(z.column, ['padding-right', 'padding-inline-end']);
  const reserve = look === 'depth' && depthReserve !== undefined ? px(depthReserve) : own;
  const inset = look === 'depth' ? depthInset(z.viewport) : { start: 0, end: 0 };
  const start = startOf(zone, box);
  return {
    box,
    reserve,
    start,
    content: box - start - reserve - inset.start - inset.end,
    emptyEnd: reserve + inset.end,
  };
}

describe('the columns’ room in Depth (U03): the splitter’s reserve and Depth’s inset', () => {
  it('the column divider is a 25 px target, 1 px of its own between the columns and 24 px back into the one before', () => {
    expect(target).toEqual({ width: 25, reach: 24, forward: 0 });
    expect(gap).toBe(0);
    expect([...BOXES.keys()], 'the widths column-budget.test.ts pins the boxes at').toEqual([...WIDTHS]);
  });

  it('in a flat look the left column and the middle keep the divider’s 24 px, and nothing else but the left column’s matching start where it has the room', () => {
    expect(layout, 'the left column’s start, by its width').toContain(
      'paddingLeft: leftColumnStart(leftWidth)',
    );
    for (const w of WIDTHS) {
      for (const zone of ['left', 'middle'] as const) {
        const r = room(w, zone, 'flat');
        // The left column's start as wide as the divider's reach at 1280 (316), none at its least (the owner, 11 Dec
        // 2026: "the space on the left side is uneven"); the middle's none.
        expect(r.start, `${String(w)} ${zone}: its start`).toBe(
          zone === 'left' && w === 1280 ? target.reach : 0,
        );
        expect(r.content, `${String(w)} ${zone}`).toBe(r.box - r.start - target.reach);
        expect(
          r.emptyEnd,
          `${String(w)} ${zone}: the splitter's reach over its empty end`,
        ).toBeGreaterThanOrEqual(target.reach);
      }
      const right = room(w, 'right', 'flat');
      expect(right.content, `${String(w)} right`).toBe(right.box);
    }
  });

  it('in Depth the divider’s 24 px (and the left column’s matching start) are the only room taken, as in a flat look: no inset (full-bleed columns)', () => {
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
    // At 1280 the left column's twice: the divider's 24 px at its end, and as much at its start (the owner, 11 Dec
    // 2026: "the space on the left side is uneven"); at its least (1024, 1008) the divider's alone, as before.
    expect(lost, 'what each column’s content loses to its edges, at 1280, 1024 and 1008').toEqual(
      WIDTHS.map((w) => [(w === 1280 ? 2 : 1) * target.reach, target.reach, 0]),
    );
  });

  it('the practice show’s middle (a section) has Depth’s viewport, as the others’ main does: the divider’s 24 px once', () => {
    expect(MIDDLES, 'what each window puts in the middle: no other is a section').toEqual({
      'practice/PracticeShow.tsx': 'section',
      'simple/SimpleApp.tsx': 'main',
    });
    // alpha.29: Pro Mode lays out the owner-approved arrangement, not Columns. Its middle slot is the same main
    // (operator/layout/Middle.tsx), and look-depth.css spells no arrangement, so Depth adds no room there (below: its 24 px).
    const app = text('operator/App.tsx');
    expect(app).not.toMatch(/<Columns\b/u);
    expect(app).toMatch(/\bmiddle: <Middle platform=\{platform\} \/>,/u);
    expect(rootTag(text('operator/layout/Middle.tsx'), 'Middle')).toBe('main');
    expect(depthCss).not.toMatch(/arrangement/u);
    const selected = MIDDLE_CHILD.slice(':is('.length, -1).split(', ');
    expect(
      Object.values(MIDDLES).filter((tag) => tag === undefined || !selected.includes(tag)),
      'a middle that Depth’s spellings of the middle miss',
    ).toEqual([]);
    for (const w of WIDTHS) {
      const r = room(w, 'middle', 'depth');
      expect(
        [r.box - r.content, r.emptyEnd],
        `${String(w)}: what its content loses to its edges, and its empty end (the splitter's reach)`,
      ).toEqual([target.reach, target.reach]);
    }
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

  it('every padding and margin a stylesheet gives these elements is one rule in Depth’s plain scope, as read above', () => {
    // alpha.29 (f1417cb0bd): one more, inside it: below 700 px tall Simple Mode's Record cell keeps its end padding 0.
    // Its one rule's subject is that cell (column-right's live-still), none of the elements read here: the check
    // below still fails on any padding or margin it would set on them, and the block may hold nothing else.
    expect(
      [...depthCss.matchAll(/@[^{;]+/gu)].map((m) => m[0].trim()),
      'look-depth.css’s at-rules: the one every rule lies in, and the Record cell’s below 700 px tall',
    ).toEqual(['@media not (forced-colors: active)', '@media (max-height: 699px)']);
    const short = /@media \(max-height: 699px\) \{([^{}]*)\{([^{}]*)\}\s*\}/u.exec(
      strip('styles/look-depth.css'),
    );
    expect(
      [short?.[1]?.replace(/\s+/gu, ' ').trim(), short?.[2]?.replace(/\s+/gu, ' ').trim()],
      'the rule below 700 px tall: Record’s cell, its end padding alone',
    ).toEqual([
      `${SCOPE} [data-testid='column-right'] [data-testid='live-still'] :has(> :is([data-testid='start-recording'], [data-testid='stop-recording']))`,
      'padding-inline-end: 0;',
    ]);
    const problems: string[] = [];
    const arranged: string[] = [];
    // The rules setting each side of each element's padding and margin: a rule once however many of its spellings name
    // that element, and two rules only where they set one side (the depthbudget-nits review's note, U8).
    const rulesPer = new Map<string, Set<number>>();
    let at = 0;
    for (const path of STYLESHEETS)
      for (const rule of rulesOf(strip(path))) {
        at += 1;
        const sets = Object.keys(rule.decls).flatMap((prop) =>
          ['padding', 'margin']
            .filter((family) => prop === family || prop.startsWith(`${family}-`))
            .map((family) => ({ prop, family, sides: SIDES[prop.slice(family.length)] })),
        );
        if (sets.length === 0) continue;
        for (const complex of topLevel(rule.selector).filter(touches)) {
          if (path === 'operator/layout/arrangement-grid.css' && complex.startsWith(ARRANGED)) {
            arranged.push(`${complex} { ${JSON.stringify(rule.decls)} }`);
            continue;
          }
          if (path !== 'styles/look-depth.css' || !complex.startsWith(`${SCOPE} `)) {
            problems.push(`${path}: ${complex}`);
            continue;
          }
          for (const subject of subjects(complex).filter(touches)) {
            const element = ELEMENT_OF.get(subject);
            if (element === undefined) {
              problems.push(`${path}: ${subject} (a spelling the model does not read)`);
              continue;
            }
            for (const { prop, family, sides } of sets) {
              if (sides === undefined)
                problems.push(`${path}: ${subject} ${prop} (a property the model does not read)`);
              for (const side of sides ?? []) {
                const key = `${element}: ${family} ${side}`;
                rulesPer.set(key, (rulesPer.get(key) ?? new Set<number>()).add(at));
              }
            }
          }
        }
      }
    expect(problems, 'padding or margin on these elements that the model above would not read').toEqual([]);
    // The arrangement's own splitter room (alpha.29, every look): its gutter keeps the divider's 24 px, and the chat
    // card's place in the middle slot takes them back, so it spans the whole middle, as in Columns.
    expect(
      arranged,
      'the arranged middle: only the chat card place, given back the divider\u2019s reach',
    ).toEqual([
      `${ARRANGED} [data-arrangement-slot='middle'][data-arrangement-gutter='end'] [data-testid='pop-place'] { ${JSON.stringify({ 'margin-inline-end': `-${String(target.reach)}px` })} }`,
    ]);
    expect(
      rulesOf(strip('operator/layout/arrangement-grid.css'))
        .filter((rule) => rule.selector === `${ARRANGED} [data-arrangement-gutter='end']`)
        .map((rule) => rule.decls),
      'the arrangement gutter: the divider\u2019s reach, once',
    ).toEqual([{ 'padding-inline-end': `${String(target.reach)}px` }]);
    expect(
      [...rulesPer]
        .filter(([, rules]) => rules.size > 1)
        .map(([key, rules]) => `${key}: ${String(rules.size)} rules`),
      'one side of one element’s padding or margin from two rules (their order and specificity would decide)',
    ).toEqual([]);
    const families = new Set([...rulesPer.keys()].map((key) => key.slice(0, key.lastIndexOf(' '))));
    expect([...families].sort(), 'what the model reads today').toEqual(
      ['a column’s inner viewport: margin', 'the middle’s inner viewport: margin'].sort(),
    );
  });
});
