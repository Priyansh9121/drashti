import { useRef, useState } from 'react';
import { pointerMarkStays, toolbarTakes, toolChipCaption, toolRailKey } from './tool-rail-layout';
import './tool-rail-placement.css';
import './tool-pill.css';
import type { KeyboardEvent, ReactNode } from 'react';
import { REPORT_PRIVATE_ATTR } from '../../../../shared/help/report-private';
import { Button } from '../../ui/buttons/Button';
import { ToolIdentityIcon } from '../../ui/drawing/Identity';
import { GOLD_BAR } from '../../ui/drawing/signature';
import { toolIdentityStyle } from '../../ui/drawing/identity-colours';
import { isQuietFocus } from '../../ui/dialogs/quiet-focus';
import { Tooltip } from '../../ui/panels/Tooltip';
import type { ToolDockNavigationProps } from './tool-dock-navigation';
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

/** The tools as named buttons in a grid, the open one's panel under its row: Simple Mode's. */
export function ToolRail({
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
                <span data-console-label="" data-console-motion-paint="" className="min-w-0 truncate">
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

/** Pro Mode's tools, one under the other in the column beside LIVE, their open panel elsewhere (tool-pill.css). */
export function PlacedToolRail({
  eligible,
  selected,
  statuses,
  roving,
  bodyId,
  onFocusTool,
  onSelect,
  registerTrigger,
}: ToolDockNavigationProps) {
  const running = useToolStatuses(eligible, statuses);
  const byTool = new Map(running.map((status) => [status.toolId, status]));
  const bar = useRef<HTMLDivElement>(null);
  const buttons = useRef(new Map<ToolId, HTMLButtonElement>());
  // The tool a pointer pressed, while it keeps that focus: ← and → there are the show's (toolbarTakes, K31).
  const pressed = useRef<HTMLElement | null>(null);
  // The tool pointed at, or that the keyboard is on: what goes on there, if anything, is said by its name.
  const [told, setTold] = useState<ToolId | null>(null);
  const keys = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.nativeEvent.isComposing)
      return;
    if (!toolbarTakes(event.key, pressed.current !== null && pressed.current === event.target)) return;
    const key = toolRailKey(event.key);
    const from = eligible.find((id) => buttons.current.get(id) === event.target);
    if (!key || from === undefined) return;
    event.preventDefault();
    event.stopPropagation();
    const next = nextRovingTool(eligible, from, key);
    if (!next) return;
    onFocusTool(next);
    buttons.current.get(next)?.focus({ preventScroll: true });
  };
  return (
    <div className="placed-tools" data-tool-placement="rail">
      <div
        ref={bar}
        role="toolbar"
        aria-label="Tools"
        aria-orientation="vertical"
        data-space-next=""
        data-testid="tool-rail-scroll"
        data-follow=""
        data-follow-live=""
        onPointerLeave={() => {
          setTold(null);
        }}
        onBlur={() => {
          setTold(null);
        }}
        onKeyDown={keys}
      >
        {eligible.map((id) => {
          const tool = TOOL_BY_ID[id];
          const status = byTool.get(id);
          const active = selected === id;
          // Only what goes on is said, never that nothing does.
          const says = told === id && status !== undefined;
          const privatePart = status?.private ? { [REPORT_PRIVATE_ATTR]: '' } : {};
          const statusId = `${bodyId(id)}-status`;
          return (
            // A place in the one pill (tool-pill.css), no key of its own: the light goes from one to the next
            // (ui/lists/follow-light.ts), and by the name under the icon stands what goes on there. No tip beside it: it
            // would lie over LIVE, Up next or Next.
            <button
              key={id}
              type="button"
              aria-label={tool.name}
              style={toolIdentityStyle(id)}
              aria-expanded={active}
              aria-controls={active ? bodyId(id) : undefined}
              aria-describedby={status ? statusId : undefined}
              tabIndex={roving === id ? 0 : -1}
              ref={(node) => {
                if (node) buttons.current.set(id, node);
                else buttons.current.delete(id);
                registerTrigger(id, node);
              }}
              className="placed-tool-trigger"
              data-testid={`tool-rail-${id}`}
              data-tool-group={TOOL_GROUPS.some((group) => group.tools[0] === id) ? '' : undefined}
              data-follow-row=""
              data-chosen={active ? '' : undefined}
              data-told={says ? '' : undefined}
              onPointerEnter={() => {
                setTold(id);
              }}
              onPointerDown={(event) => {
                pressed.current = event.currentTarget;
              }}
              onBlur={(event) => {
                const to = event.relatedTarget instanceof Element ? event.relatedTarget : null;
                if (pressed.current === event.currentTarget && !pointerMarkStays(to, document.hasFocus()))
                  pressed.current = null;
              }}
              onFocus={(event) => {
                onFocusTool(id);
                if (bar.current) {
                  const box = bar.current.getBoundingClientRect();
                  const at = event.currentTarget.getBoundingClientRect();
                  if (at.top < box.top) bar.current.scrollTop += at.top - box.top;
                  else if (at.bottom > box.bottom) bar.current.scrollTop += at.bottom - box.bottom;
                }
                if (event.currentTarget.matches(':focus-visible') && !isQuietFocus(event.currentTarget))
                  setTold(id);
              }}
              onClick={() => onSelect(id)}
            >
              <ToolIdentityIcon id={id} icon={tool.icon} size={30} shape="square" />
              <span data-console-label="" data-console-motion-paint="" className="placed-tool-name">
                <span className="placed-tool-word">{toolChipCaption(id)}</span>
                {says && (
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
              {/* The chosen marker, inside the trigger. */}
              {active && (
                <span
                  aria-hidden="true"
                  data-tool-open-bar=""
                  className={`pointer-events-none absolute inset-x-1 bottom-0 h-0.5 rounded-full ${GOLD_BAR}`}
                />
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
