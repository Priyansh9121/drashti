import { useMemo, useRef, useState } from 'react';
import { Palette } from '../ui/drawing/icons';
import type { Icon } from '../ui/drawing/icons';
import type { MenuEntry, MenuPlace } from '../ui/dialogs/Menu';
import { Menu, menuBelow } from '../ui/dialogs/Menu';
import { Tool } from './tools/RibbonParts';

/** The colours a slide's words, shapes and background are mostly wanted in, by the names people have for them. */
const COLOURS = [
  ['White', '#ffffff'],
  ['Cream', '#fff4d6'],
  ['Yellow', '#ffe14d'],
  ['Gold', '#f5bd3d'],
  ['Orange', '#ff8a1f'],
  ['Red', '#d92d20'],
  ['Light blue', '#9cc9ff'],
  ['Blue', '#1d5fd1'],
  ['Dark blue', '#14295c'],
  ['Grey', '#8b95a5'],
  ['Black', '#000000'],
] as const;

/** A dot of a colour, where a menu or a tool has its icon; its ring in the words' colour, so a dark one is seen on dark. */
const dotOf = (colour: string): Icon =>
  function Dot({ size = 16 }) {
    return (
      <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true" className="shrink-0">
        <circle cx="8" cy="8" r="7" fill={colour} stroke="currentColor" strokeWidth="1.2" />
      </svg>
    );
  } as Icon;
const DOTS = COLOURS.map(([label, colour]) => ({ label, colour, icon: dotOf(colour) }));

/**
 * A colour, chosen by its name from a short list, or any other from the computer's own picker (one step for Undo however
 * long it is dragged: `coalesce` is the caller's). Its icon is the colour now.
 */
export function ColourTool({
  label,
  children = 'Colour',
  value,
  disabled,
  title,
  testId,
  before = [],
  onChoose,
}: {
  /** What it colours, for a screen reader: "Colour of the words". */
  label: string;
  children?: string;
  value: string | null;
  disabled?: boolean;
  title?: string;
  testId: string;
  /** Choices that are no colour, first in the list. */
  before?: MenuEntry[];
  /** `dragging`: from the picker, where one change follows another. */
  onChoose: (colour: string, dragging: boolean) => void;
}) {
  const [at, setAt] = useState<MenuPlace | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const now = value?.slice(0, 7).toLowerCase();
  const icon = useMemo(() => (now ? dotOf(now) : Palette), [now]);
  return (
    <span className="relative inline-flex shrink-0">
      <Tool
        big
        icon={icon}
        aria-label={label}
        title={title ?? label}
        testId={testId}
        disabled={disabled}
        menu
        onClick={(e) => {
          setAt(menuBelow(e.currentTarget));
        }}
      >
        {children}
      </Tool>
      <input
        ref={picker}
        type="color"
        tabIndex={-1}
        aria-hidden="true"
        data-testid={`${testId}-any`}
        value={now ?? '#ffffff'}
        onChange={(e) => {
          onChoose(e.target.value, true);
        }}
        className="pointer-events-none absolute bottom-0 left-0 h-px w-px opacity-0"
      />
      {at && (
        <Menu
          at={at}
          label={label}
          onClose={() => {
            setAt(null);
          }}
          entries={[
            ...before,
            ...DOTS.map(({ label: name, colour, icon: dot }, i) => ({
              label: name,
              icon: dot,
              separatorBefore: i === 0 && before.length > 0,
              onSelect: () => {
                onChoose(colour, false);
              },
            })),
            {
              label: 'Another colour…',
              icon: Palette,
              separatorBefore: true,
              onSelect: () => picker.current?.click(),
            },
          ]}
        />
      )}
    </span>
  );
}
