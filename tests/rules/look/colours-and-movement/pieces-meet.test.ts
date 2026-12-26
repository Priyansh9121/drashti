import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { selectorsOf, windowStyleRules } from '../../../../src/main/testing/style-rules/window-style-rules';

/*
 * Where two of alpha.31's pieces meet on one control (crew/clash.md, 23 Dec): each was right by itself, and together
 * they drew a thing twice or stopped each other. Read from the sheets; what a window shows is measured in tests/e2e.
 */
const RULES = windowStyleRules();
const saying = (file: string, mark: RegExp, body: RegExp) =>
  RULES.filter((r) => r.file === file && r.selectors.some((s) => mark.test(s)) && body.test(r.body));

it('a key drawn toward the pointer has one band of light in its own face, which is drawn aside with it', () => {
  expect(
    saying(
      'styles/buttons.css',
      /\[data-console-magnetic-face\]\s*> \[data-console-band\]$/u,
      /^display: block;$/u,
    ),
  ).toHaveLength(1);
});

it('the window’s name wears its metal on the very words a press moves: on what is round them, they would leave it', () => {
  const name = RULES.filter(
    (r) =>
      r.selectors.some((s) => s.includes('[data-header] h1')) && r.body.includes('background-clip: text'),
  );
  expect(name.map((r) => r.selectors.map((s) => s.slice(s.indexOf('[data-header]'))))).toEqual([
    // A name with nothing in it that moves (Simple Mode's), and the words that do (operator/top-bar/Header.tsx).
    ['[data-header] h1:not(:has([data-press]))', '[data-header] h1 [data-press]'],
  ]);
  const header = readFileSync(
    join(import.meta.dirname, '../../../../src/renderer/src/operator/top-bar/Header.tsx'),
    'utf8',
  );
  expect(header).toMatch(/<h1\b[^>]*>\s*<button\b[\s\S]*?<span data-press=""[^>]*>\s*Drashti\s*<\/span>/u);
});

/** Sorts the stronger one first. */
const stronger = (a: readonly number[], b: readonly number[]) =>
  (b[0] ?? 0) - (a[0] ?? 0) || (b[1] ?? 0) - (a[1] ?? 0) || (b[2] ?? 0) - (a[2] ?? 0);
/** How strongly a selector says it, as the browser weighs it: ids, then classes, attributes and states, then elements. */
function weight(selector: string): [number, number, number] {
  const sum: [number, number, number] = [0, 0, 0];
  const add = ([ids = 0, states = 0, names = 0]: readonly number[]) => {
    sum[0] += ids;
    sum[1] += states;
    sum[2] += names;
  };
  let rest = selector;
  // :is(), :not() and :has() weigh what the strongest in them does, :where() nothing.
  for (let inner = /:(is|not|has|where)\(/u.exec(rest); inner; inner = /:(is|not|has|where)\(/u.exec(rest)) {
    const from = inner.index + inner[0].length;
    let to = from;
    for (let depth = 1; depth > 0; to += 1) depth += rest[to] === '(' ? 1 : rest[to] === ')' ? -1 : 0;
    const within = selectorsOf(rest.slice(from, to - 1)).map(weight);
    if (inner[1] !== 'where') add(within.sort(stronger)[0] ?? []);
    rest = `${rest.slice(0, inner.index)}${rest.slice(to)}`;
  }
  const states = /\[[^\]]*\]|\.[\w-]+|(?<!:):[\w-]+/gu;
  const ids = /#[\w-]+/gu;
  add([rest.match(ids)?.length ?? 0, rest.match(states)?.length ?? 0, 0]);
  add([
    0,
    0,
    rest
      .replace(states, '')
      .replace(ids, '')
      .match(/[a-z][\w-]*/gu)?.length ?? 0,
  ]);
  return sum;
}
it('a switch’s knob widens under the finger in its own time: no rule that holds it still is as strong as that one', () => {
  expect(weight("html[data-a='on'] body:is(.b, .c):not(#d) > :where(.e):hover span")).toEqual([1, 3, 3]);
  const knob = /\[data-toggle-track\]\s*> span$/u;
  const [wide] = saying('ui/movement/smooth.css', knob, /scale: var\(--a31-knob-pressed\) 1;/u);
  expect(wide?.body).toMatch(/transition: scale [^;]+ !important;/u);
  const own = weight(wide?.selectors[0] ?? '');
  const still = RULES.filter((r) => r.body.includes('transition: none !important;')).flatMap((r) =>
    r.selectors.filter((s) => knob.test(s)),
  );
  // The console's own and the older operator movement's (motion/operator/operator-motion.css).
  expect(still.length).toBeGreaterThan(1);
  for (const selector of still) expect(stronger(own, weight(selector)), selector).toBeLessThan(0);
});

it('what lights a button’s edge or wears its face keeps to the button’s own box under a press, as the words go down', () => {
  const words = saying('styles/buttons.css', /\.today-tile\).*> :not\([^>]*$/u, /^trans(?:form|ition): /u);
  // Under the finger, on the way back, and an arrow's lean beside the way back.
  expect(words).toHaveLength(3);
  for (const piece of [
    'data-console-magnetic-face',
    'data-console-pointer-light-paint',
    'data-console-band',
    'data-card-edge',
    'data-answer-face',
    'data-console-work-face',
  ])
    for (const rule of words)
      for (const selector of rule.selectors)
        expect(selector.slice(selector.lastIndexOf('>')), rule.body).toContain(`[${piece}]`);
});

it('the keys of LIVE’s own rows stand inside their row, and the last row stands off the open tool', () => {
  const rows = ['live-repeating', 'live-timer', 'live-audience-timer', 'live-pip'];
  const both = saying(
    'styles/buttons.css',
    /\[data-testid='live-audience-timer'\][^)]*\)$/u,
    /^padding-block: /u,
  );
  const inShort = (rule: (typeof RULES)[number]) => rule.media.some((m) => m.includes('height'));
  const row = both.find((rule) => !inShort(rule));
  const short = both.find(inShort);
  const room = (rule: (typeof RULES)[number] | undefined) =>
    (/^padding-block: (\d+)px (\d+)px;/u.exec(rule?.body ?? '') ?? []).slice(1).map(Number);
  const [key] = saying(
    'styles/buttons.css',
    /\[data-testid='live-audience-timer'\][^)]*\) \[data-variant\]$/u,
    /--k3-down: /u,
  );
  for (const rule of [row, short, key])
    for (const name of rows) expect(rule?.selectors.join(', '), name).toContain(`[data-testid='${name}']`);
  const [over = NaN, under = NaN] = room(row);
  const [shortOver = NaN, shortUnder = NaN] = room(short);
  const down = Number(/--k3-down: (\d+)px;/u.exec(key?.body ?? '')?.[1]);
  // The side it stands on is drawn that far under its box, and three pixels more: the tray, its line and what it touches.
  expect(under).toBeGreaterThan(down + 3);
  expect(shortUnder).toBeGreaterThan(down + 3);
  // At 1280 × 740 LIVE with a video input's row has 46 px for this one, all told, over the open tool's least (76 px, the
  // Sound desk under it): the 8 px over it, its 28 px keys, its two lines, and nothing under it (tests/e2e/pip/pip-panel.spec.ts).
  expect(8 + 1 + shortOver + 28 + shortUnder + 1).toBeLessThanOrEqual(46);
  expect(over + under).toBeGreaterThan(shortOver + shortUnder);
  // What it stands off: the same room as from the picture's own words to Back and Next, only while there is a row.
  const [last] = saying(
    'operator/layout/columns/arrangement-live.css',
    /\[data-testid='live-lower-rows'\]:has\(> :not\(:empty\)\)::after$/u,
    /height: \d+px;/u,
  );
  expect(Number(/height: (\d+)px;/u.exec(last?.body ?? '')?.[1])).toBeGreaterThanOrEqual(8);
});

it('a slide’s small picture has a thin line round it, not a black frame: its black stops at its edge', () => {
  // A light colour's line lets what is under it through: over the picture's own black it was black, on every slide alike.
  const pictures = [
    'editor/SlideList.tsx',
    'editor/tools/MediaPicker.tsx',
    'practice/PracticeShow.tsx',
  ].flatMap((file) =>
    (
      readFileSync(join(import.meta.dirname, '../../../../src/renderer/src', file), 'utf8').match(
        /(?<=['"])[^'"\n]*\bborder-2 [^'"\n]*\bbg-black\b[^'"\n]*/gu,
      ) ?? []
    ).map((classes) => ({ file, classes })),
  );
  expect(pictures).toHaveLength(4);
  for (const { file, classes } of pictures) expect(classes, file).toMatch(/\bbg-clip-padding\b/u);
  // The slide open in the editor wears its keys' metal, as every chosen row does, not black beside gold.
  const rail = RULES.filter((r) => r.selectors.includes('[data-editor-slide][data-current]::before'));
  expect(rail.some((r) => r.body.includes('background-color: var(--console-chosen-edge,'))).toBe(true);
});

it('a small plate under LIVE holds its key whole, and an open tool’s quiet keys stand clear of the first box', () => {
  const [key] = saying(
    'styles/buttons.css',
    /\[data-testid='status-cards'\] \[data-variant\]$/u,
    /--k3-down: /u,
  );
  const [plate] = saying(
    'styles/buttons.css',
    /\[data-testid='status-cards'\] \[data-notice-card\]:not\(\[data-testid='screens-said'\]\):has\(\[data-variant\]\)$/u,
    /^height: auto;\s*padding-block: /u,
  );
  const down = Number(/--k3-down: (\d+)px;/u.exec(key?.body ?? '')?.[1]);
  // As above: three pixels more than it says are drawn under its box.
  const [, over, under] = /padding-block: (\d+)px (\d+)px;/u.exec(plate?.body ?? '') ?? [];
  expect(Number(under)).toBeGreaterThan(down + 3);
  // Its ring is drawn 2 px over its box: the first plate in sight stands at the place's own edge, which cut it flat.
  expect(Number(over)).toBeGreaterThanOrEqual(2);
  // The screens' line stays 24 px high (tests/e2e/screens/screens-said-still.spec.ts), and so does its key's own box
  // (status-bar-still.spec.ts). What is drawn of the key is lower, on a layer of its own by every key's paint, and whole
  // in the line from its ring to its foot, a pixel more round it than it is down. Its shadow would fall past the line.
  const said = readFileSync(
    join(import.meta.dirname, '../../../../src/renderer/src/screens/ScreensSaid.tsx'),
    'utf8',
  );
  expect(said.match(/className="h-6!(?: [^"]*)?"/gu)).toHaveLength(2);
  const line = (part: RegExp, body: RegExp) => saying('styles/buttons.css', part, body)[0]?.body ?? '';
  const box = line(/\[data-testid='screens-said'\] \[data-variant\]$/u, /isolation: isolate;/u);
  expect(box).toMatch(/--k3-tray: transparent;\s*--k3-contact: transparent;/u);
  expect(box).toMatch(/background: none;\s*box-shadow: none;/u);
  const layer = /\[data-testid='screens-said'\] \[data-variant\]::after$/u;
  const [, over2 = '', beside = '', under2 = ''] =
    /inset: (\d+)px (\d+)px (\d+)px;/u.exec(line(layer, /inset: /u)) ?? [];
  // From the button's 1 px edge, which its box has and this place is counted from. Its ring is drawn 2 px over it.
  expect(1 + Number(over2)).toBeGreaterThanOrEqual(2);
  expect(1 + Number(beside)).toBe(2);
  expect(1 + Number(under2)).toBeGreaterThan(down + 1);
  expect(line(layer, /background-image: var\(--k3-face\);/u)).toContain('var(--k3-stand)');
  // Room round a plate is in no plate's height, so the notices' place would not be made for it (notice-place.ts).
  expect(saying('styles/buttons.css', /\[data-testid='status-cards'\] > /u, /padding|margin/u)).toEqual([]);
  // Their heading is as tall as the key: the room is given only where the window is tall enough.
  const sheet = readFileSync(
    join(import.meta.dirname, '../../../../src/renderer/src/styles/look.css'),
    'utf8',
  );
  expect(sheet).toMatch(
    /@media \(min-height: 760px\) \{\s*& \[data-testid='tool-drawer-scroll'\] \[data-tool-strip\]:has\(\[data-variant='ghost'\]\) \{\s*padding-block-end: 4px;/u,
  );
});
