import type { Icon } from '../drawing/icons';

/** One line of a menu (Menu.tsx draws it). */
export interface MenuEntry {
  label: string;
  onSelect: () => void;
  danger?: boolean;
  icon?: Icon;
  disabled?: boolean;
  kbd?: string;
  /** A line above this entry, starting a new group. */
  separatorBefore?: boolean;
  /**
   * Ticked or not (Session 55): a switch, said as a checkbox, which choosing turns the other way (Part 7: a file's
   * Same volume as the others); or, with `radio`, one of a few choices, ticked when it is the one in use, said as a radio choice
   * (Part 6: a video's When it ends). A tick shows in the icon's place. Left out: an ordinary entry.
   */
  checked?: boolean;
  /** With `checked`: one of a few choices (a radio choice to a screen reader), not a switch. */
  radio?: true;
  /**
   * A short line under its words, saying what it is (Session 56: New's playlist, folder and smart playlist); a screen
   * reader hears it as the entry's description, its name staying its words.
   */
  note?: string;
  /** The choices behind it (alpha.33): choosing it shows them in the menu's place, with the way back first. */
  entries?: readonly MenuEntry[];
  /** With `entries`: what is chosen behind it now, said at its end. */
  now?: string;
}

/** An entry with choices of its own behind it. */
export const menuGroup = (
  label: string,
  icon: Icon,
  entries: readonly MenuEntry[],
  now?: string,
): MenuEntry => ({
  label,
  icon,
  entries,
  ...(now === undefined ? {} : { now }),
  onSelect: () => undefined,
});
