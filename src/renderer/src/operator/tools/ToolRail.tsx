import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { ToolRailPlacement } from './tool-dock-navigation';
import {
  pointerMarkStays,
  toolbarTakes,
  toolChipCaption,
  toolRailKey,
  toolRailPartition,
} from './tool-rail-layout';
import { useTopBarFolds } from '../top-bar/top-bar-fold';
import { ChevronDown } from '../../ui/drawing/icons';
import './tool-rail-placement.css';
import './tool-pill.css';
import type { ComponentPropsWithRef, KeyboardEvent, ReactNode } from 'react';
import { REPORT_PRIVATE_ATTR } from '../../../../shared/help/report-private';
import { Button } from '../../ui/buttons/Button';
import { ToolIdentityIcon } from '../../ui/drawing/Identity';
import { GOLD_BAR } from '../../ui/drawing/signature';
import { toolIdentityStyle } from '../../ui/drawing/identity-colours';
import { isQuietFocus } from '../../ui/dialogs/quiet-focus';
import { Tooltip } from '../../ui/panels/Tooltip';
import type { RovingToolKey, ToolId } from './tool-dock-state';
import { nextRovingTool } from './tool-dock-state';
import type { ToolDockStatus } from './tool-dock-status';
import { TOOL_BY_ID, TOOL_GROUPS } from '../live/live-tools';
import { ToolStatusMark, useToolStatuses } from './ToolDockStatus';
import { ToolWords } from './ToolWords';
import { TOOL_BAR_ROWS, TOOL_GRID, TOOL_PANEL_ROW, toolGridVars } from './tool-accordion';

/*
 * The Tools under LIVE (alpha.28, Direction A, ui29 P4): named buttons in a grid, 2 a row below 1360 px wide and 1 a
 * row above (and in a live column dragged too narrow for two names: below), one toolbar with one Tab stop (roving, the arrow keys, Home and End). They never scroll on their own: the
 * dock's one box holds them and the open tool's panel (ToolDock), so alpha.27's rail steps went with the icon rail
 * (P4d, the owner's yes of 10 Dec). Each shows its own status (P4c, ToolStatusMark), where alpha.27's line of rooms
 * above the tools showed it. The open tool's panel (the drawer, ToolDock's) lies right under its own button's row, the
 * buttons after it moved down (the owner, 11 Dec 2026: "Right under its button"; tool-accordion.ts): the drawer is the
 * grid's, after the toolbar, never in it.
 */

export interface ToolRailProps {
  eligible: readonly ToolId[];
  selected: ToolId | null;
  statuses?: readonly ToolDockStatus[];
  roving: ToolId;
  bodyId: (id: ToolId) => string;
  onFocusTool: (id: ToolId) => void;
  onSelect: (id: ToolId) => void;
  registerTrigger: (id: ToolId, node: HTMLButtonElement | null) => void;
  drawer?: ReactNode;
  placement?: ToolRailPlacement;
  compact?: boolean;
}

/** One renderer per dock; omission preserves the existing accordion and its geometry. */
export function ToolRail(props: ToolRailProps) {
  return props.placement ? (
    <PlacedToolRail {...props} placement={props.placement} />
  ) : (
    <LegacyToolRail {...props} />
  );
}

function LegacyToolRail({
  eligible,
  selected,
  statuses,
  roving,
  bodyId,
  onFocusTool,
  onSelect,
  registerTrigger,
  drawer,
}: {
  eligible: readonly ToolId[];
  selected: ToolId | null;
  /** What runs, if given (a test's); else the window's own, read here so only the tools redraw as it changes. */
  statuses?: readonly ToolDockStatus[];
  roving: ToolId;
  bodyId: (id: ToolId) => string;
  onFocusTool: (id: ToolId) => void;
  onSelect: (id: ToolId) => void;
  registerTrigger: (id: ToolId, node: HTMLButtonElement | null) => void;
  /** The drawer (ToolDock's): laid in the grid's row after the open tool's (tool-accordion.ts TOOL_PANEL_ROW). */
  drawer?: ReactNode;
}) {
  const triggers = useRef(new Map<ToolId, HTMLButtonElement>());
  // Each running tool's status, shown in its own button (alpha.28, ui29 P4c), read here and not in the dock, so a change
  // of what runs redraws the tools alone, never the open tool's body (as alpha.27's line of rooms did).
  const running = useToolStatuses(eligible, statuses);
  const byTool = new Map(running.map((status) => [status.toolId, status]));
  // A tool reached by the keys comes into view in the dock's box (the only one that scrolls round it).
  const reveal = (button: HTMLButtonElement) => {
    button.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };
  const keys = (event: KeyboardEvent<HTMLDivElement>) => {
    if (
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      event.repeat ||
      event.nativeEvent.isComposing
    )
      return;
    const key = event.key;
    if (!['ArrowUp', 'ArrowDown', 'Home', 'End'].includes(key)) return;
    const from = eligible.find((id) => triggers.current.get(id) === event.target);
    if (!from) return;
    const next = nextRovingTool(eligible, from, key as RovingToolKey);
    if (!next) return;
    event.preventDefault();
    event.stopPropagation();
    onFocusTool(next);
    const button = triggers.current.get(next);
    button?.focus({ preventScroll: true });
    if (button) reveal(button);
  };
  return (
    // Two a row only where every name keeps its words beside its status mark (alpha.28, a28-e2e-base): each button's
    // icon and padding take 36 px, the longest name ("Picture in Picture") 98 and the mark 20, so 154 a button and a
    // box (the tools' box, ToolDock) of 336 px (21rem), or of 320 (20rem) with the grid's insets at 4 px (TOOL_GRID):
    // classic scrollbars beside the box (Windows', CI's Mac VM's) leave it 322 to 336 px at the column's default of 380
    // (rehearsal 2's CI Mac, a28-ui-tools :20). The live column's defaults (364, 380 and 420) keep two a row; one
    // dragged narrower (to its least, 300) has one a row, where two left Picture in Picture's name 88 px of its 98.
    // The grid in the tools' box (ToolDock's @container/tools): the toolbar, then the drawer in the row after the open
    // tool's (tool-accordion.ts).
    <div
      data-testid="tool-grid"
      className={TOOL_GRID}
      style={toolGridVars(eligible.length, selected === null ? -1 : eligible.indexOf(selected))}
    >
      <div
        role="toolbar"
        aria-label="Tools"
        aria-orientation="vertical"
        data-testid="tool-rail-scroll"
        data-space-next=""
        className={TOOL_BAR_ROWS}
        onKeyDown={keys}
      >
        {eligible.map((id) => {
          const tool = TOOL_BY_ID[id];
          const open = selected === id;
          const status = byTool.get(id);
          const privatePart = status?.private ? { [REPORT_PRIVATE_ATTR]: '' } : {};
          const statusId = `${bodyId(id)}-status`;
          const press = `${open ? 'Close' : 'Open'} ${tool.name} tool`;
          // Its tip says what pressing it does, as the icon rail's did, after a running tool's whole status (its words
          // shown in the button only one a row); hidden from the accessibility tree (its name is the tool's name, its
          // state aria-expanded, its description the status).
          return (
            <Tooltip
              key={id}
              content={
                status ? (
                  <span {...privatePart}>
                    {status.label}. {press}
                  </span>
                ) : (
                  press
                )
              }
              side="top"
              describes={false}
            >
              <Button
                aria-label={tool.name}
                size="sm"
                variant={open ? 'secondary' : 'ghost'}
                className="relative w-full min-w-0 justify-start"
                style={toolIdentityStyle(id)}
                data-testid={`tool-rail-${id}`}
                aria-expanded={open}
                aria-controls={open ? bodyId(id) : undefined}
                aria-describedby={status ? statusId : undefined}
                tabIndex={roving === id ? 0 : -1}
                ref={(node) => {
                  if (node) triggers.current.set(id, node);
                  else triggers.current.delete(id);
                  registerTrigger(id, node);
                }}
                onFocus={(event) => {
                  onFocusTool(id);
                  reveal(event.currentTarget);
                }}
                onClick={() => onSelect(id)}
              >
                <ToolIdentityIcon id={id} icon={tool.icon} />
                <span data-console-label30="" data-console-motion-paint30="" className="min-w-0 truncate">
                  {tool.name}
                </span>
                <ToolStatusMark id={id} status={status} />
                {status && (
                  <span id={statusId} hidden {...privatePart}>
                    {status.label}
                  </span>
                )}
                {/* The open tool tied to its panel (alpha.28, ui29 P4b): the panel lies right under its row (the owner,
                  11 Dec 2026), outside the toolbar (ARIA allows only its items in it), so the open button draws the tie,
                  a bar along its bottom edge, inside its border. A box of its own, not a shadow, so forced colours draw
                  it too (Highlight). */}
                {open && (
                  <span
                    aria-hidden="true"
                    data-tool-open-bar=""
                    // In from each side by the button's own corner (ui29 audit TL4), so its ends clear the curve in every
                    // look, never 4 px into a 6–12 px corner.
                    className={`pointer-events-none absolute inset-x-[var(--radius-md)] bottom-0 h-0.5 rounded-full ${GOLD_BAR}`}
                  />
                )}
              </Button>
            </Tooltip>
          );
        })}
        {/* The room the open panel takes, kept empty here so the buttons after its row move down under it. */}
        {selected !== null && eligible.includes(selected) && (
          <div aria-hidden="true" data-tool-room="" className={TOOL_PANEL_ROW} />
        )}
      </div>
      {drawer}
    </div>
  );
}

/**
 * The landmarks an open More menu is drawn in: its More button's own, the top bar's header (a11y-keyboard.spec.ts and
 * ui/dialogs/focus-keeper.ts read the same kinds).
 */
const MENU_HOST = 'header, nav, main, aside, footer, section[aria-label], [role="dialog"]';

/** The chosen marker stays inside the trigger, including a portalled overflow trigger. */
const placedOpenBar = (
  <span
    aria-hidden="true"
    data-tool-open-bar=""
    className={`pointer-events-none absolute inset-x-1 bottom-0 h-0.5 rounded-full ${GOLD_BAR}`}
  />
);

/** Arranged navigation retains the dock's controller and one mounted trigger per eligible tool. */
function PlacedToolRail({
  eligible,
  selected,
  statuses,
  roving,
  bodyId,
  onFocusTool,
  onSelect,
  registerTrigger,
  placement,
  compact = false,
}: ToolRailProps & { placement: ToolRailPlacement }) {
  // In the top bar the tools fold into More as the live status beside them needs the room, measured
  // (top-bar-fold.ts); the first drawing, before that, folds as `compact` says.
  const host = useRef<HTMLDivElement>(null);
  const estimate = toolRailPartition(eligible, placement, compact).overflow.length;
  const folds = useTopBarFolds(placement === 'topbar', host, eligible.length, estimate);
  const { visible, overflow } = toolRailPartition(eligible, placement, compact, folds ?? undefined);
  const running = useToolStatuses(eligible, statuses);
  const byTool = new Map(running.map((status) => [status.toolId, status]));
  const bar = useRef<HTMLDivElement>(null);
  const buttons = useRef(new Map<ToolId, HTMLButtonElement>());
  const more = useRef<HTMLButtonElement>(null);
  // The tool (or More) a pointer pressed, while it keeps that focus: ← and → there are the show's (toolbarTakes, K31).
  const pressed = useRef<HTMLElement | null>(null);
  const pointerMark = {
    onPointerDown: (event: { currentTarget: HTMLElement }) => {
      pressed.current = event.currentTarget;
    },
    onBlur: (event: { currentTarget: HTMLElement; relatedTarget: EventTarget | null }) => {
      const to = event.relatedTarget instanceof Element ? event.relatedTarget : null;
      if (pressed.current === event.currentTarget && !pointerMarkStays(to, document.hasFocus()))
        pressed.current = null;
    },
  };
  const menu = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  // In the rail, the tool pointed at, or that the keyboard is on: what goes on there, if anything, is said by its name.
  const [told, setTold] = useState<ToolId | null>(null);
  // Where the open menu is drawn: in More's own landmark (the top bar's header), so its folded tools are where the
  // keyboard and a screen reader reach them from, never loose at the page's end (SC-RUN3 A11Y-LANDMARK). Fixed, it still
  // stands over the grid under the header, as the header's own More panel does (the top slot stacks above the grid:
  // arrangement-grid.css).
  const [menuHost, setMenuHost] = useState<HTMLElement | null>(null);
  // The tool the keyboard was on as its button went (the window widening or narrowing past it): its own chip, or More,
  // has the keyboard after the change (D123 in A29-OPEN-ITEMS-SWEEP.md), never the page.
  const lostFocus = useRef<ToolId | null>(null);
  const keptFocus = useRef(false);
  const menuId = useId();
  const [place, setPlace] = useState({ top: 0, left: 0 });
  const hasMore = overflow.length > 0;
  // More gone (the window grew wide enough for every tool) shuts its menu, so the menu never opens by itself when More
  // comes back (compact, then wide, then compact again; SC-SCOPE row 4).
  if (open && !hasMore) setOpen(false);
  const expanded = open && hasMore;
  const focusedOverflow = overflow.includes(roving) ? roving : (overflow[0] ?? roving);
  const foldedFocus = overflow.includes(roving) || (visible.length === 0 && hasMore);
  const foldedSelection = selected !== null && overflow.includes(selected);
  const foldedStates = running.filter((status) => overflow.includes(status.toolId));
  const moreWords = ['More tools', ...foldedStates.map((status) => status.label)].join('. ');
  const close = (focus: boolean) => {
    if (focus) more.current?.focus({ preventScroll: true });
    setOpen(false);
  };
  /** Open the menu, the keyboard on its first or last tool when the arrows opened it (else on the one it was on). */
  const openMenu = (at: 'first' | 'last' | null) => {
    setMenuHost(more.current?.closest<HTMLElement>(MENU_HOST) ?? document.body);
    const id = at === 'first' ? overflow[0] : at === 'last' ? overflow.at(-1) : undefined;
    if (id) onFocusTool(id);
    setOpen(true);
  };
  useLayoutEffect(() => {
    keptFocus.current = false;
    const id = lostFocus.current;
    lostFocus.current = null;
    if (id === null) return;
    const at = document.activeElement;
    if (at !== null && at !== document.body && at.isConnected) return;
    // Its chip where the top bar has room for it now, else More where it is folded (the open menu shuts as the keyboard
    // leaves it, below).
    const to =
      (visible.includes(id) ? buttons.current.get(id) : undefined) ?? (hasMore ? more.current : null);
    if (!to) return;
    keptFocus.current = true;
    to.focus({ preventScroll: true });
  });
  useLayoutEffect(() => {
    if (!expanded) return;
    const rect = more.current?.getBoundingClientRect();
    if (rect) {
      // The popover is outside clipped tool/grid hosts and stays inside the operator window.
      setPlace({
        top: Math.min(rect.bottom + 4, window.innerHeight - 180),
        left: Math.max(4, Math.min(rect.left, window.innerWidth - 224)),
      });
    }
    // Not where the keyboard has just gone to a chip or More as the tool it was on left the menu (above).
    if (!keptFocus.current) buttons.current.get(focusedOverflow)?.focus({ preventScroll: true });
  }, [expanded, focusedOverflow]);
  useEffect(() => {
    if (!expanded) return;
    const outside = (event: PointerEvent) => {
      if (
        event.target instanceof Node &&
        !menu.current?.contains(event.target) &&
        !more.current?.contains(event.target)
      ) {
        if (menu.current?.contains(document.activeElement)) more.current?.focus({ preventScroll: true });
        setOpen(false);
      }
    };
    // The keyboard gone from the open menu to anything but More (a chip, as its tool leaves the menu as the window
    // widens): the menu shuts, as a menu button's menu does.
    const left = (event: FocusEvent) => {
      if (
        event.target instanceof Node &&
        !menu.current?.contains(event.target) &&
        !more.current?.contains(event.target)
      )
        setOpen(false);
    };
    window.addEventListener('pointerdown', outside, true);
    window.addEventListener('focusin', left, true);
    return () => {
      window.removeEventListener('pointerdown', outside, true);
      window.removeEventListener('focusin', left, true);
    };
  }, [expanded]);
  const focusItem = (id: ToolId | 'more') => {
    if (id === 'more') more.current?.focus({ preventScroll: true });
    else {
      onFocusTool(id);
      buttons.current.get(id)?.focus({ preventScroll: true });
    }
  };
  const toolbarKeys = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.nativeEvent.isComposing)
      return;
    if (!toolbarTakes(event.key, pressed.current !== null && pressed.current === event.target)) return;
    // More is a menu button in a toolbar laid along the top bar: Down opens its menu at the first folded tool and Up at
    // the last (WAI-ARIA's menu button; SC-SCOPE row 5); Left and Right still go along the toolbar.
    if (hasMore && event.target === more.current && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
      event.preventDefault();
      event.stopPropagation();
      openMenu(event.key === 'ArrowDown' ? 'first' : 'last');
      return;
    }
    const key = toolRailKey(event.key);
    if (!key) return;
    const items: (ToolId | 'more')[] = hasMore ? [...visible, 'more'] : visible;
    const from =
      event.target === more.current ? 'more' : visible.find((id) => buttons.current.get(id) === event.target);
    if (from === undefined || items.length === 0) return;
    event.preventDefault();
    event.stopPropagation();
    const index = items.indexOf(from);
    const next =
      key === 'Home'
        ? items[0]
        : key === 'End'
          ? items.at(-1)
          : items[(index + (key === 'ArrowUp' ? -1 : 1) + items.length) % items.length];
    if (next) focusItem(next);
  };
  const menuKeys = (event: KeyboardEvent<HTMLDivElement>) => {
    // Tab and Shift+Tab leave the menu as they leave the toolbar: it shuts, and the keyboard goes on from More, the
    // toolbar's stop (WAI-ARIA's menu button), never from wherever the menu was drawn.
    if (event.key === 'Tab' && !event.altKey && !event.ctrlKey && !event.metaKey) {
      close(true);
      return;
    }
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.nativeEvent.isComposing)
      return;
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      close(true);
      return;
    }
    const key = toolRailKey(event.key);
    const from = overflow.find((id) => buttons.current.get(id) === event.target);
    if (!key || !from) return;
    event.preventDefault();
    event.stopPropagation();
    const next = nextRovingTool(overflow, from, key);
    if (next) focusItem(next);
  };
  const trigger = (id: ToolId, folded: boolean) => {
    const tool = TOOL_BY_ID[id];
    const status = byTool.get(id);
    const active = selected === id;
    // Only what goes on is said, never that nothing does.
    const says = told === id && status !== undefined;
    const privatePart = status?.private ? { [REPORT_PRIVATE_ATTR]: '' } : {};
    const statusId = `${bodyId(id)}-status`;
    const own: ComponentPropsWithRef<'button'> = {
      'aria-label': tool.name,
      role: folded ? 'menuitem' : undefined,
      style: toolIdentityStyle(id),
      'aria-expanded': active,
      'aria-controls': active ? bodyId(id) : undefined,
      'aria-describedby': status ? statusId : undefined,
      tabIndex: folded ? (expanded && roving === id ? 0 : -1) : !foldedFocus && roving === id ? 0 : -1,
      ref: (node) => {
        if (node) buttons.current.set(id, node);
        else {
          // Still in the page as React lets it go: the keyboard on it is about to be lost (read after the change).
          if (buttons.current.get(id) === document.activeElement) lostFocus.current = id;
          buttons.current.delete(id);
        }
        // A closed folded tool returns focus to its visible More trigger, never a hidden menu item.
        registerTrigger(id, folded && !expanded ? more.current : node);
      },
      ...pointerMark,
      onFocus: (event) => {
        onFocusTool(id);
        if (placement === 'rail' && bar.current) {
          const box = bar.current.getBoundingClientRect();
          const at = event.currentTarget.getBoundingClientRect();
          if (at.top < box.top) bar.current.scrollTop += at.top - box.top;
          else if (at.bottom > box.bottom) bar.current.scrollTop += at.bottom - box.bottom;
        }
      },
      onClick: (event) => {
        // A folded tool clicked shuts the menu onto More: the click's mark goes with the keyboard (K31).
        if (folded && pressed.current === event.currentTarget) pressed.current = more.current;
        if (folded) close(true);
        onSelect(id);
      },
    };
    const face = (
      <>
        <ToolIdentityIcon
          id={id}
          icon={tool.icon}
          size={folded ? 26 : placement === 'grid' ? 26 : 30}
          shape={placement === 'rail' ? 'square' : 'round'}
        />
        <span
          data-console-label30=""
          data-console-motion-paint30=""
          className={
            compact && placement === 'grid' && !folded ? 'placed-tool-name sr-only' : 'placed-tool-name'
          }
        >
          {placement === 'rail' ? (
            <span className="placed-tool-word">{toolChipCaption(id)}</span>
          ) : folded ? (
            tool.name
          ) : (
            toolChipCaption(id)
          )}
          {placement === 'rail' && says && (
            <span aria-hidden="true" className="placed-tool-word placed-tool-now">
              <ToolWords id={id} status={status} />
            </span>
          )}
        </span>
        <ToolStatusMark id={id} status={status} />
        {status && (
          <span id={statusId} hidden {...privatePart}>
            {status.label}
          </span>
        )}
        {active && (!folded || expanded) && placedOpenBar}
      </>
    );
    if (placement === 'rail')
      return (
        // A place in the one pill (tool-pill.css), no key of its own: the light goes from one to the next
        // (ui/lists/follow-light.ts), and by the name under the icon stands what goes on there. No tip beside it: it would
        // lie over LIVE, Up next or Next.
        <button
          key={id}
          type="button"
          {...own}
          className="placed-tool-trigger"
          data-testid={`tool-rail-${id}`}
          data-tool-group={TOOL_GROUPS.some((group) => group.tools[0] === id) ? '' : undefined}
          data-follow-row31=""
          data-chosen={active ? '' : undefined}
          data-told={says ? '' : undefined}
          onPointerEnter={() => {
            setTold(id);
          }}
          onFocus={(event) => {
            own.onFocus?.(event);
            if (event.currentTarget.matches(':focus-visible') && !isQuietFocus(event.currentTarget))
              setTold(id);
          }}
        >
          {face}
        </button>
      );
    return (
      <Tooltip
        key={id}
        content={
          status ? (
            <span {...privatePart}>
              {status.label}. {active ? 'Close' : 'Open'} {tool.name} tool
            </span>
          ) : (
            `${active ? 'Close' : 'Open'} ${tool.name} tool`
          )
        }
        side="bottom"
        describes={false}
      >
        <Button
          size="sm"
          variant={active ? 'secondary' : 'ghost'}
          {...own}
          className="relative placed-tool-trigger"
          data-testid={`tool-rail-${id}`}
        >
          {face}
        </Button>
      </Tooltip>
    );
  };
  const foldedMenu = hasMore ? (
    <div
      ref={menu}
      id={menuId}
      hidden={!expanded}
      inert={!expanded}
      role="menu"
      aria-label="More tools"
      className="placed-tools-menu"
      data-testid="tool-more-menu"
      style={expanded ? { position: 'fixed', ...place } : undefined}
      onKeyDown={menuKeys}
    >
      {overflow.map((id) => trigger(id, true))}
    </div>
  ) : null;
  return (
    <div
      ref={host}
      className="placed-tools"
      data-tool-placement={placement}
      data-tool-compact={compact ? 'true' : undefined}
    >
      <div
        ref={bar}
        role="toolbar"
        aria-label="Tools"
        aria-orientation={placement === 'rail' ? 'vertical' : 'horizontal'}
        data-space-next=""
        data-testid="tool-rail-scroll"
        {...(placement === 'rail'
          ? {
              'data-follow31': '',
              'data-follow31-live': '',
              onPointerLeave: () => {
                setTold(null);
              },
              onBlur: () => {
                setTold(null);
              },
            }
          : {})}
        onKeyDown={toolbarKeys}
      >
        {visible.map((id) => trigger(id, false))}
        {hasMore && (
          <Button
            size="sm"
            variant="ghost"
            className="relative placed-tool-more"
            data-testid="tool-more"
            aria-label={moreWords}
            aria-haspopup="menu"
            aria-expanded={expanded}
            aria-controls={menuId}
            tabIndex={foldedFocus ? 0 : -1}
            {...pointerMark}
            ref={(node) => {
              more.current = node;
              if (!expanded) for (const id of overflow) registerTrigger(id, node);
            }}
            onFocus={() => {
              const id = overflow.includes(roving) ? roving : overflow[0];
              if (id) onFocusTool(id);
            }}
            onClick={() => {
              if (expanded) close(true);
              else openMenu(null);
            }}
          >
            <ChevronDown data-console-motion-paint30="" size={22} aria-hidden="true" />
            <span data-console-label30="" data-console-motion-paint30="">
              More
            </span>
            {foldedStates.length > 0 && (
              <span data-testid="tool-more-active" aria-hidden="true">
                {foldedStates.length}
              </span>
            )}
            {foldedSelection && !expanded && placedOpenBar}
          </Button>
        )}
      </div>
      {expanded ? createPortal(foldedMenu, menuHost ?? document.body) : foldedMenu}
    </div>
  );
}
