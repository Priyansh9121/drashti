import type { KeyboardEvent } from 'react';

/*
 * A group of buttons with role="radio" (Session 15, accessibility): one Tab
 * stop, as a radio group has, and the arrow keys (and Home and End) move the
 * choice and the focus together. Only inside dialogs, where the show's own
 * arrow keys do nothing.
 */

/**
 * The group's onKeyDown: choose the next or previous choice with the arrows, and focus it. `element`
 * finds a choice's button when the group also shows choices that cannot be picked (YouTube's qualities
 * above the setting): then the n-th radio is not the n-th choice.
 */
export function radioKeys<T>(
  choices: readonly T[],
  current: T,
  choose: (choice: T) => void,
  element?: (choice: T, group: HTMLElement) => HTMLElement | null,
): (e: KeyboardEvent<HTMLElement>) => void {
  return (e) => {
    const i = Math.max(0, choices.indexOf(current));
    let next = -1;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') next = (i + 1) % choices.length;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') next = (i - 1 + choices.length) % choices.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = choices.length - 1;
    const choice = choices[next];
    if (next < 0 || choice === undefined) return;
    e.preventDefault();
    choose(choice);
    (element
      ? element(choice, e.currentTarget)
      : e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')[next]
    )?.focus();
  };
}

/**
 * The keys of a group whose every choice is written on this computer and told to every window (Appearance's): held down,
 * a key is one choice, not one at each of its repeats, also while the show is live.
 */
export const onePress =
  (keys: (e: KeyboardEvent<HTMLElement>) => void) =>
  (e: KeyboardEvent<HTMLElement>): void => {
    if (e.repeat && /^(?:Arrow|Home$|End$)/u.test(e.key)) e.preventDefault();
    else keys(e);
  };

/** Each choice's tabIndex: the chosen one is the group's Tab stop (the first when none is). */
export const radioTabIndex = (checked: boolean, index: number, anyChecked: boolean): 0 | -1 =>
  checked || (!anyChecked && index === 0) ? 0 : -1;
