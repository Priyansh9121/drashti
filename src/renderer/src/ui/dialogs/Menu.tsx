import { trackConsoleAnimation30 } from '../../motion/console/console-transition';
import {
  choicePlan30,
  growMenu31,
  leaveChoiceMenu30,
  menuSource31,
  type Key31,
} from '../../motion/console/console-choice-motion';
import { faceOf31 } from '../../motion/showpieces/pour';
import { lastPress31 } from '../../motion/answers/press';
import { flourish31 } from '../../motion/showpieces/showpiece';
import { consolePointerMotion30, useConsoleMotion30 } from '../buttons/use-console-motion';
import { Fragment, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent, ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { ButtonProps, ButtonSize, ButtonVariant } from '../buttons/Button';
import { Button, IconButton } from '../buttons/Button';
import { cx } from '../drawing/cx';
import type { Icon } from '../drawing/icons';
import { Check, ChevronLeft, ChevronRight } from '../drawing/icons';
import { Kbd } from '../drawing/Kbd';
import { budMenu31 } from '../buttons/goo-menu';
import { leave, useArrival } from '../movement/motion';
import { onPagePress } from '../buttons/page-press';
import { ownNames } from '../own-names';
import { leaveTransient } from '../movement/transient-motion';
import { Tooltip } from '../panels/Tooltip';
import type { MenuEntry } from './menu-group';

/*
 * Small menus: one under a button, or one at the pointer (right-click).
 * They close on a choice, a click elsewhere, or Esc. The arrow keys, Home
 * and End move through the choices, and the one with the focus shows the
 * focus ring. Closing gives the focus back to what opened the menu (unless
 * a choice or a click put it somewhere else), and Esc closes only the menu,
 * never the dialog or editor under it (Session 25).
 * An entry with choices behind it (menu-group.ts) shows them in the menu's
 * own place, so a finger and a small window have them as a mouse does; the
 * first entry there goes back, as the left arrow key does.
 */

export type { MenuEntry };

export interface MenuPlace {
  x: number;
  y: number;
}

/** Keys a menu keeps to itself: they move through it, or press a choice, never the show's slides. */
/**
 * A menu's entry: the pointer's fill on one that can be chosen, the keyboard's the same: the Layout's stronger
 * pointed-at fill (P0's --d-hover-strong, a mix of the look's own colours, measured for fg and muted words), as panel-3
 * is the menu's own panel-2 in White's family and its hover was not seen there; panel-3 until P0's tokens are in.
 */
export const MENU_ENTRY =
  'text-fg enabled:hover:bg-[var(--d-hover-strong,var(--color-panel-3))] focus-visible:bg-[var(--d-hover-strong,var(--color-panel-3))]';
/** Between groups of entries: the look's line. */
export const MENU_SEPARATOR = 'my-1 h-px bg-line';
/** A danger entry: in the danger pair under the pointer or the keyboard, as a danger button (rules.ts measures it). */
export const MENU_DANGER =
  'text-danger enabled:hover:bg-danger-bg enabled:hover:text-danger-fg focus-visible:bg-danger-bg focus-visible:text-danger-fg';
/** A menu's opener while its menu is open: drawn so, as it is said so (aria-expanded; audit topbar M5). */
export const MENU_OPEN = 'aria-expanded:bg-[var(--d-hover,var(--color-panel-2))] aria-expanded:text-fg';

/** Its own, never the show's. Page Up and Page Down are not: a clicker's (operator/keys/handed-keys.ts). */
const MENU_KEYS = new Set(['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight', 'Home', 'End', ' ', 'Enter']);

/** What the menu's button is made of, as it was pressed; null where the menu came of no button. */
function keyOf31(button: Element | null): Key31 | null {
  const press = button && lastPress31();
  return press?.control === button ? { ground: faceOf31(press.look), round: press.look.round } : null;
}

/** A menu at a point on the screen, kept inside the window. */
export function Menu({
  at,
  label,
  entries: all,
  onClose,
  goo = false,
}: {
  at: MenuPlace;
  label: string;
  entries: readonly MenuEntry[];
  onClose: () => void;
  /** Its choices bud out of the button like drops (ui/buttons/goo-menu.ts): a plus menu's. */
  goo?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const choiceSurface = useRef<HTMLSpanElement>(null);
  const choiceContents = useRef<HTMLDivElement>(null);
  const arriving = useArrival('pop');
  const choiceMotion = useConsoleMotion30();
  const consoleMenu = document.documentElement.dataset['arrangement'] === 'console';
  const choiceAllowed = useRef(choiceMotion);
  useLayoutEffect(() => {
    choiceAllowed.current = choiceMotion;
  }, [choiceMotion]);
  const choiceAnimations = useRef<Animation[]>([]),
    choiceRestore = useRef<() => void>(() => undefined),
    choiceFrom = useRef<DOMRect | null>(null),
    choiceSeen = useRef(false);
  const [placed, setPlaced] = useState(false);
  // The entries' notes, for a screen reader (Session 56).
  const notesId = useId();
  // Whose choices show: an entry's by its label, or the menu's own.
  const [inside, setInside] = useState<string | null>(null);
  const opened = inside === null ? undefined : all.find((entry) => entry.entries && entry.label === inside);
  const entries: readonly MenuEntry[] = opened?.entries ?? all;
  const shown = useRef<string | null>(null);
  // Gone into by this press: the second half of a double-click is no choice in what has just come under the pointer.
  const wentIn = useRef(false);
  const [place, setPlace] = useState(at);
  // Taller than the window (the text at 200%, a short window), as placed: only then it scrolls inside itself (bh-opui,
  // 16 Dec). A scroller around a menu that fits showed classic scrollbars (Windows) at its entrance's first frame (O38).
  const [tall, setTall] = useState(false);
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });
  // What had the focus when it opened (read before the first choice takes it).
  const [opener] = useState(() =>
    document.activeElement instanceof HTMLElement ? document.activeElement : null,
  );
  const [button] = useState(menuButtonNow);
  useLayoutEffect(
    () => () => {
      // Still in the menu as it goes (or lost): back to what opened it.
      const now = document.activeElement;
      const lost = now === null || now === document.body || (ref.current?.contains(now) ?? false);
      if (lost && opener?.isConnected) opener.focus();
      // It leaves as it came (ui/movement/motion.ts), in about 70% of the time.
      if (consoleMenu) {
        // Closed as it opens, it folds back from as far as it had grown; its own ground is back first.
        const grown = choiceAnimations.current[0]?.effect?.getComputedTiming().progress ?? 1;
        choiceAnimations.current.forEach((a) => a.cancel());
        choiceRestore.current();
        const node = ref.current;
        if (node && choiceAllowed.current)
          leaveChoiceMenu30(node, choiceFrom.current ?? node.getBoundingClientRect(), grown);
        return;
      }
      choiceAnimations.current.forEach((a) => a.cancel());
      if (document.body.classList.contains('operator')) leaveTransient(ref.current, 'pop');
      else if (!document.body.matches('.output, .web')) leave(ref.current, 'pop');
    },
    [opener, consoleMenu],
  );

  useLayoutEffect(() => {
    const box = ref.current?.getBoundingClientRect();
    if (!box) return;
    // Its height as laid out first, with no scroller and no arrival transform (pop-in's scale(0.97) outside the
    // operator window): one that fits never sets it, so it draws as in alpha.28.
    if ((ref.current?.offsetHeight ?? 0) > window.innerHeight - 8) setTall(true);
    setPlaced(true);
    const was = shown.current;
    shown.current = inside;
    // Into an entry's choices and back, it stays where it stands.
    setPlace((now) => {
      const from = was === null && inside === null ? at : now;
      return {
        x: Math.max(4, Math.min(from.x, window.innerWidth - box.width - 4)),
        y: Math.max(4, Math.min(from.y, window.innerHeight - box.height - 4)),
      };
    });
    // The first choice, or (when none can be chosen) the menu itself: the keyboard is always in the
    // menu while it is open, never left on the row where the arrows would move the show.
    // Gone into an entry's choices: on the one in use, or the first after the way back; and back, on that entry.
    const menu = ref.current;
    if (was !== inside) {
      const buttons = [...(menu?.querySelectorAll<HTMLButtonElement>('button:not([disabled])') ?? [])];
      const on =
        inside === null
          ? buttons.find((b) => b.dataset['group'] === was)
          : (buttons.find((b) => b.getAttribute('aria-checked') === 'true' && b.role === 'menuitemradio') ??
            buttons[1]);
      (on ?? buttons[0] ?? menu)?.focus();
    } else if (!menu?.contains(document.activeElement))
      (menu?.querySelector<HTMLButtonElement>('button:not([disabled])') ?? menu)?.focus();
    // Again once `tall` is set, before it is painted: placed with its scroller, a classic scrollbar's width in it
    // (sc-review-2); `tall` is never set back. And again as a choice comes in late (a film's Reset to original): low in
    // the window the last one was pushed out of it. The keyboard stays on the choice it is on.
  }, [at, tall, entries.length, inside]);

  useLayoutEffect(() => {
    const node = ref.current;
    if (!node || !placed) return;
    const from = menuSource31(node.getBoundingClientRect(), at, opener?.getBoundingClientRect() ?? null);
    choiceFrom.current = new DOMRect(from.left, from.top, from.width, from.height);
    if (!choiceMotion) choiceAnimations.current.forEach((a) => a.cancel());
    if (choiceSeen.current) return;
    choiceSeen.current = true;
    const face = choiceSurface.current;
    const contents = choiceContents.current;
    if (!choicePlan30('menu', choiceMotion && consolePointerMotion30()) || !face || !contents) return;
    // Its face alone grows, out of the button it was opened from (a plus menu's buds out of it). The menu's rows, and
    // where they are pressed, are in their final place from the first frame.
    const { animations, restore } = goo
      ? budMenu31(node, face, from)
      : growMenu31(node, face, contents, from, { lively: flourish31(), key: keyOf31(button) });
    choiceAnimations.current = animations.map(trackConsoleAnimation30);
    choiceRestore.current = restore;
    animations[0]?.addEventListener('finish', restore, { once: true });
    animations[0]?.addEventListener('cancel', restore, { once: true });
  }, [placed, place.x, place.y, choiceMotion, opener, at, goo, button]);

  useEffect(() => {
    const stopHearing = onPagePress((target) => {
      if (ref.current?.contains(target as Node)) return;
      onlyCloses(target, window, button);
      close.current();
    });
    // Esc is the menu's alone: heard on the window before anything on the page (a dialog's own Esc,
    // the slide editor's "let go of the selection"), and taken no further.
    const keys = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        close.current();
        return;
      }
      // While it is open, the show's moving keys never act from outside it: back into the menu.
      if (MENU_KEYS.has(e.key) && !ref.current?.contains(e.target as Node)) {
        e.preventDefault();
        ref.current?.focus();
      }
    };
    const blur = () => {
      close.current();
    };
    window.addEventListener('keydown', keys, true);
    window.addEventListener('blur', blur);
    // The window's own buttons and the menu bar give the page no press: it is made larger or smaller, or put away, or a
    // dialog comes over this menu.
    window.addEventListener('resize', blur);
    document.addEventListener('visibilitychange', blur);
    const focused = ({ target }: FocusEvent) => {
      const over = target instanceof Element ? target.closest('[aria-modal="true"]') : null;
      if (over && !over.contains(opener) && !ref.current?.contains(target as Node)) close.current();
    };
    document.addEventListener('focusin', focused);
    return () => {
      stopHearing();
      window.removeEventListener('keydown', keys, true);
      window.removeEventListener('blur', blur);
      window.removeEventListener('resize', blur);
      document.removeEventListener('visibilitychange', blur);
      document.removeEventListener('focusin', focused);
    };
  }, [button, opener]);

  const move = (e: ReactKeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Tab') {
      // Tab leaves the menu, as a click elsewhere would.
      close.current();
      return;
    }
    // The menu's own keys never also act on the show (Session 15, and Session 25 for a menu with
    // nothing to choose). Enter presses the choice that has the focus, as a button does; so does
    // Space here, instead of being Next.
    const onChoice = e.target !== ref.current;
    if (onChoice && e.key === ' ') {
      e.preventDefault();
      (e.target as HTMLElement).click();
      return;
    }
    if (MENU_KEYS.has(e.key) && !(onChoice && e.key === 'Enter')) e.preventDefault();
    if (e.key === 'ArrowLeft' && opened) {
      setInside(null);
      return;
    }
    const door = (e.target as HTMLElement).dataset['group'];
    if (e.key === 'ArrowRight' && door !== undefined) {
      setInside(door);
      return;
    }
    const buttons = [...(ref.current?.querySelectorAll<HTMLButtonElement>('button:not([disabled])') ?? [])];
    if (buttons.length === 0) return;
    const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
    let next: number;
    if (e.key === 'ArrowDown') next = (i + 1) % buttons.length;
    else if (e.key === 'ArrowUp') next = (i - 1 + buttons.length) % buttons.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = buttons.length - 1;
    else return;
    buttons[next]?.focus();
  };

  const choices = entries.map((entry, index) => {
    const door = entry.entries !== undefined;
    // A switch shows its tick where an icon goes.
    const IconShape = entry.checked === undefined ? entry.icon : entry.checked ? Check : undefined;
    const noteId = entry.note === undefined ? undefined : `${notesId}-${String(index)}`;
    return (
      <Fragment key={entry.label}>
        {entry.separatorBefore && (index > 0 || opened) && (
          <div role="separator" className={MENU_SEPARATOR} />
        )}
        <button
          type="button"
          role={entry.checked === undefined ? 'menuitem' : entry.radio ? 'menuitemradio' : 'menuitemcheckbox'}
          aria-checked={entry.checked}
          aria-haspopup={door ? 'menu' : undefined}
          data-group={door ? entry.label : undefined}
          aria-label={noteId === undefined ? undefined : entry.label}
          aria-describedby={noteId}
          disabled={entry.disabled}
          // The pointer's fill on an entry that can be chosen only, and a danger entry's in the danger pair, as a
          // danger button's is (alpha.28 UI pass, P1: audit topbar M2, M4); the keyboard's ring inside the entry's
          // own edge, so it never spills over the next entry or the menu's (M3; menus.spec.ts reads it solid, 2 px).
          // Its corners the Layout's small radius inside the menu's large one (the art direction, §4).
          className={cx(
            'flex w-full items-center gap-2 rounded-sm px-2.5 py-1.5 text-left text-sm focus-visible:outline-offset-[-2px] disabled:cursor-not-allowed disabled:opacity-40',
            entry.danger ? MENU_DANGER : MENU_ENTRY,
          )}
          onClick={(e) => {
            if (e.detail > 1 && wentIn.current) return;
            wentIn.current = door;
            if (door) {
              setInside(entry.label);
              return;
            }
            onClose();
            entry.onSelect();
          }}
        >
          <span className="motionui-visual pointer-events-none flex w-4 shrink-0 justify-center">
            {entry.checked === undefined
              ? IconShape && <IconShape size={15} aria-hidden="true" />
              : entry.checked && <Check size={15} aria-hidden="true" />}
          </span>
          {noteId === undefined ? (
            <span className="motionui-visual pointer-events-none min-w-0 flex-1 break-words">
              {ownNames(entry.label)}
            </span>
          ) : (
            <span className="motionui-visual pointer-events-none flex min-w-0 flex-1 flex-col">
              <span>{ownNames(entry.label)}</span>
              <span id={noteId} className="max-w-72 text-xs text-muted" data-testid="menu-note">
                {entry.note}
              </span>
            </span>
          )}
          {entry.kbd && <Kbd className="motionui-visual pointer-events-none text-muted">{entry.kbd}</Kbd>}
          {entry.now !== undefined && (
            <span className="motionui-visual pointer-events-none text-muted">{entry.now}</span>
          )}
          {door && (
            <ChevronRight
              size={15}
              aria-hidden="true"
              className="motionui-visual pointer-events-none shrink-0 text-muted"
            />
          )}
        </button>
      </Fragment>
    );
  });

  if (opened)
    choices.unshift(
      <button
        key="back"
        type="button"
        role="menuitem"
        aria-label={`Back from ${opened.label}`}
        data-testid="menu-back"
        className={cx(
          'flex w-full items-center gap-2 rounded-sm px-2.5 py-1.5 text-left text-sm font-semibold focus-visible:outline-offset-[-2px]',
          MENU_ENTRY,
        )}
        onClick={(e) => {
          if (e.detail > 1 && wentIn.current) return;
          wentIn.current = true;
          setInside(null);
        }}
      >
        <span className="motionui-visual pointer-events-none flex w-4 shrink-0 justify-center">
          <ChevronLeft size={15} aria-hidden="true" />
        </span>
        <span className="motionui-visual pointer-events-none min-w-0 flex-1 break-words">
          {ownNames(opened.label)}
        </span>
      </button>,
    );

  return createPortal(
    <div
      ref={ref}
      data-motion={consoleMenu ? undefined : arriving}
      data-console-choice-menu={consoleMenu ? '' : undefined}
      data-follow={consoleMenu ? '' : undefined}
      role="menu"
      aria-label={label}
      tabIndex={-1}
      onKeyDown={move}
      // A choice that names a thing with a long name goes on in a second line, never past the window's side.
      style={{ position: 'fixed', left: place.x, top: place.y, maxWidth: 'calc(100vw - 8px)' }}
      // A menu taller than the window (`tall`, above) is never taller than it: it scrolls inside itself, kept 4 px in
      // from the window's edges as it is placed, and the arrows bring each choice into sight (bh-opui, 16 Dec). One that
      // fits has no scroller, as in alpha.28 (O38).
      className={cx(
        'z-50 min-w-48 rounded-lg border border-line-strong bg-panel-2 p-1 shadow-overlay',
        tall && 'max-h-[calc(100vh_-_8px)] overflow-y-auto',
      )}
    >
      {consoleMenu ? (
        <>
          <span
            ref={choiceSurface}
            data-console-choice-surface=""
            aria-hidden="true"
            style={{ display: 'none' }}
          />
          <div ref={choiceContents} data-console-choice-contents="">
            {choices}
          </div>
        </>
      ) : (
        choices
      )}
    </div>,
    document.body,
  );
}

/** The menu button whose click is being answered: a menu that opens now is its. Anything else done since, and it is not. */
let menuButton: Element | null = null;
export function noteMenuButton(event: Pick<Event, 'type' | 'target'>): void {
  menuButton =
    event.type === 'click' && event.target instanceof Element
      ? event.target.closest("[aria-haspopup='menu']")
      : null;
}
export const menuButtonNow = (): Element | null => menuButton;
if (typeof window !== 'undefined')
  for (const type of ['click', 'pointerdown', 'keydown', 'contextmenu'])
    window.addEventListener(type, noteMenuButton, { capture: true, passive: true });

/**
 * A press outside closes an open menu as it goes down, and does what it pressed: the window's buttons, a tab, a tool,
 * Next. On the button that opened it (`opener`, or one that says its menu is open), closing is all it does: its click is
 * taken, or it would open the menu again. So it is on a row or a pin whose one click puts it up (`data-puts-up`,
 * alpha.33): a click that only meant to shut a menu never changes what the hall sees.
 */
export function onlyCloses(
  target: EventTarget | null,
  win: Pick<Window, 'addEventListener' | 'removeEventListener'>,
  opener: Element | null = null,
): void {
  const pressed = target instanceof Element ? target.closest("[aria-haspopup='menu']") : null;
  const row = target instanceof Element ? target.closest('[data-puts-up]') : null;
  const button =
    row ?? (pressed && (pressed === opener || pressed.matches("[aria-expanded='true']")) ? pressed : null);
  if (!button) return;
  const take = (click: MouseEvent) => {
    if (click.detail > 0 && button.contains(click.target as Node)) click.stopPropagation();
  };
  win.addEventListener('click', take, { capture: true, once: true });
  // Let go of somewhere else there is no click, and the next press is its own.
  win.addEventListener('pointerdown', () => win.removeEventListener('click', take, true), {
    capture: true,
    once: true,
  });
}

/** Where a menu opened from the keyboard goes: under the element. */
export function menuBelow(el: Element): MenuPlace {
  const box = el.getBoundingClientRect();
  // 4 px below it, as a button's menu is (alpha.28 UI pass, P1: audit topbar M6).
  return { x: box.left + 8, y: box.bottom + 4 };
}

/** Where a right-click menu opens: at the pointer, or under the element when opened from the keyboard. */
export function menuPlace(e: ReactMouseEvent): MenuPlace {
  if (e.clientX === 0 && e.clientY === 0) return menuBelow(e.currentTarget);
  return { x: e.clientX, y: e.clientY };
}

/**
 * Shift+F10 or the Menu key: a row's right-click menu from the keyboard.
 * Chromium turns them into a right-click by itself only on Windows (and the
 * Mac has neither), so rows with a menu ask for it themselves (Session 15).
 */
export function isMenuKey(e: ReactKeyboardEvent): boolean {
  if (e.key === 'ContextMenu') return !e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey;
  return e.key === 'F10' && e.shiftKey && !e.altKey && !e.ctrlKey && !e.metaKey;
}

/** A button that opens a menu under it: with words, or (icon and no words) an icon button. */
export function MenuButton({
  label,
  entries,
  children,
  icon,
  variant = 'ghost',
  size = 'sm',
  className = '',
  title,
  testId,
  workState,
  workProgress,
  workId,
  successKey,
  magnetic = false,
  goo = false,
  besideTip = false,
}: {
  /** The menu's name, for screen readers. */
  label: string;
  entries: readonly MenuEntry[];
  children?: ReactNode;
  icon?: Icon;
  variant?: ButtonVariant;
  size?: ButtonSize;
  className?: string;
  /** The button's label when it is only an icon (and its tooltip). */
  title?: string;
  testId?: string;
  magnetic?: boolean;
  /** A plus: it turns into a cross, and the choices bud out of it. */
  goo?: boolean;
  /** Only an icon, in a column with one name tip of its own (ui/panels/GlideTip.tsx). */
  besideTip?: boolean;
} & Pick<ButtonProps, 'workState' | 'workProgress' | 'workId' | 'successKey'>) {
  const work = { workState, workProgress, workId, successKey };
  const [at, setAt] = useState<MenuPlace | null>(null);
  const toggle = (e: ReactMouseEvent<HTMLButtonElement>) => {
    if (at) {
      setAt(null);
      return;
    }
    const box = e.currentTarget.getBoundingClientRect();
    // Its right edge under the button's (the menu is at least 192 px wide), unless that would take it past the
    // window's left edge: then from the button's left edge (alpha.27, ui-centre11 a-library: the Library's Import…,
    // first in its row, had its menu kept 4 px inside the window instead, under neither of its edges).
    const right = box.right - 192;
    setAt({ x: right < 4 ? box.left : right, y: box.bottom + 4 });
  };
  const common = {
    'data-console-magnetic': magnetic ? '' : undefined,
    'data-goo': goo ? '' : undefined,
    'aria-haspopup': 'menu' as const,
    'aria-expanded': at !== null,
    onClick: toggle,
    className: cx(MENU_OPEN, className),
    ...(testId === undefined ? {} : { 'data-testid': testId }),
  };
  return (
    <>
      {icon && children === undefined ? (
        <IconButton
          icon={icon}
          label={title ?? label}
          variant={variant}
          size={size}
          besideTip={besideTip}
          {...common}
          {...work}
        />
      ) : title === undefined ? (
        <Button variant={variant} size={size} icon={icon} {...common} {...work}>
          {children}
        </Button>
      ) : (
        // Its label in the window's own tooltip, not the system's (audit topbar M7): it repeats the label.
        <Tooltip content={title} describes={false}>
          <Button variant={variant} size={size} icon={icon} aria-label={title} {...common} {...work}>
            {children}
          </Button>
        </Tooltip>
      )}
      {at && (
        <Menu
          at={at}
          label={label}
          entries={entries}
          goo={goo}
          onClose={() => {
            setAt(null);
          }}
        />
      )}
    </>
  );
}
