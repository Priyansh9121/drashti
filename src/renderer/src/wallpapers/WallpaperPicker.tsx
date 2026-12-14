import { useCallback, useEffect, useLayoutEffect, useRef, type Ref } from 'react';
import { createPortal } from 'react-dom';
import type { WallpaperPickerBox } from './wallpaper-picker';
import { dismissWallpaperPicker, focusWallpaperPicker, wallpaperGridIndex } from './wallpaper-picker';
import { WallpapersPanel } from './WallpapersPanel';
import './wallpaper-picker.css';

export interface WallpaperPickerProps {
  onClose: () => void;
  returnFocus?: () => void;
  box: WallpaperPickerBox;
  zone?: 'left' | 'right';
  panelRef?: Ref<HTMLDivElement>;
  opener?: () => HTMLElement | null;
}

/** The approved non-modal view, using the existing panel’s commands, dialogs and undo paths. */
export function WallpaperPickerView({ onClose, box, zone = 'left', panelRef }: WallpaperPickerProps) {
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
    const outside = (event: MouseEvent) => {
      const target = event.target;
      if (!(target instanceof Element) || ref.current?.contains(target)) return;
      if (opener?.()?.contains(target)) return;
      // The existing file menu and wallpaper editor/confirmation are portals: they remain usable over this picker.
      if (target.closest('[role="menu"], [role="dialog"], [role="alertdialog"]')) return;
      onClose();
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      const target = event.target;
      if (target instanceof Element && target.closest('[role="menu"], [role="dialog"], [role="alertdialog"]'))
        return;
      event.preventDefault();
      onClose();
    };
    document.addEventListener('mousedown', outside, true);
    window.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('mousedown', outside, true);
      window.removeEventListener('keydown', escape);
    };
  }, [onClose, opener]);
  return createPortal(<WallpaperPickerView {...props} onClose={onClose} panelRef={ref} />, document.body);
}
