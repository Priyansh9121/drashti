/**
 * Owner-approved operator samples. The established panel/row spring remains separate. An icon's swap goes further than its
 * sample (180 ms from .6): the owner asked again on 23 Dec for icons that melt into each other, and it was hardly seen.
 */
export const CONSOLE_MOTION30 = {
  off: 0,
  page: 200,
  press: 90,
  hover: 160,
  move: 240,
  swap: 240,
  arrow: 320,
  ring: 420,
  progress: 180,
  handoff: 220,
  skeletonDelay: 150,
  doneHold: 1100,
  sheen: 1300,
  shine: 520,
  /** What goes for good is held for so long (ui/HoldButton.tsx). */
  hold: 900,
  pressScale: 0.97,
  iconScale: 0.25,
  ringX: 1.12,
  ringY: 1.4,
} as const;
export const CONSOLE_LINEAR30 = 'linear';
export const CONSOLE_OUT30 = 'cubic-bezier(0.23, 1, 0.32, 1)';
export const CONSOLE_GLIDE30 = 'cubic-bezier(0.77, 0, 0.175, 1)';
export const CONSOLE_SPRING30 =
  'linear(0, .142, .408, .658, .839, .95, 1.006, 1.026, 1.028, 1.021, 1.014, 1.007, 1.003, 1)';

interface ConsoleMotionFacts30 {
  privateUi: boolean;
  output: boolean;
  console: boolean;
  opened: boolean;
  chip: boolean;
  off: boolean;
  reduced: boolean;
  forced: boolean;
  hidden: boolean;
}
export function consoleMotionAllowed30(facts: ConsoleMotionFacts30): boolean {
  return (
    facts.privateUi &&
    !facts.output &&
    facts.console &&
    facts.opened &&
    facts.chip &&
    !facts.off &&
    !facts.reduced &&
    !facts.forced &&
    !facts.hidden
  );
}

export type SuccessKey30 = string | number;
/** Missing/cancelled work and replayed notifications never produce a success ring. */
export function acceptSuccess30(last: SuccessKey30 | undefined, signal: SuccessKey30 | undefined) {
  const valid =
    signal !== undefined && signal !== '' && (typeof signal !== 'number' || Number.isFinite(signal));
  return valid && signal !== last ? { last: signal, accepted: true } : { last, accepted: false };
}

/** Unknown is distinct from real zero. Time never invents or increments progress. */
export function workProgress30(
  state: 'idle' | 'busy' | 'done' | undefined,
  progress?: number,
): number | undefined {
  if (state === 'done') return 1;
  if (state !== 'busy') return 0;
  return progress !== undefined && Number.isFinite(progress) ? Math.max(0, Math.min(1, progress)) : undefined;
}

/** Blur is confined to these small glyph plans; readable words never enter them. */
export function consoleIconFrames30(incoming: boolean): Keyframe[] {
  const soft = { opacity: 0, transform: `scale(${String(CONSOLE_MOTION30.iconScale)})`, filter: 'blur(4px)' };
  const clear = { opacity: 1, transform: 'scale(1)', filter: 'blur(0px)' };
  return incoming ? [soft, clear] : [clear, soft];
}
