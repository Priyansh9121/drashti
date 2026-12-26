import { leaveOperatorPaint } from '../motion/operator/operator-owner';
import { chooseWallpaper } from './wallpaper-store';

export interface WallpaperPickerBox {
  left: number;
  bottom: number;
  width: number;
  maxHeight: number;
}

/** The least height it can be used in: its heading, and a row of wallpapers. */
const LEAST_PX = 160;

/**
 * Over its button, up to the column's top. At 400 % the column rolls, its top above the window's, and the button stands
 * half way down 200 px: the picker then begins at the window's top and lies over its button (alpha.32).
 */
export function wallpaperPickerBox(
  anchor: { left: number; top: number; width: number },
  columnTop: number,
  viewportHeight: number,
): WallpaperPickerBox {
  const top = Math.max(0, columnTop) + 8;
  const foot = Math.min(viewportHeight, Math.max(anchor.top, top + LEAST_PX));
  return {
    left: anchor.left + 6,
    bottom: viewportHeight - foot,
    width: Math.max(0, anchor.width - 12),
    maxHeight: Math.max(0, Math.floor(foot - top)),
  };
}

export async function chooseWallpaperFromPicker(id: string | null, close?: () => void): Promise<void> {
  await chooseWallpaper(id);
  close?.();
}

/** The picker's initial focus, keeping the original chosen wallpaper first. */
export function focusWallpaperPicker(panel: HTMLElement | null): void {
  const button =
    panel?.querySelector<HTMLButtonElement>('[data-wallpaper-choice][aria-pressed="true"]') ??
    panel?.querySelector<HTMLButtonElement>('[data-wallpaper-choice]') ??
    panel?.querySelector<HTMLButtonElement>('[data-testid="wallpapers-import"]');
  button?.focus();
}

export function wallpaperGridIndex(current: number, key: string, count: number, columns: number): number {
  if (count === 0) return 0;
  if (key === 'Home') return 0;
  if (key === 'End') return count - 1;
  if (key === 'ArrowRight') return Math.min(count - 1, current + 1);
  if (key === 'ArrowLeft') return Math.max(0, current - 1);
  if (key === 'ArrowDown' && current + columns < count) return current + columns;
  if (key === 'ArrowUp' && current - columns >= 0) return current - columns;
  return current;
}
/**
 * Whether a press outside the picker's own box leaves it open: on its ▾ (which toggles it itself), in a menu or dialog
 * of its own (a wallpaper's menu, its editor, Delete's question: portals over it), or in the open card of its own ?
 * (Help's card is a portal too: alpha.28's panel stayed in sight as Got it closed its card, so the picker does).
 * `asked`: its editor or question stands over it. The picker draws them, so it would take them with it: no press is its
 * own then, also not on what is dimmed round them, where a double click's second press lands.
 */
export function pickerKeeps(
  target: Element,
  picker: Pick<Element, 'contains' | 'querySelector'> | null,
  opener: Pick<Element, 'contains'> | null,
  asked = false,
): boolean {
  if (asked || picker?.contains(target) || opener?.contains(target)) return true;
  if (target.closest('[role="menu"], [role="dialog"], [role="alertdialog"]')) return true;
  const card = target.closest('[data-testid="what-is-this"]');
  return (
    card !== null &&
    card.id !== '' &&
    picker?.querySelector(`[aria-controls="${CSS.escape(card.id)}"]`) != null
  );
}

/** Closing remains an immediate native command, independent of optional operator paint. */
export function dismissWallpaperPicker(node: HTMLElement | null, onClose: () => void): void {
  try {
    leaveOperatorPaint(node, 'pop');
  } finally {
    onClose();
  }
}
