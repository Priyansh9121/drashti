import type {
  DragEvent as ReactDragEvent,
  FocusEvent as ReactFocusEvent,
  KeyboardEvent as ReactKeyboardEvent,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
} from 'react';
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
  | 'number'
  | 'label'
  | 'line'
  | 'at'
  | 'firstOfRun'
  | 'live'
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
    number: props.number,
    label: props.label,
    line: props.line,
    at: props.at,
    firstOfRun: props.firstOfRun,
    live: props.live,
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
