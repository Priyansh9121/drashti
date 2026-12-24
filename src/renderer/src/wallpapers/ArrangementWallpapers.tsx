import { useCallback, useLayoutEffect, useRef, useState } from 'react';
import type { DragEvent } from 'react';
import type { OperatorAction } from '../../../shared/keymap';
import { useLeftFolded31 } from '../operator/left-fold31';
import { dragKind, droppedIds, droppedPaths, dragsOver, hasFiles } from '../playlists/drag';
import { addWallpaperFiles, addWallpapers } from './wallpaper-store';
import { WallpaperRow } from './WallpaperRow';
import { WallpaperPicker } from './WallpaperPicker';
import { dismissWallpaperPicker, wallpaperPickerBox, type WallpaperPickerBox } from './wallpaper-picker';

const takes = (event: DragEvent) => hasFiles(event) || dragKind(event) === 'media';

/** Self-contained body for the grid’s wallpaper slot. Row and picker share one set of existing wallpaper commands. */
export function ArrangementWallpapers({
  platform,
  run,
}: {
  platform: string;
  run: (action: OperatorAction) => void;
}) {
  const root = useRef<HTMLElement>(null);
  const [open, setOpen] = useState(false);
  const [box, setBox] = useState<WallpaperPickerBox | null>(null);
  const [zone, setZone] = useState<'left' | 'right'>('left');
  const close = useCallback(() => {
    setOpen(false);
  }, []);
  // In the folded rail only its own key has room (operator/left-rail.css): the chooser goes with the column.
  if (useLeftFolded31() && open) setOpen(false);
  // Closed by its own button it leaves as it does by a press anywhere else (alpha.31): until then it only vanished.
  const toggle = useCallback(() => {
    if (open) dismissWallpaperPicker(document.getElementById('wallpaper-picker'), close);
    else setOpen((shown) => !shown);
  }, [open, close]);
  const opener = useCallback(
    () => root.current?.querySelector<HTMLElement>('[data-testid="wallpaper-choose"]') ?? null,
    [],
  );
  const returnFocus = useCallback(() => {
    opener()?.focus();
  }, [opener]);
  useLayoutEffect(() => {
    const element = root.current;
    if (!open || !element) return;
    const arrangement = element.closest<HTMLElement>('[data-arrangement]');
    const slot = element.closest<HTMLElement>('[data-arrangement-slot="wallpaper"]') ?? element;
    const top =
      arrangement?.querySelector<HTMLElement>('[data-arrangement-slot="top"]') ??
      document.querySelector<HTMLElement>('[data-arrangement-slot="top"]');
    const measure = () => {
      const anchor = element.getBoundingClientRect();
      setBox(
        wallpaperPickerBox(
          {
            left: anchor.left,
            width: anchor.width,
            top: Math.min(anchor.top, slot.getBoundingClientRect().top),
          },
          top?.getBoundingClientRect().bottom ?? 0,
          window.innerHeight,
        ),
      );
      setZone(arrangement?.getAttribute('data-arrangement') === 'mirror' ? 'right' : 'left');
    };
    const resize = new ResizeObserver(measure);
    resize.observe(element);
    if (slot !== element) resize.observe(slot);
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
    // A region of its own, the Wallpaper (its row and its chooser): the grid's wallpaper slot lies under the column
    // beside it, in no landmark of theirs, so its stops were in none (a11y-keyboard.spec.ts).
    <section
      ref={root}
      aria-label="Wallpaper"
      className="arrangement-wallpaper-control"
      {...dragsOver((event) => {
        if (!takes(event)) return;
        event.preventDefault();
        event.stopPropagation();
      })}
      onDrop={(event) => {
        if (!takes(event)) return;
        event.preventDefault();
        event.stopPropagation();
        if (hasFiles(event)) void addWallpaperFiles(droppedPaths(event));
        else void addWallpapers(droppedIds(event, 'media'));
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
    </section>
  );
}
