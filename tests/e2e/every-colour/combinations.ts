/**
 * alpha.31, A30-ALL-COMBINATIONS (the owner, 19 Dec 2026: "i need all combinations test in drashti"): the cases, made
 * here and run by all-combinations.strict.ts. Every operator change is made on every live state with every set of
 * screens open (exhaustive: what can go wrong in a Sabha). The rest (colours, mode, window size, reduced motion) is
 * spread over those cases so that every two values meet at least once. The same seed makes the same cases in the same
 * order, so a failure replays by its id.
 */
import { type Span, spansOf } from '../helpers/seeing/never-blank';

export const CHANGES = [
  'toggleMode',
  'chooseColour',
  'screenOff',
  'screenOn',
  'streamStart',
  'streamStop',
  'pipOn',
  'pipOff',
  'lowerThirdShow',
  'lowerThirdReplace',
  'lowerThirdHide',
  'next',
  'previous',
  'oops',
  'clear',
  'blackout',
  'wallpaper',
  'message',
] as const;
export const LIVE_STATES = [
  'nothing',
  'wallpaper',
  'slide',
  'kirtan',
  'video',
  'crossfade',
  'audio',
  'message',
  'lowerThird',
  'timer',
  'camera',
] as const;
export const OUTPUT_SETS = [
  ['audience'],
  ['audience', 'stage'],
  ['audience', 'stream'],
  ['audience', 'keyfill'],
  ['audience', 'stage', 'stream'],
  ['audience', 'stage', 'stream', 'keyfill'],
] as const;
export const MODES = ['pro', 'simple'] as const;
export const SIZES = ['1024x645', '1280x800', '1410x900', '1960x1100'] as const;
export const MOTIONS = ['full', 'reduced'] as const;

export interface Combination {
  /** Its name in a report, and what replays it alone (A31_ONLY). */
  id: string;
  change: (typeof CHANGES)[number];
  live: (typeof LIVE_STATES)[number];
  /** Its place in OUTPUT_SETS. */
  outputs: number;
  colour: string;
  mode: (typeof MODES)[number];
  size: (typeof SIZES)[number];
  motion: (typeof MOTIONS)[number];
}

/** A small seeded generator (mulberry32): the same numbers on every computer. */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const AXES = ['change', 'live', 'outputs', 'colour', 'mode', 'size', 'motion'] as const;
type Axis = (typeof AXES)[number];
type Row = Omit<Combination, 'id'>;
const pairKey = (row: Row, a: Axis, b: Axis): string => `${a}=${String(row[a])}&${b}=${String(row[b])}`;

/** Every two values of two different axes that `rows` bring together. */
export function pairsOf(rows: readonly Row[]): Set<string> {
  const seen = new Set<string>();
  for (const row of rows)
    AXES.forEach((a, i) => {
      for (const b of AXES.slice(i + 1)) seen.add(pairKey(row, a, b));
    });
  return seen;
}

/** Every case, in the order they run: cases of one set of screens together, as each set is one start of the app. */
export function combinations(colours: readonly string[], seed = 31): Combination[] {
  const random = seeded(seed);
  const shuffled = <T>(list: readonly T[]): T[] => {
    const out = [...list];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [out[i], out[j]] = [out[j] as T, out[i] as T];
    }
    return out;
  };
  const risky = shuffled(
    CHANGES.flatMap((change) =>
      LIVE_STATES.flatMap((live) => OUTPUT_SETS.map((_, outputs) => ({ change, live, outputs }))),
    ),
  );
  const rest = colours.flatMap((colour) =>
    MODES.flatMap((mode) =>
      SIZES.flatMap((size) => MOTIONS.map((motion) => ({ colour, mode, size, motion }))),
    ),
  );
  const met = new Set<string>();
  const rows: Row[] = [];
  const add = (row: Row) => {
    rows.push(row);
    for (const pair of pairsOf([row])) met.add(pair);
  };
  // Each case takes the rest that brings most new pairs; the first of equals, from a shuffled list, so none is favoured.
  for (const base of risky) {
    let best: Row | null = null;
    let most = -1;
    for (const r of shuffled(rest).slice(0, 160)) {
      const row = { ...base, ...r };
      let fresh = 0;
      for (const pair of pairsOf([row])) if (!met.has(pair)) fresh++;
      if (fresh > most) {
        best = row;
        most = fresh;
      }
    }
    if (best) add(best);
  }
  // The pairs still apart, each brought together by one more case.
  const anyBase = risky[0];
  if (!anyBase) return [];
  for (const colour of colours)
    for (const change of CHANGES)
      for (const live of LIVE_STATES) {
        const row: Row = { ...anyBase, change, live, colour, mode: 'pro', size: '1410x900', motion: 'full' };
        if (!met.has(pairKey(row, 'change', 'colour')) || !met.has(pairKey(row, 'live', 'colour'))) add(row);
      }
  for (const r of rest)
    for (const outputs of OUTPUT_SETS.keys()) {
      const row: Row = { ...anyBase, ...r, outputs };
      if ([...pairsOf([row])].some((pair) => !met.has(pair))) add(row);
    }
  return rows
    .map((row, i) => ({ row, i }))
    .sort((a, b) => a.row.outputs - b.row.outputs || a.i - b.i)
    .map(({ row }, i) => ({ id: `s${String(seed)}-${String(i + 1).padStart(4, '0')}`, ...row }));
}

/** Part `part` of `of` (from 1), in whole sets of screens' order: every case in one part only. */
export function partOf<T>(cases: readonly T[], part: number, of: number): T[] {
  const from = Math.floor(((part - 1) * cases.length) / of);
  return cases.slice(from, Math.floor((part * cases.length) / of));
}

/** The screens a change may rightly leave dark: Black-out, and clearing what was up with no wallpaper behind it. */
export function mayGoDark(c: Pick<Combination, 'change' | 'live'>): boolean {
  return c.change === 'blackout' || (c.change === 'clear' && c.live !== 'wallpaper');
}

/** Words cover this share of a screen's points at least (never-blank.ts `lit`), however small they are. */
export const SEEN = 0.001;
/** The longest the first, still unseen frames of a slide's words may take as they fade in (ms): three frames. */
export const WORDS_COME_MS = 50;

/** What a watched screen is, for what may rightly be dark on it. */
export type ScreenKind = 'hall' | 'pair' | 'stream' | 'window';

/**
 * The dark (or one-colour) spells of a screen: those that are a fault, and those let be, each by its name.
 *
 * `pair`: the app's rule that a key and fill pair keys its graphics alone. Black-out and the Wallpaper take them off
 * (Scene.tsx `off`): dark until the end, never for a while. It has no background of its own (looks.ts roleLook): a
 * slide's words fade in over nothing, so their first frames are dark, never longer and never at the end.
 *
 * `words`: no rule of the app but what a black frame is: one with a slide's words still to be read on it is none. Asked
 * of the hall's screens and the stream alone; the operator's window, LIVE and the stage are judged as they were.
 */
export function darkSpells(
  frames: readonly { t: number; dark: boolean; lit: number }[],
  screen: ScreenKind,
  live: { covered: boolean; slide: boolean },
  until: number,
): { faults: Span[]; pair: Span[]; words: Span[] } {
  const all = spansOf(frames, (f) => f.dark, until);
  if (screen === 'window') return { faults: all, pair: [], words: [] };
  const unseen = spansOf(frames, (f) => f.dark && f.lit < SEEN, until);
  const keysNothing = (s: Span) =>
    screen === 'pair' &&
    (live.covered ? s.to >= until : live.slide && s.to < until && s.to - s.from <= WORDS_COME_MS);
  return {
    faults: unseen.filter((s) => !keysNothing(s)),
    pair: unseen.filter(keysNothing),
    words: all.filter((a) => !unseen.some((u) => u.from < a.to && u.to > a.from)),
  };
}

/** One line that says a case in a report. */
export const saidCase = (c: Combination): string =>
  `${c.id}: ${c.change} on ${c.live}, screens ${(OUTPUT_SETS[c.outputs] ?? []).join('+')}, ${c.mode}, colour ${c.colour}, ${c.size}, ${c.motion} motion`;
