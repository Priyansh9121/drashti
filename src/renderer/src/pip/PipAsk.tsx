import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import type { ReactNode, RefObject } from 'react';
import { PANEL_HELP } from '../../../shared/help/panel-help';
import { Button } from '../ui/buttons/Button';
import { readPersisted } from '../ui/panels/persist';
import { Tooltip } from '../ui/panels/Tooltip';

/*
 * Picture in Picture's ? in its own window's header (the lead, 11 Dec 2026, after the owner's "remove picture in picture
 * from right side. only keep on top."): the window is Picture in Picture's panel now, so its ? is there, as Stream's and
 * Phones' are in their panels' headers. It opens the same Help topic's words (shared/help/panel-help.ts `pip`) in a card under
 * it, as every ? does (help/WhatIsThis.tsx): Got it takes the keyboard, and Got it, Esc or the ? again closes it, the
 * keyboard back on the ?. The window has no manual of its own (its page's bridge has none), so no Open the manual here.
 *
 * Drawn as every ? is, only while the operator's Help switch is on (help/help-store.ts): the switch is remembered in the
 * storage this window shares with the operator window (ui/panels/persist.ts), read as the window opens and followed as it
 * changes there (the storage event) or the window comes forward. Never in Simple Mode, which has no ? of its own.
 */

/** The Help switch's key in the shared storage (help/help-store.ts HELP_KEY). */
const HELP_KEY = 'help.on';

const isBoolean = (v: unknown): v is boolean => typeof v === 'boolean';
const helpOn = (): boolean => readPersisted(HELP_KEY, false, isBoolean);

/** The ? for the window's header, and its card for the window (both null with Help off, and in Simple Mode). */
export function usePipAsk(
  within: RefObject<HTMLElement | null>,
  simple: boolean,
): { button: ReactNode; card: ReactNode } {
  const [helped, setOn] = useState(helpOn);
  const on = helped && !simple;
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState<{ top: number; right: number } | null>(null);
  const id = useId();
  const ask = useRef<HTMLButtonElement>(null);
  const cardEl = useRef<HTMLDivElement>(null);
  const help = PANEL_HELP.pip;

  // The operator's Help switch, as it changes there or when this window comes forward. Turned off with the card open
  // or the keyboard on the ?: the card closes, not to come back with Help, and the keyboard goes on to the window's
  // first choice rather than being lost with the ?.
  useEffect(() => {
    const follow = () => {
      const now = helpOn();
      setOn(now);
      if (now) return;
      const at = document.activeElement;
      const held =
        at !== null && (ask.current?.contains(at) === true || cardEl.current?.contains(at) === true);
      setOpen(false);
      if (held)
        within.current
          ?.querySelector<HTMLElement>('[data-testid="pip-window-kind"] [tabindex="0"]')
          ?.focus({ preventScroll: true });
    };
    window.addEventListener('storage', follow);
    window.addEventListener('focus', follow);
    return () => {
      window.removeEventListener('storage', follow);
      window.removeEventListener('focus', follow);
    };
  }, [within]);

  const shown = on && open;

  // Open: under its ?, its right edge with the ?'s, kept there as the window changes; the keyboard on Got it. A press
  // anywhere else in the window closes it.
  useLayoutEffect(() => {
    const opener = ask.current;
    const card = cardEl.current;
    const room = within.current;
    if (!shown || !opener || !card || !room) return;
    const put = () => {
      const a = opener.getBoundingClientRect();
      const r = room.getBoundingClientRect();
      setPlace({ top: a.bottom - r.top + 6, right: Math.max(8, r.right - a.right) });
    };
    put();
    card.querySelector<HTMLElement>('[data-got-it]')?.focus({ preventScroll: true });
    const pointer = (e: PointerEvent) => {
      const at = e.target;
      if (at instanceof Node && !card.contains(at) && !opener.contains(at)) setOpen(false);
    };
    window.addEventListener('resize', put);
    document.addEventListener('pointerdown', pointer, { capture: true });
    return () => {
      window.removeEventListener('resize', put);
      document.removeEventListener('pointerdown', pointer, { capture: true });
    };
  }, [shown, within]);

  if (!on) return { button: null, card: null };
  const close = () => {
    setOpen(false);
    ask.current?.focus();
  };
  const name = `What is this? ${help.title}`;
  const button = (
    // Its tip says its name, as an icon button's does: not linked, so its name is said once (as WhatIsThis.tsx's).
    <Tooltip content={name} describes={false} side="bottom">
      <button
        ref={ask}
        type="button"
        aria-label={name}
        aria-expanded={shown}
        aria-controls={shown ? id : undefined}
        data-testid="what-is-this-pip"
        data-what-is-this=""
        data-key31="quiet"
        onClick={() => {
          setOpen((o) => !o);
        }}
        className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-field text-xs font-bold text-muted hover:border-muted hover:text-fg"
      >
        ?
      </button>
    </Tooltip>
  );
  const card = shown && (
    <div
      ref={cardEl}
      id={id}
      role="note"
      aria-label={name}
      data-testid="what-is-this"
      data-motion="pop"
      style={{ top: place?.top ?? -9999, right: place?.right ?? 8 }}
      // Over the window's parts (z-30), under its menus and tooltips (z-40 and up), as every card.
      className="absolute z-[35] w-80 max-w-[calc(100vw-16px)] rounded-md border border-line-strong bg-panel-2 px-3 py-2 text-sm text-fg"
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return;
        e.preventDefault();
        close();
      }}
    >
      <p id={`${id}-text`}>{help.text}</p>
      <div className="mt-2 flex justify-end">
        <Button size="sm" data-got-it="" aria-describedby={`${id}-text`} onClick={close}>
          Got it
        </Button>
      </div>
    </div>
  );
  return { button, card };
}
