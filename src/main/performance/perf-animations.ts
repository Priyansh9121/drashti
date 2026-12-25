import type { BrowserWindow } from 'electron';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { EngineCommand } from '../../shared/engine/commands';
import type { DeckEffect, DeckSlide } from '../../shared/decks/deck';
import { nativeStepTiming } from '../../shared/decks/deck-show';
import type { DeckNativeTransition } from '../../shared/decks/deck-transition';
import type { LowerThird, LowerThirdLook } from '../../shared/lower-thirds/lower-thirds';
import { DEFAULT_LOWER_THIRD_LOOK } from '../../shared/lower-thirds/lower-thirds';
import {
  animationById,
  animationLength,
  cutIntoUnits,
} from '../../shared/lower-thirds/designs/lower-third-animations';
import { FAMILIES, idFor } from '../../shared/lower-thirds/templates/lower-third-studio';
import type { Rect, SlideElement, TextStyle, TransitionKind } from '../../shared/slides/model';
import {
  caseLine,
  caseRow,
  type CaseRow,
  framePeriod,
  intervalStats,
  jumpFigures,
  type JumpFigures,
  jumpLine,
  type JumpOnScreens,
  measureRun,
  type MotionRun,
  stillIntervals,
  stillLine,
} from '../../shared/slides/motion-measure';
import { PERF_CASES_MS, PERF_CASES_UP_TO_MS } from '../../shared/help/perf-limits';
import { NO_GEOMETRY, type ScreenGeometry } from '../../shared/screens/screen-geometry';
import { fitElements } from '../../shared/slides/slide-size';
import { cutText, plural } from '../../shared/words/text';
import { type NewSlide, PresentationRepo } from '../db/library/presentations';
import { addTone } from '../music/perf-music';
import { makePicture, makeVideo } from './perf-fixtures';
import type { ScenarioDeps, ScenarioRun } from './perf-scenarios';
import {
  memoryAdded,
  memoryLine,
  POINT_AT,
  POINTED_LEAD_MS,
  POINTED_LOAD_MS,
  POINTED_ON_AIR_ROW,
  POINTED_ROW,
  POINTED_SAY_MS,
  pointWhileOnAir,
  windowsMemory,
  type WindowsMemory,
} from './perf-pointed';
import { PROGRAM_FPS } from '../stream/program-window';
import { sw } from '../app/switches';
import { HALL_MOVES } from '../../shared/slides/hall-moves';
import { PHASE2_TRANSITIONS, isPhase2Transition } from '../../shared/decks/phase2-transition-registry';
import { CATALOGUE_TRANSITIONS, isAddedTransition } from '../../shared/slides/transition-registry';

/*
 * The Performance check's animations scenario (Session 57, item 6; DRASHTI_PERF_SCENARIO=animations, the Performance
 * workflow's "scenario"): the owner's "animations on the spot" measured on an audience screen, Mac and Windows, before
 * and after the workers' fixes. The usual check runs first (slide changes every two seconds through the import, as in
 * a sabha); then, the import over, each case is pressed in turn from the operator window (its own bridge, as its keys
 * and buttons do), several times, and the motion probe on the screen (render/transition/big-moments/motion-probe.ts, under the test switch
 * DRASHTI_TEST_MOTION_PROBE: never in an installed Drashti) says when the screen's frames moved:
 * - every slide transition Drashti offers at its default length (0.8 s, the editor's), on screens that move Calm as
 *   every show's do, and a long one (a 3 s fade); the three Bold moves and Bold's fade on screens moving Bold;
 * - a deck's click (Session 54's clips, made here as the e2e tests' stand-in makes them: no PowerPoint), and its
 *   coming in; and its coming in by a click with the pointer resting on its row a moment first (C3, Session 58: its
 *   first clip loaded ahead at the frame the click starts it from), with what that costs each window in memory;
 * - a lower third in and out: three styles (box, band, glass) and one of the heaviest (letter by letter with a blur,
 *   glass, sparkles behind);
 * - Black-out on and off, and the Wallpaper (a placeholder picture chosen) on and off.
 * Then, each only while there is time left for all of it:
 * - a deck Drashti plays itself (13 Nov 2026, the review of h-p3tr's part B and h-p3fx's Split), as dissolve 800 was
 *   measured (one hall screen, no other window open): by Next its slides come in by its own Wipe (a hard-edged clip
 *   since Q57-28; a mask over the whole slide before), Cover and Uncover (the moving slide, shaded by a filter until
 *   GA28) and Push (transforms only: the control), then two shapes of its last slide come in and go out by Split (a mask the size of
 *   each), a click each, and four more by Shape (Session 58: a Circle, a Box, a Diamond and a Plus, PowerPoint's soft
 *   edge as masks the size of each, a Box's, a Diamond's and a Plus's two, one inside the other), a click each;
 * - in the streaming check only (x30): dissolve 800 and the deck's clicks again with video out on (the stream's picture to
 *   other apps by Syphon on a Mac, Spout on Windows), then off again;
 * - dissolve 800 and the deck's clicks again on the hall screen with its whole picture warped (x27: its corners pinned,
 *   97 %, a blend's ramp over its right edge), then nothing set again;
 * then Session 57's leftovers (h-left2's MS-1, DK-6 and DK-2), left out of the two-core streaming check (after3's ran
 * into its 14-minute stop with them):
 * - a slide of an imported, editable PowerPoint table of 250 cells (each cell a text box that measures itself on the
 *   screen), its words fitting their cells and then too long for them, coming on with the editor's fade;
 * - a jump to a deck slide Drashti plays itself (no clip: its effects drawn from its shapes, on the engine's time),
 *   carrying a sound, on two hall screens: when each showed it, when its first effect moved against the engine's own
 *   start, and how far apart the two screens were;
 * - the deck's clicks again with the windows that load nothing ahead open (no Preloader: LIVE's picture, the projector
 *   card, the stage screen's card and a stage screen, the stream's picture), on the two-core run above all.
 * (The opening plays only in the operator window as a person starts Drashti, never in a self-test: the Performance
 * spec measures it on its own, tests/perf/performance.spec.ts.)
 * For each: the delay from the press to the first frame that moved, the length from that frame to the last against
 * its set length, and the intervals between the frames drawn meanwhile (shared/slides/motion-measure.ts). Every figure is in
 * the summary, and with each run's own in DRASHTI_PERF_RAW (animations-<platform>-<plain|streaming>.json). Placeholder
 * words and generated pictures only.
 */

/** What a case watches on the screen (render/transition/big-moments/motion-probe.ts's tracks). */
type Track = 'slide' | 'deck' | 'nativeDeck' | 'lowerThird' | 'blackout' | 'wallpaper';

/** One press of a case, as it went. */
interface Pressed {
  name: string;
  track: Track;
  setMs: number;
  /** The press, in the operator window (ms since the epoch, this computer's clock). */
  at: number;
  /** The revision it made (-1: refused, or the main process's own when the operator window was gone). */
  rev: number;
  /** Where it was pressed. */
  from: 'operator' | 'main';
  /** When the next press came (its run's frames end there). */
  until: number;
  /** The same press watched on another track besides (a slide's arrival beside its effects): no still frames of its own. */
  also?: true;
  /** A deck slide Drashti plays itself: when the engine put it up, and when its first effect starts, by the engine. */
  engine?: { shownAt: number; effectAt: number };
}

/** A run as the scenario keeps it, with the main process's and the screen's own times. */
interface Measured extends MotionRun {
  name: string;
  setMs: number;
  pressAt: number;
  /** When the main process sent the change (the screen's paint log), and when the screen first drew it. */
  mainAt: number | null;
  paintedAt: number | null;
}

/** What the motion probe gives for a stretch of time (render/transition/big-moments/motion-probe.ts). */
interface ProbeRecord {
  frames: number[];
  changes: Record<string, number[]>;
}

/** The default length a transition is given (the slide editor's, SlidePanel.tsx and Ribbon.tsx). */
const DEFAULT_MS = 800;
/** One long one. */
const LONG_MS = 3000;
/** Each case is pressed this many times (lower thirds and the deck fewer: theirs take longer). */
const RUNS = 6;
const SHORT_RUNS = 4;
/** After a case has run its length: still for this long before the next press. */
const SETTLE_MS = 700;
/** The deck's clips (as the e2e tests' stand-in's, tests/e2e/decks/deck-stand-in.ts): 1.5 s, the first 0.4 s its transition. */
const CLIP_MS = 1500;
const DECK_TRANSITION_MS = 400;

/** MS-1: a PowerPoint table of 250 cells, the most the editable reader keeps as a table (its 500 objects a slide). */
const TABLE_ROWS = 25;
const TABLE_COLUMNS = 10;
/** A table slide may come late (each cell's box measures itself as it comes): its fade, and long enough after it. */
const TABLE_SETTLE_MS = 1500;
const TABLE_CASES = ['table slide, 250 cells', 'table slide, 250 cells shrinking'] as const;

/**
 * DK-6: a deck slide Drashti plays itself. Its first effect fades its title in with the slide (seen from its first
 * frame), then a line flies in; 1.2 s in all. Each jump goes to a slide of its own, the last first, so none was ever
 * next (the hall screens load what is next ahead): every jump draws a picture for the first time.
 */
const NATIVE_FADE_MS = 1000;
const NATIVE_FLY_AT_MS = 300;
const NATIVE_FLY_MS = 900;
const NATIVE_STEP_MS = Math.max(NATIVE_FADE_MS, NATIVE_FLY_AT_MS + NATIVE_FLY_MS);
/** Each slide's own picture, in hues none of the other pictures has (the library keeps a picture's bytes once). */
const NATIVE_HUES = [20, 80, 160, 300];
/** Long enough after its effects for a slide whose picture took its time. */
const NATIVE_SETTLE_MS = 1500;
const NATIVE_EFFECTS = 'jump to a deck slide Drashti plays: its effects';
const NATIVE_ARRIVES = 'jump to a deck slide Drashti plays: it comes';
/** Screen 2's rows are named so. */
const SECOND = ' (screen 2)';

/** DK-2: the deck in and its two clicks this many times, with the windows that load nothing ahead open. */
const DK2_RUNS = 3;
const DK2_WINDOWS = 'windows without a Preloader';

/**
 * A deck Drashti plays itself, its own transitions (13 Nov 2026): each at 700 ms (PowerPoint's movie that Wipe, Cover
 * and Uncover were drawn after), from the right but Uncover's, up; each row named so in the tables.
 */
const DECK_OWN_MS = 700;
const DECK_OWN: readonly { row: string; name: string; transition: DeckNativeTransition }[] = [
  {
    row: 'deck Drashti plays: its Wipe 700',
    name: 'wipe',
    transition: { kind: 'wipe', deckEffect: 'wipe', direction: 'left', durationMs: DECK_OWN_MS },
  },
  {
    row: 'deck Drashti plays: its Cover 700',
    name: 'cover',
    transition: { kind: 'slide', deckEffect: 'cover', direction: 'left', durationMs: DECK_OWN_MS },
  },
  {
    row: 'deck Drashti plays: its Uncover 700',
    name: 'pull',
    transition: { kind: 'slide', deckEffect: 'uncover', direction: 'up', durationMs: DECK_OWN_MS },
  },
  {
    row: 'deck Drashti plays: its Push 700 (the control)',
    name: 'push',
    transition: { kind: 'slide', deckEffect: 'push', direction: 'left', durationMs: DECK_OWN_MS },
  },
];
/**
 * The same four, by a 4:3 deck (1440 x 1080) fitted to the 16:9 hall between bars (Session 58, Q58-36): the band and the
 * moves measured on the slide where it is placed, the slides kept inside it (render/transition/transition-frame.ts).
 */
const DECK_FOUR_THREE: readonly { row: string; name: string; transition: DeckNativeTransition }[] =
  DECK_OWN.map((own) => ({
    ...own,
    row: `${own.row.replace(' (the control)', '').replace('its ', 'its 4:3 ')} (between bars)`,
  }));
/** Its rows, each listed by the tables with the deck's own. */
export const DECK_FOUR_THREE_ROWS = DECK_FOUR_THREE.map((own) => own.row);
const DECK_FOUR_THREE_FIRST = '(to the first slide of the 4:3 deck Drashti plays)';
/** A 4:3 deck's slide size. */
const FOUR_THREE = { width: 1440, height: 1080 };
/** Its last slide's two shapes, in by Split at its first click and out at its second (PowerPoint's own 0.5 s). */
const DECK_SPLIT_MS = 500;
const DECK_SPLIT_IN = 'deck Drashti plays: shapes in by Split 500';
const DECK_SPLIT_OUT = 'deck Drashti plays: shapes out by Split 500';
/**
 * Then four more of its shapes in by Shape at its third click and out at its fourth (Session 58; PowerPoint's own
 * 0.5 s): a Circle, a Box, a Diamond and a Plus, each outline once, its soft edge drawn by masks (shared/decks/deck-motion.ts,
 * shapeMasks: a Circle's one radial gradient; a Box's, a Diamond's and a Plus's two, one inside the other).
 */
const DECK_SHAPE_MS = 500;
const DECK_SHAPE_IN = 'deck Drashti plays: shapes in by Shape 500';
const DECK_SHAPE_OUT = 'deck Drashti plays: shapes out by Shape 500';
const DECK_SHAPES: readonly NonNullable<DeckEffect['shape']>[] = ['circle', 'box', 'diamond', 'plus'];
/**
 * Then Split's two shapes back in by Random Bars at its fifth click, across and up and down, and out by them at its
 * sixth (Q60-15, the owner's A: drawn so only if smooth on two-core Windows while streaming; PowerPoint's own 0.5 s):
 * hair-thin bars each fading, by a mask (shared/decks/deck-motion.ts, barsMask), or each whole by a clip without a chip.
 */
const DECK_BARS_MS = 500;
const DECK_BARS_IN = 'deck Drashti plays: shapes in by Random Bars 500';
const DECK_BARS_OUT = 'deck Drashti plays: shapes out by Random Bars 500';
/** Its first slide, put up by a cut before each round: only by Next from the slide before is a deck's own played. */
const DECK_OWN_FIRST = '(to the first slide of the deck Drashti plays)';
/** One round of it: its first slide, its four transitions, its six clicks, each then still SETTLE_MS. */
const DECK_OWN_ROUND_MS =
  SETTLE_MS +
  DECK_OWN.length * (DECK_OWN_MS + SETTLE_MS) +
  2 * (DECK_SPLIT_MS + SETTLE_MS) +
  2 * (DECK_SHAPE_MS + SETTLE_MS) +
  2 * (DECK_BARS_MS + SETTLE_MS);
/** One round of the 4:3 deck: its first slide, then its four transitions. */
const DECK_FOUR_THREE_ROUND_MS = SETTLE_MS + DECK_FOUR_THREE.length * (DECK_OWN_MS + SETTLE_MS);
/** All its rounds, as set. */
export const FOUR_THREE_BLOCK_MS = SHORT_RUNS * DECK_FOUR_THREE_ROUND_MS;

/** How long a screen opened for a case may take to be ready: its page loaded, its fonts in, its warm-up done. */
const SCREEN_LIMIT_MS = 20_000;
/** The Stream panel clicked mid-show (X21): the stream's page let go, the click, its preview's picture, a second. */
const PANEL_MS = 35_000;

const KINDS: readonly TransitionKind[] = [
  'cut',
  'dissolve',
  'fade-black',
  'slide',
  'zoom',
  'wipe',
  'push',
  'zoom-dissolve',
  'lines',
  'words',
];
/** The kinds that move otherwise on screens moving Bold (on Calm ones the three moves fade). */
const BOLD: readonly TransitionKind[] = ['dissolve', 'wipe', 'push', 'zoom-dissolve'];

const WORDS: TextStyle = {
  fontFamily: null,
  fontSize: 80,
  fontWeight: 500,
  color: '#ffffff',
  align: 'center',
  verticalAlign: 'middle',
  lineHeight: 1.25,
  shadow: true,
};

const LINES = ['Placeholder name', 'Placeholder title'];
/** A page that does not answer a call within this long is passed over (a press, the probe's read, the Wallpaper). */
const PAGE_LIMIT_MS = 5000;
/**
 * The cases stop pressing this long after they begin, measuring those done (src/shared/help/perf-limits.ts). Six minutes;
 * seven since the 4:3 deck's rows (Session 58, Q58-36: its four rounds, 25.2 s as set, longer as pressed) so every row
 * measured before them still is (the table slides, the jump to a deck slide); eight since the set-up and the import
 * have their own time (Session 58, h-perfcap): the last row, DK-2, began 384-391 s in on every runner, 6-13 s before
 * its last chance at seven, so a slow screen's warm-up has a minute in hand.
 */
const BUDGET_MS = PERF_CASES_MS;
/**
 * Or once Drashti has been up this long, if that comes first: only after a set-up and an import longer than their own
 * 14 minutes. The check stops Drashti 24 minutes from its start (tests/perf/performance.spec.ts), and the cases measured
 * must be read and written before then (after3's two-core streaming check lost its figures to the stop, then at 14
 * minutes, 13 Nov 2026). Until Session 58 the cases stopped at 12 minutes up, which a slow runner's import of 9-11
 * minutes, on two cores while streaming, left 10-156 s of (h-perfcap, the sweep's #17).
 */
const UP_TO_MS = PERF_CASES_UP_TO_MS;

/** When the cases stop pressing, from `now`, Drashti up `upMs`: at their budget's end, or at its 22 minutes up. */
export function casesUntil(now: number, upMs: number): { at: number; by: 'budget' | 'uptime' } {
  const budget = now + BUDGET_MS;
  const uptime = now + UP_TO_MS - upMs;
  return uptime < budget ? { at: uptime, by: 'uptime' } : { at: budget, by: 'budget' };
}

/**
 * A block of the last cases (begun only with time for all its runs as set): `n` rounds, each begun only before the
 * deadline. Cut short by it (a screen slow to open first, say), it says so and how many ran; null when every one did
 * (Session 58, h-perfcap: DK-6's jumps ran 3 of 4 on four Mac runs of 14 Nov 2026, said nowhere).
 */
export async function pressRounds(
  n: number,
  until: { deadline: number; now: () => number; stopped: string; what: string },
  round: (i: number) => Promise<void>,
): Promise<string | null> {
  let i = 0;
  for (; i < n && until.now() < until.deadline; i++) await round(i);
  return i < n ? `${until.stopped}: ${until.what} cut short, ${String(i)} of its ${String(n)} rounds` : null;
}

/**
 * Whether Session 57's leftovers (MS-1, DK-6, DK-2) are pressed in a check: in every one but two-core streaming, which
 * ran into its 14-minute stop with them (after3, 13 Nov 2026). Each still only while there is time for it.
 */
export const leftoversIn = (check: { streaming: boolean; twoCores: boolean }): boolean =>
  !(check.streaming && check.twoCores);
/** The lines it writes as it goes (tests/perf/performance.spec.ts prints them). */
export const PROGRESS = 'PERF-ANIMATIONS';

/** A page's answer, or `late` once `ms` have gone by (or it failed): a page that never answers holds nothing up. */
function within<T, L>(answer: Promise<T>, ms: number, late: L): Promise<T | L> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      resolve(late);
    }, ms);
    answer.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      () => {
        clearTimeout(timer);
        resolve(late);
      },
    );
  });
}

const sleep = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

/** A page's answer to `code`, or `late` (it never answered, or it was gone). */
function ask<T, L>(win: Pick<BrowserWindow, 'webContents' | 'isDestroyed'> | null, code: string, late: L) {
  if (!win || win.isDestroyed()) return Promise.resolve(late);
  return within(win.webContents.executeJavaScript(code, true) as Promise<T>, PAGE_LIMIT_MS, late);
}

/** The lower thirds it plays: three styles, and one of the heaviest. */
function lowerThirds(): { key: string; lowerThird: LowerThird }[] {
  const made = (key: string, animation: string, look: Partial<LowerThirdLook>) => ({
    key,
    lowerThird: {
      id: `perf-anim-lt-${key}`,
      lines: LINES,
      look: { ...DEFAULT_LOWER_THIRD_LOOK, ...look },
      where: 'both' as const,
      animation,
    },
  });
  const letters = FAMILIES.find((f) => f.family === 'letter-blur');
  return [
    made('box', 'slide-left-steady', { style: 'box' }),
    made('band', 'slide-left-steady', { style: 'band' }),
    made('glass', 'slide-left-steady', { style: 'glass' }),
    made(
      'letters-blur-glass-sparkles',
      letters ? idFor(letters, { direction: null, speed: 'steady', band: 'fade' }) : 'fade-steady',
      { style: 'glass', motion: 'sparkles' },
    ),
  ];
}

/** How long a lower third's in or out is set to take. */
function lowerThirdMs(lt: LowerThird, phase: 'in' | 'out'): number {
  const a = animationById(phase === 'out' ? (lt.outAnimation ?? lt.animation) : lt.animation);
  return animationLength(a, phase, cutIntoUnits(LINES, a).units);
}

/**
 * MS-1: a PowerPoint table over the slide, 25 rows of 10 cells, as PowerPoint writes one (its first row filled, every
 * cell's edges drawn), the words of each cell given; in EMU, on a 16:9 slide.
 */
function tableShape(words: (row: number, column: number) => string): string {
  const [x, y, width, height] = [304_800, 304_800, 11_582_400, 6_248_400];
  const column = Math.floor(width / TABLE_COLUMNS);
  const row = Math.floor(height / TABLE_ROWS);
  const edges = ['lnL', 'lnR', 'lnT', 'lnB']
    .map((side) => `<a:${side} w="6350"><a:solidFill><a:srgbClr val="A0A8B0"/></a:solidFill></a:${side}>`)
    .join('');
  const cell = (r: number, c: number) =>
    `<a:tc><a:txBody><a:bodyPr/><a:lstStyle/><a:p><a:r><a:rPr lang="en-US" sz="900"><a:solidFill><a:srgbClr val="FFFFFF"/></a:solidFill></a:rPr><a:t>${words(r, c)}</a:t></a:r></a:p></a:txBody><a:tcPr marL="45720" marR="45720" marT="0" marB="0">${edges}${r === 0 ? '<a:solidFill><a:srgbClr val="1F3A5F"/></a:solidFill>' : ''}</a:tcPr></a:tc>`;
  const rows = Array.from(
    { length: TABLE_ROWS },
    (_, r) =>
      `<a:tr h="${String(row)}">${Array.from({ length: TABLE_COLUMNS }, (__, c) => cell(r, c)).join('')}</a:tr>`,
  ).join('');
  return `<p:graphicFrame><p:nvGraphicFramePr><p:cNvPr id="4" name="Placeholder table"/><p:cNvGraphicFramePr><a:graphicFrameLocks noGrp="1"/></p:cNvGraphicFramePr><p:nvPr/></p:nvGraphicFramePr><p:xfrm><a:off x="${String(x)}" y="${String(y)}"/><a:ext cx="${String(width)}" cy="${String(height)}"/></p:xfrm><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/table"><a:tbl><a:tblPr firstRow="1"/><a:tblGrid>${`<a:gridCol w="${String(column)}"/>`.repeat(TABLE_COLUMNS)}</a:tblGrid>${rows}</a:tbl></a:graphicData></a:graphic></p:graphicFrame>`;
}

/** The four tables' words: two that fit their cells, then two too long for them (each box makes its words smaller). */
const TABLE_WORDS: readonly ((row: number, column: number) => string)[] = [
  (r, c) => `Placeholder ${String(r * TABLE_COLUMNS + c + 1)}`,
  (r, c) => `Placeholder item ${String(r * TABLE_COLUMNS + c + 1)}`,
  (r, c) =>
    `Placeholder words in row ${String(r + 1)}, column ${String(c + 1)}, far longer than this cell holds`,
  (r, c) =>
    `More placeholder words for row ${String(r + 1)} and column ${String(c + 1)}, far longer than the cell`,
];

/**
 * MS-1's slides, made as the import keeps a deck's editable copy (import/deck/powerpoint/editable-pptx.ts, then fitted to the
 * library's slide, as native-deck-import.ts does), from a generated deck: placeholder words only, no PowerPoint.
 */
async function tableSlides(
  deps: ScenarioDeps,
  repo: PresentationRepo,
  libraryId: string,
): Promise<{ id: string; cells: number; objects: number }> {
  // The reader and the generated deck's writer only now, never with Drashti's own start (the import's worker has them).
  const [{ readEditablePptx }, { editablePptxFixture, slideXml }] = await Promise.all([
    import('../import/deck/powerpoint/editable-pptx'),
    import('../import/testing/editable-pptx-fixture'),
  ]);
  const folder = join(deps.mediaDir, 'perf');
  mkdirSync(folder, { recursive: true });
  const file = join(folder, 'animations-tables.pptx');
  writeFileSync(
    file,
    editablePptxFixture({ slides: TABLE_WORDS.map((words) => slideXml(tableShape(words))) }),
  );
  const deck = await readEditablePptx(file, join(folder, 'animations-tables-prepared'));
  const id = repo.insert({
    libraryId,
    name: 'Placeholder perf table slides',
    groups: [
      {
        name: '',
        slides: deck.slides.map((s, i) => ({
          label: `Placeholder table ${String(i + 1)}`,
          background: s.background,
          transition: { kind: 'dissolve' as const, durationMs: DEFAULT_MS },
          elements: fitElements(s.elements, deck, { width: 1920, height: 1080 }),
        })),
      },
    ],
  });
  const first = deck.slides[0]?.elements ?? [];
  return {
    id,
    cells: first.filter((e) => e.kind === 'text' && e.tableCell !== undefined).length,
    objects: first.length,
  };
}

/** DK-6: its effects, on its title (shape 3) and its line (shape 4), with the slide (step 0). */
const NATIVE_MOTION: DeckEffect[] = [
  { shapeId: '3', step: 0, phase: 'in', kind: 'fade', delayMs: 0, durationMs: NATIVE_FADE_MS },
  {
    shapeId: '4',
    step: 0,
    phase: 'in',
    kind: 'fly',
    direction: 'up',
    delayMs: NATIVE_FLY_AT_MS,
    durationMs: NATIVE_FLY_MS,
  },
];

/**
 * The deck Drashti plays itself, its own transitions (13 Nov 2026), as its import keeps a deck it can play from the
 * deck's shapes (import/deck/powerpoint/native-deck-import.ts): its first slide, then one coming in by each of DECK_OWN, every one
 * over the same full-slide picture (a deck's own background, drawn once) with its title and a line; on the last, a
 * shape and words its first two clicks bring in and take out by Split, then two shapes and two words its next two
 * bring in and take out by Shape, each outline once (Session 58), then its fifth and sixth bring Split's two in and
 * out by Random Bars, across and up and down (Q60-15). A jump to any of them is a cut.
 */
function deckOwnSlides(
  picture: string,
  size: { width: number; height: number } = { width: 1920, height: 1080 },
  transitions: readonly { name: string; transition: DeckNativeTransition }[] = DECK_OWN,
  splits = true,
) {
  const words = (id: string, shapeId: string, text: string, frame: Rect, fontSize: number): SlideElement => ({
    id,
    kind: 'text',
    frame,
    text,
    lang: 'en',
    style: { ...WORDS, fontSize, shrinkToFit: true },
    sourceShapeId: shapeId,
  });
  const split = (shapeId: string, axis: 'x' | 'y', inward: boolean): DeckEffect[] =>
    [1, 2].map((step): DeckEffect => ({
      shapeId,
      step,
      phase: step === 1 ? 'in' : 'out',
      kind: 'split',
      splitAxis: axis,
      ...(inward ? { inward: true as const } : {}),
      delayMs: 0,
      durationMs: DECK_SPLIT_MS,
    }));
  const shape = (shapeId: string, outline: NonNullable<DeckEffect['shape']>): DeckEffect[] =>
    [3, 4].map((step): DeckEffect => ({
      shapeId,
      step,
      phase: step === 3 ? 'in' : 'out',
      kind: 'shape',
      shape: outline,
      delayMs: 0,
      durationMs: DECK_SHAPE_MS,
    }));
  const randomBars = (shapeId: string, bars: NonNullable<DeckEffect['bars']>): DeckEffect[] =>
    [5, 6].map((step): DeckEffect => ({
      shapeId,
      step,
      phase: step === 5 ? 'in' : 'out',
      kind: 'bars',
      bars,
      delayMs: 0,
      durationMs: DECK_BARS_MS,
    }));
  // Where Split's shapes were, once they have gone: two rows of two, each outline's own shape or words.
  const shapeAt = (k: number): Rect => ({
    x: k % 2 === 0 ? 160 : 1000,
    y: k < 2 ? 560 : 790,
    width: 760,
    height: 200,
  });
  const across = size.width - 320;
  return [null, ...transitions].map((own, i) => {
    const last = splits && i === transitions.length;
    const elements: SlideElement[] = [
      {
        id: 'picture',
        kind: 'image',
        frame: { x: 0, y: 0, width: size.width, height: size.height },
        mediaId: picture,
        fit: 'fill',
        sourceShapeId: '2',
      },
      words(
        'title',
        '3',
        `Placeholder deck title ${String(i + 1)}`,
        { x: 160, y: 120, width: across, height: 200 },
        80,
      ),
      words(
        'line',
        '4',
        'A placeholder line on the slide',
        { x: 160, y: 360, width: across, height: 140 },
        56,
      ),
      ...(last
        ? [
            {
              id: 'split-shape',
              kind: 'shape' as const,
              shape: 'rectangle' as const,
              fill: '#f3c46bcc',
              cornerRadius: 24,
              opacity: 1,
              frame: { x: 160, y: 600, width: 760, height: 320 },
              outline: { color: '#5a2a48', width: 4 },
              sourceShapeId: '5',
            },
            words(
              'split-words',
              '6',
              'Placeholder words in by Split',
              { x: 1000, y: 600, width: 760, height: 320 },
              64,
            ),
            ...DECK_SHAPES.map((outline, k): SlideElement =>
              k % 2 === 0
                ? {
                    id: `shape-${outline}`,
                    kind: 'shape',
                    shape: 'rectangle',
                    fill: '#5a2a48cc',
                    cornerRadius: 24,
                    opacity: 1,
                    frame: shapeAt(k),
                    outline: { color: '#f3c46b', width: 4 },
                    sourceShapeId: String(7 + k),
                  }
                : words(`shape-${outline}`, String(7 + k), `Placeholder words in by Shape`, shapeAt(k), 56),
            ),
          ]
        : []),
    ];
    const deck: DeckSlide = {
      steps: [],
      media: [],
      ...(own
        ? { transition: { name: own.name, durationMs: DECK_OWN_MS, nativeTransition: own.transition } }
        : {}),
      motion: last
        ? {
            effects: [
              ...split('5', 'x', false),
              ...split('6', 'y', true),
              ...DECK_SHAPES.flatMap((outline, k) => shape(String(7 + k), outline)),
              ...randomBars('5', 'horizontal'),
              ...randomBars('6', 'vertical'),
            ].sort((a, b) => a.step - b.step),
            stepsMs: [
              0,
              DECK_SPLIT_MS,
              DECK_SPLIT_MS,
              DECK_SHAPE_MS,
              DECK_SHAPE_MS,
              DECK_BARS_MS,
              DECK_BARS_MS,
            ],
            approximate: false,
          }
        : { effects: [], stepsMs: [0], approximate: false },
    };
    return {
      label: `Placeholder deck slide Drashti plays, its own transitions ${String(i + 1)}`,
      transition: { kind: 'cut' as const, durationMs: 0 },
      elements,
      deck,
    };
  });
}

/** A press from the operator window, through its own bridge (as its keys and buttons send it), timed there. */
const PRESS = (command: EngineCommand) => `(async () => {
  const d = globalThis.drashti;
  const at = Date.now();
  const r = await d.engine.dispatch(${JSON.stringify(command)});
  return { at, rev: r.ok ? r.rev : -1 };
})()`;

/** The Wallpaper's picture: a placeholder chosen as the wallpaper from the operator window (as Wallpapers… does). */
const CHOOSE_WALLPAPER = (mediaId: string) => `(async () => {
  const d = globalThis.drashti;
  const made = await d.wallpapers.add([${JSON.stringify(mediaId)}], null);
  if (!made.ok || made.ids.length === 0) return false;
  return (await d.wallpapers.choose(made.ids[0])).ok;
})()`;

/** The displays no screen uses, as Screens has them (the operator window's own bridge). */
const FREE_DISPLAYS = `(async () => {
  const s = await globalThis.drashti.screens.get();
  return s.uses.filter((u) => u.screenId === null).map((u) => u.displayId);
})()`;

/** A display's job, as Screens gives it in one click: the audience picture (a hall screen) or the stage. */
const SET_JOB = (displayId: number, job: 'audience' | 'stage') => `(async () => {
  const r = await globalThis.drashti.screens.setJob(${String(displayId)}, ${JSON.stringify(job)}, { coverOperator: true });
  return r.ok === true;
})()`;

/** What an output's page is: its role, its fonts and warm-up, and whether the motion probe is on there. */
const SCREEN_STATE = `(() => {
  const root = document.querySelector('[data-testid="output-root"]');
  return {
    role: root?.getAttribute('data-role') ?? '',
    fonts: root?.getAttribute('data-fonts') ?? '',
    warmUp: root?.getAttribute('data-warm-up') ?? '',
    probe: typeof window.drashtiMotionProbe?.read === 'function',
  };
})()`;

/** The stream's page: its fonts and warm-up (program/main.tsx), as SCREEN_STATE reads an output's; null before it draws. */
const PROGRAM_STATE = `(() => {
  const root = document.querySelector('[data-testid="program-root"]');
  return root ? { fonts: root.getAttribute('data-fonts') ?? '', warmUp: root.getAttribute('data-warm-up') ?? '' } : null;
})()`;

/** Screens, the projector card on top (the operator window's own key for it, Mod+Shift+S), as the operator opens it. */
const OPEN_SCREENS = (mac: boolean) => `(() => {
  window.dispatchEvent(new KeyboardEvent('keydown', { key: 'S', code: 'KeyS', shiftKey: true, ${mac ? 'metaKey' : 'ctrlKey'}: true, bubbles: true, cancelable: true }));
  return true;
})()`;
/** Or its button in the top bar, should the key not open it. */
const CLICK_SCREENS = `(() => {
  const button = [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === 'Screens');
  button?.click();
  return button !== undefined;
})()`;
const SHOWS = (selector: string) => `document.querySelector(${JSON.stringify(selector)}) !== null`;
/** The stream's picture without streaming anywhere: what the Stream panel's preview asks for. */
const WATCH_STREAM = `(async () => {
  await globalThis.drashti.stream.watchPreview(true);
  return true;
})()`;
/** DK-2's own look at the stream's picture let go (the stream's page closes when nothing else needs it). */
const UNWATCH_STREAM = `(async () => {
  await globalThis.drashti.stream.watchPreview(false);
  return true;
})()`;
/** The Stream button in the top bar, clicked as an operator does (Session 60, X21's second part). */
const CLICK_STREAM = `(() => {
  const button = document.querySelector('[data-testid="open-stream"]');
  button?.click();
  return button !== null;
})()`;
/** The Stream panel closed by its own button. */
const CLOSE_STREAM_PANEL = `(() => {
  const button = document.querySelector('[data-testid="stream-panel"] [aria-label="Close stream"]');
  button?.click();
  return button !== null;
})()`;

/** An output's page as SCREEN_STATE reads it. */
interface ScreenState {
  role: string;
  fonts: string;
  warmUp: string;
  probe: boolean;
}

/** DK-2: the windows that load nothing ahead (no Preloader), and whether each was open for its deck clicks. */
interface WindowsOpen {
  live: boolean;
  projectorCard: boolean;
  stageCard: boolean;
  stageScreen: boolean;
  streamPicture: boolean;
  /**
   * How long each took to be ready to draw the show (ms from asking: its page loaded, its fonts in, its warm-up over;
   * Screens' from opening it to its cards drawn), null when it never was. The stream's page is 0 when it was open
   * already (the streaming check streams to FFmpeg on this computer from its start).
   */
  readyMs: { stageScreen: number | null; screens: number | null; streamPicture: number | null };
  /**
   * The first hall screen's longest frame (ms) while the stream's page opened for its preview, from asking to its page
   * ready (Session 59, X21; C19's finding: 0.5-2.3 s on CI's Mac while its warm-up made its pipelines); null when it was
   * open already or the screen's record could not be read.
   */
  hallWhileStreamOpened: number | null;
  /** Why one was not. */
  why: string[];
}

/**
 * The Stream panel clicked mid-show, as an operator opens it (Session 60, X21's second part): its own first drawing in
 * the operator window, which its warm-up now makes ahead (operator/start/PanelWarmUp.tsx), and the stream's page it opens.
 */
interface PanelOpened {
  /** The stream's page was open already (the streaming check streams from its start). */
  streamOpenBefore: boolean;
  /** From the click to its preview showing a picture (ms), null when it never did. */
  previewMs: number | null;
  /** The first hall screen's longest frame from the click to a second after that picture (ms), null when unread. */
  hallLongest: number | null;
  /** Why one was not. */
  why: string[];
}

const panelLine = (p: PanelOpened) =>
  `${p.streamOpenBefore ? 'the stream’s page open already' : 'the stream’s page opened by it'}; its preview showed a picture after ${p.previewMs === null ? 'never' : `${String(p.previewMs)} ms`}; the hall screen’s longest frame meanwhile: ${p.hallLongest === null ? 'not read' : `${p.hallLongest.toFixed(1)} ms`}${p.why.length > 0 ? ` (${p.why.join('; ')})` : ''}`;

const windowsLine = (w: WindowsOpen) => {
  const names: [keyof Omit<WindowsOpen, 'why' | 'readyMs'>, string][] = [
    ['live', 'LIVE’s picture'],
    ['projectorCard', 'the projector card'],
    ['stageCard', 'the stage screen’s card'],
    ['stageScreen', 'a stage screen'],
    ['streamPicture', 'the stream’s picture'],
  ];
  const open = names.filter(([k]) => w[k]).map(([, n]) => n);
  const shut = names.filter(([k]) => !w[k]).map(([, n]) => n);
  const ms = (n: number | null) => (n === null ? 'never' : `${String(n)} ms`);
  const ready = `ready after: a stage screen ${ms(w.readyMs.stageScreen)}, Screens ${ms(w.readyMs.screens)}, the stream’s picture ${ms(w.readyMs.streamPicture)}; the hall screen’s longest frame while the stream’s page opened: ${w.hallWhileStreamOpened === null ? 'not read' : `${w.hallWhileStreamOpened.toFixed(1)} ms`}`;
  return `open: ${open.join(', ') || 'none'}; not open: ${shut.join(', ') || 'none'}${w.why.length > 0 ? ` (${w.why.join('; ')})` : ''}; ${ready}`;
};

export function animationsScenario(deps: ScenarioDeps): ScenarioRun {
  const made = Date.now();
  const [backgroundPicture = '', slidePicture = '', wallpaperPicture = ''] = [0, 120, 240].map((hue, i) =>
    makePicture(deps, `animations-picture-${String(i + 1)}`, hue, null),
  );
  // Slides over a picture background, as bold-transitions has them.
  deps.engine.dispatch({
    type: 'setBackground',
    background: { kind: 'media', mediaId: backgroundPicture, media: 'image', fit: 'fill', loop: false },
  });
  const repo = new PresentationRepo(deps.db);
  const libraryId = repo.ensureLibrary('Default');
  // Two slides for each transition (it goes back and forth between them), the long fade last.
  const transitions = [
    ...KINDS.map((kind) => ({ kind, ms: kind === 'cut' ? 0 : DEFAULT_MS })),
    { kind: 'dissolve' as const, ms: LONG_MS },
  ];
  const slidesId = repo.insert({
    libraryId,
    name: 'Placeholder perf animation slides',
    groups: [
      {
        name: '',
        slides: transitions.flatMap((t, i) =>
          [0, 1].map((side) => ({
            label: `Placeholder ${t.kind} ${String(side + 1)}`,
            transition: { kind: t.kind, durationMs: t.ms },
            elements: [
              {
                id: 'picture',
                kind: 'image' as const,
                frame: { x: 1240, y: 80, width: 600, height: 338 },
                mediaId: slidePicture,
                fit: 'fill' as const,
              },
              {
                id: 'words',
                kind: 'text' as const,
                frame: { x: 96, y: 96, width: 1728, height: 888 },
                text: `Placeholder words ${String(i * 2 + side + 1)}\nA second placeholder line`,
                lang: 'en' as const,
                style: WORDS,
              },
            ],
          })),
        ),
      },
    ],
  });
  // A deck's slide as Session 54's import keeps it, made as the e2e tests' stand-in makes one: each step a clip, then
  // its last frame (generated pictures; no PowerPoint).
  const steps = [0, 1, 2].map((i) => ({
    clipId: makeVideo(deps, `animations-deck-step-${String(i)}`, {
      width: 1920,
      height: 1080,
      fps: 30,
      seconds: CLIP_MS / 1000,
      hue: 60 + i * 90,
    }).mediaId,
    // Hues none of the slides' pictures has (0, 120, 240): the library keeps a picture's bytes once (sha256).
    lastId: makePicture(deps, `animations-deck-last-${String(i)}`, 45 + i * 90, null),
  }));
  const deck: DeckSlide = {
    transition: { name: 'push', durationMs: DECK_TRANSITION_MS },
    steps: steps.map((s, i) => ({
      clipId: s.clipId,
      clipMs: CLIP_MS,
      lastId: s.lastId,
      ...(i === 0 ? { transitionMs: DECK_TRANSITION_MS } : {}),
    })),
    media: [],
  };
  const deckId = repo.insert({
    libraryId,
    name: 'Placeholder perf animation deck',
    groups: [
      {
        name: '',
        slides: [
          {
            label: 'Placeholder deck slide',
            elements: [
              {
                id: 'deck-picture-0',
                kind: 'image' as const,
                frame: { x: 0, y: 0, width: 1920, height: 1080 },
                mediaId: steps.at(-1)?.lastId ?? '',
                fit: 'fit' as const,
              },
            ],
            deck,
          },
        ],
      },
    ],
  });
  // DK-6: deck slides Drashti plays itself (no clip; as its import keeps a deck it can play from the deck's shapes),
  // each its own picture, a title and a line its effects bring in, and a sound with the slide (a generated tone).
  const sound = addTone(deps.db, deps.mediaDir, 'animations-deck-sound', 3, 440);
  const nativeDeck: DeckSlide = {
    steps: [],
    motion: { effects: NATIVE_MOTION, stepsMs: [NATIVE_STEP_MS], approximate: false },
    media: [
      {
        kind: 'audio',
        mediaId: sound,
        box: { x: 0.92, y: 0.86, w: 0.04, h: 0.07 },
        loop: false,
        volume: 1,
        start: { step: 0, offsetMs: 0 },
        hideWhenStopped: true,
      },
    ],
  };
  const nativeId = repo.insert({
    libraryId,
    name: 'Placeholder perf deck Drashti plays',
    groups: [
      {
        name: '',
        slides: NATIVE_HUES.map((hue, i) => ({
          label: `Placeholder deck slide Drashti plays ${String(i + 1)}`,
          // A cut: what comes is the slide itself, once its picture can be drawn.
          transition: { kind: 'cut' as const, durationMs: 0 },
          elements: [
            {
              id: 'picture',
              kind: 'image' as const,
              frame: { x: 0, y: 0, width: 1920, height: 1080 },
              mediaId: makePicture(deps, `animations-native-${String(i + 1)}`, hue, null),
              fit: 'fill' as const,
              sourceShapeId: '2',
            },
            {
              id: 'title',
              kind: 'text' as const,
              frame: { x: 160, y: 280, width: 1600, height: 240 },
              text: `Placeholder title ${String(i + 1)}`,
              lang: 'en' as const,
              style: { ...WORDS, shrinkToFit: true },
              sourceShapeId: '3',
            },
            {
              id: 'line',
              kind: 'text' as const,
              frame: { x: 160, y: 600, width: 1600, height: 160 },
              text: 'A placeholder line that flies in',
              lang: 'en' as const,
              style: { ...WORDS, fontSize: 56, shrinkToFit: true },
              sourceShapeId: '4',
            },
          ],
          deck: nativeDeck,
        })),
      },
    ],
  });
  // A deck Drashti plays itself, coming in by its own transitions (13 Nov 2026): every slide over one picture of its
  // own (a hue no other picture has: the library keeps a picture's bytes once).
  const deckOwnId = repo.insert({
    libraryId,
    name: 'Placeholder perf deck Drashti plays, its own transitions',
    groups: [{ name: '', slides: deckOwnSlides(makePicture(deps, 'animations-deck-own', 270, null)) }],
  });
  // The same four by a 4:3 deck, between bars on the 16:9 hall (Session 58, Q58-36), over a picture of its own.
  const deckFourThreeId = repo.insert({
    libraryId,
    name: 'Placeholder perf deck Drashti plays, 4:3 between bars',
    ...FOUR_THREE,
    groups: [
      {
        name: '',
        slides: deckOwnSlides(
          makePicture(deps, 'animations-deck-four-three', 330, null),
          FOUR_THREE,
          DECK_FOUR_THREE,
          false,
        ),
      },
    ],
  });
  const pressed: Pressed[] = [];
  const operator = (): BrowserWindow | null => {
    const w = deps.operator?.() ?? null;
    return w && !w.isDestroyed() ? w : null;
  };
  // What it did, as it went: the Performance spec prints these lines (a check stopped at its time limit included).
  const began = Date.now();
  const progress = (what: string) => {
    process.stdout.write(`${PROGRESS} +${((Date.now() - began) / 1000).toFixed(1)} s ${what}\n`);
  };
  /** What it could not do, or left out for want of time: in the summary, the raw figures and as it goes. */
  const notes: string[] = [];
  const note = (what: string) => {
    notes.push(what);
    progress(what);
  };
  progress(`made its slides, deck and pictures (${String(Date.now() - made)} ms)`);
  // MS-1's table slides, made in begin(): before the measured part, by the reader of a deck's editable copy.
  let table: Awaited<ReturnType<typeof tableSlides>> | null = null;
  /** How long each press from the operator window took to come back, and how many in a row never did. */
  const roundTrips: number[] = [];
  let unanswered = 0;
  /** The last press's runs: the next press ends them (their frames end there), unless a case was closed first. */
  let lastPress: Pressed[] = [];
  /** Press a case once, and wait `waitMs` after it. */
  const press = async (
    name: string,
    track: Track,
    setMs: number,
    command: EngineCommand,
    waitMs: number,
    more: {
      /** The same press watched on other tracks besides (a slide's arrival beside its effects). */
      also?: readonly { name: string; track: Track; setMs: number }[];
      /** A deck slide Drashti plays itself: its first effect's delay, its start put by the engine's own clock. */
      firstEffectMs?: number;
    } = {},
  ): Promise<void> => {
    // After three presses in a row the operator window never answered, from the main process.
    const op = unanswered >= 3 ? null : operator();
    let at = Date.now();
    let rev = -1;
    let from: Pressed['from'] = 'main';
    if (op) {
      const asked = Date.now();
      const r = await within(
        op.webContents.executeJavaScript(PRESS(command), true) as Promise<{ at: number; rev: number }>,
        PAGE_LIMIT_MS,
        null,
      );
      roundTrips.push(Date.now() - asked);
      if (r === null) {
        // Never answered: counted from when it was asked, never pressed again from here (it may land late).
        unanswered += 1;
        progress(`the operator window did not answer a press within ${String(PAGE_LIMIT_MS)} ms (${name})`);
        at = asked;
        from = 'operator';
      } else if (r.rev >= 0) {
        unanswered = 0;
        ({ at, rev } = r);
        from = 'operator';
      }
    }
    // Refused there (or no operator window): from the main process instead, and said so.
    if (from === 'main') {
      at = Date.now();
      const r = deps.engine.dispatch(command);
      rev = r.ok ? r.rev : -1;
    }
    // The engine's own record of what went up: a step's clock, as every screen times its effects by it.
    let engine: Pressed['engine'];
    if (more.firstEffectMs !== undefined) {
      const layer = deps.engine.snapshot?.().state.layers.slide ?? null;
      const timing = layer ? nativeStepTiming(layer) : null;
      if (layer && timing) engine = { shownAt: layer.shownAt, effectAt: timing.clipAt + more.firstEffectMs };
    }
    for (const before of lastPress) before.until = at;
    const own: Pressed = {
      name,
      track,
      setMs,
      at,
      rev,
      from,
      until: at + waitMs,
      ...(engine ? { engine } : {}),
    };
    lastPress = [
      own,
      ...(more.also ?? []).map((a): Pressed => ({
        ...own,
        name: a.name,
        track: a.track,
        setMs: a.setMs,
        also: true,
      })),
    ];
    pressed.push(...lastPress);
    await sleep(waitMs);
  };
  /** The case so far is over: what comes next (a screen opening) is no part of its frames. */
  const closeCase = () => {
    const now = Date.now();
    for (const p of lastPress) p.until = Math.min(p.until, now);
    lastPress = [];
  };
  const goLive = (presentationId: string, slideIndex: number): EngineCommand => ({
    type: 'goLive',
    presentationId,
    slideIndex,
  });
  /** Each output's page, as it is now. */
  const screens = () =>
    Promise.all(
      deps.outputs().map(async (window) => ({
        window,
        state: await ask<ScreenState, ScreenState | null>(window, SCREEN_STATE, null),
      })),
    );
  /**
   * A screen opened for a case (DK-6's second hall screen, DK-2's stage screen), given its job as Screens gives it: on
   * `on` (the display a screen of a case before had), else a display no screen uses, the computer's own or a pretend
   * one beside it (CI has one display). Waits until its page is ready to draw the show (a hall screen's warm-up done)
   * with the motion probe on; why not, else.
   */
  const openScreen = async (
    job: 'audience' | 'stage',
    on?: number,
  ): Promise<{ window: BrowserWindow; displayId: number } | string> => {
    const op = operator();
    if (!op) return 'no operator window';
    let free = on === undefined ? await ask<number[], number[]>(op, FREE_DISPLAYS, []) : [on];
    if (free.length === 0 && deps.pretendDisplays) {
      deps.pretendDisplays(1);
      // As Drashti hears of a display plugged in (electron-outputs.ts watchDisplays: 300 ms).
      await sleep(500);
      free = await ask<number[], number[]>(op, FREE_DISPLAYS, []);
    }
    const displayId = free.at(-1);
    if (displayId === undefined) return 'no display for it (no pretend display here)';
    // A new hall screen is a new window; a stage screen may be the same window given another job.
    const before = new Set(job === 'audience' ? deps.outputs() : []);
    if (!(await ask<boolean, boolean>(op, SET_JOB(displayId, job), false))) return 'Screens did not give it';
    const until = Date.now() + SCREEN_LIMIT_MS;
    while (Date.now() < until) {
      const ready = (await screens()).find(
        ({ window, state }) =>
          !before.has(window) &&
          state !== null &&
          state.role === job &&
          state.fonts === 'ready' &&
          state.warmUp !== 'warming' &&
          state.probe,
      );
      if (ready) return { window: ready.window, displayId };
      await sleep(100);
    }
    return `it was not ready within ${String(SCREEN_LIMIT_MS / 1000)} s`;
  };
  /** The motion probe's record of a screen from `from` until `until` (ms since the epoch), or null. */
  const readProbe = (output: BrowserWindow | undefined, from: number, until: number) =>
    ask<ProbeRecord | null, null>(
      output ?? null,
      `window.drashtiMotionProbe ? window.drashtiMotionProbe.read(${String(from)}, ${String(until)}) : null`,
      null,
    );
  return {
    slides: { presentationId: null, everyMs: 2000 },
    begin: async () => {
      progress('the check begins (the import and its slide changes come first)');
      // A fault here leaves the table slides out, saying why: never the check.
      try {
        table = await tableSlides(deps, repo, libraryId);
        progress(
          `made its table slides from a generated deck’s editable copy (${plural(table.cells, 'cell')} as text boxes, ${plural(table.objects, 'object')} a slide)`,
        );
      } catch (error) {
        note(`no table slides: ${cutText(String(error), 200)}`);
      }
    },
    end: async () => {
      const streaming = (sw('DRASHTI_PERF_STREAM') ?? '') !== '';
      const twoCores = sw('DRASHTI_PERF_HANDICAP') === '1';
      // The cases stop pressing at their own budget from now, however long Drashti's start, the set-up and the import
      // took; only after those took longer than their own 14 minutes, once Drashti has been up 22, measuring those
      // done, so the check always ends in its time. How long they took is said here (a slow runner's import too).
      const upMs = process.uptime() * 1000;
      const now = Date.now();
      const until = casesUntil(now, upMs);
      const deadline = until.at;
      const min = (ms: number) => `${(ms / 60_000).toFixed(1)} min`;
      progress(
        `the cases begin, Drashti up ${min(upMs)} (its start, the set-up and the import): ${until.by === 'budget' ? `their own ${min(BUDGET_MS)}` : `${min(deadline - now)} of their ${min(BUDGET_MS)}, until Drashti has been up ${min(UP_TO_MS)}`}`,
      );
      /** Why a case was not pressed: out of the cases' time, or Drashti up 22 minutes (its check stops at 24). */
      const stopped =
        until.by === 'uptime' ? `Drashti up ${String(UP_TO_MS / 60_000)} minutes` : 'out of time';
      const skipped = new Set<string>();
      /** C3 (Session 58): each pointed run's memory added, by window. */
      const pointedMemory: WindowsMemory[] = [];
      const inTime = (name: string) => {
        if (Date.now() < deadline) return true;
        if (until.by === 'uptime' && skipped.size === 0) note(`${stopped}: no more cases pressed`);
        skipped.add(name);
        return false;
      };
      /** A case of the last ones starts only with time left for all its runs; out of time, it is said. */
      const timeFor = (ms: number, what: string) => {
        if (deadline - Date.now() >= ms) return true;
        note(`${stopped}: no ${what}`);
        return false;
      };
      /** Its rounds, each begun only before the deadline; cut short by it, that is said too. */
      const rounds = async (n: number, what: string, round: (i: number) => Promise<void>) => {
        const short = await pressRounds(n, { deadline, now: () => Date.now(), stopped, what }, round);
        if (short) note(short);
      };
      const output = deps.outputs()[0];
      const probeOn =
        output !== undefined &&
        (await within(
          output.webContents.executeJavaScript(
            'typeof window.drashtiMotionProbe?.read === "function"',
            true,
          ) as Promise<boolean>,
          PAGE_LIMIT_MS,
          false,
        ));
      const op = operator();
      const wallpaper = op
        ? await within(
            op.webContents.executeJavaScript(CHOOSE_WALLPAPER(wallpaperPicture), true) as Promise<boolean>,
            PAGE_LIMIT_MS,
            false,
          )
        : false;
      progress(
        `motion probe ${probeOn ? 'on' : 'NOT on'}; the Wallpaper’s picture ${wallpaper ? 'chosen' : 'NOT chosen'}`,
      );
      // Up first, unmeasured: the slides' picture loads once, as before a show.
      await press('(warm-up)', 'slide', 0, goLive(slidesId, 1), 1500);
      // Each transition back and forth between its two slides, on screens moving Calm.
      progress('slide transitions (Calm)');
      for (const [k, t] of transitions.entries()) {
        const name = `${t.kind} ${t.ms > 0 ? String(t.ms) : ''}`.trim();
        for (let i = 0; i < RUNS && inTime(name); i++)
          await press(name, 'slide', t.ms, goLive(slidesId, k * 2 + (i % 2)), t.ms + SETTLE_MS);
      }
      // The Bold moves, and Bold's fade, on screens moving Bold.
      progress('slide transitions (Bold)');
      deps.setMovement?.('bold');
      await sleep(SETTLE_MS);
      for (const kind of BOLD) {
        const k = KINDS.indexOf(kind);
        const name = `${kind} ${String(DEFAULT_MS)} (Bold)`;
        for (let i = 0; i < RUNS && inTime(name); i++)
          await press(name, 'slide', DEFAULT_MS, goLive(slidesId, k * 2 + (i % 2)), DEFAULT_MS + SETTLE_MS);
      }
      deps.setMovement?.('calm');
      await sleep(SETTLE_MS);
      // The covers: a cut each, on and off.
      progress('Black-out and the Wallpaper');
      for (let i = 0; i < RUNS && inTime('Black-out'); i++) {
        await press('Black-out on', 'blackout', 0, { type: 'setBlackout', on: true }, SETTLE_MS);
        await press('Black-out off', 'blackout', 0, { type: 'setBlackout', on: false }, SETTLE_MS);
      }
      for (let i = 0; i < RUNS && inTime('Wallpaper'); i++) {
        await press('Wallpaper on', 'wallpaper', 0, { type: 'setWallpaper', on: true }, SETTLE_MS);
        await press('Wallpaper off', 'wallpaper', 0, { type: 'setWallpaper', on: false }, SETTLE_MS);
      }
      // Lower thirds in, a moment held, and out.
      progress('lower thirds');
      for (const { key, lowerThird } of lowerThirds()) {
        const inMs = lowerThirdMs(lowerThird, 'in');
        const outMs = lowerThirdMs(lowerThird, 'out');
        for (let i = 0; i < SHORT_RUNS && inTime(`lower third ${key}`); i++) {
          await press(
            `lower third ${key} in`,
            'lowerThird',
            inMs,
            { type: 'showLowerThird', lowerThird },
            inMs + 400,
          );
          await press(
            `lower third ${key} out`,
            'lowerThird',
            outMs,
            { type: 'hideLowerThird' },
            outMs + SETTLE_MS,
          );
        }
      }
      // The deck: in (its first step's clip, the deck's push inside it), then two clicks. A plain slide goes up first,
      // so the deck comes in each time rather than going live again where it already is.
      const away = () => press('(away from the deck)', 'slide', 0, goLive(slidesId, 0), SETTLE_MS);
      progress('the deck');
      for (let i = 0; i < SHORT_RUNS && inTime('the deck'); i++) {
        await away();
        await press('deck slide in (step 0)', 'deck', CLIP_MS, goLive(deckId, 0), CLIP_MS + 800);
        await press('deck click', 'deck', CLIP_MS, { type: 'next' }, CLIP_MS + 800);
        await press('deck click', 'deck', CLIP_MS, { type: 'next' }, CLIP_MS + 800);
      }
      // C3 (Session 58, Q57-26): the cold jump as an operator makes it, the pointer resting on the deck slide's row a
      // moment before the click (perf-pointed.ts), so every hall screen has its first clip waiting at the frame the
      // click starts it from; and what that clip costs each window in memory. Then, for the show's safety, a click
      // whose clip plays on air while a slide is pointed at and let go of again and again (each pointing loads a clip
      // on the screen's page), beside the plain clicks above. Only with time for all its runs.
      const deckRow = { presentationId: deckId, slideIndex: 0, arrangementId: null };
      if (
        timeFor(
          SHORT_RUNS * (SETTLE_MS + POINTED_LEAD_MS + 2 * (CLIP_MS + 800)),
          'deck slide pointed at first',
        )
      ) {
        progress('the deck slide pointed at, then clicked; a click with a slide pointed at meanwhile');
        await rounds(SHORT_RUNS, 'the deck slide pointed at first', async () => {
          await away();
          const before = windowsMemory(deps.outputs(), operator(), deps.program?.() ?? null);
          await sleep(POINTED_SAY_MS);
          await ask(operator(), POINT_AT(deckRow), false);
          await sleep(POINTED_LOAD_MS);
          pointedMemory.push(
            memoryAdded(before, windowsMemory(deps.outputs(), operator(), deps.program?.() ?? null)),
          );
          await press(POINTED_ROW, 'deck', CLIP_MS, goLive(deckId, 0), CLIP_MS + 800);
          await ask(operator(), POINT_AT(null), false);
          const churning = pointWhileOnAir(operator, deckRow, CLIP_MS);
          await press(POINTED_ON_AIR_ROW, 'deck', CLIP_MS, { type: 'next' }, CLIP_MS + 800);
          await churning;
        });
      }
      // One more click after the slide has stood still 20 s: Chromium may suspend a paused video after about 15 s, and
      // the next step's clip waits paused at its start. Measured only in time; it never marks the check out of time.
      if (Date.now() < deadline) {
        await away();
        await press('deck slide in, then 20 s still', 'deck', CLIP_MS, goLive(deckId, 0), CLIP_MS + 20_000);
        await press('deck click after 20 s still', 'deck', CLIP_MS, { type: 'next' }, CLIP_MS + 800);
      } else note(`${stopped}: no click after 20 s still`);
      // A deck Drashti plays itself (13 Nov 2026), as dissolve 800 was measured (one hall screen, no other window
      // open), before the leftovers, so it runs on two cores too: from its first slide (a cut) by Next, its own Wipe,
      // Cover, Uncover and Push, then its last slide's shapes in by Split and out by Split, then in by Shape and out
      // by Shape, then in by Random Bars and out by them, a click each. Only when there is time for all its rounds,
      // never marking the check out of time.
      if (
        timeFor(
          SHORT_RUNS * DECK_OWN_ROUND_MS,
          'deck Drashti plays itself (its own transitions, its Splits, Shapes and Random Bars)',
        )
      ) {
        progress(
          'a deck Drashti plays itself: its own Wipe, Cover, Uncover and Push, its shapes in and out by Split, Shape and Random Bars',
        );
        await rounds(SHORT_RUNS, 'the deck Drashti plays itself', async () => {
          await press(DECK_OWN_FIRST, 'slide', 0, goLive(deckOwnId, 0), SETTLE_MS);
          for (const own of DECK_OWN)
            await press(own.row, 'slide', DECK_OWN_MS, { type: 'next' }, DECK_OWN_MS + SETTLE_MS);
          for (const row of [DECK_SPLIT_IN, DECK_SPLIT_OUT])
            await press(row, 'nativeDeck', DECK_SPLIT_MS, { type: 'next' }, DECK_SPLIT_MS + SETTLE_MS);
          for (const row of [DECK_SHAPE_IN, DECK_SHAPE_OUT])
            await press(row, 'nativeDeck', DECK_SHAPE_MS, { type: 'next' }, DECK_SHAPE_MS + SETTLE_MS);
          for (const row of [DECK_BARS_IN, DECK_BARS_OUT])
            await press(row, 'nativeDeck', DECK_BARS_MS, { type: 'next' }, DECK_BARS_MS + SETTLE_MS);
        });
      }
      // x30 (the lead's ask: the show must stay safe when video out is turned on): dissolve 800 and the deck's clicks
      // again with video out on (the stream's picture to other apps by Syphon on a Mac, Spout on Windows, Drashti's own
      // program, sending with no receiver as it does in a hall), in the streaming check only, on two cores too, only
      // with time for all of it, never marking the check out of time; then off again.
      const videoOutMs =
        2 * VIDEO_OUT_LIMIT_MS +
        RUNS * (DEFAULT_MS + SETTLE_MS) +
        VIDEO_OUT_DECK_RUNS * (SETTLE_MS + 2 * (CLIP_MS + 800));
      if (streaming && timeFor(videoOutMs, `dissolve 800 and the deck’s clicks${VIDEO_OUT}`)) {
        closeCase();
        const on = await setVideoOut(operator(), true);
        if (on !== true) note(`video out not on: ${on}`);
        else {
          progress(`dissolve 800 and the deck’s clicks${VIDEO_OUT}`);
          const k = KINDS.indexOf('dissolve');
          for (let i = 0; i < RUNS; i++)
            await press(
              `dissolve 800${VIDEO_OUT}`,
              'slide',
              DEFAULT_MS,
              goLive(slidesId, k * 2 + (i % 2)),
              DEFAULT_MS + SETTLE_MS,
            );
          await rounds(VIDEO_OUT_DECK_RUNS, `the deck’s clicks${VIDEO_OUT}`, async () => {
            await away();
            await press(
              `deck slide in (step 0)${VIDEO_OUT}`,
              'deck',
              CLIP_MS,
              goLive(deckId, 0),
              CLIP_MS + 800,
            );
            await press(`deck click${VIDEO_OUT}`, 'deck', CLIP_MS, { type: 'next' }, CLIP_MS + 800);
          });
          closeCase();
        }
        const off = await setVideoOut(operator(), false);
        if (off !== true) note(`video out not off again: ${off}`);
      }
      // The same four by a 4:3 deck between bars on the hall (Session 58, Q58-36), on two cores too.
      if (timeFor(FOUR_THREE_BLOCK_MS, 'a 4:3 deck Drashti plays itself, between bars')) {
        progress('a 4:3 deck Drashti plays itself between bars: its own Wipe, Cover, Uncover and Push');
        await rounds(SHORT_RUNS, 'the 4:3 deck Drashti plays itself, between bars', async () => {
          await press(DECK_FOUR_THREE_FIRST, 'slide', 0, goLive(deckFourThreeId, 0), SETTLE_MS);
          for (const own of DECK_FOUR_THREE)
            await press(own.row, 'slide', DECK_OWN_MS, { type: 'next' }, DECK_OWN_MS + SETTLE_MS);
        });
      }
      // x27 (the owner's Q-x27-2 A): dissolve 800 and the deck's clicks again on the hall screen with its whole picture
      // warped, as a projector not square to the wall needs, a little smaller and a blend's ramp over its right edge;
      // then nothing set again. On two cores too, only with time for all of it, never marking the check out of time.
      const warpMs =
        RUNS * (DEFAULT_MS + SETTLE_MS) +
        WARP_DECK_RUNS * (SETTLE_MS + 2 * (CLIP_MS + 800)) +
        4 * PAGE_LIMIT_MS;
      if (timeFor(warpMs, `the hall screen${WARPED}`)) {
        closeCase();
        const warped = await warpHall(output, operator(), WARP);
        if (warped !== true) note(`the hall screen${WARPED}: ${warped}`);
        else {
          progress(`dissolve 800 and the deck’s clicks${WARPED}`);
          const k = KINDS.indexOf('dissolve');
          for (let i = 0; i < RUNS; i++)
            await press(
              `dissolve 800${WARPED}`,
              'slide',
              DEFAULT_MS,
              goLive(slidesId, k * 2 + (i % 2)),
              DEFAULT_MS + SETTLE_MS,
            );
          await rounds(WARP_DECK_RUNS, `the deck’s clicks${WARPED}`, async () => {
            await away();
            await press(`deck slide in (step 0)${WARPED}`, 'deck', CLIP_MS, goLive(deckId, 0), CLIP_MS + 800);
            await press(`deck click${WARPED}`, 'deck', CLIP_MS, { type: 'next' }, CLIP_MS + 800);
          });
          closeCase();
          const back = await warpHall(output, operator(), null);
          if (back !== true) note(`the hall screen’s picture not put back as it was: ${back}`);
        }
      }
      // Session 57's leftovers last (MS-1, DK-6, DK-2), as the click after 20 s still: each only when there is time
      // for all its runs, never marking the check out of time; and never in the two-core streaming check, which ran
      // into its 14-minute stop with them (after3; since Session 58 the cases have their own time, and the leftovers
      // stay out to keep that check's runs as long as they are).
      const leftovers = leftoversIn({ streaming, twoCores });
      if (!leftovers)
        note(
          'left out of the two-core streaming check, for its time: the table slides (MS-1), the jump to a deck slide Drashti plays itself (DK-6) and the deck with the windows without a Preloader (DK-2)',
        );
      // MS-1: a slide of 250 cells, each a text box that measures itself as it comes; back and forth, as a fade.
      if (leftovers && !table) note('no table slides to press');
      else if (
        leftovers &&
        table &&
        timeFor(2 * SHORT_RUNS * (DEFAULT_MS + TABLE_SETTLE_MS), 'table slides')
      ) {
        progress('table slides, 250 cells (MS-1)');
        const tableId = table.id;
        for (const [k, name] of TABLE_CASES.entries())
          await rounds(SHORT_RUNS, name, (i) =>
            press(name, 'slide', DEFAULT_MS, goLive(tableId, k * 2 + (i % 2)), DEFAULT_MS + TABLE_SETTLE_MS),
          );
      }
      // DK-6: a jump to a deck slide Drashti plays itself, with a sound, on two hall screens.
      let second: { window: BrowserWindow; displayId: number } | null = null;
      let secondRecord: ProbeRecord | null = null;
      const jumpsFrom = pressed.length;
      const jumpRunMs = SETTLE_MS + NATIVE_STEP_MS + NATIVE_SETTLE_MS;
      if (leftovers && timeFor(NATIVE_HUES.length * jumpRunMs, 'jump to a deck slide Drashti plays itself')) {
        closeCase();
        const opened = await openScreen('audience');
        if (typeof opened === 'string')
          note(`a jump to a deck slide Drashti plays itself on one screen: ${opened}`);
        else second = opened;
        progress(
          `a jump to a deck slide Drashti plays itself (DK-6), with a sound, on ${plural(second ? 2 : 1, 'hall screen')}`,
        );
        // The last slide first: none was ever next, so each picture is drawn for the first time.
        await rounds(NATIVE_HUES.length, 'the jump to a deck slide Drashti plays itself', async (k) => {
          await away();
          await press(
            NATIVE_EFFECTS,
            'nativeDeck',
            NATIVE_STEP_MS,
            goLive(nativeId, NATIVE_HUES.length - 1 - k),
            NATIVE_STEP_MS + NATIVE_SETTLE_MS,
            {
              also: [{ name: NATIVE_ARRIVES, track: 'slide', setMs: 0 }],
              firstEffectMs: NATIVE_MOTION[0]?.delayMs ?? 0,
            },
          );
        });
        closeCase();
        const jumps = pressed.slice(jumpsFrom).filter((p) => p.name === NATIVE_EFFECTS);
        const first = jumps[0];
        const last = jumps.at(-1);
        // Screen 2's record now: DK-2 gives its display the stage.
        if (second && first && last) {
          secondRecord = await readProbe(second.window, first.at - 2000, last.until + 1000);
          if (!secondRecord) note('no record of screen 2: its motion probe did not answer');
        }
      }
      // DK-2: the deck's clicks again, with every window that loads nothing ahead open (each one more paused clip).
      let windows: WindowsOpen | null = null;
      const dk2RunMs = SETTLE_MS + 3 * (CLIP_MS + 800);
      if (leftovers && timeFor(DK2_RUNS * dk2RunMs, `deck clicks with the ${DK2_WINDOWS} open`)) {
        closeCase();
        windows = await openWindowsWithoutPreloader(second?.displayId);
        progress(`the deck with the ${DK2_WINDOWS} (DK-2): ${windowsLine(windows)}`);
        await rounds(DK2_RUNS, `the deck clicks with the ${DK2_WINDOWS} open`, async () => {
          await away();
          await press(
            `deck slide in (step 0), ${DK2_WINDOWS}`,
            'deck',
            CLIP_MS,
            goLive(deckId, 0),
            CLIP_MS + 800,
          );
          await press(`deck click, ${DK2_WINDOWS}`, 'deck', CLIP_MS, { type: 'next' }, CLIP_MS + 800);
          await press(`deck click, ${DK2_WINDOWS}`, 'deck', CLIP_MS, { type: 'next' }, CLIP_MS + 800);
        });
      }
      // The Stream panel clicked mid-show, the operator's way (Session 60, X21's second part): the hall's frames meanwhile.
      let panel: PanelOpened | null = null;
      if (leftovers && timeFor(PANEL_MS, 'Stream panel clicked mid-show')) {
        closeCase();
        panel = await clickStreamPanel(streaming);
        progress(`the Stream panel clicked mid-show: ${panelLine(panel)}`);
      }
      const trips = [...roundTrips].sort((a, b) => a - b);
      progress(
        `pressed ${String(pressed.length)} times; the operator window answered in median ${String(trips[Math.floor((trips.length - 1) / 2)] ?? '-')} ms, slowest ${String(trips.at(-1) ?? '-')} ms${skipped.size > 0 ? `; out of time, not all pressed: ${[...skipped].join(', ')}` : ''}`,
      );
      const measuredRuns = pressed.slice(1);
      const measured = await measure(output, measuredRuns);
      progress(`measured ${String(measured.runs.length)} runs from ${String(measured.frames)} frames`);
      // Screen 2's runs of the jumps, beside screen 1's.
      const jumpEntries = pressed.slice(jumpsFrom).filter((p) => p.engine !== undefined);
      const secondRuns = secondRecord ? runsOf(secondRecord, jumpEntries, SECOND) : [];
      const allRuns = [...measured.runs, ...secondRuns];
      const rows = rowsOf(allRuns, measured.period);
      const late = rows.filter((r) => r.late).map((r) => r.name);
      const uneven = rows.filter((r) => r.uneven).map((r) => r.name);
      const nativeJump = jumpsOf(jumpEntries, measuredRuns, measured.runs, secondRuns, second !== null);
      // Screen 2's rows are measured beside the case, never what decides the check: its absence is said in the notes.
      const unseen = rows.filter((r) => r.seen === 0 && !r.name.endsWith(SECOND)).map((r) => r.name);
      const unseenSecond = rows.filter((r) => r.seen === 0 && r.name.endsWith(SECOND)).map((r) => r.name);
      if (unseenSecond.length > 0) notes.push(`never seen on screen 2: ${unseenSecond.join(', ')}`);
      keep(streaming, {
        measured,
        rows,
        wallpaper,
        pressed,
        roundTrips,
        skipped: [...skipped],
        notes,
        table,
        nativeJump,
        windows,
        panel,
        secondRuns,
        // What could stop the cases (their budget, or Drashti up 22 minutes), and whether the leftovers were pressed.
        stops: until.by,
        // How long Drashti had been up as they began (its start, the set-up and the import: a slow runner's said).
        casesBeganUpMs: Math.round(upMs),
        leftovers,
        // C3 (Session 58): what the deck slide's clip pointed at added to each window's memory, run by run (MB).
        pointedMemory,
      });
      const fromMain = pressed.filter((p) => p.from === 'main').length;
      return {
        checks: [
          {
            name: 'every animation case was seen on the audience screen (the motion probe’s record)',
            ok: probeOn && measured.frames > 0 && unseen.length === 0 && skipped.size === 0,
            detail: !probeOn
              ? 'the motion probe is not on (DRASHTI_TEST_MOTION_PROBE=1, never in an installed Drashti)'
              : unseen.length > 0 || skipped.size > 0
                ? `never seen moving: ${unseen.join(', ') || 'none'}; out of time: ${[...skipped].join(', ') || 'none'}`
                : `${plural(rows.length, 'case')}, ${plural(measured.runs.length + secondRuns.length, 'run')}`,
          },
        ],
        summary: `scenario animations: frame period ${measured.period.toFixed(2)} ms (${String(measured.frames)} frames)${wallpaper ? '' : ', the Wallpaper black (no picture could be chosen)'}${fromMain > 0 ? `, ${String(fromMain)} pressed from the main process` : ''}; ${stillLine(measured.still)}; late: ${late.join(', ') || 'none'}; uneven: ${uneven.join(', ') || 'none'}; ${rows.map(caseLine).join(' | ')}${nativeJump ? `; ${jumpLine(nativeJump.figures)}` : ''}${windows ? `; the deck with the ${DK2_WINDOWS}, ${windowsLine(windows)}` : ''}${panel ? `; the Stream panel clicked mid-show: ${panelLine(panel)}` : ''}${pointedMemory.length > 0 ? `; memory a deck slide's clip pointed at added (MB): ${memoryLine(pointedMemory)}` : ''}${notes.length > 0 ? `; notes: ${notes.join('; ')}` : ''}`,
      };
    },
  };

  /**
   * The Stream panel clicked mid-show (Session 60, X21's second part), DK-2's own look at the stream's picture let go
   * first, so the panel opens the stream's page as an operator's click does (in the streaming check it stays open, on
   * air); the first hall screen's longest frame from the click to a second after the panel's preview shows a picture.
   */
  async function clickStreamPanel(streaming: boolean): Promise<PanelOpened> {
    const why: string[] = [];
    const streamOpen = () => (deps.program?.() ?? null) !== null;
    await ask<boolean, boolean>(operator(), UNWATCH_STREAM, false);
    const closing = Date.now() + 10_000;
    while (!streaming && streamOpen() && Date.now() < closing) await sleep(100);
    await sleep(1000);
    const streamOpenBefore = streamOpen();
    const from = Date.now();
    const clicked = await ask<boolean, boolean>(operator(), CLICK_STREAM, false);
    if (!clicked) why.push('the Stream button was not found');
    let previewMs: number | null = null;
    const until = Date.now() + SCREEN_LIMIT_MS;
    while (clicked && previewMs === null && Date.now() < until) {
      if (await ask<boolean, boolean>(operator(), SHOWS('[data-testid="stream-preview"]'), false))
        previewMs = Date.now() - from;
      else await sleep(100);
    }
    if (clicked && previewMs === null)
      why.push(`its preview showed no picture within ${String(SCREEN_LIMIT_MS / 1000)} s`);
    await sleep(1000);
    const record = await readProbe(deps.outputs()[0], from, Date.now());
    const frames = record?.frames ?? [];
    const hallLongest =
      frames.length > 1 ? Math.max(...frames.slice(1).map((t, i) => t - (frames[i] ?? t))) : null;
    if (!(await ask<boolean, boolean>(operator(), CLOSE_STREAM_PANEL, false))) why.push('it did not close');
    return { streamOpenBefore, previewMs, hallLongest, why };
  }

  /**
   * DK-2's windows that load nothing ahead (DeckStep.tsx: each holds the next click's clip itself), opened as an
   * operator would: LIVE's picture (always in the operator window), Screens with the projector card and the stage
   * screen's card, a stage screen, and the stream's picture (its page as the Stream panel's preview asks for it: never
   * streaming anywhere; the streaming check's own stream to FFmpeg on this computer has it open already).
   */
  async function openWindowsWithoutPreloader(display: number | undefined): Promise<WindowsOpen> {
    const why: string[] = [];
    const op = operator();
    const live = await ask<boolean, boolean>(op, SHOWS('[data-testid="live-preview"]'), false);
    if (!live) why.push('LIVE’s picture was not drawn in the operator window');
    // A stage screen first (on the second hall screen's display, if DK-6 had one): the stage screen's card in Screens
    // draws only once a stage screen is set up.
    const stageFrom = Date.now();
    const stage = await openScreen('stage', display);
    const stageMs = typeof stage === 'string' ? null : Date.now() - stageFrom;
    if (typeof stage === 'string') why.push(`a stage screen: ${stage}`);
    const seen = async (selector: string, ms: number) => {
      const until = Date.now() + ms;
      while (Date.now() < until) {
        if (await ask<boolean, boolean>(operator(), SHOWS(selector), false)) return true;
        await sleep(100);
      }
      return false;
    };
    const screensFrom = Date.now();
    await ask<boolean, boolean>(op, OPEN_SCREENS(process.platform === 'darwin'), false);
    let projectorCard = await seen('[data-testid="projector-preview"]', 3000);
    if (!projectorCard) {
      await ask<boolean, boolean>(op, CLICK_SCREENS, false);
      projectorCard = await seen('[data-testid="projector-preview"]', 3000);
    }
    if (!projectorCard) why.push('Screens did not open in the operator window');
    const stageCard = await seen('[data-testid="screens-card-stage"] [data-testid="stage-preview"]', 3000);
    if (!stageCard && typeof stage !== 'string') why.push('the stage screen’s card drew no picture');
    const screensMs = projectorCard && stageCard ? Date.now() - screensFrom : null;
    const streamOpen = () => (deps.program?.() ?? null) !== null;
    const streamFrom = Date.now();
    const openBefore = streamOpen();
    let streamPicture = openBefore;
    if (!streamPicture) {
      await ask<boolean, boolean>(op, WATCH_STREAM, false);
      const until = Date.now() + 10_000;
      while (!streamPicture && Date.now() < until) {
        await sleep(100);
        streamPicture = streamOpen();
      }
      if (!streamPicture) why.push('the stream’s page did not open for its preview');
    }
    // DK-2 (C19): the stream's page ready to draw the show before the deck's first click, as the stage screen is
    // (openScreen): on CI's Mac its loading and warm-up, still under way, made the first round late.
    let streamMs: number | null = null;
    if (streamPicture) {
      const until = Date.now() + SCREEN_LIMIT_MS;
      while (Date.now() < until) {
        const program = deps.program?.() ?? null;
        const state =
          program && !program.webContents.isDestroyed()
            ? await within(
                program.webContents.executeJavaScript(PROGRAM_STATE, true) as Promise<{
                  fonts: string;
                  warmUp: string;
                } | null>,
                PAGE_LIMIT_MS,
                null,
              )
            : null;
        if (state?.fonts === 'ready' && state.warmUp !== 'warming') {
          streamMs = openBefore ? 0 : Date.now() - streamFrom;
          break;
        }
        await sleep(100);
      }
      if (streamMs === null)
        why.push(`the stream’s page was not ready within ${String(SCREEN_LIMIT_MS / 1000)} s`);
    }
    // The first hall screen's frames while the stream's page opened (X21): its longest one, from its motion probe.
    let hallWhileStreamOpened: number | null = null;
    if (!openBefore && streamPicture) {
      const record = await readProbe(deps.outputs()[0], streamFrom, Date.now());
      const frames = record?.frames ?? [];
      if (frames.length > 1)
        hallWhileStreamOpened = Math.max(...frames.slice(1).map((t, i) => t - (frames[i] ?? t)));
    }
    return {
      live,
      projectorCard,
      stageCard,
      stageScreen: typeof stage !== 'string',
      streamPicture,
      readyMs: { stageScreen: stageMs, screens: screensMs, streamPicture: streamMs },
      hallWhileStreamOpened,
      why,
    };
  }
}

/** Each press's run on a screen, from its motion probe's record (the paint log's times left out). */
function runsOf(record: ProbeRecord, entries: readonly Pressed[], suffix = ''): Measured[] {
  const period = framePeriod(record.frames);
  return entries.map((p) => ({
    ...measureRun(
      { frames: record.frames, changes: record.changes[p.track] ?? [] },
      { pressAt: p.at, until: p.until },
      period,
    ),
    name: `${p.name}${suffix}`,
    setMs: p.setMs,
    pressAt: p.at,
    mainAt: null,
    paintedAt: null,
  }));
}

/**
 * DK-6's jumps on each screen: the engine's own times beside each screen's first frame showing the slide and its first
 * moving effect, and their figures. Screen 1's runs are `measured` (one for each of `entries`, in order); screen 2's
 * `second` (the jumps' runs, effects and arrivals alike, in their order). Null with no jump measured.
 */
function jumpsOf(
  jumpEntries: readonly Pressed[],
  entries: readonly Pressed[],
  measured: readonly Measured[],
  second: readonly Measured[],
  twoScreens: boolean,
): { jumps: JumpOnScreens[]; figures: JumpFigures } | null {
  const onScreen1 = new Map(entries.map((p, i): [Pressed, Measured | undefined] => [p, measured[i]]));
  const onScreen2 = new Map(jumpEntries.map((p, i): [Pressed, Measured | undefined] => [p, second[i]]));
  const jumps: JumpOnScreens[] = [];
  for (const effects of jumpEntries) {
    const engine = effects.engine;
    if (effects.also || !engine) continue;
    const arrives = jumpEntries.find((p) => p.also && p.at === effects.at && p.track === 'slide');
    const at = (runs: ReadonlyMap<Pressed, Measured | undefined>, p: Pressed | undefined) =>
      (p ? runs.get(p)?.firstAt : null) ?? null;
    jumps.push({
      shownAt: engine.shownAt,
      effectAt: engine.effectAt,
      arrivedAt: twoScreens ? [at(onScreen1, arrives), at(onScreen2, arrives)] : [at(onScreen1, arrives)],
      movedAt: twoScreens ? [at(onScreen1, effects), at(onScreen2, effects)] : [at(onScreen1, effects)],
    });
  }
  return jumps.length > 0 ? { jumps, figures: jumpFigures(jumps) } : null;
}

/** Every press's run, from the screen's motion probe and its paint log. */
async function measure(
  output: BrowserWindow | undefined,
  pressed: readonly Pressed[],
): Promise<{
  runs: Measured[];
  period: number;
  frames: number;
  /** How evenly the screen drew between the cases, nothing moving: its own baseline. */
  still: CaseRow['intervals'];
  /** The probe's record of the whole stretch, kept with the figures. */
  probe: ProbeRecord | null;
}> {
  const first = pressed[0];
  const last = pressed.reduce<Pressed | undefined>((a, p) => (a && a.until >= p.until ? a : p), undefined);
  const none = { runs: [], period: 1000 / 60, frames: 0, still: null, probe: null };
  if (!output || output.isDestroyed() || !first || !last) return none;
  const read = await within(
    output.webContents.executeJavaScript(
      `window.drashtiMotionProbe ? window.drashtiMotionProbe.read(${String(first.at - 2000)}, ${String(last.until + 1000)}) : null`,
      true,
    ) as Promise<ProbeRecord | null>,
    PAGE_LIMIT_MS * 4,
    null,
  );
  const paints = await within(
    output.webContents.executeJavaScript('globalThis.drashtiPaintLog ?? []', true) as Promise<
      { rev: number; sentAt: number; paintedAt: number }[]
    >,
    PAGE_LIMIT_MS * 4,
    [],
  );
  if (!read) return none;
  const period = framePeriod(read.frames);
  const runs = pressed.map((p): Measured => {
    const run = measureRun(
      { frames: read.frames, changes: read.changes[p.track] ?? [] },
      { pressAt: p.at, until: p.until },
      period,
    );
    const own = paints.find((e) => e.rev === p.rev);
    return {
      ...run,
      name: p.name,
      setMs: p.setMs,
      pressAt: p.at,
      mainAt: own?.sentAt ?? null,
      paintedAt: own?.paintedAt ?? null,
    };
  });
  // Between the cases: from a few frames after each run's last moving frame until a frame before the next press (never
  // while a lower third is up: one's moving background moves on, unwatched; a press watched on a second track counts
  // once, by its first).
  const still = runs.flatMap((r, i) =>
    r.lastAt === null || pressed[i]?.track === 'lowerThird' || pressed[i]?.also
      ? []
      : stillIntervals(read.frames, r.lastAt + period * 3, (pressed[i]?.until ?? r.lastAt) - period),
  );
  return {
    runs,
    period,
    frames: read.frames.length,
    still: intervalStats(still, period),
    probe: read,
  };
}

/** Each case's row, in the order first run (a screen 2's after screen 1's). */
function rowsOf(runs: readonly Measured[], period: number): CaseRow[] {
  const names = [...new Set(runs.map((r) => r.name))];
  return names.map((name) =>
    caseRow(
      name,
      runs.find((r) => r.name === name)?.setMs ?? 0,
      runs.filter((r) => r.name === name),
      period,
    ),
  );
}

/** Every figure, and each run's own, where the Performance workflow keeps the raw times (90 days). */
function keep(streaming: boolean, what: object): void {
  const dir = sw('DRASHTI_PERF_RAW');
  if (!dir) return;
  try {
    mkdirSync(dir, { recursive: true });
    writeFileSync(
      join(dir, `animations-${process.platform}-${streaming ? 'streaming' : 'plain'}.json`),
      JSON.stringify({ platform: process.platform, handicap: sw('DRASHTI_PERF_HANDICAP') === '1', ...what }),
    );
  } catch {
    // The summary has every row anyway.
  }
}

// ---- x27: a hall screen's picture warped (the owner's Q-x27-2 A) ----------------------------------------------------

/** The rows measured on the hall screen with its picture warped: dissolve 800's and the deck's, named so. */
export const WARPED = ', its screen’s picture pinned, zoomed and blended';
/** The deck's clicks warped: rounds of a slide in and one click. */
const WARP_DECK_RUNS = 2;
/**
 * A projector a little off square to the wall: each corner moved a few hundredths of the display, the picture 97 % of
 * its size, and a blend's ramp over its right edge (15 % of a 1920 canvas): every part of the warp drawn at once.
 */
export const WARP: ScreenGeometry = {
  ...NO_GEOMETRY,
  zoom: 0.97,
  corners: [
    { x: 0.04, y: 0.03 },
    { x: -0.03, y: 0.01 },
    { x: -0.01, y: -0.03 },
    { x: 0.02, y: -0.01 },
  ],
  blend: { left: 0, right: 288, gamma: 2.2, curve: 2 },
};
/** Which screen an output's page draws (output/main.tsx). */
const SCREEN_OF_PAGE = `document.querySelector('[data-testid="output-root"]')?.getAttribute('data-screen') ?? ''`;
/** Whether its page draws a geometry now: 'set', or '' for nothing set. */
const GEOMETRY_SAID = `document.querySelector('[data-testid="output-root"]')?.getAttribute('data-geometry') ?? ''`;
/** A screen's geometry as Adjust the picture… saves it, from the operator window's own bridge; null: nothing set. */
const SET_GEOMETRY = (screenId: string, geometry: ScreenGeometry | null) => `(async () => {
  const r = await globalThis.drashti.screens.updateScreen(${JSON.stringify(screenId)}, { geometry: ${JSON.stringify(geometry)} });
  return r.ok === true;
})()`;

/** The hall screen's picture given this geometry (null: nothing set) and drawn so: true, or why not. */
async function warpHall(
  output: BrowserWindow | undefined,
  op: BrowserWindow | null,
  geometry: ScreenGeometry | null,
): Promise<true | string> {
  if (!output || !op) return 'no hall screen or no operator window';
  const screenId = await ask<string, string>(output, SCREEN_OF_PAGE, '');
  if (screenId === '') return 'its page did not say which screen it is';
  if (!(await ask<boolean, boolean>(op, SET_GEOMETRY(screenId, geometry), false)))
    return 'Screens did not save it';
  const want = geometry === null ? '' : 'set';
  const until = Date.now() + SCREEN_LIMIT_MS;
  while (Date.now() < until) {
    if ((await ask<string, string>(output, GEOMETRY_SAID, '-')) === want) {
      await sleep(SETTLE_MS);
      return true;
    }
    await sleep(100);
  }
  return `its page did not draw it within ${String(SCREEN_LIMIT_MS / 1000)} s`;
}

// ---- x30: video out on (the lead's ask) -----------------------------------------------------------------------------

/** The rows measured with video out on: dissolve 800's and the deck's, named so. */
export const VIDEO_OUT = ', video out on';
/** The deck's clicks with video out on: rounds of a slide in and one click. */
const VIDEO_OUT_DECK_RUNS = 2;
/** The longest video out may take to be sending (its process, its program, its first frame), or to be off again. */
const VIDEO_OUT_LIMIT_MS = 20_000;
/** Video out turned on or off from the operator window's own bridge, as Stream settings does. */
const SET_VIDEO_OUT = (on: boolean) => `(async () => {
  const r = await globalThis.drashti.stream.setVideoOut({ on: ${JSON.stringify(on)}, name: 'Drashti performance check' });
  return r.ok === true;
})()`;
/** What video out says it is doing now. */
const VIDEO_OUT_STATE = `globalThis.drashti.stream.videoOut().then((s) => s.state)`;

/** Video out on (sending) or off, and settled: true, or why not. */
async function setVideoOut(op: BrowserWindow | null, on: boolean): Promise<true | string> {
  if (!op) return 'no operator window';
  if (!(await ask<boolean, boolean>(op, SET_VIDEO_OUT(on), false))) return 'Stream settings did not keep it';
  const want = on ? 'sending' : 'off';
  const until = Date.now() + VIDEO_OUT_LIMIT_MS;
  let state = '';
  while (Date.now() < until) {
    state = await ask<string, string>(op, VIDEO_OUT_STATE, '');
    if (state === want) {
      await sleep(SETTLE_MS);
      return true;
    }
    if (on && (state === 'unavailable' || state === 'stopped')) return `it is ${state} here`;
    await sleep(200);
  }
  return `not ${want} within ${String(VIDEO_OUT_LIMIT_MS / 1000)} s (${state || 'no answer'})`;
}

// ---- alpha.29's slide transitions in Pro and Max (the scope audit's row 13, 15 Dec 2026) -----------------------------

/*
 * transitions-29 (DRASHTI_PERF_SCENARIO=transitions-29): every alpha.29 slide transition that moves only in Pro or Max,
 * at its catalogue length, on screens moving Bold (on Calm ones each is the 500 ms Fade: render/transition/catalogue-motion.ts).
 * The Pro ones are the 17 camera moves (Bold only) and the catalogue's Pro tier; the Max ones its Max tier, WebGL and
 * 3D, each drawn on the graphics chip where the screen has one and as the Fade where it has none (the summary says
 * which each screen drew). The animations scenario keeps its own ten and its budget; these have a measuring of their
 * own, as the lower-thirds rows do. The usual check runs first (slide changes every two seconds through the import);
 * then each transition is pressed TRANSITION_29_RUNS times, back and forth between its own two slides (placeholder
 * words and a picture, over a picture background, as bold-transitions has them), and each screen counts its frames
 * while the transition runs (its own frame callbacks while its slide layer fades) against what it draws a second: a
 * transition keeps 9 in 10 of them over its whole length on every screen, or it is not smooth. Refrain hold is pressed
 * on a placeholder kirtan's slides that share their refrain line, so it draws as itself (REFRAIN_29_DECK).
 * transitions-more: the same for "Water, glass and light", so neither run grows past its five minutes.
 */

/** One alpha.29 transition as transitions-29 plays it. */
export interface Transition29Row {
  kind: TransitionKind;
  tier: 'pro' | 'max';
  /** Its catalogue length. */
  ms: number;
  /** "focus-pull 700 (Pro)". */
  row: string;
}

/** Each transition is pressed this many times (two slides of its own, back and forth). */
export const TRANSITION_29_RUNS = 3;
/** The rest after each: with every change of the catalogue in it, the whole run stays under five minutes. */
export const TRANSITION_29_REST_MS = 600;

/**
 * Refrain hold draws as itself only between two of a kirtan's slides that share a refrain line; anywhere else it is its
 * Focus pull (render/transition/catalogue-motion.ts). transitions-29 plays it on a placeholder kirtan of its own (the alpha.29
 * sweep's E025: before, it measured the Focus pull only).
 */
export const REFRAIN_29_KIND = 'refrain-hold' satisfies TransitionKind;
export const REFRAIN_29_DECK = 'Placeholder perf alpha.29 kirtan refrain';

/** Its placeholder words, in Gujarati and in English: a verse line of each slide's own, and the refrain on every one. */
export const REFRAIN_29_WORDS = {
  gu: {
    verses: ['નમૂનાની પહેલી કડી', 'નમૂનાની બીજી કડી', 'નમૂનાની ત્રીજી કડી'],
    refrain: 'નમૂનાની ટેકની પંક્તિ અહીં',
  },
  en: {
    verses: ['Placeholder first verse line', 'Placeholder second verse line', 'Placeholder third verse line'],
    refrain: 'Placeholder refrain line held here',
  },
} as const;

/**
 * The placeholder kirtan's three slides, over the same picture as the others: the first put up by a cut (a refrain is
 * held only from one of the kirtan's own slides), then two each coming on by Refrain hold at `ms`, pressed back and
 * forth. Each has its Gujarati above and its English below, each a verse line then the refrain.
 */
export function refrainSlides29(picture: string, ms: number): NewSlide[] {
  return [0, 1, 2].map((i) => ({
    label: `Placeholder kirtan refrain ${String(i + 1)}`,
    transition: i === 0 ? { kind: 'cut' as const, durationMs: 0 } : { kind: REFRAIN_29_KIND, durationMs: ms },
    elements: [
      {
        id: 'picture',
        kind: 'image' as const,
        frame: { x: 1240, y: 80, width: 600, height: 338 },
        mediaId: picture,
        fit: 'fill' as const,
      },
      ...(['gu', 'en'] as const).map((lang, k) => ({
        id: `words-${lang}`,
        kind: 'text' as const,
        frame: { x: 96, y: 96 + k * 456, width: 1728, height: 432 },
        text: `${REFRAIN_29_WORDS[lang].verses[i] ?? ''}\n${REFRAIN_29_WORDS[lang].refrain}`,
        lang,
        style: WORDS,
      })),
    ],
  }));
}

/** Every added transition that moves only in Pro or Max, in the catalogue's order (the Fade is the animations'). */
export function transitionRows29(more = false): Transition29Row[] {
  return CATALOGUE_TRANSITIONS.flatMap((t): Transition29Row[] => {
    if (!isAddedTransition(t.kind) || HALL_MOVES.some((move) => move.kind === t.kind) !== more) return [];
    const tier = PHASE2_TRANSITIONS.find((p) => p.kind === t.kind)?.tier ?? 'pro';
    if (tier === 'standard') return [];
    return [
      {
        kind: t.kind,
        tier,
        ms: t.durationMs,
        row: `${t.kind} ${String(t.durationMs)} (${tier === 'max' ? 'Max' : 'Pro'})`,
      },
    ];
  });
}

/**
 * How long a screen draws a transition it was asked for, as it drew it (render/transition/catalogue-motion.ts,
 * resolveTransitionDuration): drawn as the Fade instead (Calm, Reduce motion, a Max one with no graphics chip), the
 * Fade's 500 ms; an alpha.29 one, its own length kept between 300 and 1500 ms.
 */
export function drawnMs29(requested: TransitionKind, drawn: string, ms: number): number {
  if (drawn === 'dissolve') return 500;
  return isPhase2Transition(requested) ? Math.min(1500, Math.max(300, ms)) : ms;
}

/** A transition's frames on one screen: its runs, the frames drawn and how long they took, and what it drew them as. */
export interface Transition29Counted {
  runs: number;
  frames: number;
  ms: number;
  worst: number;
  /** How many runs the screen drew as each kind (its own, or the Fade instead). */
  drawn: Record<string, number>;
}

/**
 * How much of a transition's frames a screen drew, over its runs (null: it never saw it run): the lower of its pace
 * (frames against `fps` a second while it ran) and its frames against its whole length on every run, so one cut
 * short is caught (as a lower-thirds design's phase is, lower-thirds/perf-lower-thirds.ts keptOfPhase).
 */
export function transitionKept29(
  c: Transition29Counted | undefined,
  t: Pick<Transition29Row, 'kind' | 'ms'>,
  fps = 60,
): number | null {
  if (!c || c.runs === 0 || c.ms <= 0) return null;
  const pace = Math.min(1, c.frames / (c.ms / (1000 / fps)));
  const expected = Object.entries(c.drawn).reduce(
    (n, [drawn, runs]) => n + runs * Math.max(1, Math.floor((drawnMs29(t.kind, drawn, t.ms) * fps) / 1000)),
    0,
  );
  // The first frame of each run begins it; the counter counts the frames after it.
  return Math.min(pace, (c.frames + c.runs) / Math.max(1, expected));
}

/** Each screen counts each transition's frames while its slide layer fades, by the transition it was asked for. */
export const TRANSITIONS_29_COUNTER = `(() => {
  const s = {};
  window.drashtiTransitions29 = s;
  let on = null;
  const row = (kind) => (s[kind] = s[kind] || { runs: 0, frames: 0, ms: 0, worst: 0, drawn: {} });
  const tick = (t) => {
    let el = null;
    for (const e of document.querySelectorAll('[data-layer="slide"][data-fading="true"]'))
      if (e.getAttribute('data-transition-requested')) { el = e; break; }
    const kind = el ? el.getAttribute('data-transition-requested') : null;
    if (kind !== (on ? on.kind : null)) {
      if (on) {
        const r = row(on.kind);
        r.runs += 1;
        r.ms += on.last - on.start;
        r.drawn[on.drawn] = (r.drawn[on.drawn] || 0) + 1;
      }
      on = kind === null ? null : { kind, drawn: el.getAttribute('data-transition') || kind, start: t, last: t };
    } else if (on) {
      const r = row(on.kind);
      r.frames += 1;
      r.worst = Math.max(r.worst, t - on.last);
      on.last = t;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
})()`;
const TRANSITIONS_29_READ = `(() => window.drashtiTransitions29 ?? null)()`;
const TRANSITIONS_29_SCREEN = `(() => ({ visibility: document.visibilityState }))()`;

export function transitions29Scenario(
  deps: ScenarioDeps,
  name: 'transitions-29' | 'transitions-more',
): ScenarioRun {
  const rows = transitionRows29(name === 'transitions-more');
  const [backgroundPicture = '', slidePicture = ''] = [30, 150].map((hue, i) =>
    makePicture(deps, `transitions-29-picture-${String(i + 1)}`, hue, null),
  );
  // Over a picture background, as bold-transitions and the animations scenario have it.
  deps.engine.dispatch({
    type: 'setBackground',
    background: { kind: 'media', mediaId: backgroundPicture, media: 'image', fit: 'fill', loop: false },
  });
  const repo = new PresentationRepo(deps.db);
  // Two slides for each transition: it goes back and forth between them.
  const presentationId = repo.insert({
    libraryId: repo.ensureLibrary('Default'),
    name: 'Placeholder perf alpha.29 transitions',
    groups: [
      {
        name: '',
        slides: rows.flatMap((t, i) =>
          [0, 1].map((side) => ({
            label: `Placeholder ${t.kind} ${String(side + 1)}`,
            transition: { kind: t.kind, durationMs: t.ms },
            elements: [
              {
                id: 'picture',
                kind: 'image' as const,
                frame: { x: 1240, y: 80, width: 600, height: 338 },
                mediaId: slidePicture,
                fit: 'fill' as const,
              },
              {
                id: 'words',
                kind: 'text' as const,
                frame: { x: 96, y: 96, width: 1728, height: 888 },
                text: `Placeholder words ${String(i * 2 + side + 1)}\nA second placeholder line`,
                lang: 'en' as const,
                style: WORDS,
              },
            ],
          })),
        ),
      },
    ],
  });
  // Refrain hold on a placeholder kirtan's slides that share their refrain line, so it draws as itself (E025).
  const refrainId = repo.insert({
    libraryId: repo.ensureLibrary('Default'),
    name: REFRAIN_29_DECK,
    kirtan: { category: 'Kirtan' },
    groups: [
      {
        name: '',
        slides: refrainSlides29(slidePicture, rows.find((t) => t.kind === REFRAIN_29_KIND)?.ms ?? 670),
      },
    ],
  });
  const screens = (): { page: Pick<BrowserWindow, 'webContents'>; fps: number; name: string }[] => {
    const program = deps.program?.() ?? null;
    const outputs = deps.outputs();
    return [
      ...outputs.map((page, i) => ({
        page,
        fps: 60,
        name: outputs.length === 1 ? 'the hall screen' : `hall screen ${String(i + 1)}`,
      })),
      ...(program ? [{ page: program, fps: PROGRAM_FPS, name: 'the stream’s page' }] : []),
    ];
  };
  const everyScreen = (code: string) =>
    Promise.all(screens().map((s) => s.page.webContents.executeJavaScript(code, true).catch(() => null)));
  const goLive = (slideIndex: number, id = presentationId): EngineCommand => ({
    type: 'goLive',
    presentationId: id,
    slideIndex,
  });
  return {
    slides: { presentationId: null, everyMs: 2000 },
    begin: () => Promise.resolve(),
    end: async () => {
      deps.setMovement?.('bold');
      // Up first, unmeasured: the slides' picture loads once, as before a show.
      deps.engine.dispatch(goLive(1));
      await sleep(1500);
      await everyScreen(TRANSITIONS_29_COUNTER);
      const began = Date.now();
      for (const [k, t] of rows.entries()) {
        const refrain = t.kind === REFRAIN_29_KIND;
        // The kirtan's first slide by a cut, unmeasured: each run then comes from one of its own.
        if (refrain) {
          deps.engine.dispatch(goLive(0, refrainId));
          await sleep(SETTLE_MS);
        }
        for (let i = 0; i < TRANSITION_29_RUNS; i++) {
          deps.engine.dispatch(refrain ? goLive(1 + (i % 2), refrainId) : goLive(k * 2 + (i % 2)));
          await sleep(Math.max(t.ms, 500) + TRANSITION_29_REST_MS);
        }
      }
      const took = Date.now() - began;
      const counted = screens();
      const seen = (await Promise.all(
        counted.map((s) => s.page.webContents.executeJavaScript(TRANSITIONS_29_READ, true).catch(() => null)),
      )) as (Record<string, Transition29Counted> | null)[];
      const said = (await everyScreen(TRANSITIONS_29_SCREEN)) as ({ visibility: string } | null)[];
      deps.setMovement?.('calm');
      const percent = (k: number | null) => (k === null ? 'unseen' : `${String(Math.round(k * 100))}%`);
      const results = rows.map((t) => {
        let worst: number | null = null;
        let where: string | null = null;
        let unseen = false;
        for (const [i, screen] of seen.entries()) {
          const kept = transitionKept29(screen?.[t.kind], t, counted[i]?.fps ?? 60);
          if (kept === null) {
            unseen = true;
            where = counted[i]?.name ?? null;
            break;
          }
          if (worst === null || kept < worst) {
            worst = kept;
            where = counted[i]?.name ?? null;
          }
        }
        if (unseen) worst = null;
        // What each screen drew it as, where one drew another kind (the Fade, with no graphics chip).
        const drew = [
          ...new Set(
            seen.flatMap((screen) => Object.keys(screen?.[t.kind]?.drawn ?? {}).filter((d) => d !== t.kind)),
          ),
        ];
        const longest = Math.max(0, ...seen.map((screen) => screen?.[t.kind]?.worst ?? 0));
        return { ...t, worst, where, smooth: worst !== null && worst >= 0.9, drew, longest };
      });
      const rough = results.filter((r) => !r.smooth);
      const count = (tier: 'pro' | 'max') => rows.filter((r) => r.tier === tier).length;
      const screensSaid = said
        .map((s, i) => `${counted[i]?.name ?? 'a screen'} ${s?.visibility ?? 'did not answer'}`)
        .join('; ');
      return {
        checks: [
          {
            name: 'every Pro and Max slide transition of the run kept 9 in 10 of its frames over its whole length on every screen (moving Bold)',
            ok: seen.length > 0 && results.length > 0 && rough.length === 0,
            detail:
              rough.length === 0
                ? `all ${plural(results.length, 'transition')} smooth`
                : `not smooth: ${rough.map((r) => `${r.row} ${percent(r.worst)}${r.where ? ` (${r.where})` : ''}`).join(', ')}`,
          },
        ],
        summary: `scenario ${name}: ${plural(seen.length, 'screen')} (the stream’s page last when on; ${screensSaid}), moving Bold, ${plural(results.length, 'transition')} (${String(count('pro'))} Pro, ${String(count('max'))} Max) each pressed ${String(TRANSITION_29_RUNS)} times in ${(took / 60_000).toFixed(1)} min, each one’s frames kept on its worst screen (named where one was not smooth), its longest wait for a frame: ${results.map((r) => `${r.row} ${percent(r.worst)}${!r.smooth && r.where ? ` (${r.where})` : ''} ${String(Math.round(r.longest))} ms${r.drew.length > 0 ? ` [drawn as ${r.drew.join(' / ')}]` : ''}`).join(', ')}`,
      };
    },
  };
}
