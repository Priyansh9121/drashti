import { IconButton } from './Button';
import { cx } from '../drawing/cx';
import type { Icon } from '../drawing/icons';
import { Pencil, Trash2 } from '../drawing/icons';

/** Shown with its row's group under the mouse (Tailwind's `group`). */
const UNDER_ITS_ROW = 'group-hover:visible';

/**
 * Shown with an open playlist's card under the mouse, or itself: never with the deck's slides under it (alpha.28 UI
 * pass, audit middle J2: pointing at any slide of a deck not chosen showed the deck's trash at its name row, often
 * scrolled out of view). The card is its group's button (data-testid="playlist-item"); the trash is the group's span.
 */
export const CARD_UNDER_MOUSE =
  'group-has-[>[data-testid=playlist-item]:hover]:visible group-has-[>span:hover]:visible';
/*
 * Till then such a trash is not laid out at all: every row of a playlist is in the page, and 2,000 unseen buttons, each
 * held to its card's middle, were placed anew at each change (alpha.33).
 */
const PLACED_UNDER_MOUSE = 'group-has-[>[data-testid=playlist-item]:hover]:flex group-has-[>span:hover]:flex';

/*
 * Buttons at the end of a row (Session 26a: "nothing has a visible delete").
 * They show on the chosen row (where they are Tab stops, so the keyboard
 * reaches them) and on the row under the mouse, and always keep their room,
 * so a row never changes size as it is chosen or hovered (a row that changes
 * under the pointer cancels a drag: drag.ts). A list can keep them to its
 * chosen row (`underMouse` false: the playlists' since alpha.27, the owner's
 * 9 Dec answer, "Yes, show only ⋯", where a row not chosen shows its ⋯ alone).
 *
 * The row needs Tailwind's `group` class for the hover.
 */
export function RowAction({
  icon,
  label,
  chosen,
  onPress,
  className,
  testId,
  danger = false,
  underMouse = true,
  menu = false,
  shownWith = UNDER_ITS_ROW,
}: {
  icon: Icon;
  label: string;
  /** The row is the chosen one: shown, and in the Tab order. */
  chosen: boolean;
  /** Given the button pressed (where a menu it opens goes). */
  onPress: (button: HTMLButtonElement) => void;
  className?: string;
  testId: string;
  /** It deletes: red under the mouse. */
  danger?: boolean;
  /** Shown on a row not chosen while the mouse is over it too (the default); false: on the chosen row only. */
  underMouse?: boolean;
  /** It opens a menu (a row's ⋯): said so to a screen reader. */
  menu?: boolean;
  /**
   * What under the mouse shows it, as classes: the row's whole group (the default), or, where the group holds more
   * than the row (a deck's card and its slides), only the row itself: CARD_UNDER_MOUSE.
   */
  shownWith?: string;
}) {
  const placed = chosen || shownWith !== CARD_UNDER_MOUSE ? 'flex' : cx('hidden', PLACED_UNDER_MOUSE);
  return (
    // The place goes on a span of its own: IconButton's tooltip wraps the button in one that is in the flow. Kept to
    // the chosen row, a row not chosen never shows it, so its room takes no pointer either: there the row's name may
    // run under it (the playlists' since alpha.27), and the pointer on the name is the row's, to choose it. It is not
    // drawn there at all (hidden): drawn unseen, it was a control covered by the row's name (a11y-display, 200%).
    <span
      className={cx('shrink-0', placed, !chosen && !underMouse && 'pointer-events-none', className)}
      hidden={!chosen && !underMouse}
    >
      <IconButton
        icon={icon}
        label={label}
        size="sm"
        data-testid={testId}
        aria-haspopup={menu ? 'menu' : undefined}
        // Hover reveals pointer actions; only the chosen row contributes actions to the keyboard circuit.
        tabIndex={chosen ? 0 : -1}
        className={cx(
          'text-muted focus-visible:visible',
          danger ? 'hover:text-danger-fg' : 'hover:text-fg',
          chosen ? 'visible' : underMouse ? cx('invisible', shownWith) : 'invisible',
        )}
        onClick={(e) => {
          // The row's own click (choose, open) must not run too.
          e.stopPropagation();
          // A double click's second click (or a third) does nothing (QA23-ROWDEL-1): its first took the row out,
          // and the row under it, moved up under the pointer, would go too. Enter and Space have no count (0).
          if (e.detail > 1) return;
          onPress(e.currentTarget);
        }}
      />
    </span>
  );
}

/** The trash button: runs exactly what the Delete key does on that row (the same question, the same Undo). */
export function RowDelete({
  label,
  chosen,
  onDelete,
  className,
  underMouse = true,
  shownWith,
}: {
  /** "Delete “Sunday Sabha”", or "Remove “…” from the playlist". */
  label: string;
  chosen: boolean;
  onDelete: () => void;
  className?: string;
  /** As RowAction's. */
  underMouse?: boolean;
  /** As RowAction's. */
  shownWith?: string;
}) {
  return (
    <RowAction
      icon={Trash2}
      label={label}
      chosen={chosen}
      onPress={onDelete}
      className={className}
      testId="row-delete"
      danger
      underMouse={underMouse}
      shownWith={shownWith}
    />
  );
}

/** Rename, beside Delete. */
export function RowRename({
  label,
  chosen,
  onRename,
  className,
  underMouse = true,
}: {
  label: string;
  chosen: boolean;
  onRename: () => void;
  className?: string;
  /** As RowAction's. */
  underMouse?: boolean;
}) {
  return (
    <RowAction
      icon={Pencil}
      label={label}
      chosen={chosen}
      onPress={onRename}
      className={className}
      testId="row-rename"
      underMouse={underMouse}
    />
  );
}
