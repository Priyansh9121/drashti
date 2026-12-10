import { useLayoutEffect, useRef, useState } from 'react';
import type { KeyboardEvent } from 'react';
import { Button, IconButton } from '../ui/Button';
import { Tooltip } from '../ui/Tooltip';
import { ChevronDown, ChevronUp } from '../ui/icons';
import type { RovingToolKey, ToolId } from './tool-dock-state';
import { nextRovingTool } from './tool-dock-state';
import { TOOL_BY_ID } from './live-tools';

/** The rail's padding above its first tool (py-1), a tool's height (a 32 px button), and one tool and its gap. */
const RAIL_PAD = 4;
const RAIL_TOOL = 32;
export const RAIL_STEP = RAIL_TOOL + 2;
/**
 * The least room the steps show in: the two of them (IconButton `sm`, 28 px, each in a strip of its own) and one whole
 * tool between them with the padding above it, 92 px. LIVE stands down to a 65 px rail (Depth at its 140 px rest, the
 * status line on two rows), where two steps would leave 9 px and no tool whole; under this the rail keeps its wheel,
 * its keys and reveal as it had them (ui3-help-rail's M1).
 */
const STEPS_FLOOR = 2 * 28 + RAIL_PAD + RAIL_TOOL;

/** What the rail's two steps do now (alpha.27, N02): drawn at all, and each one able to move the rail. */
export interface RailSteps {
  show: boolean;
  up: boolean;
  down: boolean;
}

const NO_STEPS: RailSteps = { show: false, up: false, down: false };

/**
 * The steps, from what the rail measures: its tools' height (`tools`, the scroller's scrollHeight), the room the dock
 * gives the rail (`room`: the column around the scroller and its steps, whose height never depends on whether they are
 * drawn, so drawing them cannot take them away again), how far it is scrolled (`top`) and how much of it is seen
 * (`seen`). Only while LIVE stands does the rail scroll on its own; otherwise the whole column scrolls, with its bar.
 * Never where they would leave no whole tool between them (STEPS_FLOOR): that too is the room's alone.
 */
export function railSteps(m: {
  standing: boolean;
  tools: number;
  room: number;
  top: number;
  seen: number;
}): RailSteps {
  if (!m.standing || m.tools <= m.room || m.room < STEPS_FLOOR) return NO_STEPS;
  return { show: true, up: m.top > 0.5, down: m.top + m.seen < m.tools - 0.5 };
}

/** Where one step takes the rail: one tool further up or down, never past either end. */
export function stepTop(m: { top: number; tools: number; seen: number }, way: 'up' | 'down'): number {
  const end = Math.max(0, m.tools - m.seen);
  return Math.min(end, Math.max(0, m.top + (way === 'down' ? RAIL_STEP : -RAIL_STEP)));
}

/** Which of `count` tools are wholly in view with the rail scrolled to `top`, `seen` px of it showing. */
export function toolsInView(count: number, top: number, seen: number): number[] {
  const shown: number[] = [];
  for (let i = 0; i < count; i += 1) {
    const from = RAIL_PAD + i * RAIL_STEP;
    if (from >= top && from + RAIL_TOOL <= top + seen) shown.push(i);
  }
  return shown;
}

/**
 * One of the rail's two steps (alpha.27, N02): a route to tools out of view for a mouse without a wheel. Never a Tab
 * stop, and a press takes no focus, so the keyboard stays where it was and the tools' own Tab stop and arrow keys are
 * unchanged. At its end it is disabled, not taken away, so nothing under the pointer moves. Drawn as the tools are, with
 * an edge of the system's own colours in forced colours.
 */
export function RailStep({
  way,
  enabled,
  onStep,
}: {
  way: 'up' | 'down';
  enabled: boolean;
  onStep: (way: 'up' | 'down') => void;
}) {
  return (
    <IconButton
      icon={way === 'up' ? ChevronUp : ChevronDown}
      label={way === 'up' ? 'Scroll tools up' : 'Scroll tools down'}
      size="sm"
      variant="ghost"
      tooltipSide={way === 'up' ? 'bottom' : 'top'}
      data-testid={`tool-steps-${way}`}
      tabIndex={-1}
      disabled={!enabled}
      className="forced-colors:border-[ButtonText] forced-colors:disabled:border-[GrayText] forced-colors:disabled:text-[GrayText]"
      onMouseDown={(event) => {
        event.preventDefault();
      }}
      onClick={() => onStep(way)}
    />
  );
}

export function ToolRail({
  eligible,
  selected,
  roving,
  standing,
  bodyId,
  onFocusTool,
  onSelect,
  registerTrigger,
}: {
  eligible: readonly ToolId[];
  selected: ToolId | null;
  roving: ToolId;
  standing: boolean;
  bodyId: (id: ToolId) => string;
  onFocusTool: (id: ToolId) => void;
  onSelect: (id: ToolId) => void;
  registerTrigger: (id: ToolId, node: HTMLButtonElement | null) => void;
}) {
  const column = useRef<HTMLDivElement>(null);
  const rail = useRef<HTMLDivElement>(null);
  const triggers = useRef(new Map<ToolId, HTMLButtonElement>());
  const [steps, setSteps] = useState<RailSteps>(NO_STEPS);
  // Measured as the rail is laid out, and again as its room, its tools or its scroll change (N02).
  useLayoutEffect(() => {
    const box = column.current;
    const scroller = rail.current;
    if (!box || !scroller) return;
    const measure = () => {
      const next = railSteps({
        standing,
        tools: scroller.scrollHeight,
        room: box.clientHeight,
        top: scroller.scrollTop,
        seen: scroller.clientHeight,
      });
      setSteps((prev) =>
        prev.show === next.show && prev.up === next.up && prev.down === next.down ? prev : next,
      );
    };
    measure();
    const resized = new ResizeObserver(measure);
    resized.observe(box);
    resized.observe(scroller);
    scroller.addEventListener('scroll', measure, { passive: true });
    return () => {
      resized.disconnect();
      scroller.removeEventListener('scroll', measure);
    };
  }, [standing, eligible.length]);
  const step = (way: 'up' | 'down') => {
    const scroller = rail.current;
    if (!scroller) return;
    scroller.scrollTop = stepTop(
      { top: scroller.scrollTop, tools: scroller.scrollHeight, seen: scroller.clientHeight },
      way,
    );
  };
  const reveal = (button: HTMLButtonElement) => {
    const scroller = rail.current;
    if (!scroller) return;
    if (!standing) {
      button.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      return;
    }
    // Only this named rail moves while LIVE stands; scrollIntoView could scroll an outer ancestor too.
    const bounds = scroller.getBoundingClientRect();
    const box = button.getBoundingClientRect();
    if (box.top < bounds.top + 4) scroller.scrollTop += box.top - bounds.top - 4;
    else if (box.bottom > bounds.bottom - 4) scroller.scrollTop += box.bottom - bounds.bottom + 4;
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
  // A step's own 40 px strip continues the rail's edge beside it.
  const strip = 'flex w-10 shrink-0 justify-center border-r border-line';
  return (
    // The rail's column: its height is the dock's (it never depends on the steps), the tools scroll inside it.
    <div ref={column} className={`flex shrink-0 flex-col ${standing ? 'min-h-0' : ''}`}>
      {steps.show && (
        <div className={strip}>
          <RailStep way="up" enabled={steps.up} onStep={step} />
        </div>
      )}
      <div
        ref={rail}
        role="toolbar"
        aria-label="Tools"
        aria-orientation="vertical"
        data-testid="tool-rail-scroll"
        data-space-next=""
        // While LIVE stands it scrolls up and down on its own, with no bar of its own: Windows' thin bar (11 px) would leave
        // 22 px across the 40 px rail for its 32 px buttons, and it would scroll sideways (CI run 46808692068). The wheel,
        // a drag on a trackpad and the arrow keys (reveal) still scroll it, and so do its two steps while it overflows with
        // room for them.
        // In its column it fills the dock's height as it did beside the drawer (its edge runs the whole way down).
        className="grid shrink-0 grid-cols-2 gap-1 px-3 py-1 min-[1360px]:grid-cols-1"
        onKeyDown={keys}
      >
        {eligible.map((id) => {
          const tool = TOOL_BY_ID[id];
          const open = selected === id;
          // Its tip says what pressing it does, as the icon rail's did; hidden from the accessibility tree (its name is
          // the tool's name, its state aria-expanded).
          return (
            <Tooltip
              key={id}
              content={`${open ? 'Close' : 'Open'} ${tool.name} tool`}
              side="top"
              describes={false}
            >
              <Button
                icon={tool.icon}
                aria-label={tool.name}
                size="sm"
                variant={open ? 'secondary' : 'ghost'}
                className="w-full min-w-0 justify-start"
                data-testid={`tool-rail-${id}`}
                aria-expanded={open}
                aria-controls={open ? bodyId(id) : undefined}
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
                <span className="min-w-0 truncate">{tool.name}</span>
              </Button>
            </Tooltip>
          );
        })}
      </div>
      {steps.show && (
        <div className={strip}>
          <RailStep way="down" enabled={steps.down} onStep={step} />
        </div>
      )}
    </div>
  );
}
