import { pushRemoval } from '../../library/undo/undo';
import { usePractice } from '../../practice/practice-store';
import { useNotice } from '../actions';
import { isKeyboardFocused } from '../layout/focus-origin';

/**
 * Messages and Timers are on the side, as Lower Thirds is (alpha.28, P11): only New message and Edit (New timer and
 * Edit) open a small window, to write that one in: a new one (edit null) or the one with this id. Its Save and show
 * works the hall's screens, so it stays closed while the practice show runs, as the Lower Thirds studio does.
 */
export async function openToolEditor(kind: 'messages' | 'timers', edit: string | null): Promise<void> {
  if (usePractice.getState().on) {
    useNotice.setState({
      text: 'Practice is on: messages and timers work the hall’s screens. Stop practising first.',
    });
    return;
  }
  try {
    const result = await window.drashti.tools.open(kind, edit);
    if (!result.ok) useNotice.setState({ text: result.message });
  } catch {
    useNotice.setState({ text: 'The window couldn’t open. Try again.' });
  }
}

/**
 * Picture in Picture's own window (alpha.28 P8, pip-open.ts), or brought forward: it writes nothing, so it is opened
 * with edit null, as a new message's or timer's is. By the keyboard (what has it here, it has by the keyboard): said so,
 * and the window puts it on the chosen kind; by the mouse, nothing there takes it (pip/PipWindow.tsx).
 */
export function openToolWindow(kind: 'pip'): void {
  void window.drashti.tools
    .open(kind, null, isKeyboardFocused(document.activeElement))
    .then((result) => {
      if (!result.ok) useNotice.setState({ text: result.message });
    })
    .catch(() => useNotice.setState({ text: 'The tool window couldn’t open. Try again.' }));
}

/**
 * As the practice show begins (review 10), the message and timer windows close: they work the hall's real screens and
 * never hear of it. Only that is asked of the main process; the practice itself stays in the operator window.
 * Followed once by the operator window (App); gives back the unfollow.
 */
export function closeToolWindowsAsPracticeBegins(): () => void {
  return usePractice.subscribe((now, was) => {
    if (now.on && !was.on) void window.drashti.tools.close().catch(() => null);
  });
}

/**
 * A message changed in its own small window (alpha.28, P11), or a timer deleted in its own (alpha.31), which closes as
 * it is done: one change for Undo here, as the slide editor's saves are (editor/open-editor.ts). Followed once by the
 * operator window (App).
 */
export function connectToolWindowChanges(): () => void {
  const { messages, timers, tools } = window.drashti;
  const stops = [
    tools.onMessageChanged((before) => {
      pushRemoval({
        text: `Changed the message “${before.name}”`,
        restore: () => messages.restore(before),
      });
    }),
    tools.onTimerRemoved((before) => {
      pushRemoval({ text: `Deleted the timer “${before.name}”`, restore: () => timers.restore(before) });
    }),
  ];
  return () => {
    for (const stop of stops) stop();
  };
}
