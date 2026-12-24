import { actionFor, type KeyInput, type OperatorAction, PAGE_KEYMAP } from '../../../shared/keymap';

/*
 * The show's keys, pressed in Picture in Picture's window (alpha.31). It stays open after Go live and has the keyboard, so
 * Space, the arrows, B, F1 and a clicker did nothing for the show until the main window was clicked: until alpha.31 Simple
 * Mode's was a dialog there, which shut as it went live. No page of Drashti's can bring another window forward (this one is
 * opened by the main process: it has no opener), so the key goes over instead, and the operator window's own listener
 * (useKeymap.ts) does with it what it does with its own: the mode's keymap, the single letters turned off, a dialog open.
 * Whatever holds the keyboard here keeps its keys: a field, a choice, a button. Two do not:
 * - Go live, once it went up (giveKeysBack31);
 * - what the mouse pressed while a box is up, as in the operator window: a corner or Swap clicked, and → or Space is Next,
 *   never the box moved or swapped again in the hall.
 * Nothing has the keyboard here: they are the show's. But the keyboard opened this window and is not on the chosen kind yet
 * (pip/PipWindow.tsx: what chooses it is still being read, or cannot be): none is, or an arrow meant for the choices would
 * be Next in the hall. So from this page's first line until something here has the keyboard, or a press of the mouse.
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

/** Taken here and pressed over there, a held key once. */
function handOn(channel: BroadcastChannel, e: KeyboardEvent): void {
  e.preventDefault();
  e.stopPropagation();
  if (!e.repeat) channel.postMessage({ key: e.key, code: e.code, shiftKey: e.shiftKey } satisfies Pressed);
}

/**
 * Hands on the show's F-keys alone, whatever has the keyboard here: they type nothing, as in the slide editor. For the
 * windows words are written in: New message, New timer, the Lower Thirds studio and the Access List.
 */
export function handShowFKeys31(win: Window): void {
  const channel = new BroadcastChannel(CHANNEL);
  win.addEventListener(
    'keydown',
    (e) => {
      if (!e.isComposing && /^F\d/u.test(e.key) && isShowKey31(e)) handOn(channel, e);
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
    if (waits || e.isComposing || !isShowKey31(e)) return;
    const at = doc.activeElement;
    const holds = at !== null && at !== doc.body && at !== doc.documentElement && at !== free;
    // An F-key is nobody's here but the show's, as in the slide editor.
    if (holds && !(at.tagName === 'BUTTON' && /^F\d/u.test(e.key))) return;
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
  // Before a row of choices takes the arrows (ui/radio.ts).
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
