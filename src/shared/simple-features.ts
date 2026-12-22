/*
 * Simple Mode Features (alpha.22; the owner, 24 Nov 2026: "put a control of features for users who have access to pro
 * and simple mode. in edit, saying that the features can be brought to simple mode, only 1-2 and max 3. so that the
 * meaning of simple mode doesnt go away, the features can be toggled and can be brought to simple mode, like an on and
 * off button"): Edit › Simple Mode Features…, in Pro Mode only, an on/off switch for each of Pro Mode's tools under
 * LIVE that run the show and Simple Mode lacks, up to three; Picture in Picture alone to begin with (alpha.31, the owner,
 * 23 Dec 2026: "no picture in picture, in simple mode"; none until then). In Simple Mode each chosen tool is its
 * own folding section under Audio, folded to begin with (Picture in Picture the button at the top of the window alone,
 * which opens its own window), with only what runs the show: what sets it up stays Pro Mode's (main/simple-mode.ts
 * SIMPLE_FEATURE_CHANNELS, shared/mode.ts SIMPLE_FEATURE_COMMANDS, and the sections' operate-only parts in the window).
 * Kept with this computer's library, as the mode is (main/simple-features.ts).
 *
 * Which tools: those of Pro Mode's sections under LIVE that are used while the show runs. Not MIDI or OSC (they set a
 * controller or a console up), not QR code (it makes a new slide in the library, which Simple Mode does not show),
 * and not Audio (Simple Mode has it already). And (alpha.23, QA23-FLOW-1) the Sabha flow, which is not under LIVE: in
 * Simple Mode it is at the top of the left column, as in Pro Mode, marking Now, its PDF chosen in Pro Mode.
 */

export type SimpleFeature =
  | 'stage'
  | 'messages'
  | 'chat'
  | 'timers'
  | 'lower-thirds'
  | 'video-inputs'
  | 'picture-in-picture'
  | 'sabha-flow';

export interface SimpleFeatureWords {
  id: SimpleFeature;
  /** Its section's name under LIVE (Pro Mode's own). */
  name: string;
  /** What Simple Mode does with it, in one line. */
  line: string;
}

/** The tools, in the order of Pro Mode's sections under LIVE (Simple Mode shows them in the same order), then the Sabha flow. */
export const SIMPLE_FEATURES: readonly SimpleFeatureWords[] = [
  {
    id: 'stage',
    name: 'Stage screen',
    line: 'The message for the stage screens shown and hidden, and the stage and audience timers started, paused and reset.',
  },
  {
    id: 'messages',
    name: 'Messages',
    line: 'The messages made in Pro Mode shown on the screens and taken off.',
  },
  {
    id: 'chat',
    name: 'Chat',
    line: 'The day’s chat with the paired phones read and written as the operator, a Chat QR phone removed and the Chat QR code stopped; Clear chat and showing the code stay in Pro Mode.',
  },
  {
    id: 'timers',
    name: 'Timers',
    line: 'The timers started, paused, reset, shown and hidden, and the countdown to the start.',
  },
  { id: 'lower-thirds', name: 'Lower Thirds', line: 'The lower thirds made in Pro Mode shown and hidden.' },
  {
    id: 'video-inputs',
    name: 'Video inputs',
    line: 'The chosen video input on the audience in one press, and which input that is.',
  },
  {
    id: 'picture-in-picture',
    name: 'Picture in Picture',
    line: 'Something small in a corner of the screens: put in the box, swapped and taken off.',
  },
  {
    id: 'sabha-flow',
    name: 'Sabha flow',
    line: 'The sabha’s running order at the top of the left column, with Now and Next up marked; its PDF is chosen in Pro Mode.',
  },
];

/** At most this many at once (the owner: "only 1-2 and max 3"). */
export const SIMPLE_FEATURES_MAX = 3;

/** What Simple Mode has until any is turned on or off: a new computer's, and one's whose saved choice cannot be read. */
const SIMPLE_FEATURES_AT_FIRST: readonly SimpleFeature[] = ['picture-in-picture'];

/** What the window says above the switches. */
export const SIMPLE_FEATURES_LINE =
  'Bring up to 3 of Pro Mode’s tools into Simple Mode. Keeping it to one or two keeps Simple Mode simple.';

/** Why a fourth cannot come on. */
export const SIMPLE_FEATURES_FULL = 'Up to 3: turn one off first.';

const ORDER: readonly SimpleFeature[] = SIMPLE_FEATURES.map((f) => f.id);

export const isSimpleFeature = (value: unknown): value is SimpleFeature =>
  typeof value === 'string' && (ORDER as readonly string[]).includes(value);

/** The chosen ones in the column's order. */
const inOrder = (chosen: ReadonlySet<SimpleFeature>): SimpleFeature[] => ORDER.filter((f) => chosen.has(f));

/**
 * The tools as saved, read back: in the column's order, anything unknown or doubled left out, and never more than three
 * (the first three in that order). A tool that is gone since it was saved (Show a Stream Link…, removed after alpha.25)
 * is one unknown now, so it is left out and frees its place.
 *
 * What cannot be read opens as a new computer does, with Picture in Picture on (SIMPLE_FEATURES_AT_FIRST): nothing saved
 * yet, damaged text (the settings read it as nothing saved), anything but a list, and a list with no name known here. An
 * empty list is a choice: every one turned off.
 */
export function readSimpleFeatures(saved: unknown): SimpleFeature[] {
  if (!Array.isArray(saved)) return [...SIMPLE_FEATURES_AT_FIRST];
  const known = saved.filter(isSimpleFeature);
  if (known.length === 0 && saved.length > 0) return [...SIMPLE_FEATURES_AT_FIRST];
  return inOrder(new Set(known)).slice(0, SIMPLE_FEATURES_MAX);
}

export type SimpleFeatureResult = { ok: true; chosen: SimpleFeature[] } | { ok: false; message: string };

/** One tool on or off: a fourth is refused, saying why, until one is turned off. */
export function chooseSimpleFeature(
  chosen: readonly SimpleFeature[],
  feature: unknown,
  on: unknown,
): SimpleFeatureResult {
  if (!isSimpleFeature(feature) || typeof on !== 'boolean')
    return { ok: false, message: 'That is not one of the tools Simple Mode can have.' };
  const next = new Set(chosen);
  if (on) {
    if (!next.has(feature) && next.size >= SIMPLE_FEATURES_MAX)
      return { ok: false, message: SIMPLE_FEATURES_FULL };
    next.add(feature);
  } else next.delete(feature);
  return { ok: true, chosen: inOrder(next) };
}

/** A tool's section name. */
export const simpleFeatureName = (feature: SimpleFeature): string =>
  SIMPLE_FEATURES.find((f) => f.id === feature)?.name ?? feature;
