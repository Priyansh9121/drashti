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
import { addWhenEndsToMenu } from './when-ends';
import './wallpaper-row.css';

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
  const Chevron = pickerExpanded ? ChevronUp : ChevronDown;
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
