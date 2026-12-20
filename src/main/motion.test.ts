import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * Motion in the interface is all tokens (Session 26g, "Rising", the design lab's table):
 * every duration, delay and easing is a --dur-*, --delay-*, --stagger-* or --ease-* in app.css, with
 * the lab's values, and nothing in the window's code or styles uses a number of its own. The
 * audience screens' own motion (render/, output/, program/, the stage display) is the show's, not
 * the interface's: Session 27.
 */

const renderer = join(__dirname, '..', 'renderer', 'src');
const css = readFileSync(join(renderer, 'styles', 'app.css'), 'utf8');
/** The operator window's newer motion (alpha.24, uimotion): the sections' folds and the controls' answers. */
const motionCss = readFileSync(join(renderer, 'ui', 'motion.css'), 'utf8');

/** The :root block that holds the tokens. */
const rootBlock = (() => {
  const at = /^:root\s*\{/mu.exec(css)?.index ?? -1;
  const end = css.indexOf('\n}', at);
  return at < 0 ? '' : css.slice(at, end + 2);
})();
const token = (name: string) => new RegExp(`--${name}:\\s*([^;]+);`, 'u').exec(rootBlock)?.[1]?.trim();

/** The design lab's table (the design lab's README, "Motion"), with the few the build added. */
const TABLE: Record<string, string> = {
  'dur-instant': '0ms',
  'dur-press': '90ms',
  'dur-hover': '120ms',
  'dur-exit': '150ms',
  'dur-menu': '160ms',
  'dur-notice': '200ms',
  'dur-dialog': '220ms',
  'dur-scrim': '200ms',
  'dur-panel': '240ms',
  'dur-move': '180ms',
  'dur-step': '320ms',
  'dur-empty': '520ms',
  'dur-light': '1400ms',
  'ease-out': 'cubic-bezier(0.23, 1, 0.32, 1)',
  'ease-drawer': 'cubic-bezier(0.32, 0.72, 0, 1)',
  'ease-in-out': 'cubic-bezier(0.65, 0, 0.35, 1)',
  'ease-flame': 'cubic-bezier(0.2, 0.8, 0.25, 1)',
  'rise-notice': '6px',
  rise: '8px',
  'rise-lg': '14px',
  'slide-sheet': '16px',
  // Lively (Session 40), from the motion skills' tables: moving on MD3's standard curve, arrivals 30 ms apart.
  'dur-glide': '240ms',
  'dur-arrive': '220ms',
  'stagger-arrive': '30ms',
  'arrive-most': '8',
  'dur-open': '200ms',
  'dur-crossfade': '200ms',
  'ease-glide': 'cubic-bezier(0.2, 0, 0, 1)',
  'rise-arrive': '6px',
  // alpha.24 (uimotion, the owner's "more interactive, more animated, more transitions"): out on an ease-in (the
  // release lead's "ease-out in, ease-in out"), a press dims, a hover lifts a pixel (Lively).
  'ease-in': 'cubic-bezier(0.32, 0, 0.67, 0)',
  lift: '1px',
  // The Sutra (alpha.28 UI pass, a28-design-motion's motion.md): a pointed-at edge leaves in about 70 % of its arrival,
  // a press sinks a pixel (alpha.24's 0.85 dim and Lively's 0.97 press retired), a chosen rail is drawn in 200 ms, a
  // surface's thread in Calm's 180 ms budget.
  'dur-hover-out': '90ms',
  'press-sink': '1px',
  'press-shade': 'inset 0 1px 0 var(--depth-thumb)',
  'dur-select': '200ms',
  rail: '4px',
  'rail-hover': '2px',
  'dur-thread': '180ms',
  thread: '2px',
  // Lively (Session 42): the band sweeps in once as the appearance changes, a block every 40 ms, all of it within
  // the motion skills' 500 ms (one entry under 800 ms, the stagger under 500 ms in all).
  'dur-sweep': '320ms',
  'stagger-sweep': '40ms',
  // Live appearances (Session 60, the owner's Q60-36 (3)): slow loops in the header and the band, on a sine curve.
  'dur-look-fade': '1200ms',
  'dur-look-drift': '40000ms',
  'dur-look-shimmer': '9600ms',
  'dur-look-glint': '14000ms',
  'dur-look-sparkle': '2400ms',
  'dur-look-glow': '4800ms',
  'dur-look-petal': '12000ms',
  'dur-look-puff': '16000ms',
  'dur-look-rain': '1600ms',
  'dur-look-kite': '30000ms',
  'dur-look-cloud': '72000ms',
  'stagger-look': '2400ms',
  'ease-look': 'cubic-bezier(0.37, 0, 0.63, 1)',
  'ease-look-steady': 'linear',
};

/** The window's own code: every .ts and .tsx under src/renderer/src but the audience screens'. */
const AUDIENCE = ['render', 'output', 'program', join('web', 'stage'), 'sharpen', 'audio'];
function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return AUDIENCE.includes(relative(renderer, path)) ? [] : files(path);
    return /\.tsx?$/u.test(name) && !/\.test\.tsx?$/u.test(name) ? [path] : [];
  });
}

/** A number of its own, where motion is said: a class, an inline style, or an animate() call. */
const OWN_NUMBERS: readonly (readonly [RegExp, string])[] = [
  [/\b(?:duration|delay)-(?:\d|\[)/u, 'a Tailwind duration or delay'],
  [/\bease-\[/u, 'a Tailwind easing of its own'],
  [/\banimate-(?:\[|ping|pulse|bounce)\b/u, 'a Tailwind animation of its own'],
  [
    /\b(?:transition|animation)(?:Duration|Delay)?:\s*['"`][^'"`]*\d+m?s\b/u,
    'an inline transition or animation',
  ],
  [/\bduration:\s*\d/u, 'an animate() with its own duration'],
  [/\beasing:\s*['"`]/u, 'an animate() with its own easing'],
];

describe('motion in the interface is tokens', () => {
  it('has the design lab’s table, every duration and easing a token', () => {
    const wrong = Object.entries(TABLE)
      .filter(([name, value]) => token(name) !== value)
      .map(([name, value]) => `--${name}: ${token(name) ?? 'missing'} (the table says ${value})`);
    expect(wrong).toEqual([]);
  });

  it('Tailwind’s own transitions and the spinner take the tokens', () => {
    expect(css).toMatch(/--default-transition-duration:\s*var\(--dur-hover\)/u);
    expect(css).toMatch(/--default-transition-timing-function:\s*var\(--ease-out\)/u);
    expect(css).toMatch(/--animate-spin:\s*spin var\(--dur-spin\)/u);
  });

  it('app.css and ui/motion.css use no number of their own for an animation or transition', () => {
    const outside = `${css.replace(rootBlock, '')}\n${motionCss}`;
    const own = [...outside.matchAll(/\b(animation|transition)(?:-duration|-delay)?\s*:\s*([^;]+);/gu)]
      .map((m) => m[0])
      .filter((d) => /\d+(?:\.\d+)?m?s\b/u.test(d.replace(/var\([^)]*\)/gu, '')));
    expect(own).toEqual([]);
  });

  it('would see a number of its own (the patterns, on lines that have one)', () => {
    const bad = [
      '<div className="transition-opacity duration-300">',
      '<div className="delay-[40ms]">',
      "style={{ transition: 'opacity 200ms ease-out' }}",
      "row.animate(frames, { duration: 180, easing: 'ease-out' });",
      '<span className="animate-pulse">',
    ];
    for (const line of bad)
      expect(
        OWN_NUMBERS.some(([pattern]) => pattern.test(line)),
        line,
      ).toBe(true);
    const good = [
      '<div className="transition-colors">',
      'row.animate(frames, { duration: time, easing: curve });',
    ];
    for (const line of good)
      expect(
        OWN_NUMBERS.some(([pattern]) => pattern.test(line)),
        line,
      ).toBe(false);
  });

  it('things arrive only in their one-off places, and one after another only on one-off arrivals', () => {
    // Decision 4 (15 Oct 2026): notices, the first start's words and the empty places' steps; never a
    // list, a show control or anything repeated.
    const ARRIVING = new Set([
      join('ui', 'Dialog.tsx'),
      join('ui', 'Menu.tsx'),
      join('ui', 'Notice.tsx'),
      join('ui', 'States.tsx'),
      join('help', 'WhatIsThis.tsx'),
      join('operator', 'StatusBar.tsx'),
      join('operator', 'RecoveryBanner.tsx'),
      // Kept, unused since alpha.28's Today (P8), until the owner says it may go (his no-deletion rule).
      join('operator', 'StartHere.tsx'),
      join('setup', 'Welcome.tsx'),
      // alpha.28 pipgaps (beb6f071d), after the owner's "remove picture in picture from right side. only keep on top."
      // (11 Dec 2026 ~18:27): Picture in Picture's window is its panel now, so its ? is in that window's header, and
      // its card arrives as every ? card does (help/WhatIsThis.tsx's 'pop', once, on a press). Its page is one of the
      // preload's own windows (checked below), so Off and reduced motion stop it there as in the operator window.
      join('pip', 'PipAsk.tsx'),
    ]);
    // alpha.28 UI pass, P8: Start here is kept, unused; Today is simply there.
    const ONE_AFTER_ANOTHER = new Set([join('operator', 'StartHere.tsx'), join('setup', 'Welcome.tsx')]);
    // Lively (Session 40), Priyansh's choice beside Calm: a playlist's cards just opened arrive one after another,
    // and a folded panel's insides as it opens; never a show control, never while the show changes (ui/motion.ts).
    // alpha.24 (uimotion): a tab's panel arrives as another tab is chosen (Lively), in ui/Tabs.tsx.
    const LIVELY = new Set([
      join('playlists', 'OpenPlaylist.tsx'),
      join('ui', 'Panel.tsx'),
      join('ui', 'Tabs.tsx'),
      join('ui', 'motion.ts'),
    ]);
    const arriving: string[] = [];
    const staggered: string[] = [];
    const lively: string[] = [];
    const folding: string[] = [];
    const tabsArrive: boolean[] = [];
    for (const file of files(renderer)) {
      const text = readFileSync(file, 'utf8');
      const at = relative(renderer, file);
      if (text.includes('data-motion=') && !ARRIVING.has(at)) arriving.push(at);
      if (text.includes("'--i'") && !ONE_AFTER_ANOTHER.has(at) && !LIVELY.has(at)) staggered.push(at);
      if (text.includes('data-lively=') && !LIVELY.has(at)) lively.push(at);
      // A section's fold (alpha.24): only a Panel or a PanelGroup folds.
      if (text.includes('data-fold=') && at !== join('ui', 'Panel.tsx')) folding.push(at);
      if (at === join('ui', 'Tabs.tsx')) tabsArrive.push(text.includes('data-lively='));
    }
    expect(arriving).toEqual([]);
    const preload = readFileSync(join(__dirname, '..', 'preload', 'index.ts'), 'utf8');
    const ownWindows = /const OWN_WINDOWS[^=]*=\s*\[([^\]]*)\]/u.exec(preload)?.[1] ?? '';
    expect(ownWindows, 'the preload draws the interface motion in the Picture in Picture window').toContain(
      "'pip'",
    );
    expect(staggered).toEqual([]);
    expect(lively).toEqual([]);
    expect(folding).toEqual([]);
    expect(tabsArrive).toEqual([true]);
  });

  it('the window’s code says no duration, delay or easing of its own', () => {
    const found: string[] = [];
    for (const file of files(renderer)) {
      const text = readFileSync(file, 'utf8');
      text.split('\n').forEach((line, i) => {
        for (const [pattern, what] of OWN_NUMBERS)
          if (pattern.test(line)) found.push(`${relative(renderer, file)}:${String(i + 1)}: ${what}`);
      });
    }
    expect(found).toEqual([]);
  });

  /*
   * alpha.24 (uimotion; the owner's QA24-UI-3 "more interactive and more animated, more transitions"; the release
   * lead's perf rules: transform and opacity, nothing while the window opens, nothing without a graphics chip, as a
   * live look's touch): a section under LIVE folds and unfolds, the controls that are not show controls answer the
   * pointer and the keyboard, and Off and reduced motion stop all of it (app.css's own rules).
   */
  /** Every rule of a style sheet: its selectors and its declarations (no nesting in these files). */
  const rules = (text: string) =>
    [...text.replace(/\/\*[\s\S]*?\*\//gu, '').matchAll(/([^{}@]+)\{([^{}]*)\}/gu)].map((m) => ({
      selectors: (m[1] ?? '').split(',').map((sel) => sel.trim().replace(/\s+/gu, ' ')),
      body: (m[2] ?? '').trim(),
    }));
  const ruleFor = (text: string, selector: string) =>
    rules(text).find((r) => r.selectors.includes(selector))?.body ?? '';

  it('a section’s fold: Calm fades its insides in, Lively unrolls them; what folds away leaves as a copy (Calm fading, Lively rolling up)', () => {
    expect(ruleFor(motionCss, "[data-fold='calm']")).toMatch(
      /^animation:\s*fade-in var\(--dur-open\) var\(--ease-out\) both;$/u,
    );
    expect(ruleFor(motionCss, "[data-leaving='fold']")).toMatch(
      /^animation:\s*fade-out var\(--dur-exit\) var\(--ease-in\) both;$/u,
    );
    expect(ruleFor(motionCss, "[data-leaving='fold-lively']")).toMatch(
      /^animation:\s*fold-up calc\(var\(--dur-exit\) \* var\(--lively-time\)\) var\(--ease-in\) both;$/u,
    );
    // Lively's unroll: its insides shown from the top down and faded in, by clip and opacity alone (no box moves).
    expect(
      ruleFor(css, ":root[data-interface-motion='lively'][data-chip='yes'] [data-lively='open']"),
    ).toMatch(
      /^animation:\s*lively-open calc\(var\(--dur-open\) \* var\(--lively-time\)\) var\(--ease-out\) both;$/u,
    );
    const keyframes = (text: string, name: string) =>
      new RegExp(`@keyframes ${name} \\{([\\s\\S]*?)\\n\\}`, 'u').exec(text)?.[1] ?? '';
    expect(keyframes(css, 'lively-open')).toMatch(/clip-path:\s*inset\(0 0 100% 0\)/u);
    expect(keyframes(css, 'lively-open')).not.toMatch(/transform|translate|height/u);
    expect(keyframes(motionCss, 'fold-up')).toMatch(/clip-path:\s*inset\(0 0 100% 0\)/u);
    expect(keyframes(motionCss, 'fold-up')).not.toMatch(/transform|translate|height/u);
  });

  it('the controls’ answers reach no show control, and start only once the window has opened, with a graphics chip', () => {
    // What moves is a transition; what a control looks like pointed at is the test after this one's (motion.spec :684).
    const MOVES = /(?:^|;)\s*transition[a-z-]*\s*:/u;
    const moving = rules(motionCss).filter((r) => MOVES.test(r.body) && !r.selectors[0]?.startsWith('['));
    expect(moving.length).toBeGreaterThan(0);
    const wrong = moving.flatMap((r) =>
      r.selectors.filter(
        (sel) =>
          !sel.startsWith(":root[data-opened][data-chip='yes']") ||
          (/\[data-variant\]|\[data-row\]|\.d-row|role='tab'|role\^='menuitem'/u.test(sel) &&
            !sel.includes(':not([data-show-control]')),
      ),
    );
    expect(wrong).toEqual([]);
    // The buttons and the fold's chevron named.
    const named = moving.flatMap((r) => r.selectors).join('\n');
    for (const kind of ['[data-variant]', '[data-fold-chevron]']) expect(named, kind).toContain(kind);
    // Only transform and opacity move (lead 2's decision on the hands-on pass, problem 3): a press sinks by translate over
    // --dur-press (the Sutra, alpha.28 UI pass: never dimmed), and the focus ring is there at once, as before alpha.24,
    // nothing of it moving (the keyboard's checks read it at once).
    expect(
      ruleFor(
        motionCss,
        ":root[data-opened][data-chip='yes'] [data-variant]:not([data-show-control]):not([data-show-control] *):not(:disabled):not( [aria-disabled='true'] ):active",
      ),
    ).toMatch(
      /^transition-property: color, background-color, border-color, box-shadow, translate;\s*transition-duration: var\(--dur-press\);$/u,
    );
    expect(motionCss).not.toMatch(/--press-dim|--press-scale/u);
    expect(css).not.toMatch(/--press-dim|--press-scale/u);
    expect(motionCss).not.toMatch(/outline|brightness|\bfilter:/u);
  });

  /*
   * The window opens settled under a resting pointer too (motion.spec :684; a28-prefinal, 12 Dec 2026: started again in
   * Lively under a pointer resting on a tool's button, the button lifted just after the window opened, its 120 ms
   * --dur-hover running as data-opened came). What a control looks like pointed at never waits for the window to open,
   * only its moving does: <html> taking data-opened changes no look, so it starts nothing. Lively's lift and Calm's edge
   * still wait for a graphics chip and never reach a show control.
   */
  /** Where a control names it, a show control is left out of it, and anything in one. */
  const SHOW_EXCLUDED = ':not([data-show-control]):not([data-show-control] *)';
  const TRANSITION = /(?:^|;)\s*transition[a-z-]*\s*:/u;
  /**
   * ui/motion.css's own looks, the only ones: Lively's lift, and the Sutra's (alpha.28 UI pass) edge pointed at, in Calm
   * and Lively alike (it replaced Calm's lone inset ring; the primary keeps its own light; pressed, the press's shade
   * instead), and its press, a pixel's sink with a pressed-in shade (it replaced alpha.24's dim and Lively's 97 %
   * press). None reaches a control that is disabled, or only says so (aria-disabled, the Sabha flow's Back and Next).
   */
  const LOOK_LIST = [
    `:root:not([data-arrangement='console'])[data-chip='yes'] [data-variant]${SHOW_EXCLUDED}:not(:disabled):not( [aria-disabled='true'] ):not([role='switch']):active`,
    `:root:not([data-arrangement='console'])[data-chip='yes'][data-interface-motion='lively'] [data-variant]${SHOW_EXCLUDED}:not(:disabled):not( [aria-disabled='true'] ):hover:not(:active)`,
    `:root[data-chip='yes'] [data-variant]${SHOW_EXCLUDED}:not(:has([data-show-control])):not( :disabled ):not([aria-disabled='true']):not([data-variant='primary']):hover:not(:active)`,
  ];
  /** A control the looks and the answers name: a button (by its variant), a row (its d-row hook too), a tab or a menu's choice. */
  const CONTROL = /\[data-variant\]|\[data-row\]|\.d-row|role='tab'|role\^='menuitem'/u;
  /**
   * What is wrong with a style sheet's looks: every rule that moves a box (translate, rotate, scale, transform, filter),
   * with its transition or without, wherever it is in the sheet, and every rule that draws a control's look (box-shadow,
   * opacity) with no transition. Each is one of LOOK_LIST exactly, waits for a graphics chip on <html>, never for the
   * window to open, and where it names a control, leaves the show controls out.
   */
  const lookFaults = (text: string): string[] => {
    const MOVES_A_BOX = /(?:^|;)\s*(?:translate|rotate|scale|transform|filter)\s*:/u;
    const SHOWN = /(?:^|;)\s*(?:box-shadow|opacity)\s*:/u;
    const looks = rules(text).flatMap((r) =>
      MOVES_A_BOX.test(r.body) ||
      (SHOWN.test(r.body) && !TRANSITION.test(r.body) && r.selectors.some((sel) => CONTROL.test(sel)))
        ? r.selectors
        : [],
    );
    return [
      ...looks
        .filter((sel) => !LOOK_LIST.includes(sel))
        .map((sel) => `not one of ui/motion.css’s looks: ${sel}`),
      ...LOOK_LIST.filter((sel) => !looks.includes(sel)).map((sel) => `missing: ${sel}`),
      ...looks
        .filter((sel) => sel.includes('[data-opened]'))
        .map((sel) => `waits for the window to open: ${sel}`),
      ...looks
        .filter((sel) => !(sel.split(' ')[0] ?? '').includes("[data-chip='yes']"))
        .map((sel) => `no graphics chip: ${sel}`),
      ...looks
        .filter((sel) => CONTROL.test(sel) && !sel.includes(SHOW_EXCLUDED))
        .map((sel) => `reaches a show control: ${sel}`),
    ];
  };

  it('what a control looks like pointed at never waits for the window to open, only its moving does (motion.spec :684)', () => {
    expect(lookFaults(motionCss)).toEqual([]);
    // Their moving still waits for the window to have opened: Lively's lift eases only from then on.
    expect(
      ruleFor(
        motionCss,
        ":root[data-opened][data-chip='yes'][data-interface-motion='lively'] [data-variant]:not([data-show-control])",
      ),
    ).toMatch(/^transition-property:[^;]*\btranslate\b/u);
  });

  /*
   * The looks' check sees every look, not only a button's pointed at (a28-integ-trial's review of 4ccee3f27: a made-up
   * tab that turns pointed at passed both checks, where the one before :684's fix saw it). Each made-up rule here, added
   * to ui/motion.css, is one the check names: a tab, a row or a button that moves with no graphics chip, waits for the
   * window to open or reaches a show control, with its transition or without, inside <html>'s rules or outside them.
   */
  it('would see a look that is not one of ui/motion.css’s own (the made-up tab and more)', () => {
    const madeUp = [
      ":root[data-chip='yes'] [role='tab']:hover { rotate: 1deg }",
      ":root[data-opened][data-chip='yes'] [data-row]:hover { translate: 0 -1px }",
      `:root[data-opened][data-chip='yes'] [role='tab']${SHOW_EXCLUDED}:hover { translate: 0 -1px; transition-property: translate }`,
      '[data-variant]:focus-visible { scale: 1.02 }',
      `:root[data-chip='yes'][data-interface-motion='lively'] [data-variant]${SHOW_EXCLUDED}:focus-visible { translate: 0 -1px }`,
      `:root[data-chip='yes'] [role^='menuitem']${SHOW_EXCLUDED}:hover { box-shadow: inset 0 0 0 1px red }`,
    ];
    for (const rule of madeUp) {
      const selector = rule.slice(0, rule.indexOf(' {'));
      expect(lookFaults(`${motionCss}\n${rule}\n`).join('\n'), rule).toContain(selector);
    }
  });

  /*
   * The release lead's review of uimotion (27 Nov 2026), MUST-1 (option b, answered as recommended, the owner's "till
   * 9:00AM"): without a graphics chip, Lively is held whole and the window looks as Calm's (the new install's default
   * stays Lively). S2: a section's insides that hold a show control are there at once. S3: the chevron turns only for a
   * fold that moves. S6: a menu's choices never ease outside ui/motion.css's guard (and, since the hands-on pass's
   * problem 3, not at all).
   */
  it('all of Lively waits for a graphics chip: every Lively rule in app.css and ui/motion.css names data-chip', () => {
    const lively = [...rules(css), ...rules(motionCss)].flatMap((r) =>
      r.selectors.filter((sel) => sel.includes("[data-interface-motion='lively']")),
    );
    expect(lively.length).toBeGreaterThan(8);
    // Named on <html> itself, with the motion: the root's own part of the selector holds both.
    const onRoot = (sel: string) => sel.split(' ')[0] ?? '';
    expect(lively.filter((sel) => !onRoot(sel).includes("[data-chip='yes']"))).toEqual([]);
  });

  it('a section whose insides hold a show control shows them at once, in Calm and in Lively', () => {
    expect(ruleFor(motionCss, '[data-fold]:has([data-show-control])')).toBe('animation: none;');
    expect(
      ruleFor(
        motionCss,
        ":root[data-interface-motion='lively'][data-chip='yes'] [data-lively='open']:has([data-show-control])",
      ),
    ).toBe('animation: none;');
  });

  it('the chevron turns only for a fold that moves, and a menu’s choices have no transition of their own', () => {
    const turning = rules(motionCss).filter((r) =>
      r.selectors.some((sel) => sel.includes('[data-fold-chevron]')),
    );
    expect(turning.flatMap((r) => r.selectors)).toEqual([
      ":root[data-opened][data-chip='yes'] [data-fold-chevron][data-turning]",
    ]);
    // S6, met by lead 2's decision on the hands-on pass (problem 3): with the ring at once, a menu's choices have no
    // transition at all, neither of their own nor from ui/motion.css.
    expect(motionCss).not.toMatch(/menuitem/u);
    const menu = readFileSync(join(renderer, 'ui', 'Menu.tsx'), 'utf8');
    expect(menu).not.toMatch(/\btransition-colors\b/u);
  });

  /*
   * S4: every control in the sections under LIVE that changes what the hall sees or hears is a show control (Button's
   * or IconButton's `instant`), so none of them ever glides, fades its colour or is covered by a fold's copy.
   */
  it('the sections’ controls that change the hall are show controls', () => {
    const HALL =
      /type:\s*'(?:showMessage|hideMessage|startTimer|resetTimer|showAudienceTimer|hideAudienceTimer|setStageMessage|clearStageMessage|skip|goVideoCue|cancelVideoCue|resetLiveZoom|moveTo|clearLayer|setTranslationHidden)'|counts \? 'pauseTimer'|dispatch\('(?:pauseMusic|resumeMusic|musicNext|musicPrevious)'\)|dispatch\((?:play|pause)Command\(|\bjump\(layer, m\.id\)|toggleInputOnAudience\(|onClick=\{\(\) => by\(|onClick=\{show\}|\bshow\(r\)|Show the countdown|>\s*Show\s*<\/Button>/u;
    /** Each <Button …> or <IconButton …>: its opening tag, and with a Button's words up to </Button>. */
    const tags = (text: string) =>
      [...text.matchAll(/<(Button|IconButton)\b/gu)].map((m) => {
        let depth = 0;
        let end = m.index;
        for (let i = m.index; i < text.length; i++) {
          const ch = text[i];
          if (ch === '{') depth += 1;
          else if (ch === '}') depth -= 1;
          else if (ch === '>' && depth === 0) {
            end = i;
            break;
          }
        }
        const open = text.slice(m.index, end + 1);
        const words = open.endsWith('/>') ? '' : text.slice(end, text.indexOf('</Button>', end) + 9);
        return { open, all: open + words };
      });
    const FILES: Record<string, number> = {
      [join('operator', 'TimersPanel.tsx')]: 6,
      [join('operator', 'MessagesPanel.tsx')]: 2,
      [join('operator', 'StageControls.tsx')]: 3,
      [join('music', 'MusicPanel.tsx')]: 4,
      // QA24-UIMOTION-SKIP (answered as recommended, the owner's "till 9:00AM"): what the hall hears, under LIVE and
      // in Audio: the 15 s skips, the time bar's Play and Pause, the marker jumps; and Simple Mode's "… on the
      // audience" (under Audio there, so a fold's copy or a glide could reach it).
      [join('markers', 'SkipButtons.tsx')]: 2,
      [join('markers', 'PlayingBars.tsx')]: 2,
      [join('markers', 'MarkersDialog.tsx')]: 1,
      [join('operator', 'InputOnAudience.tsx')]: 1,
      // The release lead's bug hunt of alpha.24's merged diff (S3-1): the cued video's Go and Cancel, the stage and
      // audience timers' controls, the live picture's zoom (out, in, back), Resume at …, and the notices' Take
      // off / Clear buttons (a video input gone; a window's and a stream link's went with Show a Window… and Show a
      // Stream Link…).
      [join('operator', 'VideoCueStrip.tsx')]: 2,
      [join('operator', 'StageTimerControls.tsx')]: 3,
      [join('operator', 'AudienceTimerControls.tsx')]: 4,
      [join('operator', 'LiveZoom.tsx')]: 3,
      [join('markers', 'ResumeOffers.tsx')]: 1,
      [join('video-inputs', 'VideoInputNotice.tsx')]: 1,
      // The release lead's re-review of 198f182cb (SHOULD-1): LIVE's Hide translation / Show checked translation.
      [join('operator', 'PreparedTranslationStatus.tsx')]: 1,
    };
    for (const [file, count] of Object.entries(FILES)) {
      const hall = tags(readFileSync(join(renderer, file), 'utf8')).filter((t) => HALL.test(t.all));
      expect(hall.length, file).toBe(count);
      expect(
        hall.filter((t) => !/\binstant\b/u.test(t.open)).map((t) => t.open),
        file,
      ).toEqual([]);
    }
  });
});

/*
 * The Layouts (alpha.28 UI pass, the owner's "we put layout selection as well"; a28-design-motion's motion.md §8): each
 * Layout's motion is the Sutra's tokens with its own values (styles/layouts.css), never a rule of its own, and a row's
 * rail (ui/motion.css, the d-row hook) is drawn from its centre only under the operator's own hand.
 */
describe('the Layouts’ motion and the rows’ rails', () => {
  const layouts = readFileSync(join(renderer, 'styles', 'layouts.css'), 'utf8').replace(
    /\/\*[\s\S]*?\*\//gu,
    '',
  );
  /** A selector list's selectors: split at its own commas, never at those inside :is(…) or :not(…). */
  const selectorsOf = (list: string): string[] => {
    const out: string[] = [];
    let depth = 0;
    let one = '';
    for (const ch of list) {
      if (ch === '(') depth += 1;
      if (ch === ')') depth -= 1;
      if (ch === ',' && depth === 0) {
        out.push(one);
        one = '';
      } else one += ch;
    }
    return [...out, one].map((sel) => sel.trim().replace(/\s+/gu, ' '));
  };
  /** Every rule of a style sheet, each selector whole. */
  const rules = (text: string) =>
    [...text.replace(/\/\*[\s\S]*?\*\//gu, '').matchAll(/([^{}@]+)\{([^{}]*)\}/gu)].map((m) => ({
      selectors: selectorsOf(m[1] ?? ''),
      body: (m[2] ?? '').trim(),
    }));
  const MOTION_TOKEN = /--(?:dur|ease|press|rail|thread|rise|lift|stagger|delay)[a-z-]*:\s*[^;]+;/gu;

  it('only Rekha has times of its own, trimmed inside the budgets, in Lively too; Ek moves as Saral; nothing in layouts.css moves', () => {
    const declared = [...layouts.matchAll(MOTION_TOKEN)].map((m) => m[0].replace(/\s+/gu, ' '));
    expect(declared).toEqual([
      '--dur-hover: 90ms;',
      '--dur-hover-out: 60ms;',
      '--dur-thread: 120ms;',
      '--press-sink: 0px;',
      '--press-shade: inset 0 2px 0 var(--depth-thumb);',
      '--rail: 3px;',
      '--rail-hover: 3px;',
      '--dur-select: 200ms;',
      '--dur-thread: 120ms;',
    ]);
    const rekha = /:root\[data-layout='rekha'\] \{\n {2}--dur-hover: 90ms;[^}]*\}/u.exec(layouts)?.[0] ?? '';
    expect(rekha.match(MOTION_TOKEN)?.length).toBe(7);
    // Rekha with Lively (the art director's ruling): Calm's select and Rekha's own thread, never Lively's 240 ms glides;
    // more particular than Lively's own rule (app.css), so it holds whichever comes later.
    const rekhaLively = rules(layouts).find((r) =>
      r.selectors.includes(":root[data-layout='rekha'][data-interface-motion='lively'][data-chip='yes']"),
    );
    expect(rekhaLively?.selectors).toHaveLength(1);
    expect(rekhaLively?.body.match(MOTION_TOKEN)?.map((t) => t.replace(/\s+/gu, ' '))).toEqual([
      '--dur-select: 200ms;',
      '--dur-thread: 120ms;',
    ]);
    // Ek and Saral say no time of their own: Ek moves exactly as Saral, in Calm and Lively.
    const others = rules(layouts).filter((r) =>
      r.selectors.some((sel) => /data-layout='(?:ek|saral)'/u.test(sel)),
    );
    expect(others.length).toBeGreaterThan(0);
    expect(others.filter((r) => r.body.match(MOTION_TOKEN) !== null).flatMap((r) => r.selectors)).toEqual([]);
    // (Ek's section titles' text-transform sets letters' case, which never moves.)
    expect(layouts).not.toMatch(
      /\b(?:animation|transition)[a-z-]*\s*:|@keyframes|translate|(?<!text-)transform|scale\s*:/u,
    );
  });

  it('a rail is drawn from its centre by scale alone, pointed at over --dur-hover and chosen over --dur-select, once the window has opened, with a graphics chip, never on a show control', () => {
    const keyframes = (name: string) =>
      new RegExp(`@keyframes ${name} \\{([\\s\\S]*?)\\n\\}`, 'u')
        .exec(css)?.[1]
        ?.replace(/\s+/gu, ' ')
        .trim();
    expect(keyframes('d-rail-draw')).toBe('from { scale: 1 0; }');
    expect(keyframes('d-rail-choose')).toBe('from { scale: 1 0; }');
    const drawing = rules(motionCss).filter(
      (r) => /\banimation[a-z-]*\s*:/u.test(r.body) && r.selectors.some((s) => s.includes('.d-row')),
    );
    expect(drawing.length).toBe(3);
    for (const r of drawing)
      for (const sel of r.selectors) {
        // At rest a chosen rail is there at once (--dur-instant), so a row the show chooses never moves.
        if (/^animation: d-rail-choose var\(--dur-instant\);$/u.test(r.body)) continue;
        expect(sel, sel).toMatch(
          /^:root\[data-opened\]\[data-chip='yes'\] \.d-row:not\(\[data-show-control\]\):not\(\[data-show-control\] \*\)/u,
        );
        expect(sel, sel).toMatch(/:hover|:focus-visible/u);
      }
    expect(drawing.map((r) => r.body).sort()).toEqual([
      'animation-duration: var(--dur-select);\n  animation-timing-function: var(--ease-glide);',
      'animation: d-rail-choose var(--dur-instant);',
      'animation: d-rail-draw var(--dur-hover) var(--ease-glide);',
    ]);
  });

  it('while the chosen playlist’s highlight glides (Lively) there is one rail: the gliding highlight brings none, the row it glides to has its own at once', () => {
    // a28-review-ui #5: the glide's mark is a chosen row's look (PlaylistPanel's rowClass({ selected: true })), so with
    // d-row it brought a rail of its own beside the one the row it glides to has at once: two rails. glideHighlight
    // takes d-row off its mark. No rule changes a rail while a list glides: one that held the row's rail back
    // ([data-gliding] … ::before, d3fa3852f) drew two path kinds the warm-up never drew, a pause the first time a
    // playlist is chosen in Lively (motionpanels-warm-pipelines.spec :450).
    const source = readFileSync(join(renderer, 'ui', 'motion.ts'), 'utf8');
    const glide = source.slice(source.indexOf('export function glideHighlight('));
    const body = glide.slice(0, glide.indexOf('\n}\n'));
    expect(body).toContain('mark.className = look;');
    expect(body).toMatch(
      /mark\.className = look;\n(?: {2}\/\/[^\n]*\n)* {2}mark\.classList\.remove\('d-row'\);/u,
    );
    expect(rules(motionCss).filter((r) => r.selectors.some((sel) => sel.includes('[data-gliding]')))).toEqual(
      [],
    );
  });

  it('a lit control or row (data-live) keeps its own fill pointed at and pressed: the warm field never lies under its red mark', () => {
    // a28-a11y.spec :207: Teak's lit PiP opener, pointed at, took the warm --d-hover under its red dot (2.96:1 on its
    // header, under the floor of 3). Red means now; a lit thing keeps the fill it was measured on, as it keeps no rail.
    const fields = rules(motionCss).filter((r) => /:\s*var\(--d-(?:hover|press)\);/u.test(r.body));
    expect(fields.length).toBe(4);
    for (const r of fields)
      for (const sel of r.selectors)
        expect(sel.replace(/\(\s+/gu, '(').replace(/\s+\)/gu, ')'), sel).toContain(
          ":not([data-live='true'])",
        );
  });
});
