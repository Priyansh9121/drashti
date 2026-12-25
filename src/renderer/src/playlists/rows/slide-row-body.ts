import type {
  DragEvent as ReactDragEvent,
  FocusEvent as ReactFocusEvent,
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
} from 'react';
import { rowPointer } from './point-ahead';
import type { SlideRowProps } from './SlideRow';

/*
 * What a slide's row draws from (responsiveness, owner's item 7). A parent draws its rows again with new handlers each
 * time (a Next in a playlist of twenty kirtans drew all of its slide rows, about 2,200 parts, for one row's LIVE), and
 * a file menu's spread brings handlers the row never used. The row keeps its own handlers for its whole life, each
 * calling the parent's latest, and its body takes only what it shows, so it draws again only when that changed.
 */

/** The row's handlers, the same functions for its whole life. */
export interface RowHandlers {
  onClick: (e: ReactMouseEvent<HTMLButtonElement>) => void;
  onDoubleClick: () => void;
  onContextMenu: (e: ReactMouseEvent<HTMLButtonElement>) => void;
  onKeyDown: (e: ReactKeyboardEvent<HTMLButtonElement>) => void;
  onDragStart: (e: ReactDragEvent<HTMLButtonElement>) => void;
  onPointerEnter: () => void;
  onPointerLeave: () => void;
  onPointerDown: (e: ReactPointerEvent<HTMLButtonElement>) => void;
  onFocus: (e: ReactFocusEvent<HTMLButtonElement>) => void;
  onBlur: () => void;
}

export type SlideRowBodyProps = Pick<
  SlideRowProps,
  | 'compact'
  | 'number'
  | 'label'
  | 'line'
  | 'at'
  | 'firstOfRun'
  | 'live'
  | 'next'
  | 'found'
  | 'hidden'
  | 'itemId'
  | 'dropLine'
  | 'keyShortcuts'
> & {
  handlers: RowHandlers;
  /** It has a double click, a menu, keys of its own, a drag, a slide it points at: each handler is there only then. */
  opens: boolean;
  menu: boolean;
  keys: boolean;
  drags: boolean;
  points: boolean;
};

/** The body's props, named one by one: never a parent's whole spread. */
export function rowBodyProps(props: SlideRowProps, handlers: RowHandlers): SlideRowBodyProps {
  return {
    ...(props.compact ? { compact: true } : {}),
    number: props.number,
    label: props.label,
    line: props.line,
    at: props.at,
    firstOfRun: props.firstOfRun,
    live: props.live,
    next: props.next,
    found: props.found,
    hidden: props.hidden,
    itemId: props.itemId,
    dropLine: props.dropLine,
    keyShortcuts: props.keyShortcuts,
    handlers,
    opens: props.onDoubleClick !== undefined,
    menu: props.onContextMenu !== undefined,
    keys: props.onKeyDown !== undefined,
    drags: props.onDragStart !== undefined,
    points: props.pointAt !== undefined,
  };
}

const nothing = (): void => undefined;

/**
 * Tests only (the first-mount A/B, row-path-test.ts): alpha.25's row's handlers, made at each draw as that row made
 * them: the parent's own, as given, and the pointer's five closing over this draw's slide. One absent from the parent
 * is never attached (its flag in rowBodyProps is off); `nothing` only fills its place.
 */
export function givenHandlers(props: SlideRowProps): RowHandlers {
  const { pointAt } = props;
  return {
    onClick: props.onClick,
    onDoubleClick: props.onDoubleClick ?? nothing,
    onContextMenu: props.onContextMenu ?? nothing,
    onKeyDown: props.onKeyDown ?? nothing,
    onDragStart: props.onDragStart ?? nothing,
    onPointerEnter: pointAt
      ? () => {
          rowPointer.enter(pointAt);
        }
      : nothing,
    onPointerLeave: pointAt
      ? () => {
          rowPointer.leave();
        }
      : nothing,
    onPointerDown: pointAt
      ? (e) => {
          if (e.button === 0) rowPointer.press(pointAt);
        }
      : nothing,
    onFocus: pointAt
      ? (e) => {
          if (e.currentTarget.matches(':focus-visible')) rowPointer.focus(pointAt);
        }
      : nothing,
    onBlur: pointAt
      ? () => {
          rowPointer.blur();
        }
      : nothing,
  };
}
