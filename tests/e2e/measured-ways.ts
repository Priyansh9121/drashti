/**
 * The ways of drawing that came with alpha.30's and alpha.31's look, each measured before it was allowed. A new way can
 * hold a computer that draws without a graphics chip the first time it is used (100 to 600 ms on GitHub's Mac), so they
 * were timed with no chip (--disable-gpu), today's look against the same build without it, on 23 Dec 2026: the first
 * three one by one, the rest by their group, in s71 and s75, two turns each. None pauses longer than 50 ms at its first
 * use. The lead allowed them on that; they are on the owner's list as the look's own change.
 *
 * Each is its exact angle, stops and shadow as the page reports them; `C` stands for a colour, which is the shown
 * colour's own. Every other way still fails appearance-drawing.spec.ts and look-depth.spec.ts. So do the Pro / Simple
 * knob's own (its metal at 100deg and its shadow `0px 5px 6px 1px`): it is part of what makes a change of mode longer, at
 * every change and not the first alone, mostly by 15 to 30 ms of some 90 (88 / 71 with the knob to Simple, 59 / 69 with
 * it flat; to Pro 93 / 99 and 77 / 76; two turns, s71).
 *
 * And three more fail that nobody has timed with certainty: the same 100deg metal on the brand tile (26 dark bars; the
 * two colours timed have none there) and on Next in the Appearance window's small pictures (both were gone in the build
 * without the look, but whether one was in sight was not read), and a quiet button's face while pointed at (its stop at
 * 60 %, its shadow `0px 7px 9px -5px`; the button timed was one of the top bar's, which has a face of its own).
 *
 * The numbers: the longest frame in ms, with the look / without it, s71 then s75.
 */
const WAYS: readonly (readonly [why: string, ways: readonly string[]])[] = [
  [
    'the glint that crosses the main button: first 19 / 32, second 20 / 28',
    ['linear-gradient(110deg, C 38%, C 50%, C 62%)'],
  ],
  ['the glint of a cover that waits: first 19 / 19', ['linear-gradient(100deg, C 35%, C 50%, C 65%)']],
  // Noisy: the difference is less than between two turns of the same build.
  [
    'the main button’s shadow: first 39 / 100, second 72 / 58',
    ['a blur round a 11 px corner (C 0px 3px 8px 0px)'],
  ],
  [
    'the keys (buttons31.css), pointed at first 19 / 19 and 27 / 19, pressed first 19 / 19 and 19 / 19',
    [
      // A key's face, and the chosen half's.
      'linear-gradient(C 0%, C 46%, C 100%)',
      'linear-gradient(C, C 46%, C)',
      'a blur round a 11 px corner (C 0px 12px 14px -7px)',
      'a blur round a 10 px corner (C 0px 12px 14px -7px)',
      'a blur round a 9 px corner (C 0px 6px 8px -4px)',
      // The top bar's buttons, and the brand's tile beside them.
      'linear-gradient(C, C 55%)',
      'a blur round a 10 px corner (C 0px 8px 9px -5px)',
      'a blur round a 8 px corner (C 0px 8px 10px -5px)',
      // A switch's ball of steel.
      'radial-gradient(62% 62% at 38% 26%, C, C 45%, C 100%)',
      'a blur round a round px corner (C 0px 2px 4px 0px)',
    ],
  ],
  [
    'metal and plates (shine31.css, look31.css), the opening 113 / 158 and 183 / 169, after a change of colour 80 / 79 and 124 / 85, a playlist’s row chosen first 29 / 38 and 71 / 79',
    [
      // The metal edge of the rail, and of the row that is next.
      'linear-gradient(C 0%, C 10%, C 22%, C 36%, C 52%, C 66%, C 80%, C 90%, C 100%)',
      'linear-gradient(C 0%, C 28%, C 46%, C 64%, C 100%)',
      'linear-gradient(C, C)',
      // The chosen playlist's row: its metal edge over the light on its plate, and that light alone at the row's end.
      'linear-gradient(C 0%, C 28%, C 46%, C 64%, C 100%), linear-gradient(C, C 55%)',
      'linear-gradient(C, C), linear-gradient(C, C 55%)',
      'a blur round a 11 px corner (C 0px 6px 10px -6px)',
      // The show bar, Up next, and LIVE in the top bar.
      'linear-gradient(C, C 70%)',
      'linear-gradient(C, C 60%)',
      'a blur round a 11 px corner (C 0px 8px 12px -8px)',
      'linear-gradient(C, C 26%, C 70%, C)',
      'a blur round a 9999 px corner (C 0px 4px 8px -3px)',
    ],
  ],
  [
    'the small pictures in the Appearance window: first 98 / 96 and 111 / 137',
    ['linear-gradient(90deg, C 0%, C 10%, C 22%, C 36%, C 52%, C 66%, C 80%, C 90%, C 100%)'],
  ],
];
/** Ways allowed in one place alone, by where the readers say it is. */
const PLACED: readonly RegExp[] = [
  // The window's name in metal, the one word so drawn (its group: metal and plates).
  /^h1[^:]*: words filled with a picture or a gradient$/u,
  /^h1[^:]*: linear-gradient\(100deg, (?:C, C|C 0%, C 45%, C 62%, C 100%)\)$/u,
  // The moving light (light31.css). Its layers are the graphics chip's to move, so only where the page says it has one:
  // the readers say "without a chip" otherwise, and there they fail.
  /^the moving light(?:, without a chip)?: span: linear-gradient\(90deg, C 0%, C 30%, C 50%, C 70%, C 100%\)$/u,
  /^the moving light: canvas: a layer of its own \(transform, opacity\)$/u,
  /^the moving light: span: a layer of its own \(transform\)$/u,
];

const ALLOWED = new Set(WAYS.flatMap(([, ways]) => ways));
const COLOUR = /(?:rgba?|oklab|oklch|color)\([^()]*\)/gu;
/** Where a way begins in "where: the way". */
const WAY = /: ((?:a blur round|a layer|words filled|[a-z-]*gradient\().*)$/su;

/** What was found ("where: the way", the way whole), less the measured ways: what still has to be drawn another way. */
export const unmeasuredWays = (found: readonly string[]) =>
  found.filter((one) => {
    // A round corner's radius is written as the browser's largest number.
    const plain = one.replace(COLOUR, 'C').replace(/(?:16777200|3\.35544e\+0?7)(?= px corner)/u, 'round');
    return !ALLOWED.has(WAY.exec(plain)?.[1] ?? '') && !PLACED.some((placed) => placed.test(plain));
  });
