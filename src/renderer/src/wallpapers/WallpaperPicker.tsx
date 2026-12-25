import { useCallback, useEffect, useLayoutEffect, useRef, type ReactNode, type Ref } from 'react';
import { createPortal } from 'react-dom';
import { onPagePress } from '../ui/buttons/page-press';
import type { WallpaperPickerBox } from './wallpaper-picker';
import {
  dismissWallpaperPicker,
  focusWallpaperPicker,
  pickerKeeps,
  wallpaperGridIndex,
} from './wallpaper-picker';
import { WallpapersPanel } from './WallpapersPanel';
import './wallpaper-picker.css';

export interface WallpaperPickerProps {
  onClose: () => void;
  returnFocus?: () => void;
  box: WallpaperPickerBox;
  zone?: 'left' | 'right';
  panelRef?: Ref<HTMLDivElement>;
  opener?: () => HTMLElement | null;
  /** Under the wallpapers. */
  foot?: ReactNode;
}

/** The approved non-modal view, using the existing panel’s commands, dialogs and undo paths. */
export function WallpaperPickerView({ onClose, box, zone = 'left', panelRef, foot }: WallpaperPickerProps) {
  return (
    <div
      ref={panelRef}
      id="wallpaper-picker"
      data-testid="wallpaper-picker"
      data-wallpaper-zone={zone}
      className="wallpaper-picker"
      role="dialog"
      aria-label="Choose the wallpaper"
      aria-modal={false}
      style={{ position: 'fixed', ...box }}
      onKeyDown={(event) => {
        if (event.defaultPrevented || !event.currentTarget.contains(event.target as Node)) return;
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          onClose();
          return;
        }
        const grid = (event.target as Element).closest<HTMLElement>('[data-wallpaper-grid]');
        if (!grid) return;
        const buttons = Array.from(grid.querySelectorAll<HTMLButtonElement>('[data-wallpaper-choice]'));
        const button = (event.target as Element).closest<HTMLButtonElement>('button');
        const current = button === null ? -1 : buttons.indexOf(button);
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          event.stopPropagation();
          if (!event.repeat) buttons[current]?.click();
          return;
        }
        if (!['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
        event.preventDefault();
        event.stopPropagation();
        const columns = getComputedStyle(grid).gridTemplateColumns.trim().split(/\s+/u).length;
        buttons[wallpaperGridIndex(Math.max(0, current), event.key, buttons.length, columns)]?.focus();
      }}
    >
      <WallpapersPanel fill picker onClose={onClose} onChosen={onClose} />
      {foot}
    </div>
  );
}

export function WallpaperPicker(props: WallpaperPickerProps) {
  const ref = useRef<HTMLDivElement>(null);
  const { onClose: close, returnFocus, opener } = props;
  const onClose = useCallback(() => dismissWallpaperPicker(ref.current, close), [close]);
  useLayoutEffect(() => {
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    focusWallpaperPicker(ref.current);
    return () => {
      if (returnFocus) returnFocus();
      else if (before?.isConnected) before.focus();
    };
  }, [returnFocus]);
  useEffect(() => {
    const stopHearing = onPagePress((target) => {
      // The existing file menu, wallpaper editor/confirmation and its ?'s card are portals: usable over this picker.
      const asked = document.querySelector('[aria-modal="true"]') !== null;
      if (!(target instanceof Element) || pickerKeeps(target, ref.current, opener?.() ?? null, asked)) return;
      onClose();
      // A press on what takes no keyboard (an empty place, a heading) leaves it nowhere: then the key has it back.
      setTimeout(() => {
        if (document.activeElement === document.body) returnFocus?.();
      });
    });
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      const target = event.target;
      if (target instanceof Element && target.closest('[role="menu"], [role="dialog"], [role="alertdialog"]'))
        return;
      event.preventDefault();
      onClose();
    };
    window.addEventListener('keydown', escape);
    return () => {
      stopHearing();
      window.removeEventListener('keydown', escape);
    };
  }, [onClose, opener, returnFocus]);
  return createPortal(<WallpaperPickerView {...props} onClose={onClose} panelRef={ref} />, document.body);
}
