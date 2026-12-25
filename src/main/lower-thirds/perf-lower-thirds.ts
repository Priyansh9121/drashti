import type { BrowserWindow } from 'electron';
import {
  animationById,
  animationLength,
  cutIntoUnits,
} from '../../shared/lower-thirds/designs/lower-third-animations';
import { lowerThirdLengthAnimation29 } from '../../shared/lower-thirds/templates/lower-third-template-length';
import { isTemplateStyle29 } from '../../shared/lower-thirds/templates/lower-third-template-registration';
import type { LowerThirdLook } from '../../shared/lower-thirds/lower-thirds';
import { DEFAULT_LOWER_THIRD_LOOK, type LowerThird } from '../../shared/lower-thirds/lower-thirds';
import { shownLines } from '../../shared/lower-thirds/lower-third-words';
import type { ScenarioDeps, ScenarioRun } from '../performance/perf-scenarios';
import { PROGRAM_FPS } from '../stream/program-window';
import { plural } from '../../shared/words/text';

/*
 * The Performance check's lower-thirds scenarios (Session 55, Part 16; DRASHTI_PERF_SCENARIO=lower-thirds, the
 * Performance workflow's "scenario"): every row of the Lower Thirds studio's offered set (shared/lower-thirds/templates/lower-third-studio.ts,
 * OFFERED) played in turn on every screen, and how many of its frames each screen drew. Run with the workflow's
 * handicap on Windows (two cores, no graphics chip), it says which are smooth there: one that is not is left out by
 * deleting its row, and nothing else need change (the owner's answer E3, 30 Oct 2026: one run decides; since Q57-18, a
 * row is left out only if it dips under 90% in two runs on the current code).
 *
 * The usual check runs first (slide changes every two seconds through the import, as in a sabha); then, the import
 * over and its slide changes done, each row in turn over the last slide: a family of animation in its first
 * direction at its steady speed (in, a moment held, out); each way a band comes in, with lines fading in; each style,
 * sliding in and out; each moving background, held four seconds. Each screen counts its animation frames (its own
 * frame callbacks) while a row moves, against what it draws a second (an output 60, the stream's page its own 30): a
 * row keeps 9 in 10 of them on every screen, or it is not smooth. Each template plays its complete design, its in
 * and its out each measured on its own against its full length. Placeholder words only.
 *
 * Two scenarios, each with its own rows (Session 58, C14; LT-6): on a slow two-core runner the streaming check is near
 * its 14 minutes already (its import alone can take four to eight), so the rows added since alpha.17 have a measuring
 * of their own. lower-thirds plays alpha.17's rows, as it did: the offered set with its first seven moving
 * backgrounds, and the 40 designs (lower-third-designs.ts). lower-thirds-more plays every row added since: the moving
 * backgrounds after those seven, and the templates made since (lower-third-designs-more.ts). Each run's rows stay
 * under five minutes as it plays them (the unit test holds it): a row added later goes to lower-thirds-more, and when
 * that set reaches five minutes, a third set is made (never a shorter hold). The 200 alpha.29 templates
 * (lower-third-designs-29.ts, owner ruling 15 Dec 2026) are sets of their own, each its complete design: about six
 * minutes in all, so half in lower-thirds-29 and half in lower-thirds-29-more.
 *
 * alpha.29's Pro and Max motion (the scope audit's row 13, 15 Dec 2026) has two sets of its own, each row measured in
 * its in, a moment of its on-air loop held, and its out:
 * - lower-thirds-29-pro: each of the 48 reviewed motions (shared/lt-motion-29) as Pro draws it, the six Max ones as
 *   their automatic Pro version (every screen told it has no graphics chip while the set plays, as a computer without
 *   one is), then a Pro takeover pair;
 * - lower-thirds-29-max: the six Max motions and the 80 Max templates (each with its GPU volumes) as each screen draws
 *   them, Max with a graphics chip and Pro without one, each row saying which it drew; then a Max takeover pair.
 * A takeover pair is one lower third up, then another put up over it: the incoming one's takeover is measured (where
 * the screens draw no takeover, its in, and the summary says so).
 *
 * Every lower-thirds scenario plays its rows on screens moving Bold, then puts them back to Calm. Since the owner's
 * ruling of 15 Dec 2026 a hall screen draws a lower third in the room's Movement (Scene.tsx), Calm in a show, where
 * every Pro and Max in and out is a 250/180 fade; Bold is their full motion, and how every hall screen drew a lower
 * third before that ruling (the stream's page draws Bold still). Each phase is timed as the screens draw it there: the
 * tier policy's live lengths (shared/lower-thirds/lifecycle/lower-third-live.ts), a reviewed motion's own in, out and takeover.
 */

/** The eight scenarios, each with its own rows. */
export type LowerThirdsSet =
  | 'lower-thirds'
  | 'lower-thirds-more'
  | 'lower-thirds-29'
  | 'lower-thirds-29-more'
  | 'lower-thirds-30'
  | 'lower-thirds-30-more'
  | 'lower-thirds-29-pro'
  | 'lower-thirds-29-max';

/** How long each phase of a lower third lasts as the screens draw it, moving Bold (ms). */
export interface PhaseLengths {
  in: number;
  out: number;
  /** Taking over one already up: 0 where it cuts (Standard, an alpha.28 drawing). */
  takeover: number;
}

/** One row of OFFERED, as the lower third the scenario plays for it. */
interface Played {
  /** "animation blur", "band slide", "style glass", "background shine", "template gold-underline". */
  row: string;
  /** The scenario that plays it. */
  set: LowerThirdsSet;
  lowerThird: LowerThird;
  /** How long it is held between its in and its out (a background: long enough to measure it moving). */
  holdMs: number;
  /**
   * Existing animation rows, held backgrounds, or each phase of a complete design; alpha.29's Pro and Max rows each
   * phase and their on-air loop held between (lifecycle); a takeover pair, the incoming one's takeover.
   */
  measure: 'moving' | 'held' | 'phases' | 'lifecycle' | 'takeover';
  /** Its phases' lengths as the screens draw them. */
  lengths: PhaseLengths;
  /** A takeover pair: the lower third up first (its in, then a moment held), which this one takes over. */
  before?: { lowerThird: LowerThird; lengths: PhaseLengths };
}

const LINES = ['Placeholder name', 'Placeholder title'];
const HOLD_MS = 300;
const BACKGROUND_HOLD_MS = 4000;
const AFTER_MS = 300;
/** alpha.29's Pro and Max rows: their on-air loop held this long (72 frames at 60 a second). */
export const LOOP_HOLD_MS = 1200;
/** After the screens are told to move Bold (or that they have no graphics chip), before the first row. */
const SETTLE_MS = 700;
/** The takeover pairs: a Pro one over a Pro one, and a Max one over a Max one (both of whose volumes adapt). */
export const TAKEOVER_PAIRS = {
  pro: { from: 'hairline-centre', to: 'plate-iris' },
  max: { from: 'gold-sparks', to: 'particles-gl' },
} as const;

/** The moving backgrounds alpha.17 offered, which lower-thirds plays; every one after them, lower-thirds-more. */
const ALPHA17_BACKGROUNDS: readonly string[] = [
  'sweep',
  'shine',
  'shapes',
  'stripes',
  'glow',
  'line',
  'sparkles',
];

/**
 * A phase's length as `animationLength` gives it, moving Bold: a row made without its live lengths. An alpha.29
 * template's is its own plan's, whatever it is saved with (as the screens draw it).
 */
function boldLength(lowerThird: LowerThird, phase: 'in' | 'out'): number {
  const animation = lowerThirdLengthAnimation29(lowerThird, phase);
  return animationLength(animation, phase, cutIntoUnits(shownLines(lowerThird.lines), animation).units);
}

/** Every row both scenarios play, each with its scenario: alpha.17's in the table's order first, then the newer. */
async function everyRow(): Promise<Played[]> {
  const [
    { BAND_INTROS, FAMILIES, idFor, OFFERED },
    { LOWER_THIRD_TEMPLATES },
    { LOWER_THIRD_DESIGNS },
    more,
    alpha28,
    alpha29,
    live,
    { resolveLowerThirdTier },
    { ltMotion29 },
    { REVIEWED_LOWER_THIRD_TIERS_29 },
    clock30,
  ] = await Promise.all([
    import('../../shared/lower-thirds/templates/lower-third-studio'),
    import('../../shared/lower-thirds/templates/lower-third-templates'),
    import('../../shared/lower-thirds/designs/lower-third-designs'),
    import('../../shared/lower-thirds/designs/lower-third-designs-more'),
    import('../../shared/lower-thirds/designs/lower-third-designs-28'),
    import('../../shared/lower-thirds/designs/lower-third-designs-29'),
    // The tier policy and the 48 motions, only once a scenario plays (never at Drashti's start).
    import('../../shared/lower-thirds/lifecycle/lower-third-live'),
    import('../../shared/lower-thirds/lifecycle/lower-third-tier'),
    import('../../shared/lower-thirds/motion/kit'),
    import('../../shared/lower-thirds/lifecycle/lower-third-tier-data'),
    import('../../shared/lower-thirds/lifecycle/lower-third-clock'),
  ]);
  /**
   * A lower third's phases as a screen moving Bold draws them (LowerThirdView.tsx's liveLength29 and takeoverLength29):
   * the tier policy's lengths, and a reviewed motion's own where it draws that phase. An alpha.29 template's in and out
   * are its own plan's, whatever it is saved with: it never draws a reviewed motion.
   */
  const liveLengths = (lt: LowerThird): PhaseLengths => {
    const authored = clock30.designForStyle30(lt.look.style);
    if (authored)
      return {
        in: authored.inMs,
        out: authored.outMs ?? authored.inMs,
        takeover: authored.nextMs ?? clock30.fallbackNameChangeClock30(authored, 0).durationMs,
      };
    const { tier, drawing } = resolveLowerThirdTier(lt);
    const options = { movement: 'bold' as const, tier, reduced: false, drawing };
    const reviewed = animationById(lt.animation).reviewed?.id;
    const own =
      drawing === 'alpha28' ||
      tier === 'standard' ||
      reviewed === undefined ||
      isTemplateStyle29(lt.look.style)
        ? undefined
        : ltMotion29(reviewed);
    const phase = (p: 'in' | 'out') => {
      const animation = lowerThirdLengthAnimation29(lt, p);
      const base = live.lowerThirdLiveLength(
        animation,
        p,
        cutIntoUnits(shownLines(lt.lines), animation).units,
        options,
      );
      // A lower third saved with an out of its own keeps that out.
      const ownOut = lt.outAnimation === undefined || lt.outAnimation === lt.animation;
      if (!own?.owns.includes(p) || (p === 'out' && !ownOut)) return base;
      return p === 'in' ? own.inMs : own.outMs;
    };
    const takeover = live.lowerThirdTakeoverLength(options);
    return {
      in: phase('in'),
      out: phase('out'),
      takeover: takeover > 0 && own?.owns.includes('takeover') ? own.takeoverMs : takeover,
    };
  };
  const made = (
    row: string,
    animation: string,
    look: Partial<LowerThirdLook>,
    hold = HOLD_MS,
    set: LowerThirdsSet = 'lower-thirds',
  ): Played => {
    const lowerThird: LowerThird = {
      id: `perf-lt-${row.replace(/\s+/gu, '-')}`,
      lines: LINES,
      look: { ...DEFAULT_LOWER_THIRD_LOOK, ...look },
      where: 'both',
      animation,
    };
    return {
      row,
      set,
      lowerThird,
      holdMs: hold,
      measure: hold === BACKGROUND_HOLD_MS ? 'held' : 'moving',
      lengths: liveLengths(lowerThird),
    };
  };
  const lineFade = FAMILIES.find((f) => f.family === 'line-fade');
  const offered = OFFERED.flatMap((r): Played[] => {
    switch (r.kind) {
      case 'animation': {
        const family = FAMILIES.find((f) => f.family === r.family);
        if (!family) return [];
        return [
          made(
            `animation ${r.family}`,
            idFor(family, { direction: null, speed: 'steady', band: 'fade' }),
            {},
          ),
        ];
      }
      case 'band':
        return lineFade && BAND_INTROS.includes(r.key)
          ? [made(`band ${r.key}`, idFor(lineFade, { direction: null, speed: 'steady', band: r.key }), {})]
          : [];
      case 'style':
        return [made(`style ${r.key}`, 'slide-left-steady', { style: r.key })];
      case 'background':
        return [
          made(
            `background ${r.key}`,
            'fade-steady',
            { motion: r.key },
            BACKGROUND_HOLD_MS,
            ALPHA17_BACKGROUNDS.includes(r.key) ? 'lower-thirds' : 'lower-thirds-more',
          ),
        ];
    }
  });
  const template = (id: string, set: LowerThirdsSet): Played[] =>
    LOWER_THIRD_TEMPLATES.filter((t) => t.id === id).map((t): Played => {
      const lowerThird = { ...t.input, id: 'perf-lt-template-' + t.id };
      return {
        row: 'template ' + t.id,
        set,
        lowerThird,
        holdMs: HOLD_MS,
        measure: 'phases',
        lengths: liveLengths(lowerThird),
      };
    });
  // alpha.29's Pro and Max rows: each held a moment of its on-air loop.
  const lifecycle = (row: string, lowerThird: LowerThird, set: LowerThirdsSet): Played => ({
    row,
    set,
    lowerThird,
    holdMs: LOOP_HOLD_MS,
    measure: 'lifecycle',
    lengths: liveLengths(lowerThird),
  });
  const motion = (id: string, as: 'pro' | 'max'): LowerThird => ({
    id: `perf-lt-${as === 'pro' ? 'motion' : 'max'}-${id}`,
    lines: LINES,
    look: DEFAULT_LOWER_THIRD_LOOK,
    where: 'both',
    animation: id,
  });
  const reviewed48 = Object.entries(REVIEWED_LOWER_THIRD_TIERS_29);
  const takeover = (as: 'pro' | 'max', set: LowerThirdsSet): Played => {
    const { from, to } = TAKEOVER_PAIRS[as];
    const first: LowerThird = { ...motion(from, as), id: `perf-lt-takeover-${as}-from-${from}` };
    const incoming: LowerThird = { ...motion(to, as), id: `perf-lt-takeover-${as}-${from}-to-${to}` };
    return {
      row: `takeover ${from} to ${to} (${as === 'pro' ? 'Pro' : 'Max'})`,
      set,
      lowerThird: incoming,
      holdMs: HOLD_MS,
      measure: 'takeover',
      lengths: liveLengths(incoming),
      before: { lowerThird: first, lengths: liveLengths(first) },
    };
  };
  return [
    ...offered,
    // alpha.17's designs (each a design's move: the studio's own ten templates are measured row by row above).
    ...LOWER_THIRD_DESIGNS.flatMap((d) => template(d.id, 'lower-thirds')),
    ...more.MORE_LOWER_THIRD_DESIGNS.flatMap((d) => template(d.id, 'lower-thirds-more')),
    // alpha.28's templates (their choreographies' own in, idle and out). A Max one plays its Blender light where the
    // computer has a graphics chip, and its Pro version where it has none (render/lower-third/max/max-light-allowed.ts).
    ...alpha28.ALPHA28_DESIGNS.flatMap((d) => template(d.id, 'lower-thirds-more')),
    // alpha.29's 200 templates in sets of their own: the first half in lower-thirds-29, the rest after.
    ...alpha29.NEW_LOWER_THIRD_TEMPLATES_29.flatMap((d, i, all) =>
      template(d.id, i < Math.ceil(all.length / 2) ? 'lower-thirds-29' : 'lower-thirds-29-more'),
    ),
    // All 94 alpha.30 designs once, with their actual authored clocks, in two bounded sets; alpha.31's own after them.
    ...clock30.LOWER_THIRD_DESIGNS_30.flatMap((d, i) =>
      template(`lt30-${d.id}`, i < 47 ? 'lower-thirds-30' : 'lower-thirds-30-more'),
    ),
    // alpha.29's Pro motion: the 48 reviewed motions in their approved order, each as Pro draws it; a Pro takeover.
    ...reviewed48.map(([id]) => lifecycle(`motion ${id} (Pro)`, motion(id, 'pro'), 'lower-thirds-29-pro')),
    takeover('pro', 'lower-thirds-29-pro'),
    // alpha.29's Max motion: the six Max motions, the Max templates with their GPU volumes, and a Max takeover.
    ...reviewed48
      .filter(([, tier]) => tier === 'max')
      .map(([id]) => lifecycle(`motion ${id} (Max)`, motion(id, 'max'), 'lower-thirds-29-max')),
    ...alpha29.NEW_LOWER_THIRD_TEMPLATES_29.filter((t) => t.tier === 'max').flatMap((d) =>
      LOWER_THIRD_TEMPLATES.filter((t) => t.id === d.id).map((t) =>
        lifecycle(
          `template ${t.id} (Max)`,
          { ...t.input, id: 'perf-lt-max-template-' + t.id },
          'lower-thirds-29-max',
        ),
      ),
    ),
    takeover('max', 'lower-thirds-29-max'),
  ];
}

/** The rows a scenario plays, in the order it plays them: its offered rows in the table's order, then its templates. */
export async function playedRows(set: LowerThirdsSet): Promise<Played[]> {
  return (await everyRow()).filter((p) => p.set === set);
}

/**
 * Each screen counts its frames while a lower third the scenario plays moves (its in and out), is held, or takes over
 * another; and, for each, whether it drew its Max volumes on the graphics chip or its Pro version (and why).
 */
export const COUNT = `(() => {
  const s = {};
  const drawn = {};
  window.drashtiLowerThirdFrames = s;
  window.drashtiLowerThirdDrawn = drawn;
  const PHASED = /^(template|motion|max|takeover)-/;
  let cur = null;
  const tick = (t) => {
    const all = document.querySelectorAll('[data-testid="lower-third-layer"][data-lt-id^="perf-lt-"]');
    let el = null;
    for (const e of all) if (e.getAttribute('data-lt-replacement-role') === 'to') el = e;
    const taking = el !== null;
    if (!el) el = all[0] || null;
    let id = null;
    if (el) {
      const phase = el.getAttribute('data-lt-phase');
      const kind = taking ? 'takeover' : phase === 'in' || phase === 'out' ? 'moving' : phase === 'still' ? 'held' : null;
      if (kind) {
        const row = el.getAttribute('data-lt-id').slice(8);
        id = row + '|' + (PHASED.test(row) && kind === 'moving' ? phase : kind);
        const volume = el.querySelector('[data-lt29-max-volume]');
        if (volume) {
          const d = (drawn[row] = drawn[row] || { max: 0, pro: 0, why: '' });
          if (volume.getAttribute('data-lt29-max-volume') === 'max') d.max += 1;
          else {
            d.pro += 1;
            d.why = volume.getAttribute('data-lt29-max-reason') || '';
          }
        }
      }
    }
    if (id !== (cur ? cur.id : null)) {
      if (cur) {
        const r = (s[cur.id] = s[cur.id] || { frames: 0, ms: 0, worst: 0 });
        r.ms += cur.last - cur.start;
      }
      cur = id ? { id, start: t, last: t } : null;
    } else if (cur) {
      const r = (s[cur.id] = s[cur.id] || { frames: 0, ms: 0, worst: 0 });
      r.frames += 1;
      r.worst = Math.max(r.worst, t - cur.last);
      cur.last = t;
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
})()`;
const READ = `(() => window.drashtiLowerThirdFrames ?? null)()`;
/** What each screen drew for each row with Max volumes, whether it could be seen, and what it was told of its chip. */
const READ_DRAWN = `(() => ({
  drawn: window.drashtiLowerThirdDrawn ?? {},
  visibility: document.visibilityState,
  chip: document.documentElement.dataset.chip ?? null,
}))()`;
/**
 * lower-thirds-29-pro: the screen told it has no graphics chip (render/lower-third/lower-third-environment.ts reads <html
 * data-chip>, as a computer without one gives it), so each Max motion draws its automatic Pro version; then as it was.
 */
const NO_CHIP = `(() => {
  const root = document.documentElement;
  window.drashtiPerfChipWas = root.dataset.chip ?? null;
  root.dataset.chip = 'no';
})()`;
const CHIP_BACK = `(() => {
  const root = document.documentElement;
  const was = window.drashtiPerfChipWas;
  if (was === null || was === undefined) delete root.dataset.chip;
  else root.dataset.chip = was;
})()`;

interface Counted {
  frames: number;
  ms: number;
  worst: number;
}

/** A row's frames with Max volumes on a screen: how many drew them on the graphics chip, how many as Pro, and why. */
interface Drawn {
  max: number;
  pro: number;
  why: string;
}

const sleep = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

/** How much of a row's frames a screen drew, against `fps` a second (null: it never saw the row move). */
export function keptOf(c: Counted | undefined, fps = 60): number | null {
  if (!c || c.ms <= 0) return null;
  return Math.min(1, c.frames / (c.ms / (1000 / fps)));
}

/** Score a design phase by its pace and by the share of frames over its full scheduled length. */
export function keptOfPhase(c: Counted | undefined, fps: number, durationMs: number): number | null {
  const pace = keptOf(c, fps);
  if (!c || pace === null) return null;
  // The first sampled frame begins the interval. COUNT counts only its following callbacks.
  const expectedFrames = Math.max(1, Math.floor((durationMs * fps) / 1000));
  return Math.min(pace, (c.frames + 1) / expectedFrames);
}

/** A row's phases' lengths: as the screens draw them, or (a row made without them) its animation's own, Bold. */
const lengthsOf = (p: { lowerThird: LowerThird; lengths?: PhaseLengths }): PhaseLengths =>
  p.lengths ?? {
    in: boldLength(p.lowerThird, 'in'),
    out: boldLength(p.lowerThird, 'out'),
    takeover: 0,
  };

/**
 * A takeover pair's incoming row on a screen: its takeover where the screen drew one, else its in (a screen given no
 * takeover puts the first one away at once and plays the next one's in); null where it saw neither.
 */
export function takeoverSeen(
  screen: Record<string, Counted> | null | undefined,
  id: string,
): 'takeover' | 'in' | null {
  if (screen?.[id + '|takeover']) return 'takeover';
  if (screen?.[id + '|in']) return 'in';
  return null;
}

/**
 * A row's verdict over the screens counted (in their order: the hall screens, then the stream's page): its worst
 * screen's share of frames (null when a screen never saw it move), that screen's name, and whether it kept 9 in 10.
 * The name says where a row dipped: on the stream's page, drawn offscreen and paced by the main process, a stall of the
 * main process costs frames that a hall screen keeps.
 */
export function rowVerdict(
  p: Pick<Played, 'lowerThird' | 'measure'> & { lengths?: PhaseLengths },
  seen: readonly (Record<string, Counted> | null)[],
  screens: readonly { fps: number; name: string }[],
): { worst: number | null; where: string | null; smooth: boolean } {
  const id = p.lowerThird.id.slice(8);
  const lengths = lengthsOf(p);
  let worst: number | null = null;
  let where: string | null = null;
  for (const [i, screen] of seen.entries()) {
    const fps = screens[i]?.fps ?? 60;
    const phases = (['in', 'out'] as const).map((phase) =>
      keptOfPhase(screen?.[id + '|' + phase], fps, lengths[phase]),
    );
    const drawnAs = takeoverSeen(screen, id);
    const kept =
      p.measure === 'moving' || p.measure === 'held'
        ? [keptOf(screen?.[id + '|' + p.measure], fps)]
        : p.measure === 'phases'
          ? phases
          : p.measure === 'lifecycle'
            ? [...phases, keptOf(screen?.[id + '|held'], fps)]
            : [
                drawnAs === null
                  ? null
                  : keptOfPhase(
                      screen?.[id + '|' + drawnAs],
                      fps,
                      drawnAs === 'takeover' ? lengths.takeover : lengths.in,
                    ),
              ];
    if (kept.some((k) => k === null)) return { worst: null, where: screens[i]?.name ?? null, smooth: false };
    const own = Math.min(...(kept as number[]));
    if (worst === null || own < worst) {
      worst = own;
      where = screens[i]?.name ?? null;
    }
  }
  return { worst, where, smooth: worst !== null && worst >= 0.9 };
}

/** How long one row takes as the scenario plays it (ms): a pair's first one, its in (or takeover), held, out, the gap. */
function rowMs(p: Pick<Played, 'lowerThird' | 'measure' | 'holdMs' | 'before'> & { lengths?: PhaseLengths }) {
  const lengths = lengthsOf(p);
  const first = p.before ? p.before.lengths.in + HOLD_MS : 0;
  const coming = p.measure === 'takeover' ? Math.max(lengths.takeover, lengths.in) : lengths.in;
  return { first, coming, out: lengths.out };
}

/** A run of a set's rows (DRASHTI_PERF_ROWS): its first and last, counted from 1 in the order the set plays them. */
export interface RowRange {
  first: number;
  last: number;
}

/**
 * DRASHTI_PERF_ROWS's run of rows, "first-last" (counted from 1, both played; B016's before-and-after pairs, 16 Dec
 * 2026: 30 of lower-thirds-29-max's templates, so a pair fits one local job), else every row (null). Local runs only:
 * the Performance workflow never sets it.
 */
export function rowRange(value: string | undefined): RowRange | null {
  const m = /^(\d+)-(\d+)$/u.exec(value ?? '');
  if (!m) return null;
  const first = Number(m[1]);
  const last = Number(m[2]);
  return first >= 1 && last >= first ? { first, last } : null;
}

/** A set's rows, or the run of them `range` names (the summary says which). */
export function rowsIn<T>(rows: readonly T[], range: RowRange | null): T[] {
  return range ? rows.slice(range.first - 1, range.last) : [...rows];
}

/** How long a scenario's rows take as it plays them (ms): each one's in, its hold, its out and the gap after it. */
export function scheduledMs(rows: readonly Played[]): number {
  return rows.reduce((ms, p) => {
    const { first, coming, out } = rowMs(p);
    return ms + first + coming + p.holdMs + out + AFTER_MS;
  }, 0);
}

/** What a screen drew for a row with Max volumes: "Max", "Pro (why)", or both where it changed mid-row. */
export function drawnLine(d: Drawn | undefined): string | null {
  if (!d || d.max + d.pro === 0) return null;
  if (d.pro === 0) return 'Max';
  const pro = `Pro${d.why ? ` (${d.why})` : ''}`;
  return d.max === 0 ? pro : `Max ${String(Math.round((d.max / (d.max + d.pro)) * 100))}%, ${pro}`;
}

export function lowerThirdsScenario(
  deps: ScenarioDeps,
  set: LowerThirdsSet,
  range: RowRange | null = null,
): ScenarioRun {
  // Each screen, and how many frames a second it draws: an output the display's 60, the stream's page its own.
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
    Promise.all(
      screens().map((s) => s.page.webContents.executeJavaScript(code, true).catch(() => undefined)),
    );
  const proOnly = set === 'lower-thirds-29-pro';
  return {
    slides: { presentationId: null, everyMs: 2000 },
    begin: async () => {
      await everyScreen(COUNT);
    },
    end: async () => {
      const every = await playedRows(set);
      const rows = rowsIn(every, range);
      const ran = range
        ? `, rows ${String(range.first)}–${String(range.first + rows.length - 1)} of ${String(every.length)} (DRASHTI_PERF_ROWS)`
        : '';
      // On screens moving Bold (see above); lower-thirds-29-pro's told they have no graphics chip.
      deps.setMovement?.('bold');
      if (proOnly) await everyScreen(NO_CHIP);
      await sleep(SETTLE_MS);
      const began = Date.now();
      // Each row in turn: in, held, out, the next once it has gone. A takeover pair's first one is up first.
      for (const p of rows) {
        const lt = p.lowerThird;
        const { first, coming, out } = rowMs(p);
        if (p.before) {
          deps.engine.dispatch({ type: 'showLowerThird', lowerThird: p.before.lowerThird });
          await sleep(first);
        }
        deps.engine.dispatch({ type: 'showLowerThird', lowerThird: lt });
        await sleep(coming + p.holdMs);
        deps.engine.dispatch({ type: 'hideLowerThird' });
        await sleep(out + AFTER_MS);
      }
      const took = Date.now() - began;
      const counted = screens();
      const seen = (await Promise.all(
        counted.map((s) => s.page.webContents.executeJavaScript(READ, true).catch(() => null)),
      )) as (Record<string, Counted> | null)[];
      const pages = (await Promise.all(
        counted.map((s) => s.page.webContents.executeJavaScript(READ_DRAWN, true).catch(() => null)),
      )) as ({ drawn: Record<string, Drawn>; visibility: string; chip: string | null } | null)[];
      if (proOnly) await everyScreen(CHIP_BACK);
      deps.setMovement?.('calm');
      const percent = (k: number | null) => (k === null ? 'unseen' : `${String(Math.round(k * 100))}%`);
      // Each row's worst screen, and the rows not smooth on one of them (and where); a Max row, what each screen drew;
      // a takeover pair, whether the screens drew its takeover.
      const results = rows.map((p) => {
        const id = p.lowerThird.id.slice(8);
        const drew = [
          ...new Set(pages.map((page) => drawnLine(page?.drawn[id])).filter((d): d is string => d !== null)),
        ];
        const taken =
          p.measure === 'takeover'
            ? [...new Set(seen.map((screen) => takeoverSeen(screen, id) ?? 'unseen'))]
            : [];
        return { row: p.row, ...rowVerdict(p, seen, counted), drew, taken };
      });
      const rough = results.filter((r) => !r.smooth);
      const minutes = (ms: number) => `${(ms / 60_000).toFixed(1)} min`;
      const how = (r: (typeof results)[number]) =>
        [
          ...(r.drew.length > 0 ? [`drawn ${r.drew.join(' / ')}`] : []),
          ...(r.taken.length > 0 ? [`as its ${r.taken.join(' / ')}`] : []),
        ].join(', ');
      const screensSaid = pages
        .map((page, i) =>
          page
            ? `${counted[i]?.name ?? 'a screen'} ${page.visibility}${page.chip === null ? '' : `, chip ${page.chip}`}`
            : `${counted[i]?.name ?? 'a screen'} did not answer`,
        )
        .join('; ');
      return {
        checks: [
          {
            name: 'every lower-thirds row and each design entrance and exit kept 9 in 10 of its frames on every screen',
            // A scenario with no rows measured nothing (lower-thirds-more on a tree with no row added since alpha.17).
            ok: seen.length > 0 && results.length > 0 && rough.length === 0,
            detail:
              results.length === 0
                ? `no rows to play in ${set}`
                : rough.length === 0
                  ? `all ${plural(results.length, 'row')} smooth`
                  : `not smooth: ${rough.map((r) => `${r.row} ${percent(r.worst)}${r.where ? ` (${r.where})` : ''}`).join(', ')}`,
          },
        ],
        summary: `scenario ${set}: ${plural(seen.length, 'screen')} (the stream’s page last when on; ${screensSaid}), moving Bold, ${plural(results.length, 'row')}${ran} in ${minutes(took)} (${minutes(scheduledMs(rows))} as scheduled), each row’s frames kept on its worst screen (named where one was not smooth): ${results.map((r) => `${r.row} ${percent(r.worst)}${!r.smooth && r.where ? ` (${r.where})` : ''}${how(r) ? ` [${how(r)}]` : ''}`).join(', ')}`,
      };
    },
  };
}
