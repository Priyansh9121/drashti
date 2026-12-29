import { create } from 'zustand';
import type { OperatorMode } from '../../../../shared/controls/mode';
import { useMode } from '../../operator/top-bar/mode-store';
import { useNotice } from '../../operator/notices/notice-store';

/*
 * Undo for removals and changes: presentations from the library, playlists
 * and folders, items added to, moved in or removed from a playlist, words
 * and themes. Each step knows how to bring itself back.
 */

/**
 * What main answered an Undo: put back, or why not. `again`: refused only for now (a full drive, the library held by
 * another program: main/ipc/handle.ts), so the step goes back where it was and can be pressed again.
 */
export interface UndoAnswer {
  ok: boolean;
  message?: string;
  again?: boolean;
}

export interface Removal {
  /** What the Undo bar says, for example "Removed “Song”" or "Moved “Song” up". */
  text: string;
  /** Puts it back, and gives main's answer on: refused, nothing is said as undone and the operator reads why. */
  restore: () => Promise<UndoAnswer>;
  /**
   * Goes back where it was when restore fails outright too: main's kept revisions and accepted audio Trim tokens, whose
   * owned data remains available for another try.
   */
  again?: boolean;
}

interface UndoStep extends Removal {
  /** Pro changes stay in history but are never offered or consumed by Simple Mode. */
  mode: OperatorMode;
  /** Which change it is, by the order the operator asked for them: several files asked for together share one. */
  asked: number;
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
 * Tests only (library/undo/undo-line-test.ts, under a test switch that a packaged Drashti never honours): the line's clock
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

/** How many changes have been made: kept by work that ends later than it was asked for (an import), for pushRemoval. */
let made = 0;
export const changesMade = (): number => made;

/**
 * A change made, now the last, with its line. `since`: changesMade() as its work was asked for, when that ends by
 * itself. While the line offers a change made after that, it goes under it, and the line stays: a row taken out as
 * dropped files came in had an Undo that took the files out again (alpha.31). The line gone, it is the last as any is,
 * and so is each of several files asked for together (Convert all).
 */
export function pushRemoval(removal: Removal, since?: number): Removal {
  const mode = useMode.getState().mode ?? 'pro';
  if (since !== undefined && (lineRemoval(useUndo.getState(), mode)?.asked ?? 0) > since) {
    useUndo.setState(({ stack }) => {
      const at = stack.findLastIndex((step) => step.asked <= since) + 1;
      return {
        stack: [...stack.slice(0, at), { ...removal, mode, asked: since }, ...stack.slice(at)].slice(-KEEP),
      };
    });
    say(removal.text, mode);
    return removal;
  }
  const asked = since ?? ++made;
  const step = { ...removal, mode, asked };
  useUndo.setState((s) => ({ stack: [...s.stack.slice(1 - KEEP), step], line: true }));
  lineDue = lineNow() + LINE_MS;
  // Made while the pointer or keyboard holds the line: its whole time, from when they leave.
  heldLeft = LINE_MS;
  timeLine();
  say(removal.text, mode);
  return step;
}

/** A change shown before Main's answer (at-once.ts) was refused: its Undo goes, and never leaves the one before it there to be pressed. */
export function dropRemoval(step: Removal): void {
  useUndo.setState(({ stack, line }) =>
    stack.some((one) => one === step)
      ? { stack: stack.filter((one) => one !== step), line: line && stack.at(-1) !== step }
      : {},
  );
}

/** The Undo of a change shown before Main's answer says what was really done, wherever it stands by now. */
export function sayRemoval(step: Removal, text: string): void {
  if (step.text === text) return;
  const { stack } = useUndo.getState();
  if (!stack.some((one) => one === step)) return;
  useUndo.setState({ stack: stack.map((one) => (one === step ? { ...one, text } : one)) });
}

/**
 * An Undo of several writes: refused for now half way, the next press goes on from there and does none a second time.
 * One refused for good is passed over, and is the whole Undo's answer.
 */
export function inParts(parts: (() => Promise<UndoAnswer>)[]): () => Promise<UndoAnswer> {
  const left = [...parts];
  let answer: UndoAnswer = { ok: true };
  return async () => {
    for (let part = left[0]; part; part = left[0]) {
      const back = await part();
      if (back.again === true) return back;
      if (!back.ok) answer = back;
      left.shift();
    }
    return answer;
  };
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
  /** Back where it was, after the steps that came before it. */
  const retain = () => {
    useUndo.setState((s) => {
      const at = s.stack.findLastIndex((step) => before.has(step)) + 1;
      return { stack: [...s.stack.slice(0, at), last, ...s.stack.slice(at)].slice(-KEEP) };
    });
  };
  let back: UndoAnswer;
  try {
    back = await last.restore();
  } catch (error) {
    if (last.again === true) retain();
    throw error;
  }
  if (back.ok) {
    say(`Undone: ${last.text}`, mode);
    return true;
  }
  if (back.message !== undefined) useNotice.setState({ text: back.message });
  if (back.again === true) retain();
  return false;
}

/**
 * The line's Undo pressed, once for a double click (as a row's trash, ui/buttons/TrashButton.tsx): after its first the line names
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
