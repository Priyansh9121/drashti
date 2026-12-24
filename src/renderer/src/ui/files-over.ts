import type { DragEvent } from 'react';
import { useEffect, useRef, useState } from 'react';
import { CONSOLE_MOTION30 } from '../motion/console-motion30';
import { flourish31 } from '../motion/showpiece31';
import { dragsOver } from './drags-over';

/** What a sheet of paper in the hand is of: all a drag tells before it is let go of is each file's kind. */
export type SheetKind = 'PDF' | 'Picture' | 'Video' | 'Song' | 'Slides' | 'File';
const KINDS: readonly [RegExp, SheetKind][] = [
  [/^application\/pdf$/u, 'PDF'],
  [/^image\//u, 'Picture'],
  [/^video\//u, 'Video'],
  [/^audio\//u, 'Song'],
  [/presentation|powerpoint/u, 'Slides'],
];
export const sheetKind = (type: string): SheetKind => KINDS.find(([is]) => is.test(type))?.[1] ?? 'File';

/** The sheets a drag of files shows, three at the most: each of its kinds first, then more of what there are most of. */
export function sheetsOf(types: readonly string[]): SheetKind[] {
  const kinds = types.map(sheetKind);
  const once = [...new Set(kinds)];
  const again = kinds.filter((kind, i) => kinds.indexOf(kind) !== i);
  return [...once, ...again].slice(0, 3);
}

export type Side = 'left' | 'right' | 'top' | 'bottom';
/** The side of a box a point is nearest, and how far along that side it is (0 to 1). */
export function sideOf(
  box: { left: number; top: number; width: number; height: number },
  x: number,
  y: number,
): { side: Side; along: number } {
  const across = Math.min(1, Math.max(0, (x - box.left) / box.width));
  const down = Math.min(1, Math.max(0, (y - box.top) / box.height));
  const far: [Side, number][] = [
    ['left', across * box.width],
    ['right', (1 - across) * box.width],
    ['top', down * box.height],
    ['bottom', (1 - down) * box.height],
  ];
  const [side] = far.reduce((near, one) => (one[1] < near[1] ? one : near));
  return { side, along: side === 'left' || side === 'right' ? down : across };
}

/** Files over an area: where they came in, what they are, whether it may move, and whether they were just let go of. */
export interface FilesOver {
  side: Side;
  along: number;
  sheets: SheetKind[];
  count: number;
  still: boolean;
  taken: boolean;
}

/** The files' kinds in a drag (all a drag under way tells). */
export const kindsOf = (e: DragEvent): string[] =>
  Array.from(e.dataTransfer.items)
    .filter((item) => item.kind === 'file')
    .map((item) => item.type);

/** How far what is drawn leans after the hand, in px. */
const LEAN = 6;

/**
 * An area that takes files (`takes`), and what it is to draw while they are over it (ui/DropCover.tsx): `area` goes on
 * the area itself. `take` has the drop, and says whether it was the area's; a drop that is not goes by to the window's own.
 */
export function useFilesOver(takes: (e: DragEvent) => boolean, take: (e: DragEvent) => boolean) {
  const [over, setOver] = useState<FilesOver | null>(null);
  const box = useRef<DOMRect | null>(null);
  const going = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(going.current), []);
  const area = {
    ...dragsOver((e) => {
      if (!takes(e)) return;
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = 'copy';
      const on = e.currentTarget as HTMLElement;
      if (!over || over.taken) {
        clearTimeout(going.current);
        box.current = on.getBoundingClientRect();
        const types = kindsOf(e);
        setOver({
          ...sideOf(box.current, e.clientX, e.clientY),
          sheets: sheetsOf(types),
          count: types.length,
          still: !flourish31(),
          taken: false,
        });
      } else if (!over.still && box.current) {
        const { left, top, width, height } = box.current;
        on.style.setProperty('--lean-x', `${(((e.clientX - left) / width - 0.5) * 2 * LEAN).toFixed(1)}px`);
        on.style.setProperty('--lean-y', `${(((e.clientY - top) / height - 0.5) * 2 * LEAN).toFixed(1)}px`);
      }
    }),
    onDragLeave: (e: DragEvent) => {
      // Only on leaving the area itself, never as the hand crosses into something in it.
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setOver(null);
    },
    onDrop: (e: DragEvent) => {
      const taken = take(e);
      if (taken) {
        e.preventDefault();
        // The window imports files dropped anywhere else.
        e.stopPropagation();
      }
      if (!taken || !over || over.still) return setOver(null);
      setOver({ ...over, taken: true });
      going.current = setTimeout(() => setOver(null), CONSOLE_MOTION30.move);
    },
  };
  return { over, area };
}
