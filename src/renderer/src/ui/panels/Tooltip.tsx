import { cloneElement, useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { ReactElement, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { tipPlace } from './tip-place';
import { tooltipWarm30 } from './tooltip-warm';
import { Kbd } from '../drawing/Kbd';
import { cx } from '../drawing/cx';
import { isQuietFocus } from '../dialogs/quiet-focus';
import { arriveTransient, leaveTransient } from '../movement/transient-motion';

/*
 * A tooltip: shown on hover (after a moment) and on keyboard focus, hidden by
 * Esc, leaving, or a click. It never takes clicks itself. When it says more
 * than the thing's own label, it is linked to it (aria-describedby); for an
 * IconButton, whose label it repeats, it is not.
 *
 * The pointer can move onto its words and rest there (WCAG 1.4.13, codex a11y27 MUST 2): it goes a moment after the
 * pointer has left both its element and its words, the gap between them counted as theirs. The words still let the
 * pointer through to what is under them; a press there puts it away, and so does reaching another tooltip's element
 * off them. Another tooltip's element under its words (the rail's tool above) waits until the pointer is off them.
 *
 * The keyboard a dialog gives as it opens or closes (ui/dialogs/quiet-focus.ts) shows no tooltip: its words would sit over the
 * dialog's first line, or pop up under the opener as Esc closes it. One that describes is still linked, out of sight,
 * so a screen reader is told the same; the pointer coming onto it, or the user's own focus, shows it as ever.
 *
 * The pointer coming onto it is its enter, or its first move on it where React said no enter. When the element under a
 * resting pointer is taken away (Pro Mode's top bar as Simple Mode comes), Chromium sends no pointerout for it, and the
 * next pointerover names a parent of it still in the page as where the pointer came from. React leaves its enter to
 * that pointerout, so it never comes (access-stop:634 on Windows, more13w's pointer record: a pointerover and a
 * pointermove on the line, no pointerout, no tooltip).
 */

export const DELAY_MS = 450;
// Time to cross onto its words; under DELAY_MS, so a tip along a row has gone before the next one opens.
export const GRACE_MS = 300;

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
export const boxOf = (node: Element | null): Box | null => {
  const r = node?.getBoundingClientRect();
  return r ? { left: r.left, top: r.top, right: r.left + r.width, bottom: r.bottom } : null;
};
export const within = (box: Box, x: number, y: number) =>
  x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
/** LIVE's picture, which no tip lies over; null in a window with none, for what is in it, and over a dialog's own ground. */
const livePicture = (key: Element | null): Box | null => {
  const live = document.querySelector('[data-testid="live-preview"]');
  return live && !live.contains(key) && !key?.closest('[role="dialog"], [role="alertdialog"]')
    ? boxOf(live)
    : null;
};
/** Over its element, its words, or the gap between them (where the two overlap across). */
function onIt(own: Box | null, words: Box | null, x: number, y: number): boolean {
  if (!own || !words) return false;
  const between = {
    left: Math.max(own.left, words.left),
    right: Math.min(own.right, words.right),
    top: Math.min(own.top, words.top),
    bottom: Math.max(own.bottom, words.bottom),
  };
  return within(own, x, y) || within(words, x, y) || within(between, x, y);
}

/**
 * The tip the pointer opened, if one is open: another tooltip's element the pointer reaches takes over at once, or,
 * under its words or the gap to them, once the pointer is off them (lead ruling (b) on codex a11y27 MUST 2).
 */
// Pending requests have an owner too: a removed header can miss pointerout before Simple Mode opens.
let pendingOpening: { owner: object; cancel: () => void } | null = null;
let lastPointerTip30: number | null = null;
let pointed: { owner: object; release: () => void; covers: (x: number, y: number) => boolean } | null = null;

export function Tooltip({
  content,
  kbd,
  side = 'top',
  describes = true,
  onlyWhen,
  shows,
  fill = false,
  pointer = true,
  after = DELAY_MS,
  className,
  children,
}: {
  content: ReactNode;
  kbd?: string | undefined;
  side?: 'top' | 'bottom';
  /** Link it to the element for screen readers (false when it only repeats the element's label). */
  describes?: boolean;
  /**
   * Shown only while this holds: checked as it would show, and again as its element is resized while it is shown
   * (a button's words kept only where there is room, music/play-words.ts: its box changes as they go or come back).
   * It is given the box around its element (a playlist row's: whether its name ends in "…").
   */
  onlyWhen?: (anchor: HTMLElement | null) => boolean;
  /**
   * Shown only while this is true, as its owner draws it (undefined: as ever): it goes as this turns false while it
   * stands open, and is there as this turns true under a pointer resting on its element past its moment, or the
   * keyboard's focus (the top bar's live line, with the sound's name while the sound's part has given way: sc-trproof's
   * review of b332d42842, as onlyWhen read the store only as it opened and on a resize).
   */
  shows?: boolean | undefined;
  /** Its element fills the flex row it is in (a list's row, w-full), rather than sitting inline at its own width. */
  fill?: boolean;
  /**
   * Shown under the pointer too (true); false, on keyboard focus only, where the element's own title already shows it
   * under the pointer (a playlist row's whole name, alpha.27).
   */
  pointer?: boolean;
  /**
   * How long the pointer rests on it first, in ms. Where one is given it has to lie still so long, whichever tip was up
   * just before: what the words would lie over is in use (the sun switch's four, over LIVE's zoom, alpha.31).
   */
  after?: number;
  /**
   * Its element's wrapper as a flex item, in place of inline-flex (or fill's): `flex min-w-0` for a status bar item that
   * cuts its own words with "…" (alpha.28 UI pass, P1), so the wrapper shrinks as the item did before it had one.
   */
  className?: string;
  children: ReactElement<{ 'aria-describedby'?: string }>;
}) {
  const id = useId();
  const anchor = useRef<HTMLSpanElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const timer = useRef<number | null>(null);
  // The pointer on its element or its words, having come from its element; and the moment after it left them.
  const held = useRef(false);
  const lingering = useRef(false);
  // The pointer on its element, under the words of the tip the pointer opened: it takes over once off them.
  const waiting = useRef(false);
  // The pointer on its element since its enter (or its first move on it, where React said no enter) until it leaves:
  // a press or Esc puts the tip away, and a move on it after them does not bring it back.
  const inside = useRef(false);
  // What showed it (the pointer coming onto its element, or the keyboard) came after the window opened (ui/movement/motion.ts,
  // data-opened). The window opens settled: a tip begun while it was opening is simply there, though its moment is up
  // after (motion.spec :684: Started again in Lively under a resting pointer, the Lower Thirds tip moved just after).
  const afterOpening = useRef(true);
  const [instant30, setInstant30] = useState(false);
  const pointerOpen30 = useRef(false);
  const [open, setOpen] = useState(false);
  // Open only for a screen reader: the keyboard was given quietly (ui/dialogs/quiet-focus.ts).
  const [quietly, setQuietly] = useState(false);
  // What opened it, said on the tip (data-opened-by) for the operator motion owner (motion/operator/operator-bindings.ts): the
  // pointer resting on its element through its moment (DELAY_MS), or the keyboard's focus. The owner counts the pointer
  // as the last input for only 500 ms, and a still hand's tip comes 450 ms after its move and a render later, so a
  // hovered tip lost its pointer face to that race (transient-motion :534, reh1 mac-R12).
  const [openedBy, setOpenedBy] = useState<'pointer' | 'keyboard'>('keyboard');
  const [place, setPlace] = useState<{ x: number; y: number; below: boolean } | null>(null);
  // onlyWhen as its owner last rendered it, for the checks after the render that set them up.
  const holds = useRef(onlyWhen);
  useLayoutEffect(() => {
    holds.current = onlyWhen;
  });
  const watched = onlyWhen !== undefined;
  // Open, as the pointer or the keyboard left it, and drawn while its owner says it shows.
  const visible = open && shows !== false;

  const clear = useCallback(() => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
    if (pendingOpening?.owner === anchor) pendingOpening = null;
    lingering.current = false;
  }, []);
  const show = (now: boolean, quiet = false) => {
    // A late enter from a removed/moved anchor is not a new pointer owner.
    if (!now && (!anchor.current?.isConnected || !anchor.current.matches(':hover'))) return;
    pendingOpening?.cancel();
    clear();
    afterOpening.current = document.documentElement.hasAttribute('data-opened');
    if (onlyWhen && !onlyWhen(anchor.current)) return;
    if (quiet) {
      if (describes) {
        setOpenedBy('keyboard');
        setQuietly(true);
        setOpen(true);
      }
      return;
    }
    setInstant30(false);
    pointerOpen30.current = false;
    if (now) {
      setOpenedBy('keyboard');
      setQuietly(false);
      setOpen(true);
    } else {
      const fast =
        after === DELAY_MS &&
        document.body.matches('.operator,.editor') &&
        window.matchMedia('(hover:hover) and (pointer:fine)').matches &&
        tooltipWarm30(lastPointerTip30, Date.now());
      setInstant30(fast);
      pointerOpen30.current = true;
      if (fast) {
        setOpenedBy('pointer');
        setQuietly(false);
        setOpen(true);
        return;
      }
      const request = { owner: anchor, cancel: clear };
      pendingOpening = request;
      timer.current = window.setTimeout(() => {
        if (pendingOpening !== request) return;
        pendingOpening = null;
        timer.current = null;
        const node = anchor.current;
        if (!node?.isConnected || !node.matches(':hover')) {
          inside.current = false;
          held.current = false;
          return;
        }
        // The row can be resized in the moment before it shows.
        if (holds.current?.(anchor.current) !== false) {
          setOpenedBy('pointer');
          setQuietly(false);
          setOpen(true);
        }
      }, after);
    }
  };
  const hide = useCallback(() => {
    if (pointerOpen30.current && tip.current) lastPointerTip30 = Date.now();
    pointerOpen30.current = false;
    clear();
    held.current = false;
    waiting.current = false;
    if (tip.current?.classList.contains('motionui-tooltip')) leaveTransient(tip.current, 'pop');
    setOpen(false);
    setQuietly(false);
    setPlace(null);
  }, [clear]);
  const linger = useCallback(() => {
    clear();
    lingering.current = true;
    timer.current = window.setTimeout(hide, GRACE_MS);
  }, [clear, hide]);
  useEffect(() => clear, [clear]);
  useLayoutEffect(() => {
    const node = tip.current;
    return () => {
      if (node?.classList.contains('motionui-tooltip')) leaveTransient(node, 'pop');
    };
  }, [visible]);

  useEffect(() => {
    if (!visible) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      hide();
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
    };
  }, [visible, hide]);

  // While it is open: the pointer followed from its element onto its words and off them, and a press on them.
  useEffect(() => {
    if (!visible) return;
    const covers = (x: number, y: number) => onIt(boxOf(anchor.current), boxOf(tip.current), x, y);
    const mine = held.current ? { owner: anchor, release: hide, covers } : null;
    if (mine) pointed = mine;
    const onMove = (e: PointerEvent) => {
      if (!held.current && !lingering.current) return;
      const on = onIt(boxOf(anchor.current), boxOf(tip.current), e.clientX, e.clientY);
      if (on === held.current) return;
      held.current = on;
      if (on) clear();
      else linger();
    };
    const onPress = () => {
      if (held.current) hide();
    };
    window.addEventListener('pointermove', onMove, true);
    window.addEventListener('pointerdown', onPress, true);
    return () => {
      window.removeEventListener('pointermove', onMove, true);
      window.removeEventListener('pointerdown', onPress, true);
      if (mine && pointed === mine) pointed = null;
    };
  }, [visible, clear, hide, linger]);

  // Shown only while onlyWhen holds, it goes when that stops as it stands open: the row it is in is widened and the
  // words come back (review N6 of s60-rail). The box around its element is watched, which changes with them, and only
  // while it is open: on a resize, never every frame.
  useEffect(() => {
    const node = anchor.current;
    if (!visible || !watched || !node) return;
    const resized = new ResizeObserver(() => {
      if (holds.current?.(anchor.current) === false) hide();
    });
    resized.observe(node);
    return () => {
      resized.disconnect();
    };
  }, [visible, watched, hide]);

  useLayoutEffect(() => {
    if (!visible) return;
    const box = anchor.current?.getBoundingClientRect();
    const own = tip.current?.getBoundingClientRect();
    if (!box || !own) return;
    setPlace(tipPlace(box, own, window.innerWidth, side, livePicture(anchor.current)));
  }, [visible, side, content]);

  useLayoutEffect(() => {
    if (place && !quietly) arriveTransient(tip.current, 'pop', afterOpening.current && !instant30);
  }, [place, quietly, instant30]);

  const enter = (x: number, y: number) => {
    if (pointed && pointed.owner !== anchor) {
      waiting.current = pointed.covers(x, y);
      if (waiting.current) return;
      pointed.release();
    }
    held.current = true;
    show(false);
  };

  const child = describes && visible ? cloneElement(children, { 'aria-describedby': id }) : children;
  return (
    <span
      ref={anchor}
      className={className ?? (fill ? 'flex min-w-0 flex-1' : 'inline-flex')}
      // The words the pointer is shown, for the fit sweep (tests/e2e/helpers/seeing/fit-sweep.ts): words cut with "…" in its element
      // are read whole here, in place of a title (alpha.28 UI pass, review #9). Plain words only; nothing is drawn.
      data-tip-words={pointer && typeof content === 'string' ? content : undefined}
      onPointerEnter={
        pointer
          ? (e) => {
              inside.current = true;
              enter(e.clientX, e.clientY);
            }
          : undefined
      }
      onPointerMove={
        pointer
          ? (e) => {
              const moves = after !== DELAY_MS && timer.current !== null && !open;
              if (inside.current && !waiting.current && !moves) return;
              inside.current = true;
              enter(e.clientX, e.clientY);
            }
          : undefined
      }
      onPointerLeave={
        pointer
          ? () => {
              inside.current = false;
              waiting.current = false;
              held.current = false;
              if (open) {
                if (pointerOpen30.current) lastPointerTip30 = Date.now();
                linger();
              } else clear();
            }
          : undefined
      }
      onPointerDown={() => {
        // The pointer is on its element as it presses, though no enter or move on it came first: its moves after the
        // press are no first move, and the tip stays away until it leaves (sc-review-2's nit on 80aaf55ec7).
        inside.current = true;
        hide();
      }}
      onFocus={(e) => {
        if (e.target.matches(':focus-visible')) show(true, isQuietFocus(e.target));
      }}
      onBlur={hide}
    >
      {child}
      {visible &&
        createPortal(
          <div
            ref={tip}
            id={id}
            role="tooltip"
            aria-hidden={describes ? undefined : 'true'}
            data-opened-by={openedBy}
            data-tooltip-instant={instant30 ? '' : undefined}
            style={{
              position: 'fixed',
              left: place?.x ?? -9999,
              top: place?.y ?? -9999,
              visibility: quietly ? 'hidden' : undefined,
            }}
            className={cx(
              'pointer-events-none z-[60] flex max-w-72 items-center gap-2 rounded-md border border-line-strong bg-panel-3 px-2 py-1 text-xs text-fg shadow-overlay',
              place && !quietly && !instant30 && 'motionui-tooltip',
            )}
          >
            <span className="break-words">{content}</span>
            {kbd && <Kbd>{kbd}</Kbd>}
          </div>,
          document.body,
        )}
    </span>
  );
}
