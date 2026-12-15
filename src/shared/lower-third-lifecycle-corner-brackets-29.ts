import type { LifecycleSpec } from './lower-third-lifecycle-core-29';

/** LT-ANIMATION-LIFECYCLES-29.json, item corner-brackets (sha256 5446d1dc…). */
export const CORNER_BRACKETS_LIFECYCLE: LifecycleSpec = {
  id: 'corner-brackets',
  outMs: 420,
  takeoverMs: 600,
  loopMs: 12000,
  out: {
    target: 'accent+flare',
    op: 'bracketStrokeErase',
    keys: [
      [0, 0],
      [189, 0.8],
      [420, 1],
    ],
  },
  takeover: {
    target: 'shared.brackets',
    op: 'bracketContourMorph',
    keys: [
      [0, 0],
      [270, 0.76],
      [600, 1],
    ],
  },
  loop: {
    target: 'accent+flare',
    op: 'openBracketTrace',
    keys: [
      [0, 0],
      [6000, 1],
      [12000, 0],
    ],
  },
};
/** The out track's 0.8 keyframe (189 ms) ends the stroke erase; the detached end points fade over the rest. */
export const BRACKET_ERASE_END = 0.8;
export const BRACKET_DASH_LENGTH = 0.14;
/** The reviewed bracket box is 58 px square. */
export const BRACKET_BOX_PX = 58;
