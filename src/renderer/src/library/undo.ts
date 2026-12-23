import { create } from 'zustand';
import type { OperatorMode } from '../../../shared/mode';
import { useMode } from '../operator/mode-store';

/*
 * Undo for removals and changes: presentations from the library, playlists
 * and folders, items added to, moved in or removed from a playlist, words
 * and themes. Each step knows how to bring itself back.
 */

export interface Removal {
  /** What the Undo bar says, for example "Removed “Song”" or "Moved “Song” up". */
  text: string;
  /**
   * Puts it back. Resolved with `false`: nothing was put back, as main answered (gatekeeper27 P8; the step shows main's
   * sentence), so the step goes and nothing is said as undone. Any other answer: put back.
   */
  restore: () => Promise<unknown>;
  /**
   * Retain its original place when restore fails or returns RETRY_UNDO, without saying Undone. Used for Main's kept
   * revisions and accepted audio Trim tokens, whose owned data remains available for another try.
   */
  again?: boolean;
}

/** An expected temporary refusal: retain an again:true step without rejecting its ordinary UI action. */
export const RETRY_UNDO = Symbol('retry Undo');

interface UndoStep extends Removal {
  /** Pro changes stay in history but are never offered or consumed by Simple Mode. */
  mode: OperatorMode;
}

/** How many removals Undo remembers. */
const KEEP = 50;

/**
 * How long the Undo line at the left column's foot stays after a change: 10 s from the last change, then it goes
 * (alpha.27, the owner's review of 8 Dec, item 7: "the put back under wallpaper should be there for some time, not for
 * so long"; a minute since QA23-UNDOLINE-1, "not ... for more than a minute"). Ten seconds is time to read its one line
 * and reach its Undo with the mouse; its time stands still while the pointer or the keyboard is on it (holdLine), so it
 * never goes from under either. Its going undoes nothing and deletes nothing: Edit > Undo and its key still bring back
 * each of the last KEEP changes after that, as before.
 */
export const LINE_MS = 10_000;

/**
 * Once the pointer and the keyboard have both left the line, it stays what it had left, and at least this long, so it
 * never vanishes as the pointer leaves it.
 */
export const LINE_AFTER_HOLD_MS = 2_000;

export const useUndo = create<{
  stack: UndoStep[];
  /** What was last done or undone, for a screen reader: said once, even when it repeats ("Moved … up" twice). */
  said: { text: string; count: number; mode: OperatorMode | null };
  /** Whether the Undo line shows: from a change until its time (LINE_MS) is up. */
  line: boolean;
}>(() => ({ stack: [], said: { text: '', count: 0, mode: null }, line: false }));

/** The line's clock: this computer's steady one, or a test's held one (holdLineClock). */
let lineNow = (): number => performance.now();
/** When, by lineNow, the line goes. */
let lineDue = 0;
let lineTimer: ReturnType<typeof setTimeout> | undefined;
/** What holds the line's time still now: the pointer on it, the keyboard on it (holdLine). */
const holds = new Set<LineHold>();
/** While held, the time it had left when the hold began (or a change's whole LINE_MS, made while held). */
let heldLeft = 0;

/** The line goes once its time is up; a timer that comes early (or a held clock) just waits on. Held, it waits. */
function timeLine(): void {
  clearTimeout(lineTimer);
  lineTimer = undefined;
  if (holds.size > 0) return;
  const left = lineDue - lineNow();
  if (left > 0) lineTimer = setTimeout(timeLine, left);
  else useUndo.setState({ line: false });
}

/** What can hold the line's time still: the pointer resting on it, or the keyboard on its Undo. */
export type LineHold = 'pointer' | 'keyboard';

/**
 * The pointer or the keyboard on the Undo line, or gone from it (alpha.27, item 7): while either is on it, its time
 * stands still; once both have gone it goes on with what it had left, and at least LINE_AFTER_HOLD_MS. Letting go of
 * what never held it changes nothing; neither holding nor letting go undoes or removes anything.
 */
export function holdLine(hold: LineHold, on: boolean): void {
  const was = holds.size > 0;
  if (on) holds.add(hold);
  else if (!holds.delete(hold)) return;
  const now = holds.size > 0;
  if (now === was) return;
  if (now) {
    heldLeft = Math.max(0, lineDue - lineNow());
    clearTimeout(lineTimer);
    lineTimer = undefined;
    return;
  }
  if (!useUndo.getState().line) return;
  lineDue = lineNow() + Math.max(heldLeft, LINE_AFTER_HOLD_MS);
  timeLine();
}

/**
 * Tests only (library/undo-line-test.ts, under a test switch that a packaged Drashti never honours): the line's clock
 * held from now, moved on only by the function given back, so a test sees the line at 9 s and gone at 10.
 */
export function holdLineClock(): (ms: number) => void {
  let held = lineNow();
  lineNow = () => held;
  return (ms) => {
    held += ms;
    if (lineTimer !== undefined) timeLine();
  };
}

const say = (text: string, mode: OperatorMode) => {
  useUndo.setState((s) => ({ said: { text, count: s.said.count + 1, mode } }));
};

export function pushRemoval(removal: Removal): void {
  const mode = useMode.getState().mode ?? 'pro';
  useUndo.setState((s) => ({ stack: [...s.stack.slice(1 - KEEP), { ...removal, mode }], line: true }));
  lineDue = lineNow() + LINE_MS;
  // Made while the pointer or keyboard holds the line: its whole time, from when they leave.
  heldLeft = LINE_MS;
  timeLine();
  say(removal.text, mode);
}

/** The last step this mode can undo; Pro Mode can undo steps made in either mode. */
export function lastRemoval(stack: readonly UndoStep[], mode: OperatorMode | null): UndoStep | undefined {
  return stack.findLast((step) => mode !== 'simple' || step.mode === 'simple');
}

/**
 * What the Undo line at the left column's foot shows: the last step this mode can undo, until the time of the last
 * change is up (LINE_MS); then nothing, while that step stays for Edit > Undo.
 */
export function lineRemoval(
  state: { stack: readonly UndoStep[]; line: boolean },
  mode: OperatorMode | null,
): UndoStep | undefined {
  return state.line ? lastRemoval(state.stack, mode) : undefined;
}

/** Bring back the last change available in this mode, leaving other history intact. */
export async function undoRemoval(mode: OperatorMode = useMode.getState().mode ?? 'pro'): Promise<boolean> {
  const last = lastRemoval(useUndo.getState().stack, mode);
  if (!last) return false;
  const stack = useUndo.getState().stack;
  const before = new Set(stack.slice(0, stack.indexOf(last)));
  useUndo.setState((s) => ({ stack: s.stack.filter((step) => step !== last) }));
  const retain = () => {
    if (last.again === true)
      useUndo.setState((s) => {
        const at = s.stack.findLastIndex((step) => before.has(step)) + 1;
        return { stack: [...s.stack.slice(0, at), last, ...s.stack.slice(at)].slice(-KEEP) };
      });
  };
  let back: unknown;
  try {
    back = await last.restore();
  } catch (error) {
    // Refused (a full drive, the library busy): back where it was, after the steps that came before it.
    retain();
    throw error;
  }
  if (back === RETRY_UNDO) {
    retain();
    return false;
  }
  if (back === false) return false;
  say(`Undone: ${last.text}`, mode);
  return true;
}

/**
 * The line's Undo pressed, once for a double click (as a row's trash, ui/TrashButton.tsx): after its first the line names
 * the change before, and a second would take that back too. Enter and Space have no count (0).
 */
export function pressLineUndo(e: { detail: number }): void {
  if (e.detail <= 1) void undoRemoval();
}

/** “Name” for one thing, or "3 presentations" for several. */
export function describeSome(names: readonly string[], count: number, noun: string): string {
  const [first] = names;
  if (count === 1 && first !== undefined) return `“${first}”`;
  return `${count.toLocaleString('en')} ${noun}${count === 1 ? '' : 's'}`;
}
