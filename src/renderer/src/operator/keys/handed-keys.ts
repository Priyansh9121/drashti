import {
  actionFor,
  type KeyInput,
  type OperatorAction,
  PAGE_KEYMAP,
} from '../../../../shared/controls/keymap';

/*
 * The show's keys, pressed in Picture in Picture's window (alpha.31). It stays open after Go live and has the keyboard, so
 * Space, the arrows, B, F1 and a clicker did nothing for the show until the main window was clicked: until alpha.31 Simple
 * Mode's was a dialog there, which shut as it went live. No page of Drashti's can bring another window forward (this one is
 * opened by the main process: it has no opener), so the key goes over instead, and the operator window's own listener
 * (useKeymap.ts) does with it what it does with its own: the mode's keymap, the single letters turned off, a dialog open.
 * Whatever holds the keyboard here keeps its keys but a clicker's: a field, a choice, a list, a button. Two do not:
 * - Go live, once it went up (giveKeysBack31);
 * - what the mouse pressed while a box is up, as in the operator window: a corner or Swap clicked, and → or Space is Next,
 *   never the box moved or swapped again in the hall.
 * Nothing has the keyboard here: they are the show's. But the keyboard opened this window and is not on the chosen kind yet
 * (pip/PipWindow.tsx: what chooses it is still being read, or cannot be): Space and the arrows are not, or one meant for
 * the choices would be Next in the hall. So from this page's first line until something here has the keyboard, or a press
 * of the mouse.
 */
const CHANNEL = 'drashti-show-keys31';

/** What goes over: the show's own steps. Never what opens something in the other window, nor Esc, which closes this one. */
const SHOW: ReadonlySet<OperatorAction> = new Set<OperatorAction>([
  'next',
  'previous',
  'nextItem',
  'previousItem',
  'clearAll',
  'clearSlide',
  'clearBackground',
  'clearAudio',
  'clearMessages',
  'toggleBlackout',
  'toggleWallpaper',
  'oops',
]);

type Pressed = Pick<KeyInput, 'key' | 'code' | 'shiftKey'>;

/** Whether this is one of them. With Cmd, Ctrl or Alt it is a menu's, or the main window's alone. */
export function isShowKey31(press: KeyInput): boolean {
  if (press.metaKey || press.ctrlKey || press.altKey) return false;
  const action = actionFor(press, 'darwin', PAGE_KEYMAP);
  return action !== null && SHOW.has(action);
}

/** What a clicker sends: the show's Page Down and Page Up. */
const isClickerKey = (press: KeyInput): boolean => press.key.startsWith('Page') && isShowKey31(press);

/** Inputs that take no words: a level's Page Down is its own once Tab reached it. */
const NO_WORDS: readonly string[] = ['range', 'checkbox', 'radio', 'color', 'file'];

/**
 * A clicker's press where `at` has the keyboard and has no use for it: a field of one line, a closed list, a choice of a
 * menu. It is the show's there too (24 Dec): until then the speaker pressed, nothing happened, and nobody saw that the
 * operator was typing a name or had a menu open. A field of several lines goes through its own with it, and so does the
 * system's own list while it is open: no page hears its keys.
 *
 * The chat's box is used through the show and keeps the keyboard from one message to the next (chat/ChatSection.tsx), so
 * there every key that writes nothing is the show's: those two, the F-keys, and the arrows some clickers send, while
 * there are no words for them to move through.
 */
export function isClickers31(press: KeyInput, at: unknown): boolean {
  if (!(at instanceof HTMLElement) || !isShowKey31(press)) return false;
  if (at.tagName === 'TEXTAREA') {
    const empty = (at as HTMLTextAreaElement).value === '';
    return (
      at.closest('[data-chat-box]') !== null &&
      (empty ? /^(?:Page|F\d|Arrow)/u : /^(?:Page|F\d)/u).test(press.key)
    );
  }
  if (!press.key.startsWith('Page')) return false;
  if (at.tagName === 'INPUT') return !NO_WORDS.includes((at as HTMLInputElement).type);
  return at.tagName === 'SELECT' || at.closest('[role="menu"]') !== null;
}

/** Taken here and pressed over there, a held key once. */
function handOn(channel: BroadcastChannel, e: KeyboardEvent): void {
  e.preventDefault();
  e.stopPropagation();
  if (!e.repeat) channel.postMessage({ key: e.key, code: e.code, shiftKey: e.shiftKey } satisfies Pressed);
}

/**
 * Hands on the show's F-keys, whatever has the keyboard here: they type nothing, as in the slide editor; and a clicker's
 * from a field of one line, a closed list and a menu. For the windows words are written in: New message, New timer, the
 * Lower Thirds studio and the Access List.
 */
export function handShowFKeys31(win: Window): void {
  const channel = new BroadcastChannel(CHANNEL);
  win.addEventListener(
    'keydown',
    (e) => {
      if (e.isComposing || !isShowKey31(e)) return;
      if (/^F\d/u.test(e.key) || isClickers31(e, e.target)) handOn(channel, e);
    },
    true,
  );
}

/** What has the keyboard and holds no keys, until Tab or a press gives it to something. */
let free: HTMLElement | null = null;

/** Go live went up: its button, if it has the keyboard still, holds no keys any more. */
export function giveKeysBack31(button: HTMLElement | null | undefined): void {
  if (!button) return;
  if (button.ownerDocument.activeElement === button) free = button;
}

/**
 * Hands the show's keys on from this window; `up`: whether a box is on the screens; `byKeyboard`: whether the keyboard
 * opened it, `onByKeyboard`: that it brings it forward again. Returns how to stop.
 */
export function handShowKeys31(
  win: Window,
  up: () => boolean,
  byKeyboard = false,
  onByKeyboard?: (asked: () => void) => () => void,
): () => void {
  const doc = win.document;
  let waits = byKeyboard;
  const channel = new BroadcastChannel(CHANNEL);
  const key = (e: KeyboardEvent) => {
    if (e.key === 'Tab') free = null;
    if (e.isComposing || !isShowKey31(e) || (waits && /^(?: |Arrow)/u.test(e.key))) return;
    const at = doc.activeElement;
    const holds = at !== null && at !== doc.body && at !== doc.documentElement && at !== free;
    // Nobody's here but the show's: an F-key on a button, as in the slide editor, and a clicker's on anything.
    const nobodys = isClickerKey(e) || (at?.tagName === 'BUTTON' && /^F\d/u.test(e.key));
    if (holds && !nobodys) return;
    handOn(channel, e);
  };
  const placed = () => {
    waits = false;
  };
  const click = (e: MouseEvent) => {
    placed();
    const at = doc.activeElement;
    // A click a key made has no detail.
    free = e.detail > 0 && up() && at?.tagName === 'BUTTON' ? (at as HTMLElement) : null;
  };
  const stopAsked = onByKeyboard?.(() => {
    // Left on what gave its keys back (Go live): taken off it, or the chosen kind would not get it.
    if (free !== null && doc.activeElement === free) free.blur();
    free = null;
    waits = doc.activeElement === null || doc.activeElement === doc.body;
  });
  // Before a row of choices takes the arrows (ui/buttons/radio.ts).
  win.addEventListener('keydown', key, true);
  win.addEventListener('focusin', placed);
  win.addEventListener('click', click);
  return () => {
    win.removeEventListener('keydown', key, true);
    win.removeEventListener('focusin', placed);
    win.removeEventListener('click', click);
    stopAsked?.();
    channel.close();
  };
}

/** Hears them in the operator window: each as a press on nothing in particular there. Returns how to stop. */
export function hearShowKeys31(
  press: (
    key: KeyInput & {
      repeat: boolean;
      isComposing: boolean;
      defaultPrevented: boolean;
      target: null;
      preventDefault: () => void;
    },
  ) => void,
): () => void {
  const channel = new BroadcastChannel(CHANNEL);
  channel.onmessage = ({ data }: MessageEvent<Partial<Pressed> | null>) => {
    if (typeof data?.key !== 'string') return;
    const key = {
      key: data.key,
      ...(typeof data.code === 'string' && { code: data.code }),
      shiftKey: data.shiftKey === true,
      metaKey: false,
      ctrlKey: false,
      altKey: false,
    };
    if (isShowKey31(key))
      press({
        ...key,
        repeat: false,
        isComposing: false,
        defaultPrevented: false,
        target: null,
        preventDefault: () => undefined,
      });
  };
  return () => {
    channel.close();
  };
}
