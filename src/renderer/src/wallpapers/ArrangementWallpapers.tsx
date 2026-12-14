import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { DragEvent } from 'react';
import type { OperatorAction } from '../../../shared/keymap';
import { dragKind, droppedIds, droppedPaths, hasFiles } from '../playlists/drag';
import { addWallpaperFiles, addWallpapers } from './wallpaper-store';
import { WallpaperRow } from './WallpaperRow';
import { WallpaperPicker } from './WallpaperPicker';
import { wallpaperHover, wallpaperPickerBox, type WallpaperPickerBox } from './wallpaper-picker';

const takes = (event: DragEvent) => hasFiles(event) || dragKind(event) === 'media';

/** Self-contained body for the grid’s wallpaper slot. Row and picker share one set of existing wallpaper commands. */
export function ArrangementWallpapers({
  platform,
  run,
}: {
  platform: string;
  run: (action: OperatorAction) => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  const [open, setOpen] = useState(false);
  const [box, setBox] = useState<WallpaperPickerBox | null>(null);
  const [zone, setZone] = useState<'left' | 'right'>('left');
  const close = useCallback(() => {
    setOpen(false);
  }, []);
  const toggle = useCallback(() => {
    setOpen((shown) => !shown);
  }, []);
  const show = useCallback(() => {
    setOpen(true);
  }, []);
  const opener = useCallback(
    () => root.current?.querySelector<HTMLElement>('[data-testid="wallpaper-choose"]') ?? null,
    [],
  );
  const returnFocus = useCallback(() => {
    opener()?.focus();
  }, [opener]);
  const hover = useMemo(() => wallpaperHover(show), [show]);
  useEffect(
    () => () => {
      hover.leave();
    },
    [hover],
  );
  useEffect(() => {
    if (open) hover.leave();
  }, [hover, open]);

  useLayoutEffect(() => {
    const element = root.current;
    if (!open || !element) return;
    const arrangement = element.closest<HTMLElement>('[data-arrangement]');
    const top =
      arrangement?.querySelector<HTMLElement>('[data-arrangement-slot="top"]') ??
      document.querySelector<HTMLElement>('[data-arrangement-slot="top"]');
    const measure = () => {
      setBox(
        wallpaperPickerBox(
          element.getBoundingClientRect(),
          top?.getBoundingClientRect().bottom ?? 0,
          window.innerHeight,
        ),
      );
      setZone(arrangement?.getAttribute('data-arrangement') === 'mirror' ? 'right' : 'left');
    };
    const resize = new ResizeObserver(measure);
    resize.observe(element);
    if (top) resize.observe(top);
    if (arrangement) resize.observe(arrangement);
    const attributes = new MutationObserver(measure);
    if (arrangement)
      attributes.observe(arrangement, { attributes: true, attributeFilter: ['data-arrangement'] });
    window.addEventListener('resize', measure);
    measure();
    return () => {
      resize.disconnect();
      attributes.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [open]);

  return (
    <div
      ref={root}
      className="arrangement-wallpaper-control"
      onDragOver={(event) => {
        if (!takes(event)) return;
        event.preventDefault();
        event.stopPropagation();
        if (!open) hover.enter();
      }}
      onDragLeave={(event) => {
        const bounds = event.currentTarget.getBoundingClientRect();
        if (
          event.clientX >= bounds.left &&
          event.clientX <= bounds.right &&
          event.clientY >= bounds.top &&
          event.clientY <= bounds.bottom
        )
          return;
        hover.leave();
      }}
      onDrop={(event) => {
        hover.leave();
        if (!takes(event)) return;
        event.preventDefault();
        event.stopPropagation();
        if (hasFiles(event)) void addWallpaperFiles(droppedPaths(event));
        else void addWallpapers(droppedIds(event, 'media'));
        show();
      }}
    >
      <WallpaperRow
        platform={platform}
        run={run}
        onChoose={toggle}
        pickerExpanded={open}
        pickerControls="wallpaper-picker"
      />
      {open && box && (
        <WallpaperPicker box={box} zone={zone} onClose={close} returnFocus={returnFocus} opener={opener} />
      )}
    </div>
  );
}
