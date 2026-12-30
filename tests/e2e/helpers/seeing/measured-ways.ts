/**
 * The ways of drawing that came with alpha.30's and alpha.31's look, each measured before it was allowed. A new way can
 * hold a computer that draws without a graphics chip the first time it is used (100 to 600 ms on GitHub's Mac), so they
 * were timed with no chip (--disable-gpu), today's look against the same build without it, on 23 Dec 2026: the first
 * three one by one, the rest by their group, in s71 (gone since) and s75, two turns each. The lead allowed them on that;
 * they are on the owner's list as the look's own change.
 *
 * Several pause longer than 50 ms, with the look and mostly without it too: the window's opening up to 183 ms (169
 * without it), a change of colour up to 124 (85), the Appearance window's small pictures up to 111 (137), the main
 * button's shadow at its second use 72 (58), a playlist's row first chosen up to 71 (79), Pro and Simple 55 to 63 (58 to
 * 66), the first after a fresh start up to 76 (133), the knob's metal on the brand tile up to 92 (88) and on the small
 * pictures' Next up to 100 (82). By the look alone the most is 39 ms, at that change of colour. The keys, the quiet
 * buttons, the glints and the black and white colours stay at 50 or under. A knob's metal with one stop fewer (in twelve
 * colours) was never timed.
 *
 * Each is its exact angle, stops and shadow as the page reports them; `C` stands for a colour, which is the shown
 * colour's own. Every other way still fails appearance-drawing.spec.ts and look-depth.spec.ts.
 *
 * The numbers: the longest frame in ms, with the look / without it, s71 then s75; the last two
 * groups in s36, whose brand tile has the metal, with and without all of them at once, inside one running window.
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
    // Enamel set in metal (the owner, 23 Dec 2026), all at once against the same build with no face, metal or shadow on any
    // key, in s76, s79 and s81, a fresh start each: the colour first shown 33, 50, 33, 33, 33 / 33, 32, 33, 33, Simple 33,
    // 33, 33, 18, 33 / 33, 33, 34, 33, Pro 50, 33, 33, 34, 50 / 34, 33, 33, 33.
    'the keys (buttons.css), six of them each first pointed at 18 to 33 / 18 to 33, first pressed 18 / 18',
    [
      // A key's face: a curve of light, a glow at the foot, the enamel.
      'radial-gradient(90% 116% at 50% -72%, C 0px, C 97%, C 100%), radial-gradient(60% 52% at 50% 108%, C, C 100%), linear-gradient(C 0%, C 46%, C 100%)',
      'a blur round a 11 px corner (C 0px 14px 14px -7px)',
      'a blur round a 10 px corner (C 0px 14px 14px -7px)',
      // The chosen half's.
      'a blur round a 9 px corner (C 0px 7px 8px -4px)',
      // One pointed at stands higher.
      'a blur round a 11 px corner (C 0px 20px 20px -8px)',
      // The top bar's buttons, and the brand's tile beside them.
      'linear-gradient(C 0%, C 48%, C 100%)',
      // One pointed at there (calm.css; timed with the keys before these).
      'linear-gradient(C, C 46%, C)',
      'a blur round a 10 px corner (C 0px 9px 9px -5px)',
      'a blur round a 8 px corner (C 0px 8px 10px -5px)',
      // A switch's ball of steel, and the glass one's (ui/switches/glass.css), whose last 100% the build leaves out.
      'radial-gradient(62% 62% at 38% 26%, C, C 45%, C 100%)',
      'radial-gradient(62% 62% at 38% 26%, C, C 45%, C)',
      'a blur round a round px corner (C 0px 2px 4px 0px)',
    ],
  ],
  [
    'metal and plates (shine.css, look.css), the opening 113 / 158 and 183 / 169, after a change of colour 80 / 79 and 124 / 85, a playlist’s row chosen first 29 / 38 and 71 / 79',
    [
      // The metal edge of the row that is next.
      'linear-gradient(C 0%, C 28%, C 46%, C 64%, C 100%)',
      'linear-gradient(C, C)',
      // The chosen playlist's row: its metal edge over the light on its plate, and that light alone at the row's end.
      'linear-gradient(C 0%, C 28%, C 46%, C 64%, C 100%), linear-gradient(C, C 55%)',
      'linear-gradient(C, C), linear-gradient(C, C 55%)',
      // That light under what stands over the end of a row (first timed on the top bar's buttons: 19 to 27 / 19).
      'linear-gradient(C, C 55%)',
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
  [
    // The same small pictures' other metals, all still. Timed with nothing else running, in s79, six fresh starts each, all
    // of them at once against the same build without: 51, 59, 35, 60, 70, 36 / 34, 71, 50, 35, 41, 50; scrolled through 24
    // to 46 / 22 to 39; opened again 35 to 61 / 34 to 53. (Beside three other runs two starts of four reached 214 and 268.)
    'the small pictures in the Appearance window, their 2 px line in two metals and the light on their top bar: first 70 / 71',
    [
      // The line under the bar: the colour's metal with platinum in its middle, on dark grounds and on light ones.
      'linear-gradient(90deg, C 0%, C 9%, C 18%, C 29%, C 40%, C 50%, C 60%, C 71%, C 82%, C 91%, C 100%)',
      'linear-gradient(90deg, C 0%, C 9%, C 18%, C 29%, C 40%, C 46%, C 50%, C 54%, C 60%, C 71%, C 82%, C 91%, C 100%)',
      // The bar's own light over its picture of metal: s76 and s79, s78, s81, s58, and s46's sapphire.
      'linear-gradient(100deg, C 20%, C 36%, C 44%, C 53%, C 72%), url(bar-gold)',
      'linear-gradient(100deg, C 20%, C 36%, C 44%, C 53%, C 72%), url(bar-orange)',
      'linear-gradient(100deg, C 24%, C 33%, C 41%, C 49%, C 60%), url(bar-black)',
      'linear-gradient(100deg, C 44%, C 66%, C 74%, C 96%), url(bar-black)',
      'linear-gradient(C, C), url(bar-sapphire)',
    ],
  ],
  [
    // 18 changes each way; the first after a fresh start 73, 72, 64 / 133, 73, 56 and 76, 68, 57 / 73, 80, 50.
    'the Pro / Simple knob: a change to Simple 55 / 58, to Pro 63 / 66',
    [
      'a blur round a 999 px corner (C 0px 5px 6px 1px)',
      // Its brushed metal; the same on the brand tile (first change of colour 84, 92, 71 / 88, 87, 36) and on Next in the
      // Appearance window's small pictures (its first opening 77, 100, 71 / 82, 77, 76).
      'linear-gradient(100deg, C 0%, C 16%, C 34%, C 52%, C 70%, C 86%, C 100%)',
      // The knob's in twelve other colours, a metal with one stop fewer: allowed with it, not itself timed.
      'linear-gradient(100deg, C 0%, C 18%, C 38%, C 54%, C 72%, C 100%)',
    ],
  ],
  [
    'a quiet button pointed at: first 19, 22, 19 / 19, 22, 25, second 19, 18, 19 / 18, 19, 19',
    ['linear-gradient(C, C 60%, C)', 'a blur round a 11 px corner (C 0px 7px 9px -5px)'],
  ],
  [
    // All at once with a song open, in s76, s79 and s81: the colour first shown, a slide first live, then Simple and Pro.
    'the black and white of Signature (calm.css): the colour 33, 33, 18 / 34, 33, 33, live 19, 19, 19 / 19, 18, 18, Simple 32, 35, 35 / 34, 33, 33, Pro 50, 33, 31 / 32, 34, 50',
    [
      // Next's satin face, and the knob's.
      'linear-gradient(C 0%, C 22%, C 50%, C 78%, C 100%)',
      // LIVE's tray, and the edge of a slide's picture.
      'a blur round a 16 px corner (C 0px 10px 18px -10px)',
      'a blur round a 7 px corner (C 0px 6px 12px -6px)',
    ],
  ],
  [
    // Timed on 25 Dec 2026 in three fresh starts each way, the switch with its whole drawing against the same build with none
    // of it, beside other runs: the opening 165, 133, 133 / 133, 133, 150, a hand near it 19, 18, 19 / 19, 19, 19, to Night
    // 68, 33, 33 / 67, 33, 65, to Day 51, 32, 35 / 50, 34, 50, to Dusk 33, 19, 33 / 19, 19, 34, to Sunrise 34, 33, 33 / 33,
    // 34, 50. Its glass is a picture (assets/day); these three are what is left.
    'the sun switch (ui/switches), the Appearance window with the large one: first 101, 83, 65 / 67, 66, 83',
    [
      // The shade its knob casts.
      'radial-gradient(closest-side, C 62%, C 84%, C)',
      // The bead it waits as in another colour, and the light on a stop pointed at.
      'radial-gradient(60% 60% at 36% 28%, C, C 70%), none',
      'radial-gradient(closest-side, C, C)',
    ],
  ],
  [
    // With the light on the tools and the bar's keys and the tools' panel, all at once against the same build with each in
    // one plain colour, on 25 Dec 2026 in s83, two fresh starts each: the light first on a tool 21, 19 / 19, 19, the card
    // going to the next key 19, 21 / 22, 21, and again 22, 21 / 19, 20, the panel first open 19, 31 / 23, 23.
    'the line of light from the top bar’s card to its key (top-cards.css): the card first 19, 19 / 21, 19',
    ['linear-gradient(to right, C, C 70%)'],
  ],
  [
    // Square corners. Timed on 25 Dec 2026 in s82 and s83, three fresh starts each way, Today first shown in the colour and
    // come back to: again 18, 18, 33 / 18, 18, 17 and 18, 18, 18 / 18, 18, 18.
    'the soft end of the plates under Today’s words in glass (glass-material.css): first 50, 33, 50 / 33, 33, 33 and 34, 33, 18 / 33, 34, 33',
    ['a blur round a 0 px corner (C 0px 0px 12px 8px)'],
  ],
];
/** Ways allowed in one place alone, by where the readers say it is. */
const PLACED: readonly RegExp[] = [
  // The window's name in metal, the one word so drawn (its group: metal and plates).
  /^h1[^:]*: words filled with a picture or a gradient$/u,
  /^h1[^:]*: linear-gradient\(100deg, (?:C, C|C 0%, C 45%, C 62%, C 100%)\)$/u,
  // The moving light (light.css). Its layers are the graphics chip's to move, so only where the page says it has one:
  // the readers say "without a chip" otherwise, and there they fail.
  /^the moving light(?:, without a chip)?: span: linear-gradient\(90deg, C 0%, C 30%, C 50%, C 70%, C 100%\)$/u,
  // At rest its pools are one ground of plain two-colour rounds, drawn once with the window, not seven layers (alpha.33:
  // whole-window pictures at a change of colour 27 to 29 before, 7 to 8 with it; reports/a33/colours.md).
  /^the moving light: span: radial-gradient\(\d+vmax at [\d.-]+vw [\d.-]+vh, C, C\)(?:, radial-gradient\(\d+vmax at [\d.-]+vw [\d.-]+vh, C, C\))*$/u,
  /^the moving light: canvas: a layer of its own \(transform, opacity\)$/u,
  /^the moving light: span: a layer of its own \(transform\)$/u,
];

const ALLOWED = new Set(WAYS.flatMap(([, ways]) => ways));
const COLOUR = /(?:rgba?|oklab|oklch|color)\([^()]*\)/gu;
/** A top bar's picture of metal, where the build put it: its metal's name is what counts. */
const BAR = /url\("[^"]*\/(bar-[a-z]+)-[\w-]+\.webp"\)/gu;
/** Where a way begins in "where: the way". */
const WAY = /: ((?:a blur round|a layer|words filled|[a-z-]*gradient\().*)$/su;

/** What was found ("where: the way", the way whole), less the measured ways: what still has to be drawn another way. */
export const unmeasuredWays = (found: readonly string[]) =>
  found.filter((one) => {
    // A round corner's radius is written as the browser's largest number.
    const plain = one
      .replace(COLOUR, 'C')
      .replace(BAR, 'url($1)')
      .replace(/(?:16777200|22369600|26843500|33554400|3\.35544e\+0?7)(?= px corner)/u, 'round');
    return !ALLOWED.has(WAY.exec(plain)?.[1] ?? '') && !PLACED.some((placed) => placed.test(plain));
  });
