import { type KeyboardEvent, useEffect, useRef, useState } from 'react';
import type { SabhaFlow, SabhaFlowStatus } from '../../../shared/sabha-flow';
import { flowLine, statusWords, textLang } from '../../../shared/sabha-flow-lines';
import { Button } from '../ui/Button';
import { cx } from '../ui/cx';
import { Film, MoreHorizontal, Pencil, Plus, Trash2 } from '../ui/icons';
import { isMenuKey, Menu, menuBelow, menuPlace, type MenuEntry, type MenuPlace } from '../ui/Menu';
import { Notice } from '../ui/Notice';
import { RowAction } from '../ui/RowDelete';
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
 * In a narrow column (the list under 15rem: the playlists' least width, as in a 1024-wide window) the three fold into
 * one ⋯, "Actions for item 3", opening that same menu (alpha.27, ui-flows12; the owner's choice for playlist rows):
 * beside three buttons a row's words had ~100 px and broke inside words. It is shown and reached as they are.
 *
 * The three (or the ⋯) keep no room on a row: shown, they go over its end on a backdrop, so a row never changes size
 * under the mouse, and its words have the list's whole width (alpha.27, a-flowrows; docs10: in the left column,
 * ~265 px, beside the three's kept room a row's words had ~150 px and ran to 3 or 4 lines). The chosen row, whose
 * buttons stay shown, keeps their room on its first line only, so none of its words is under them.
 */

/**
 * The chosen row's first line: room for its buttons, which stay shown there (a-flowrows), so none of its words is under
 * them. A float one line tall at the start of its words: only that line is shortened. Their backdrop ends at the row's
 * end (its last button under the flow's Remove: a27-ui-flows) and is 92 px wide beside the three, 32 beside the ⋯; the
 * row's words end 9 px in (its border and px-2), so 88 and 28 px keep them 5 px clear. None on another row: a row under
 * the mouse alone is not moved.
 */
export function ChosenRowRoom({ chosen }: { chosen: boolean }) {
  return chosen ? (
    <span
      aria-hidden="true"
      data-testid="flow-row-room"
      className="float-right h-5 w-7 @[15rem]/flow-rows:w-[5.5rem]"
    />
  ) : null;
}

export type { FlowView } from '../../../shared/sabha-flow-lines';
export { flowViews, statusWords } from '../../../shared/sabha-flow-lines';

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

const plainKey = (e: KeyboardEvent) => !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.repeat;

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
    } else if (e.key === 'F2' && plainKey(e)) {
      e.preventDefault();
      e.stopPropagation();
      edits.onEdit(index);
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && plainKey(e)) {
      e.preventDefault();
      e.stopPropagation();
      removeHere(index);
    }
  };
  return (
    // On the space's line (alpha.27, ui-flows12): the rows' boxes, the PDF's title, Add item and the total start 12 px
    // in, where the heading's icon, the file's name, Back and the tabs start and the playlists' rows do, and the rows'
    // buttons end 12 px in, under Replace… and Remove (the rows' boxes had stood out 4 px either side).
    <div
      ref={box}
      lang={mixed ? undefined : flow.lang}
      className="flex flex-col gap-2 px-3 py-2"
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
      {/* Its width, for the rows' buttons: three from 15rem, else one ⋯ (the list is ~192 px in a 1024-wide window, the
          playlists' least column, and ~272 px in their first one, 300). */}
      <ol aria-label="Sabha flow items" className="@container/flow-rows flex flex-col gap-0.5">
        {flow.items.map((item, i) => {
          const line = flowLine(flow, i, 'full');
          if (!line) return null;
          const isNow = i === now;
          return (
            <li
              key={`${String(i)}-${item.no}`}
              data-index={i}
              className={edits ? 'group relative flex min-w-0 items-start' : undefined}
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
                aria-current={isNow ? 'step' : undefined}
                onClick={() => {
                  onPick(i);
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
                className={cx(
                  'flex w-full min-w-0 items-start gap-1.5 rounded-sm border px-2 py-1 text-left text-sm break-words',
                  isNow
                    ? 'border-accent bg-accent/15 font-bold text-fg'
                    : 'border-transparent text-fg hover:bg-panel-2',
                )}
              >
                {/* On the first line's middle (alpha.27, ui-flows12): 3 px down its 20 px (was 2, 1 px high). */}
                {line.video && <Film size={14} aria-hidden="true" className="mt-[3px] shrink-0 text-muted" />}
                <span className="min-w-0 flex-1">
                  {edits && <ChosenRowRoom chosen={focused === i} />}
                  <FlowLineWords line={line} lang={partsLang} />
                </span>
              </button>
              {/* Each 28 px button on the row's first line's middle (alpha.27, ui-flows12): the line's middle is 15 px down
                  the row (its border and py-1, then half its 20 px), so 1 px down (mt-0.5 had them 1 px low). From
                  15rem the three; under it, the ⋯ alone (display none takes the others out of the Tab order too).
                  Over the row's end, with no room of their own (a-flowrows): on a backdrop, drawn with their buttons
                  (under the mouse, or on the chosen row). */}
              {edits && (
                <>
                  <span
                    className={cx(
                      'absolute top-px right-0 hidden gap-0.5 rounded-sm bg-panel-2 pl-1 @[15rem]/flow-rows:flex',
                      focused === i ? 'visible' : 'invisible group-hover:visible',
                    )}
                  >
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
                    className={cx(
                      'absolute top-px right-0 rounded-sm bg-panel-2 pl-1 @[15rem]/flow-rows:hidden',
                      focused === i ? 'visible' : 'invisible group-hover:visible',
                    )}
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
