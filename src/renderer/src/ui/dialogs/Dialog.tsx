import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode, RefObject } from 'react';
import { createPortal } from 'react-dom';
import { showQuiet } from '../../engine/show-quiet';
import type { ButtonVariant } from '../buttons/Button';
import { Button, IconButton } from '../buttons/Button';
import { cx } from '../drawing/cx';
import type { Stacked } from './dialog-stack';
import { DialogStack } from './dialog-stack';
import { focusOrigin, giveFocusBack, rememberPlace } from './focus-keeper';
import { HoldButton } from '../buttons/HoldButton';
import { Trash2, X } from '../drawing/icons';
import { Words31 } from '../movement/Answers31';
import { endPour31, foldsBack31, pourIn31 } from '../../motion/showpieces/pour';
import { layerOver } from '../../motion/showpieces/step-back';
import { Dim31 } from '../drawing/Dim';
import { standBeside31 } from '../lists/beside-show';
import { useArrival, useLeaving } from '../movement/motion';
import { usePlace31 } from './notice-arrival';
import { focusQuietly } from './quiet-focus';
import { refusalInSight31 } from '../refusal';
import { ownNames } from '../own-names';
import './layout-dialogs.css';

/*
 * Dialogs. While one is open the keyboard stays inside it (Tab wraps round),
 * Esc closes it, and focus goes back where it was when it closes (in the
 * operator window, where that went: to its part of the window, alpha.24's
 * focus keeper, never the window's body). The show's
 * keys are ignored meanwhile (useKeymap looks for aria-modal). A dialog
 * opened from another one takes over until it closes, unless the one open is
 * on top (Keep these screens?, Session 51): that one stays above every other,
 * with the keyboard, and a dialog opened meanwhile goes under it.
 */

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), details > summary:first-of-type, [tabindex]:not([tabindex="-1"])';

interface Trap extends Stacked<HTMLElement> {
  readonly root: HTMLElement;
  /** Its own first control (or the one marked data-autofocus) takes the keyboard, unless one of its own has it. */
  focusFirst(): void;
}

/** The open dialogs, innermost last: only that one holds the keyboard. */
const stack = new DialogStack<HTMLElement, Trap>();

const modalFocusListeners = new Set<() => void>();
let modalCleanupDepth = 0;
let completedHeldCleanup = false;
let failedCleanup = false;

function publishModalFocusReturn(): void {
  let failed = false;
  let firstError: unknown;
  for (const listener of [...modalFocusListeners]) {
    try {
      listener();
    } catch (error) {
      if (!failed) firstError = error;
      failed = true;
    }
  }
  if (failed) throw firstError;
}

/** Stable public lifecycle boundary for renderer disclosure; it never opens, closes or focuses a dialog. */
export const dialogModalBoundary = Object.freeze({
  hasModal(): boolean {
    if (modalCleanupDepth > 0 || stack.innermost()) return true;
    if (typeof document === 'undefined') return true;
    // A portal can commit before its passive trap effect registers in the private stack.
    return [...document.querySelectorAll<HTMLElement>('[aria-modal="true"]')].some(
      (node) => node.getClientRects().length > 0 && node.closest('[inert]') === null,
    );
  },
  afterModalFocusReturn(listener: () => void): () => void {
    modalFocusListeners.add(listener);
    return () => {
      modalFocusListeners.delete(listener);
    };
  },
});

/**
 * A stop of Tab's, as the browser has it (alpha.27, ui-dialogs11): not a control taken out of Tab's round
 * (tabIndex -1: the other choices of a group of radio buttons, ui/buttons/radio.ts), and not a radio other than its group's
 * chosen one (a group is one stop). Counted as the dialog's first or last, Tab never reached it, so Tab from the real
 * last stop went out of the dialog: Stream's languages ended in “Only these”, and Tab from “All” went to the top bar.
 */
function tabStop(el: HTMLElement, root: HTMLElement): boolean {
  if (el.tabIndex < 0) return false;
  if (!(el instanceof HTMLInputElement) || el.type !== 'radio' || el.checked || el.name === '') return true;
  return ![...root.querySelectorAll<HTMLInputElement>('input[type="radio"]')].some(
    (other) => other.name === el.name && other.form === el.form && other.checked,
  );
}

/** The same Tab stop: the element itself, or a radio of its group (one with none chosen is one stop too). */
function sameStop(a: Element | null, b: HTMLElement): boolean {
  if (a === b) return true;
  return (
    a instanceof HTMLInputElement &&
    b instanceof HTMLInputElement &&
    a.type === 'radio' &&
    b.type === 'radio' &&
    a.name !== '' &&
    a.name === b.name &&
    a.form === b.form
  );
}

/** In a fold that is shut, but not in its heading: it still has a place in the page, and Tab never comes to it. */
function foldedAway(el: Element): boolean {
  const fold = el.closest('details:not([open])');
  if (!fold) return false;
  if (el.closest('summary')?.parentElement !== fold) return true;
  return fold.parentElement !== null && foldedAway(fold.parentElement);
}

export function focusables(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
    (el) =>
      (el.offsetParent !== null && tabStop(el, root) && !foldedAway(el)) || el === document.activeElement,
  );
}

/**
 * Keep the keyboard inside `ref` while it is open; Esc calls onEscape. `onTop`: it keeps the keyboard until it
 * closes, whatever opens meanwhile (that goes under it, and focus that lands there comes back).
 */
export function useFocusTrap(
  ref: RefObject<HTMLElement | null>,
  onEscape: (() => void) | null,
  onTop = false,
): void {
  const escape = useRef(onEscape);
  useEffect(() => {
    escape.current = onEscape;
  });
  useEffect(() => {
    const root = ref.current;
    if (!root) return;
    const focusFirst = () => {
      // Something inside (autoFocus) may have taken the focus already; otherwise the first control.
      if (root.contains(document.activeElement)) return;
      const preferred = root.querySelector<HTMLElement>('[data-autofocus]') ?? focusables(root)[0] ?? root;
      // Quietly: its ring, but not its tooltip over the dialog's first line (ui/dialogs/quiet-focus.ts).
      focusQuietly(preferred);
    };
    // What had the keyboard: what has it now, or (the operator window's focus keeper) what had it and went as this
    // opened (Set up Stage screen… goes as Screens opens: alpha.25 item 18). An autoFocus field may already have
    // taken focus inside this root: the keeper remembers the outside opener. Its place is kept if it goes.
    const before = focusOrigin(root);
    if (before) rememberPlace(before);
    const trap: Trap = { onTop, root, before, focusFirst };
    // On top: where the keyboard was in it, given back when focus lands outside it while it is innermost (a
    // dialog opened meanwhile, its autoFocus). Followed from before it takes the keyboard.
    let lastFocused: HTMLElement | null = null;
    const onFocusIn = (e: FocusEvent) => {
      if (!(e.target instanceof HTMLElement)) return;
      if (root.contains(e.target)) {
        lastFocused = e.target;
        return;
      }
      if (stack.innermost() !== trap) return;
      if (lastFocused?.isConnected) lastFocused.focus();
      else focusFirst();
    };
    if (onTop) document.addEventListener('focusin', onFocusIn, true);
    // Opened under one on top, it leaves that one the keyboard, which comes here as that one closes
    // (dialog-stack.ts).
    if (stack.push(trap)) focusFirst();
    const onKey = (e: KeyboardEvent) => {
      if (stack.innermost() !== trap) return;
      if (e.key === 'Escape' && escape.current) {
        e.preventDefault();
        e.stopPropagation();
        escape.current();
        return;
      }
      if (e.key !== 'Tab') return;
      const all = focusables(root);
      const first = all[0];
      const last = all.at(-1);
      if (!first || !last) {
        e.preventDefault();
        root.focus();
        return;
      }
      if (e.shiftKey && (sameStop(document.activeElement, first) || !root.contains(document.activeElement))) {
        e.preventDefault();
        last.focus();
      } else if (
        !e.shiftKey &&
        (sameStop(document.activeElement, last) || !root.contains(document.activeElement))
      ) {
        e.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      modalCleanupDepth += 1;
      try {
        document.removeEventListener('keydown', onKey, true);
        if (onTop) document.removeEventListener('focusin', onFocusIn, true);
        // Its own elements, even as it goes (React has taken them out of the page by now): a dialog opened from it
        // gives the keyboard back where this one had it from (dialog-stack.ts: an editor and its "Keep your
        // changes?", Throw away closing both, the editor first).
        const { held, next } = stack.remove(trap, (element) => root.contains(element));
        // Only the one holding the keyboard gives it back, where it was. One on top gives it to a dialog opened
        // meanwhile instead (where it was is under that one). Where what had it went meanwhile, the operator window's
        // focus keeper gives it to the part of the window that was in (ui/dialogs/focus-keeper.ts), never the window's body.
        if (!held) return;
        const from = trap.before;
        if (onTop && next && !(from && next.root.contains(from))) next.focusFirst();
        // Back to the opener quietly too: Esc is a key, so its tooltip would pop up, for the mouse's user as well.
        else if (from)
          focusQuietly(from, () => {
            giveFocusBack(from);
          });
        completedHeldCleanup = true;
      } catch (error) {
        failedCleanup = true;
        throw error;
      } finally {
        modalCleanupDepth -= 1;
        if (modalCleanupDepth === 0) {
          const publish = completedHeldCleanup && !failedCleanup;
          completedHeldCleanup = false;
          failedCleanup = false;
          // No publication from DOM removal, a timer, an observer, or a dialog that did not hold the trap.
          // A synchronous nested cleanup must finish its normal focus return before listeners can navigate.
          if (publish) publishModalFocusReturn();
        }
      }
    };
  }, [ref, onTop]);
}

export type DialogSize = 'sm' | 'md' | 'lg' | 'xl' | 'full';

const widths: Record<DialogSize, string> = {
  // Room for the three keys of Keep your changes? on one line.
  sm: 'w-[min(31rem,100%)]',
  md: 'w-[min(40rem,100%)]',
  lg: 'w-[min(56rem,100%)]',
  xl: 'w-[min(64rem,100%)]',
  /** Editors with a canvas: as wide and tall as the window allows. */
  full: 'h-[min(56rem,100%)] w-[min(96rem,100%)]',
};

/** One line of the title (text-lg, leading-snug) tall, what is in it centred on that line. */
const titleLine = 'flex h-[calc(var(--text-lg)*var(--leading-snug))] shrink-0 items-center';

export function Dialog({
  title,
  subtitle,
  onClose,
  closeLabel = 'Close',
  closeButton = true,
  size = 'md',
  placement = 'center',
  role = 'dialog',
  headerActions,
  footer,
  note,
  children,
  bodyClassName,
  bodyFocusable = false,
  describedBy,
  className,
  testId,
  onTop = false,
  besideShow = false,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  /** Esc and the close button; null: it closes only through its own buttons. */
  onClose: (() => void) | null;
  /** The close button's label ("Close screens"). */
  closeLabel?: string;
  /** Show the close button (Esc still closes when onClose is given). */
  closeButton?: boolean;
  size?: DialogSize;
  /** In the middle, or a sheet along the right edge (for settings next to the show). */
  placement?: 'center' | 'right';
  role?: 'dialog' | 'alertdialog';
  headerActions?: ReactNode;
  footer?: ReactNode;
  /** At the left of the foot, in a few words: what still has to be done before its main button can be pressed. */
  note?: ReactNode;
  children: ReactNode;
  bodyClassName?: string;
  /**
   * Its body is text only and may scroll: it takes the focus, so the keyboard can scroll it. 'first': it is the first
   * focus as the dialog opens (the Keys sheet, a28-review-ui #7: a Space there scrolls, never flips a switch or closes).
   */
  bodyFocusable?: boolean | 'first';
  /**
   * The id of the text that explains it, said with its title as it opens (alert dialogs; changing a video input,
   * Session 53).
   */
  describedBy?: string;
  className?: string;
  /** data-testid on the dialog element (the one with the role). */
  testId?: string;
  /**
   * Above every other dialog, with the keyboard, until it closes (Keep these screens?, Session 51): one opened
   * meanwhile goes under it, so its Enter and Esc still answer it.
   */
  onTop?: boolean;
  /**
   * A long read (the Manual): while the show is on it stays under the top bar, over the show controls and beside LIVE's
   * column, narrower where it must be. Every other dialog in the middle opens beside LIVE's column where it fits
   * (ui/lists/beside-show.ts).
   */
  besideShow?: boolean;
}) {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const refusal = useRef<MutationObserver>(null);
  useFocusTrap(panel, onClose, onTop);
  usePlace31(panel);
  const right = placement === 'right';
  // It arrives (the dim fades, the dialog rises 4 px, 6 in Lively, or a sheet slides 8 px, 12 in Lively:
  // ui/movement/transient-motion.css) and leaves more quickly.
  // With nothing live and by the mouse it grows out of the button that opened it, and goes back into it
  // (motion/showpieces/pour.ts).
  const backdrop = useLeaving<HTMLDivElement>(right ? 'sheet' : 'dialog', (node) => {
    const paper = node.querySelector<HTMLElement>(':scope > [aria-modal]');
    return paper ? foldsBack31(node, paper) : null;
  });
  useLayoutEffect(
    () =>
      backdrop.current && panel.current
        ? standBeside31(backdrop.current, panel.current, right ? null : besideShow ? 'always' : 'fits')
        : undefined,
    [backdrop, besideShow, right],
  );
  useLayoutEffect(() => {
    // Once what is in it has found its own places, and still before it is drawn.
    const node = panel.current;
    let forward = (): void => undefined;
    queueMicrotask(() => {
      if (!node?.isConnected) return;
      pourIn31(node, { side: right });
      forward = layerOver();
    });
    // Closed while it still opens, what catches the presses on it goes with it: a drag from under that took nothing.
    // Its picture that goes back into the button is made by now (useLeaving, above).
    return () => {
      if (node) endPour31(node);
      forward();
    };
  }, [right]);
  const scrim = useArrival('scrim');
  const arriving = useArrival(right ? 'sheet' : 'dialog');
  // Right after the show changed nothing starts to move (engine/show-quiet.ts): its thread is not drawn.
  const [moves] = useState(showQuiet);
  return createPortal(
    <div
      ref={backdrop}
      data-motion={scrim}
      className={cx(
        'fixed inset-0 flex data-[beside-show]:pointer-events-none data-[beside-show]:*:pointer-events-auto',
        onTop ? 'z-50' : 'z-40',
        right ? 'justify-end' : 'items-center justify-center p-4 low:p-1',
      )}
    >
      <Dim31 />
      <div
        ref={panel}
        data-motion={arriving}
        data-still31={moves ? undefined : ''}
        role={role}
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={describedBy}
        tabIndex={-1}
        data-testid={testId}
        className={cx(
          'relative flex flex-col border-line-strong bg-panel text-fg focus:outline-none',
          // The thread it arrives with (layout-dialogs.css) keeps clear of its corners.
          right
            ? 'h-full border-l shadow-drawer'
            : 'max-h-full rounded-xl border shadow-overlay [--thread-inset:var(--radius-xl)]',
          widths[size],
          className,
        )}
      >
        {/* A line of help is 75 letters at most. At 400 % the window is some 200 px high: the title and the buttons, which
            left what is between them no room, then roll with it, and what stands beside something goes under it (alpha.32). */}
        <div className="flex min-h-0 flex-1 flex-col low:block low:overflow-y-auto [&_p]:max-w-[70ch] low:[&_.flex:not(.flex-col)]:flex-wrap low:[&_:is(aside,img,input,button,summary)]:max-w-full">
          <header className="flex shrink-0 items-start gap-3 border-b border-line px-5 py-3 relative">
            <div className="min-w-0 flex-1">
              {/* Never cut: a title naming something long (Delete “…”?, Edit Video: …, a Gmail) wraps onto more
                  lines, so it can always be read whole (alpha.21's fit pass: cut with "…", it could not be read at
                  all). */}
              <h2
                id={titleId}
                className="font-display text-lg leading-snug font-bold break-words text-balance"
              >
                {ownNames(title)}
              </h2>
              {subtitle && (
                <div className="mt-0.5 max-w-[70ch] text-sm text-pretty break-words text-muted">
                  {typeof subtitle === 'string' ? <Words31>{subtitle}</Words31> : subtitle}
                </div>
              )}
            </div>
            {/* The header's buttons centred on the title's first line (alpha.27, the owner's "a lot of UI mis-center":
                at the top of a 32 px button they sat 3.75 px below the title's middle): each box is one title line
                tall, and a taller button spills over it evenly above and below, into the header's padding. */}
            {headerActions && <div className={cx(titleLine, 'gap-2')}>{headerActions}</div>}
            {onClose && closeButton && (
              <div className={titleLine}>
                <IconButton icon={X} label={closeLabel} onClick={onClose} tooltipSide="bottom" />
              </div>
            )}
          </header>
          <div
            ref={body}
            className={cx(
              'min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4 break-words low:overflow-visible!',
              bodyClassName,
            )}
            data-dialog-body=""
            {...(bodyFocusable
              ? {
                  tabIndex: 0,
                  role: 'region',
                  'aria-labelledby': titleId,
                  'data-autofocus': bodyFocusable === 'first' ? '' : undefined,
                }
              : {})}
          >
            {children}
          </div>
          {footer && (
            // One size of key in every foot; what takes something away stands apart from the one beside it.
            <footer
              className="flex shrink-0 flex-wrap items-center justify-end gap-[10px] border-t border-line px-5 py-3 [&_[data-variant=danger]]:ml-2 [&_[data-variant]]:h-9 [&_[data-variant]]:px-4"
              onClickCapture={() => {
                refusal.current?.disconnect();
                if (body.current) refusal.current = refusalInSight31(body.current);
              }}
            >
              {note && (
                <p className="mr-auto min-w-0 flex-1 basis-40 text-sm text-pretty text-muted">{note}</p>
              )}
              {footer}
            </footer>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** What these words do is throw something away: they stand beside a bin. */
const throwsAway = /^(?:Delete|Remove|Clear|Take out|Forget)\b/u;

/**
 * "Remove this?": the question, what will happen, and Cancel (which has the
 * focus, so Enter or Esc never does the harmful thing) next to the action.
 */
export function ConfirmDialog({
  title,
  children,
  confirmLabel,
  confirmVariant = 'danger',
  cancelLabel = 'Cancel',
  forGood = false,
  onConfirm,
  onCancel,
  testId,
}: {
  title: string;
  children: ReactNode;
  confirmLabel: string;
  confirmVariant?: ButtonVariant;
  cancelLabel?: string;
  /** No Undo brings it back: its key is held, not pressed, and says so ("Hold to delete"). */
  forGood?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  testId?: string;
}) {
  const textId = useId();
  return (
    <Dialog
      title={title}
      role="alertdialog"
      size="sm"
      onClose={onCancel}
      closeButton={false}
      describedBy={textId}
      testId={testId}
      footer={
        <>
          <Button data-autofocus onClick={onCancel}>
            {cancelLabel}
          </Button>
          {forGood ? (
            <HoldButton
              to={`${confirmLabel.charAt(0).toLowerCase()}${confirmLabel.slice(1)}`}
              onHeld={onConfirm}
            />
          ) : (
            <Button
              variant={confirmVariant}
              icon={confirmVariant === 'danger' && throwsAway.test(confirmLabel) ? Trash2 : undefined}
              onClick={onConfirm}
            >
              {confirmLabel}
            </Button>
          )}
        </>
      }
    >
      <div id={textId} className="space-y-2 text-sm text-muted">
        {children}
      </div>
    </Dialog>
  );
}
