import { FOLLOW } from '../../../shared/appearance/appearances';

/*
 * D-02, the band's sweep as the Layout or the appearance changes (operator-bindings.ts): one start per change.
 *
 * One Layout change writes the attributes the sweep listens for more than once. The preload draws the new look on
 * <html> (data-arrangement, and in Lively data-band-sweep's next turn, in one batch), the arrangement grid takes the
 * same Layout a commit later (its own data-arrangement), and every draw writes data-arrangement again, changed or not.
 * Each write started the sweep again, replacing the one before: sc-opmo saw three starts in Bold (at 0, 3 and 122 ms)
 * and two in Calm for one change, and only the last ran to its end. So a change is a new look drawn on <html> (its
 * Layout, appearance, base, the window's look or the preload's sweep turn), counted at every write whether a sweep
 * follows or not, and a block is swept once for each change: a block the change had not reached yet (a new one, or one
 * that was hidden) is swept as it comes, and a draw that changes nothing sweeps nothing.
 */

/** The look a sweep belongs to, as <html>'s own attributes say it (its dataset). */
export function bandSweepLook(data: Readonly<Record<string, string | undefined>>): string {
  return [data['arrangement'], data['appearance'], data['base'], data['windowLook'], data['bandSweep']]
    .map((part) => part ?? '')
    .join('|');
}

/**
 * The changes of look since `drawnFirst` (the look when the binding began), and the change each host was last swept
 * for: `drawn` at every write, `due` while a host has not been swept for the latest change, `swept` once it has, and
 * `passed` where no sweep may start for it (Off or Reduced, or a change the keyboard made): a later draw that changes
 * nothing then starts none for it either.
 */
export function sweepOncePerChange<Host extends object>(
  drawnFirst: string,
): {
  drawn: (look: string) => void;
  due: (host: Host) => boolean;
  swept: (host: Host) => void;
  passed: () => void;
} {
  let look = drawnFirst;
  let change = 0;
  let settled = 0;
  const last = new WeakMap<Host, number>();
  return {
    drawn: (now) => {
      if (now === look) return;
      look = now;
      change++;
    },
    due: (host) => change > settled && last.get(host) !== change,
    swept: (host) => {
      last.set(host, change);
    },
    passed: () => {
      settled = change;
    },
  };
}

/*
 * Whose change it was (the lead's design B for D-02, 16 Dec). A change sweeps only where the pointer's press made it,
 * and the write it starts may land late: a Layout's choice goes to Main, which keeps it and tells every window, and only
 * then is <html> drawn. sc-opmo's probe held that write 600 and 900 ms on a Mac, as an older Intel Mac can, and the
 * sweep was skipped, its cause read from a gesture 500 ms old at most. So the press itself is the token: what it is to
 * write on <html>, and what <html> had as it was pressed. A change of look is the pointer's where <html> lands on that
 * very value, however long the write took, and no other change is:
 * - <html> landing on any other value drops the press, so a stale press never sweeps a later write of the same value;
 * - the next choice pressed replaces it, and a choice made by the keyboard or one that names no value sweeps nothing
 *   (Follow the computer: the appearance it draws is the computer's, said only once it is chosen);
 * - the choice failing, or its window closing, drops it (operator-bindings.ts, from the window's own DOM);
 * - a press is the choice as it is let go on its card, where the card's click chooses it and its write starts
 *   (choiceCause; sc-review-2's L2 and L3, the lead's fix, 16 Dec): a press let go off its card or cancelled chooses
 *   nothing, and the press before it still waits for its own write; a press not with the primary button (a right-click)
 *   makes none;
 * - a press not landed within PRESS_CEILING_MS of being let go is dropped (sc-maxgpu's review, the lead's fix, 16 Dec):
 *   a held write took 600 to 900 ms, and a press the write never came for (the menu's own choice of that value later)
 *   is no one's. The count starts as the press is let go, never as it went down: a card held 2 s before its click, and
 *   its write 900 ms late, still sweeps.
 * The press is used up by the write it lands on: that write sweeps the blocks shown then, and every later write of the
 * same look (the grid's own, and a draw that changes nothing minutes later: the window shown again, the chip or Motion
 * told) is not the pointer's, so a block not shown as the press landed is passed, never swept later.
 */

/** How long a press waits for the write it started (the lead's ceiling, 16 Dec): a held write's 600–900 ms, with margin. */
export const PRESS_CEILING_MS = 3_000;

/** The attribute on <html> a choice writes: a Layout's (data-arrangement) or an appearance's (data-appearance). */
export type ChoiceKey = 'arrangement' | 'appearance';

/** A pressed choice: the value it is to write on <html>, and the value <html> had as it was pressed. */
export interface PressedChoice {
  key: ChoiceKey;
  expect: string;
  from: string;
}

/**
 * What a press on a choice is to write: its Layout (a card's data-arrangement-choice) or its appearance (data-choice),
 * where that differs from <html>'s now. Null for a choice that writes nothing a write can be matched to: the chosen one,
 * Follow the computer, or a card with no value.
 */
export function pressedChoice(
  card: { layout: string | null; appearance: string | null },
  data: Readonly<Record<string, string | undefined>>,
): PressedChoice | null {
  const choice: { key: ChoiceKey; expect: string } | null =
    card.layout !== null && card.layout !== ''
      ? { key: 'arrangement', expect: card.layout }
      : card.appearance !== null && card.appearance !== '' && card.appearance !== FOLLOW
        ? { key: 'appearance', expect: card.appearance }
        : null;
  if (!choice) return null;
  const from = data[choice.key] ?? '';
  return choice.expect === from ? null : { ...choice, from };
}

/**
 * Each change of look's cause, from the choice pressed before it: `pressed` as a choice is pressed (null for one that
 * sweeps nothing), `dropped` as its choice fails, its window closes or its press chooses nothing, and `drawn` at every
 * write with <html>'s look and attributes, true for the one write a press lands on (`clock` in ms, the page's).
 */
export function causeByChoice(
  drawnFirst: string,
  clock: () => number = () => performance.now(),
): {
  pressed: (choice: PressedChoice | null) => void;
  dropped: () => void;
  pending: () => boolean;
  drawn: (look: string, data: Readonly<Record<string, string | undefined>>) => boolean;
} {
  let look = drawnFirst;
  let started: PressedChoice | null = null;
  let pressedAt = 0;
  /** The press still waiting for its write: none once PRESS_CEILING_MS has passed. */
  const waiting = () => {
    if (started && clock() - pressedAt > PRESS_CEILING_MS) started = null;
    return started;
  };
  return {
    pressed: (choice) => {
      started = choice;
      pressedAt = clock();
    },
    dropped: () => {
      started = null;
    },
    pending: () => waiting() !== null,
    drawn: (now, data) => {
      if (now === look) return false;
      look = now;
      const choice = waiting();
      if (!choice) return false;
      const value = data[choice.key] ?? '';
      if (value === choice.expect || value !== choice.from) started = null;
      return value === choice.expect;
    },
  };
}

/** A Layout's card, or an appearance's, in the Appearance window (D-02's cause). */
const CHOICE_CARD = '[data-arrangement-choice], [data-testid="appearance-choice"][data-choice]';
const APPEARANCE_WINDOW = '[data-testid="appearance-dialog"]';
const APPEARANCE_PROBLEM = '[data-testid="appearance-problem"]';
/** The keys that choose a card: its group's arrows, Home and End (ui/radio.ts), and Enter and Space on the card. */
const CHOOSING_KEYS = new Set([
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Home',
  'End',
  'Enter',
  ' ',
]);

/** The parts of an element D-02's cause reads: the page's in operator-bindings.ts, the tests' own. */
export interface ChoiceNode {
  closest(selector: string): ChoiceNode | null;
  querySelector(selector: string): ChoiceNode | null;
  getAttribute(name: string): string | null;
  readonly isConnected: boolean;
  readonly textContent: string | null;
}

/**
 * D-02's cause in the page (operator-bindings.ts): the choices pressed in the Appearance window, by the pointer and by
 * the keys, matched to the writes on <html> (`data`, its live dataset) by causeByChoice, with the window each was
 * pressed in and that window's notice then. `drawn` at each write says whether it sweeps. A pointer's press is its
 * primary button's (a mouse's left, a touch or a pen's tip: button 0), and it chooses as it is let go on its card
 * (`pointerUp` with the element under the pointer there): the card's click chooses it then, and its write starts.
 */
export function choiceCause(
  data: Readonly<Record<string, string | undefined>>,
  clock: () => number = () => performance.now(),
): {
  pointerDown: (element: ChoiceNode, button: number) => void;
  pointerUp: (element: ChoiceNode | null, cancelled: boolean) => void;
  key: (element: ChoiceNode, key: string) => void;
  changed: () => void;
  drawn: (look: string) => boolean;
} {
  const cause = causeByChoice(bandSweepLook(data), clock);
  /** The card a pointer's primary press is on, until it is let go. */
  let held: ChoiceNode | null = null;
  let shownIn: { dialog: ChoiceNode | null; problem: ChoiceNode | null; said: string | null } = {
    dialog: null,
    problem: null,
    said: null,
  };
  /**
   * A Layout's or an appearance's card chosen: by the pointer, the write it starts on <html> is the pointer's when it
   * lands; by a key, it replaces any press before it and sweeps nothing, as a keyboard's choice.
   */
  const chosen = (card: ChoiceNode, pointer: boolean) => {
    const dialog = card.closest(APPEARANCE_WINDOW);
    const problem = dialog?.querySelector(APPEARANCE_PROBLEM) ?? null;
    shownIn = { dialog, problem, said: problem?.textContent ?? null };
    cause.pressed(
      pointer
        ? pressedChoice(
            {
              layout: card.getAttribute('data-arrangement-choice'),
              appearance: card.getAttribute('data-choice'),
            },
            data,
          )
        : null,
    );
  };
  return {
    pointerDown: (element, button) => {
      held = button === 0 ? element.closest(CHOICE_CARD) : null;
    },
    // The choice is made as the press is let go on its card, not as it went down (sc-review-2's L2 and L3, the lead's
    // fix, 16 Dec): the 3 s a press waits for its write count from there, a card held 2 s before its click included,
    // and a press let go off its card or cancelled chooses nothing, leaving the press before it waiting for its write.
    pointerUp: (element, cancelled) => {
      if (held && !cancelled && element?.closest(CHOICE_CARD) === held) chosen(held, true);
      held = null;
    },
    key: (element, key) => {
      const card = CHOOSING_KEYS.has(key) ? element.closest(CHOICE_CARD) : null;
      if (card) chosen(card, false);
    },
    /** A pressed choice that failed (its window says a new problem) or whose window closed is no one's write. */
    changed: () => {
      if (!cause.pending()) return;
      const { dialog, problem, said } = shownIn;
      const now = dialog?.querySelector(APPEARANCE_PROBLEM) ?? null;
      if ((dialog && !dialog.isConnected) || (now && (now !== problem || now.textContent !== said)))
        cause.dropped();
    },
    drawn: (look) => cause.drawn(look, data),
  };
}
