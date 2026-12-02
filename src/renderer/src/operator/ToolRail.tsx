import { useRef } from 'react';
import type { KeyboardEvent } from 'react';
import { IconButton } from '../ui/Button';
import type { RovingToolKey, ToolId } from './tool-dock-state';
import { nextRovingTool } from './tool-dock-state';
import { TOOL_BY_ID } from './live-tools';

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
  const rail = useRef<HTMLDivElement>(null);
  const triggers = useRef(new Map<ToolId, HTMLButtonElement>());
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
  return (
    <div
      ref={rail}
      role="toolbar"
      aria-label="Tools"
      aria-orientation="vertical"
      data-testid="tool-rail-scroll"
      data-space-next=""
      // While LIVE stands it scrolls up and down on its own, with no bar of its own: Windows' thin bar (11 px) would leave
      // 22 px across the 40 px rail for its 32 px buttons, and it would scroll sideways (CI run 46808692068). The wheel,
      // a drag on a trackpad and the arrow keys (reveal) still scroll it; a button cut at its edge says there is more.
      className={`flex w-10 shrink-0 flex-col items-center gap-0.5 border-r border-line px-[3px] py-1 ${standing ? 'min-h-0 overflow-y-auto [scrollbar-width:none]' : ''}`}
      onKeyDown={keys}
    >
      {eligible.map((id) => {
        const tool = TOOL_BY_ID[id];
        const open = selected === id;
        return (
          <IconButton
            key={id}
            icon={tool.icon}
            label={`${open ? 'Close' : 'Open'} ${tool.name} tool`}
            aria-label={tool.name}
            size="md"
            variant={open ? 'secondary' : 'ghost'}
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
          />
        );
      })}
    </div>
  );
}
