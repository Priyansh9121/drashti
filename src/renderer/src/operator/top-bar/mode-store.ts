import { create } from 'zustand';
import type { OperatorMode } from '../../../../shared/controls/mode';
import { turnWindow31 } from '../../motion/showpieces/window-change';

/** Simple Mode or Pro Mode, as the main process keeps it (null until it has said). */
export const useMode = create<{ mode: OperatorMode | null }>(() => ({
  mode: null,
}));

interface ModePreparation {
  active: boolean;
  listener: (next: OperatorMode, previous: OperatorMode | null) => void;
}

const beforeModeListeners = new Set<ModePreparation>();

/** A mounted disclosure owner prepares focus and its epoch before the old mode's DOM can disappear. */
export function beforeModeChange(
  listener: (next: OperatorMode, previous: OperatorMode | null) => void,
): () => void {
  const entry: ModePreparation = { active: true, listener };
  beforeModeListeners.add(entry);
  return () => {
    entry.active = false;
    beforeModeListeners.delete(entry);
  };
}

/** The main process’s mode is live at once; duplicate IPC event/reply answers need no second update. */
function drawMode(mode: OperatorMode): void {
  const previous = useMode.getState().mode;
  if (previous === mode) return;
  for (const entry of [...beforeModeListeners]) {
    if (!entry.active) continue;
    try {
      entry.listener(mode, previous);
    } catch {
      // Main has already changed the mode. A local preparation failure cannot retain the old mode or skip another owner.
    }
  }
  useMode.setState({ mode });
}

let connected = false;

export function connectMode(): void {
  if (connected) return;
  connected = true;
  window.drashti.app.onModeChanged((mode) => {
    drawMode(mode);
  });
  // The window shows nothing until it knows (App), so it must always come to know (Session 38): when the
  // request fails, Simple Mode, the safe side (only the show's controls, each of which works in either mode),
  // until the main process says otherwise.
  void window.drashti.app.getMode().then(
    (mode) => {
      drawMode(mode);
    },
    (error: unknown) => {
      console.warn('The mode could not be asked, so the window shows Simple Mode', error);
      if (useMode.getState().mode === null) drawMode('simple');
    },
  );
}

/**
 * Ask main at once and draw what it says: whether the mode is now the one asked for ("Keep it open" leaves it as it was).
 * `drawn` is told as that mode is published, by main's event or its answer, in the turn in which React draws it: the
 * event is up to an eighth of a second before the answer, and the new mode stood bare meanwhile.
 */
async function askMode(
  mode: OperatorMode,
  drawn: () => void,
  refused?: (message: string) => void,
): Promise<boolean> {
  const stop = useMode.subscribe((state) => {
    if (state.mode === mode) drawn();
  });
  try {
    const result = await window.drashti.app.setMode(mode);
    if (result.ok) drawMode(result.mode);
    else refused?.(result.message);
    return result.ok && result.mode === mode;
  } finally {
    stop();
  }
}

export function enterSimpleMode(): Promise<void> {
  return turnWindow31('simple', (drawn) => askMode('simple', drawn));
}

/**
 * Back to Pro Mode (Session 55, Part 18: a double-click on Simple Mode's Pro Mode, nothing typed): the problem in
 * words (Simple access refuses it), or null when it worked.
 */
export async function leaveSimpleMode(): Promise<string | null> {
  let problem: string | null = null;
  await turnWindow31('pro', (drawn) =>
    askMode('pro', drawn, (message) => {
      problem = message;
    }),
  );
  return problem;
}
