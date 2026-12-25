import { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import type { SabhaFlow, SabhaFlowStatus } from '../../../shared/sabha-flow/sabha-flow';
import { flowLine, statusWords, textLang } from '../../../shared/sabha-flow/sabha-flow-lines';
import { Button } from '../ui/buttons/Button';
import { cx } from '../ui/drawing/cx';
import { Film, MoreHorizontal, Pencil, Plus, Trash2 } from '../ui/drawing/icons';
import { isMenuKey, Menu, menuBelow, menuPlace, type MenuEntry, type MenuPlace } from '../ui/dialogs/Menu';
import { Notice } from '../ui/dialogs/Notice';
import { RowAction } from '../ui/buttons/RowDelete';
import { FlowLineWords } from './FlowNowNext';
import { keepInSight } from './keep-in-sight';

/*
 * The Sabha flow panel's views (alpha.23, QA23-FLOW-1 and QA23-FLOW-2), drawn from the flow alone so a test can draw
 * them: the read list (each numbered item as "1 · Program · Details · Duration · Presenter", a merged cell on each row
 * it covers, the total at the bottom, in the PDF's own language) and the plain words for a PDF Drashti could not read
 * (then only its page is shown); Now and Next up, with Back and Next, are FlowNowNext.tsx's. Operator window only:
 * nothing here reaches a screen or the stream. Shown as text, never spoken.
 *
 * In Pro Mode the list is the operator's to change (alpha.27, flowedit10; never the PDF): each row has Edit (its
 * pencil), Add item below (+) and Remove (its trash), as a playlist row's buttons are, shown on the row under the mouse
 * and on the row with the keyboard (where they are Tab stops); its right-click menu has Edit…, Add item above…, Add item
 * below… and Remove. From the keyboard, on a row: F2 edits it, Delete or Backspace removes it (Undo puts it back),
 * Shift+F10 or the Menu key opens its menu. Add item, under the list, adds one at the end.
 *
 * In a narrow column (the list under 20rem: the left column as it is in every window, ~192 px at 1024 and ~265-272 px
 * from 1280 to 1920) the three fold into one ⋯, "Actions for item 3", opening that same menu (alpha.27, ui-flows12;
 * the owner's choice for playlist rows): beside three buttons a row's words had ~100 px and broke inside words, and in
 * the left column ~150 px and ran to 3 or 4 lines (docs10; a-flowrows moved the fold from 15rem). It is shown and
 * reached as they are, and keeps its room, as the playlists' ⋯ does: nothing lies over a row's words.
 */

export type { FlowView } from '../../../shared/sabha-flow/sabha-flow-lines';
export { flowViews, statusWords } from '../../../shared/sabha-flow/sabha-flow-lines';

export function FlowStatusNotice({
  status,
  tooMuchText,
}: {
  status: SabhaFlowStatus;
  tooMuchText?: boolean;
}) {
  const words = statusWords(status, tooMuchText === true);
  if (words === null) return null;
  return (
    <Notice tone="info" compact data-testid="flow-status">
      {words}
    </Notice>
  );
}

/** The list's changes (Pro Mode's): what a row's Edit, Remove and Add ask for. */
export interface FlowListEdits {
  onEdit: (index: number) => void;
  /** Add an item at `at` (0 to the list's length): before the item there, or at the end. */
  onAdd: (at: number) => void;
  onRemove: (index: number) => void;
  /** Whether another item fits (SABHA_FLOW_LIMITS.maxItems). */
  canAdd: boolean;
}

/** A row's menu: Edit…, Add item above…, Add item below…, Remove. */
export function rowMenu(edits: FlowListEdits, index: number): MenuEntry[] {
  return [
    { label: 'Edit…', icon: Pencil, kbd: 'F2', onSelect: () => edits.onEdit(index) },
    {
      label: 'Add item above…',
      icon: Plus,
      disabled: !edits.canAdd,
      onSelect: () => edits.onAdd(index),
    },
    {
      label: 'Add item below…',
      icon: Plus,
      disabled: !edits.canAdd,
      onSelect: () => edits.onAdd(index + 1),
    },
    { label: 'Remove', danger: true, separatorBefore: true, onSelect: () => edits.onRemove(index) },
  ];
}

interface RowKey {
  key: string;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  repeat: boolean;
}
const plainKey = (e: RowKey) => !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.repeat;

/**
 * What a key does on a flow row in Pro Mode, or null: left to the window's keys. F2 edits the row only where the
 * keyboard put the focus on it (Tab, or the page moving it there). On a row a pointer pressed (`pressed`), F2 stays the
 * show's Clear slide, as useKeymap leaves a show key to the show on a button a click focused: a click marks the row
 * Now, and the F2 after it must clear the slide on the screens, never open a dialog over the show (bh-review, 16 Dec).
 */
export function rowKey(e: RowKey, pressed: boolean): 'edit' | 'remove' | null {
  if (!plainKey(e)) return null;
  if (e.key === 'F2') return pressed ? null : 'edit';
  if (e.key === 'Delete' || e.key === 'Backspace') return 'remove';
  return null;
}

/**
 * The read list: the title and subtitle, each item as a row (a click marks it Now), and the total at the bottom. With
 * `edits` (Pro Mode), each row can be edited or removed, and items added.
 */
export function FlowReadList({
  flow,
  now,
  onPick,
  edits,
}: {
  flow: SabhaFlow;
  now: number | null;
  onPick: (index: number) => void;
  edits?: FlowListEdits;
}) {
  const mixed = flow.lang === 'mixed';
  // The PDF's language on the whole list; in a mixed one, on each part.
  const partsLang = mixed ? flow.lang : undefined;
  const langOf = (text: string) => (mixed ? textLang(text, flow.lang) : undefined);
  // Now kept in sight as Back and Next move it, by the list's own scrolling box alone (keep-in-sight.ts): the nearest
  // way, never a jump, and never the panel around it.
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = box.current?.querySelector<HTMLElement>('[aria-current="step"]');
    const scroller = box.current?.parentElement;
    if (row && scroller) keepInSight(scroller, row);
  }, [now]);
  // The row with the keyboard: its buttons (or its ⋯) are Tab stops (a playlist row's chosen one).
  const [focused, setFocused] = useState<number | null>(null);
  const [menu, setMenu] = useState<{
    index: number;
    label: string;
    at: MenuPlace;
    entries: MenuEntry[];
  } | null>(null);
  // A row removed from the keyboard or its menu: the keyboard goes to the row now in its place (or the last, or Add
  // item), once the shorter list is drawn. A removal refused leaves the keyboard where it is.
  const refocus = useRef<{ at: number; count: number } | null>(null);
  // The row a pointer pressed, while it keeps that focus (rowKey: F2 there is Clear slide's).
  const pressed = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    const asked = refocus.current;
    if (asked === null) return;
    refocus.current = null;
    if (flow.items.length >= asked.count) return;
    const rows = box.current?.querySelectorAll<HTMLElement>('[data-testid="flow-row"]');
    if (rows && rows.length > 0) rows[Math.min(asked.at, rows.length - 1)]?.focus();
    else box.current?.querySelector<HTMLElement>('[data-testid="flow-add-item"]')?.focus();
  }, [flow]);
  // A removal from a row (its trash, its key, its menu): the keyboard then goes to the row in its place.
  const removeHere = (i: number) => {
    if (!edits) return;
    refocus.current = { at: i, count: flow.items.length };
    edits.onRemove(i);
  };
  // A row's menu, opened by a right-click or its key.
  const openMenu = (index: number, at: MenuPlace) => {
    if (!edits) return;
    setMenu({
      index,
      label: `Item ${flow.items[index]?.no ?? ''}`,
      at,
      entries: rowMenu({ ...edits, onRemove: removeHere }, index),
    });
  };
  const rowKeys = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (!edits) return;
    if (isMenuKey(e)) {
      e.preventDefault();
      e.stopPropagation();
      openMenu(index, menuBelow(e.currentTarget));
      return;
    }
    const does = rowKey(e, pressed.current === e.currentTarget);
    if (does === null) return;
    e.preventDefault();
    e.stopPropagation();
    if (does === 'edit') edits.onEdit(index);
    else removeHere(index);
  };
  return (
    // On the space's line (alpha.27, ui-flows12): the rows' boxes, the PDF's title, Add item and the total start 6 px
    // in, where the heading's icon, the file's name, Back and the tabs start, and the rows' buttons end 6 px in, under
    // Replace… and Remove (the rows' boxes had stood out 4 px either side). 6 px since alpha.28 (12 before): the left
    // column's even 24 px start left the list 244 px at its default 316, and a row ran to a third line there; at 6 the
    // Sabha flow's edges are 30 px, as even as the playlists' 32 (the owner's A2, 12 Dec 2026: "Yes, A2").
    <div
      ref={box}
      lang={mixed ? undefined : flow.lang}
      className="flex flex-col gap-2 px-1.5 py-2"
      data-testid="flow-read-list"
    >
      {(flow.title !== undefined || flow.subtitle !== undefined) && (
        <div>
          {flow.title !== undefined && (
            <p className="text-sm font-bold break-words" lang={langOf(flow.title)}>
              {flow.title}
            </p>
          )}
          {flow.subtitle !== undefined && (
            <p className="text-xs break-words text-muted" lang={langOf(flow.subtitle)}>
              {flow.subtitle}
            </p>
          )}
        </div>
      )}
      {/* Its width, for the rows' buttons: three from 20rem, else one ⋯ (the list is ~192 px in a 1024-wide window, the
          playlists' least column, and ~265-272 px in their first one, 300, so the ⋯ there too; the three from a
          column ~350 px wide). */}
      <ol
        aria-label="Sabha flow items"
        data-follow31=""
        className="@container/flow-rows flex flex-col gap-0.5"
      >
        {flow.items.map((item, i) => {
          const line = flowLine(flow, i, 'full');
          if (!line) return null;
          const isNow = i === now;
          return (
            <li
              key={`${String(i)}-${item.no}`}
              data-index={i}
              className={edits ? 'group flex min-w-0 items-start gap-0.5' : undefined}
              onFocus={
                edits
                  ? () => {
                      setFocused(i);
                    }
                  : undefined
              }
              onBlur={
                edits
                  ? (e) => {
                      // Into its own menu (its ⋯, a right-click, Shift+F10): the row keeps its buttons, so the menu
                      // can give the keyboard back to the ⋯ that opened it (a hidden button takes no focus).
                      if (e.relatedTarget instanceof Element && e.relatedTarget.closest('[role="menu"]'))
                        return;
                      if (!e.currentTarget.contains(e.relatedTarget)) setFocused((f) => (f === i ? null : f));
                    }
                  : undefined
              }
            >
              <button
                type="button"
                data-testid="flow-row"
                // Two lines at most (alpha.29's narrower left column, the lead's ruling for sabha-flow-edit:296): a row
                // cut short there has its whole words here.
                title={[line.no, ...line.parts].join(' · ')}
                aria-current={isNow ? 'step' : undefined}
                onClick={() => {
                  onPick(i);
                }}
                onPointerDown={(e) => {
                  pressed.current = e.currentTarget;
                }}
                onBlur={(e) => {
                  // Not as the window loses the focus (K26): Cmd+Tab to the stream or the chat, or another Drashti
                  // window, blurs it too, and on the way back the same row has the keyboard again, still pressed.
                  if (pressed.current === e.currentTarget && document.hasFocus()) pressed.current = null;
                }}
                onKeyDown={
                  edits
                    ? (e) => {
                        rowKeys(e, i);
                      }
                    : undefined
                }
                onContextMenu={
                  edits
                    ? (e) => {
                        e.preventDefault();
                        openMenu(i, menuPlace(e));
                      }
                    : undefined
                }
                // One radius with every row in the column (alpha.28 UI P2, left audit B1), a press (C1), and one weight
                // for every row: Now is its accent edge, fill and 3 px tick, never bold, so the list never reflows as
                // Now moves on Back or Next mid-sabha (D3: bold made a long item a line longer).
                className={cx(
                  'flex min-w-0 items-start gap-1.5 rounded-md border px-2 py-1 text-left text-sm break-words',
                  edits ? 'flex-1' : 'w-full',
                  isNow
                    ? 'border-accent bg-accent/15 text-fg shadow-[inset_3px_0_0_var(--color-accent)]'
                    : // P0's row look (d-row: the Layout's hover field and rail), and a press, colour only.
                      'd-row border-transparent text-fg hover:bg-panel-2 active:bg-[var(--d-press,var(--color-panel-3))]',
                )}
              >
                {/* On the first line's middle (alpha.27, ui-flows12): 3 px down its 20 px (was 2, 1 px high). */}
                {line.video && <Film size={14} aria-hidden="true" className="mt-[3px] shrink-0 text-muted" />}
                <span className="line-clamp-2 min-w-0 flex-1">
                  <FlowLineWords line={line} lang={partsLang} />
                </span>
              </button>
              {/* Each 28 px button on the row's first line's middle (alpha.27, ui-flows12): the line's middle is 15 px down
                  the row (its border and py-1, then half its 20 px), so 1 px down (mt-0.5 had them 1 px low). From
                  20rem the three; under it, the ⋯ alone (display none takes the others out of the Tab order too). */}
              {edits && (
                <>
                  <span className="mt-px hidden shrink-0 gap-0.5 @[20rem]/flow-rows:flex">
                    <RowAction
                      icon={Pencil}
                      label={`Edit item ${item.no}…`}
                      chosen={focused === i}
                      onPress={() => {
                        edits.onEdit(i);
                      }}
                      testId="flow-row-edit"
                    />
                    <RowAction
                      icon={Plus}
                      label={
                        edits.canAdd
                          ? `Add an item after item ${item.no}…`
                          : 'The Sabha flow is full: remove an item first'
                      }
                      chosen={focused === i}
                      onPress={() => {
                        if (edits.canAdd) edits.onAdd(i + 1);
                      }}
                      testId="flow-row-add"
                    />
                    <RowAction
                      icon={Trash2}
                      label={`Remove item ${item.no}`}
                      chosen={focused === i}
                      onPress={() => {
                        removeHere(i);
                      }}
                      testId="flow-row-remove"
                      danger
                    />
                  </span>
                  <RowAction
                    icon={MoreHorizontal}
                    label={`Actions for item ${item.no}`}
                    chosen={focused === i}
                    onPress={(button) => {
                      openMenu(i, menuBelow(button));
                    }}
                    testId="flow-row-more"
                    className="mt-px @[20rem]/flow-rows:hidden"
                    menu
                  />
                </>
              )}
            </li>
          );
        })}
      </ol>
      {edits && (
        <div className="flex">
          <Button
            size="sm"
            variant="ghost"
            icon={Plus}
            data-testid="flow-add-item"
            disabled={!edits.canAdd}
            onClick={() => {
              edits.onAdd(flow.items.length);
            }}
          >
            Add item
          </Button>
        </div>
      )}
      {edits && menu && (
        <Menu
          at={menu.at}
          label={menu.label}
          entries={menu.entries}
          onClose={() => {
            const at = menu.index;
            setMenu(null);
            // Once the menu has given the keyboard back: the row's buttons go if it went elsewhere (a click outside).
            requestAnimationFrame(() => {
              const row = box.current?.querySelector(`li[data-index="${String(at)}"]`);
              if (!row?.contains(document.activeElement)) setFocused((f) => (f === at ? null : f));
            });
          }}
        />
      )}
      {flow.total !== undefined && (
        <p
          data-testid="flow-total"
          className="border-t border-line pt-2 text-sm font-bold break-words"
          lang={langOf(flow.total)}
        >
          {flow.total}
        </p>
      )}
    </div>
  );
}
