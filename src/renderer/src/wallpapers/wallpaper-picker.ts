import { leaveOperatorPaint } from '../motion/operator-owner';
import { chooseWallpaper } from './wallpaper-store';

export interface WallpaperPickerBox {
  left: number;
  bottom: number;
  width: number;
  maxHeight: number;
}

export function wallpaperPickerBox(
  anchor: { left: number; top: number; width: number },
  columnTop: number,
  viewportHeight: number,
): WallpaperPickerBox {
  return {
    left: anchor.left + 6,
    bottom: Math.max(0, viewportHeight - anchor.top),
    width: Math.max(0, anchor.width - 12),
    maxHeight: Math.max(0, Math.floor(anchor.top - columnTop - 8)),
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
/** Closing remains an immediate native command, independent of optional operator paint. */
export function dismissWallpaperPicker(node: HTMLElement | null, onClose: () => void): void {
  try {
    leaveOperatorPaint(node, 'pop');
  } finally {
    onClose();
  }
}
