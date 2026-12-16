import type { NativeCall, NativeEvidence } from './ui29-operator-motion-native';

/** What a case says about its press: the press event it starts on ('state': its own motion) and its paint kinds. */
export interface CasePress {
  pressType: string;
  kinds?: readonly string[];
}

/** A case's own calls: on its own hosts, and only of its paint kinds where it names them. */
export const ownCalls = (c: CasePress, calls: readonly NativeCall[]): NativeCall[] =>
  calls.filter(
    (call) => call.own && (!c.kinds || (call.paintKind !== null && c.kinds.includes(call.paintKind))),
  );

/**
 * A case's press as guardFaults takes it: its press event's, or a state-started motion's first own factory (the 'state'
 * press the case loop adds once the evidence ends); else, as there, the first frame (a roll refused, Reduced). The items
 * spec's frame wait (framesToJudge) waits from this press, so a state-started motion (D-02's band sweep, M1-10's roll) is
 * waited for from its own start, not from the first frame recorded.
 */
export const casePressAt = (c: CasePress, e: Pick<NativeEvidence, 'frames' | 'presses' | 'calls'>): number =>
  (c.pressType === 'state'
    ? ownCalls(c, e.calls)[0]?.startedAt
    : e.presses.find((press) => press.type === c.pressType)?.at) ??
  e.frames[0] ??
  Number.NaN;
