import { useEffect } from 'react';
import type { OperatorAction } from '../../../shared/keymap';
import { shortcutText } from '../../../shared/keymap';
import type { WallpapersView } from '../../../shared/wallpapers';
import { useShowState } from '../practice/practice-store';
import { Button } from '../ui/Button';
import { ChevronDown, ChevronUp } from '../ui/icons';
import { MediaStill } from '../render/MediaStill';
import { ariaKeys } from '../operator/layer-clears';
import { useKeymapNow } from '../operator/single-keys-store';
import { useWallpapers, watchWallpapers } from './wallpaper-store';
import { wallpaperRowModel } from './wallpaper-row';
import './wallpaper-row.css';

export interface WallpaperRowProps {
  platform: string;
  run: (action: OperatorAction) => void;
  /** Must open working wallpaper access; the replacement picker’s appearance awaits separate approval. */
  onChoose: () => void;
  pickerExpanded?: boolean;
  pickerControls?: string;
}

export interface WallpaperRowViewProps extends Omit<WallpaperRowProps, 'platform'> {
  on: boolean;
  view: WallpapersView | null;
  keyText: string;
  keys?: string;
}

/** The approved split control. Its caller owns the working chooser; no picker appearance is defined here. */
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
  const Chevron = pickerExpanded ? ChevronUp : ChevronDown;
  return (
    <div className="arrangement-wallpaper-row-container">
      <div className="arrangement-wallpaper-row" role="group" aria-label="Wallpaper">
        <Button
          instant
          data-testid="wallpaper-button"
          data-lit={on ? 'true' : undefined}
          className="arrangement-wallpaper-main"
          aria-keyshortcuts={keys ?? (keyText === '' ? undefined : keyText)}
          title={model.chosen ? `Wallpaper: ${model.chosen.name}` : 'Wallpaper: none chosen (black)'}
          onClick={() => run('toggleWallpaper')}
          kbd={keyText}
        >
          <span
            className="arrangement-wallpaper-thumbnail"
            data-wallpaper-thumbnail={model.thumbnailId ?? ''}
            aria-hidden="true"
          >
            {model.thumbnailId ? <MediaStill mediaId={model.thumbnailId} media="image" /> : null}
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
          <Chevron size={14} aria-hidden="true" />
        </Button>
      </div>
    </div>
  );
}

export function WallpaperRow(props: WallpaperRowProps) {
  const state = useShowState();
  const view = useWallpapers((wallpapers) => wallpapers.view);
  const keymap = useKeymapNow();
  useEffect(() => {
    watchWallpapers();
  }, []);
  return (
    <WallpaperRowView
      {...props}
      on={state?.wallpaper ?? false}
      view={view}
      keyText={shortcutText('toggleWallpaper', props.platform, keymap)}
      keys={ariaKeys('toggleWallpaper', props.platform, keymap)}
    />
  );
}
