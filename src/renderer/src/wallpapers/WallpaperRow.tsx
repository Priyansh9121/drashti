import { useEffect } from 'react';
import type { OperatorAction } from '../../../shared/keymap';
import { shortcutText } from '../../../shared/keymap';
import { wallpaperMissing } from '../../../shared/wallpaper-missing';
import type { WallpapersView } from '../../../shared/wallpapers';
import { useShowState } from '../practice/practice-store';
import { Button } from '../ui/Button';
import { FileQuestion } from '../ui/icons';
import { TurningChevron } from '../ui/TurningChevron';
import { MediaStill } from '../render/MediaStill';
import { ariaKeys } from '../operator/layer-clears';
import { useKeymapNow } from '../operator/single-keys-store';
import { useWallpapers, watchWallpapers } from './wallpaper-store';
import { wallpaperRowModel } from './wallpaper-row';
import { addWhenEndsToMenu } from './when-ends';
import './wallpaper-row.css';

/** The row's words for the chosen wallpaper's missing pictures, said after its name: one row in the window, one id. */
export const WALLPAPER_ROW_MISSING_NOTE = 'wallpaper-row-missing-note';

/**
 * What alpha.28's Wallpapers panel did once for the window, always mounted under the playlists: watch the wallpapers,
 * and put When it ends in every video's menu. In the arrangements the panel is drawn only inside the open picker, so
 * the always-mounted row does both: When it ends is in a video's menu before the picker has ever been opened
 * (wallpapers.spec.ts's When it ends test).
 */
export function startWallpaperRow(): void {
  watchWallpapers();
  addWhenEndsToMenu();
}

export interface WallpaperRowProps {
  platform: string;
  run: (action: OperatorAction) => void;
  /** Opens the approved chooser, without toggling the wallpaper cover. */
  onChoose: () => void;
  pickerExpanded?: boolean;
  pickerControls?: string;
}

export interface WallpaperRowViewProps extends Omit<WallpaperRowProps, 'platform'> {
  on: boolean;
  view: WallpapersView | null;
  keyText: string;
  /** Its keys for a screen reader that its name (keyText) does not say already. */
  keys?: string;
}

/** The approved split control. Its caller owns the chooser’s state and placement. */
export function WallpaperRowView({
  on,
  view,
  run,
  keyText,
  keys,
  onChoose,
  pickerExpanded = false,
  pickerControls,
}: WallpaperRowViewProps) {
  const model = wallpaperRowModel(view, on);
  // The chosen wallpaper's pictures gone or still to convert (QA24-WALLBLACK-1, bughunt S1-1): said here too, never a
  // silent black thumbnail. alpha.28's panel said it under the playlists at all times; the picker holds that panel's
  // tile marks, notice and Find…, so the shut row carries the tile's mark and the panel's words (shared/wallpaper-missing).
  const missing = model.chosen ? wallpaperMissing(model.chosen) : null;
  return (
    <div className="arrangement-wallpaper-row-container">
      <div className="arrangement-wallpaper-row" role="group" aria-label="Wallpaper">
        <Button
          instant
          data-testid="wallpaper-button"
          data-lit={on ? 'true' : undefined}
          className="arrangement-wallpaper-main"
          // Only the keys its name does not say (a25 item 36, as the bar's own clears: LayerBar.tsx otherKeys).
          aria-keyshortcuts={keys}
          // Its name stays "Wallpaper" and its key; what is missing is its description, said after the name.
          aria-describedby={missing ? WALLPAPER_ROW_MISSING_NOTE : undefined}
          data-missing={missing?.kind}
          title={
            model.chosen
              ? `Wallpaper: ${model.chosen.name}${missing ? `, ${missing.label}` : ''}`
              : 'Wallpaper: none chosen (black)'
          }
          onClick={() => run('toggleWallpaper')}
          kbd={keyText}
        >
          <span
            className="arrangement-wallpaper-thumbnail"
            data-wallpaper-thumbnail={model.thumbnailId ?? ''}
            data-missing={missing?.kind}
            aria-hidden="true"
          >
            {model.thumbnailId ? <MediaStill mediaId={model.thumbnailId} media="image" /> : null}
            {missing && (
              // alpha.28's mark on a row's small picture (WallpapersPanel.tsx wallpaper-some-missing): in its corner
              // while the others go round, over the whole thumbnail where none is left to show.
              <span className="arrangement-wallpaper-missing" data-testid="wallpaper-row-missing">
                <FileQuestion size={10} />
              </span>
            )}
          </span>
          <span className="arrangement-wallpaper-words">{model.words}</span>
        </Button>
        <Button
          size="sm"
          className="arrangement-wallpaper-choose"
          data-testid="wallpaper-choose"
          aria-label="Choose the wallpaper"
          aria-expanded={pickerExpanded}
          aria-controls={pickerControls}
          title="Choose the wallpaper"
          onClick={onChoose}
        >
          {/* In a face of its own: what is straight in a button gives with its press, and this turns as well. */}
          <span data-console-motion-paint30="" className="inline-flex">
            <TurningChevron open={pickerExpanded} from="down" />
          </span>
        </Button>
      </div>
      {missing && (
        <span id={WALLPAPER_ROW_MISSING_NOTE} hidden>
          {missing.notice}
          {missing.find.length > 0 ? ' Find… is in Choose the wallpaper.' : ''}
        </span>
      )}
    </div>
  );
}

export function WallpaperRow(props: WallpaperRowProps) {
  const state = useShowState();
  const view = useWallpapers((wallpapers) => wallpapers.view);
  const keymap = useKeymapNow();
  useEffect(() => {
    startWallpaperRow();
  }, []);
  const keyText = shortcutText('toggleWallpaper', props.platform, keymap);
  const all = ariaKeys('toggleWallpaper', props.platform, keymap)?.split(' ') ?? [];
  const others = keyText === '' ? all : all.slice(1);
  return (
    <WallpaperRowView
      {...props}
      on={state?.wallpaper ?? false}
      view={view}
      keyText={keyText}
      keys={others.length > 0 ? others.join(' ') : undefined}
    />
  );
}
