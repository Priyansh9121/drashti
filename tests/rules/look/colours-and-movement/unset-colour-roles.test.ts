import { describe, expect, it } from 'vitest';
import { APPROVED_APPEARANCES_30 } from '../../../../src/shared/appearance/colours/approved-appearance';
import {
  APPROVED_COLOURS_30,
  approvedConsoleVars30,
} from '../../../../src/shared/appearance/colours/approved-look';
import { appearanceVars } from '../../../../src/shared/appearance/colours/vars';
import { contrastRatio } from '../../../../src/shared/words/contrast';
import { EARLIER_COLOURS } from '../../../../src/main/appearance/earlier-colours';
import {
  declarationsOf,
  forcedColoursOnly,
  styleRulesOf,
  windowStyleRules,
  type StyleRule,
} from '../../../../src/main/testing/style-rules/window-style-rules';

/*
 * alpha.29's sets gave a window some hundred colour roles (--zone-bar-muted, --zone-left-selected, …). The 55 approved
 * colours give a zone its surfaces, its lines and its fields alone, and every page clears the rest. `var(--role)` of a
 * role nobody sets makes its whole declaration void: the words keep the colour they inherit, a ground is clear, a border
 * takes the words' colour. So in Pro Mode a clear with nothing to clear looked ready to press (alpha.31).
 *
 * Every such use is found here. A sheet names the role itself for the approved colours (a rule of its own under CONSOLE),
 * or gives a fallback, or is listed below with what paints the place instead.
 */
const CONSOLE = /^(?:html|:root)\[data-arrangement='console'\](?:\[[^\]]+\])*\[data-appearance\]/u;
/** Rules of an arrangement alpha.31 has no more. */
const RETIRED = /data-arrangement='(?!console')/u;

/** Where the void is right: something else paints it, or it is never drawn in Console. */
const PAINTED: readonly (readonly [file: string, selector: string, why: string])[] = [
  [
    'operator/layout/arrangement-grid.css',
    '.arrangement-slot[data-zone=',
    'console-look.css paints each zone',
  ],
  [
    'operator/layout/arrangement-grid.css',
    ".arrangement-boundary[data-arrangement-boundary='top']",
    'the top bar draws its own metal line there (shine.css, look.css)',
  ],
  [
    'operator/top-bar/header-arrangement.css',
    '[data-header-arranged]',
    'console-look.css paints the top bar',
  ],
  [
    'operator/top-bar/header-arrangement.css',
    '.arrangement-header-day',
    'the top bar has one colour of words',
  ],
  [
    'operator/layout/columns/arrangement-live.css',
    '.arrangement-next',
    'LIVE beside NEXT: no arrangement of Console',
  ],
  [
    'operator/tools/tool-rail-placement.css',
    '.placed-tools [data-tool-status]',
    'a lamp of its own (shine.css)',
  ],
  [
    'operator/tools/tool-rail-placement.css',
    "[data-tool-placement='grid']",
    'Console has its tools in a rail',
  ],
  ['operator/tools/tool-rail-placement.css', '.placed-tools-menu', 'only the top bar’s tools fold into More'],
  ['wallpapers/wallpaper-row.css', '.arrangement-wallpaper-row > button', 'both are keys (buttons.css)'],
  [
    'wallpapers/wallpaper-row.css',
    ".arrangement-wallpaper-row > .arrangement-wallpaper-main[data-lit='true']",
    'red while it is on (console-look.css)',
  ],
];

const bare = (value: string): string[] =>
  [...value.matchAll(/var\(\s*(--[\w-]+)\s*\)/gu)].map((m) => m[1] ?? '');

/** The roles no approved colour gives a value. */
function unset(): Set<string> {
  const given = APPROVED_APPEARANCES_30.map((appearance, i) => ({
    ...appearanceVars(appearance),
    ...approvedConsoleVars30(APPROVED_COLOURS_30[i]?.t),
  }));
  return new Set(
    Object.keys(EARLIER_COLOURS.resetVars).filter((role) =>
      given.some((vars) => (vars[role] ?? 'initial') === 'initial'),
    ),
  );
}

/** Every painted declaration that a role nobody sets makes void in the approved colours. */
function voids(rules: readonly StyleRule[]): string[] {
  const names = unset();
  const said = new Map<string, Set<string>>();
  for (const r of rules)
    if (r.selectors.every((s) => CONSOLE.test(s)))
      for (const { property } of declarationsOf(r.body))
        if (property.startsWith('--')) said.set(r.file, (said.get(r.file) ?? new Set()).add(property));
  const drawn = rules.filter(
    (r) => !forcedColoursOnly(r.media) && !r.selectors.every((s) => RETIRED.test(s)),
  );
  const isVoid = (file: string, value: string) =>
    bare(value).some((name) => names.has(name) && said.get(file)?.has(name) !== true);
  // A name that only hands a void on (`--wallpaper-text: var(--zone-left-text)`) is void where it is used.
  for (let before = -1; before !== names.size;) {
    before = names.size;
    for (const r of drawn)
      for (const { property, value } of declarationsOf(r.body))
        if (/^--(?!color-)/u.test(property) && isVoid(r.file, value) && !said.get(r.file)?.has(property))
          names.add(property);
  }
  return drawn.flatMap((r) =>
    declarationsOf(r.body)
      .filter(({ property, value }) => !property.startsWith('--') && isVoid(r.file, value))
      .flatMap(({ property, value }) =>
        r.selectors
          .filter((s) => !RETIRED.test(s))
          .filter((s) => !PAINTED.some(([file, start]) => file === r.file && s.includes(start)))
          .map((s) => `${r.file}: ${s} { ${property}: ${value} }`),
      ),
  );
}

describe('a colour role that no approved colour sets', () => {
  it('is never asked for with nothing to fall back on', () => {
    expect(unset().has('--zone-bar-muted')).toBe(true);
    expect(unset().has('--zone-bar-line')).toBe(false);
    expect(voids(windowStyleRules())).toEqual([]);
  });

  it('is found by this test where it is', () => {
    const bar = '.bar > button[data-dimmed] { color: var(--zone-bar-muted); }';
    const at = (css: string) => voids(styleRulesOf('operator/x.css', css));
    expect(at(bar)).toEqual(['operator/x.css: .bar > button[data-dimmed] { color: var(--zone-bar-muted) }']);
    expect(at('.a { --b: var(--zone-left-text); } .c { color: var(--b); }')).toHaveLength(1);
    expect(at('.a { color: var(--zone-bar-muted, red); }')).toEqual([]);
    expect(at('.a { border-color: var(--zone-bar-line); }')).toEqual([]);
    const own = ":root[data-arrangement='console'][data-appearance] .bar { --zone-bar-muted: red; }";
    expect(at(`${own} ${bar}`)).toEqual([]);
  });

  it('is listed as painted by something else only while a rule still asks for it', () => {
    const rules = windowStyleRules();
    for (const [file, start] of PAINTED)
      expect(
        rules.some(
          (r) =>
            r.file === file &&
            r.selectors.some((s) => s.includes(start)) &&
            bare(r.body).some((n) => unset().has(n) || n.startsWith('--wallpaper-')),
        ),
        `${file}: ${start}`,
      ).toBe(true);
  });
});

/**
 * In a contrast theme the system paints every ground its own, but a clear one stays clear. The approved colours' rules
 * are left out there, so a role that nobody sets made the left column's panel colour void, and the Library lay over the
 * playlists as clear as glass, its words on theirs.
 */
function voidPanels(rules: readonly StyleRule[]): string[] {
  const names = unset();
  const there = rules.filter(
    (r) => !r.media.some((m) => /not \(forced-colors: active\)|forced-colors: none/u.test(m)),
  );
  const panels = (r: StyleRule) =>
    declarationsOf(r.body).filter(({ property }) =>
      /^--(?:color-(?:panel|field)|wallpaper-surface)/u.test(property),
    );
  const given = (file: string, selector: string, property: string, after: number) =>
    there.some(
      (r, i) =>
        r.file === file &&
        (r.selectors.every((s) => CONSOLE.test(s)) || (i > after && r.selectors.includes(selector))) &&
        declarationsOf(r.body).some(
          (d) => d.property === property && !bare(d.value).some((n) => names.has(n)),
        ),
    );
  return there.flatMap((r, i) =>
    r.selectors
      .filter((s) => !RETIRED.test(s))
      .flatMap((s) =>
        panels(r)
          .filter(({ value }) => bare(value).some((n) => names.has(n) && !given(r.file, s, n, i)))
          .filter(({ property }) => !given(r.file, s, property, i))
          .map(({ property, value }) => `${r.file}: ${s} { ${property}: ${value} }`),
      ),
  );
}

it('a contrast theme: no panel’s colour is void, so nothing shows through what lies over it', () => {
  const column = '.column { --color-panel: var(--zone-left-surface); }';
  const at = (css: string) => voidPanels(styleRulesOf('operator/x.css', css));
  expect(at(column)).toHaveLength(1);
  expect(at(`${column} @media not (forced-colors: active) { .column { --color-panel: red; } }`)).toHaveLength(
    1,
  );
  expect(at(`${column} @media (forced-colors: active) { .column { --color-panel: Canvas; } }`)).toEqual([]);
  expect(voidPanels(windowStyleRules())).toEqual([]);
});

it('a clear with nothing up is quieter than one that can be pressed, and still read, in all 55 colours', () => {
  const [rule] = windowStyleRules().filter(
    (r) => r.file === 'operator/layout/arrangement-bottom.css' && r.body.includes('--zone-bar-muted: '),
  );
  const said = declarationsOf(rule?.body ?? '').find((d) => d.property === '--zone-bar-muted');
  expect(said?.value).toBe('var(--console-quiet-s1)');
  for (const { id, t } of APPROVED_COLOURS_30) {
    const quiet = approvedConsoleVars30(t)['--console-quiet-s1'] ?? '';
    expect(contrastRatio(quiet, t.s1), id).toBeGreaterThanOrEqual(7);
    expect(contrastRatio(t.tx, quiet), id).toBeGreaterThanOrEqual(1.5);
  }
});
