import { useEffect } from 'react';
import type { OperatorAction } from '../../../shared/controls/keymap';
import { shortcutText } from '../../../shared/controls/keymap';
import { wallpaperMissing, type WallpaperMissing } from '../../../shared/wallpapers/wallpaper-missing';
import type { WallpapersView } from '../../../shared/wallpapers/wallpapers';
import { useShowState } from '../practice/practice-store';
import { Button } from '../ui/buttons/Button';
import { FileQuestion, Wallpaper as WallpaperIcon } from '../ui/drawing/icons';
import { TurningChevron } from '../ui/panels/TurningChevron';
import { MediaStill } from '../render/video/MediaStill';
import { ariaKeys } from '../operator/live/layer-clears';
import { useKeymapNow } from '../operator/keys/single-keys-store';
import { useWallpapers, watchWallpapers } from './wallpaper-store';
import { wallpaperRowModel, type WallpaperRowModel } from './wallpaper-row';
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
  /** Beside the folded column's rail there is room for one key: the picture, and it opens the chooser. */
  rail?: boolean;
}

interface WallpaperSwitchProps {
  on: boolean;
  view: WallpapersView | null;
  run: (action: OperatorAction) => void;
  keyText: string;
  /** Its keys for a screen reader that its name (keyText) does not say already. */
  keys?: string;
}
export interface WallpaperRowViewProps extends Omit<WallpaperRowProps, 'platform'>, WallpaperSwitchProps {}

const missingOf = ({ chosen }: WallpaperRowModel) => (chosen ? wallpaperMissing(chosen) : null);

function picture({ thumbnailId }: WallpaperRowModel, missing: WallpaperMissing | null) {
  return (
    <span
      className="arrangement-wallpaper-thumbnail"
      data-wallpaper-thumbnail={thumbnailId ?? ''}
      data-missing={missing?.kind}
      aria-hidden="true"
    >
      {thumbnailId ? <MediaStill mediaId={thumbnailId} media="image" /> : null}
      {missing && (
        // alpha.28's mark on a row's small picture (WallpapersPanel.tsx wallpaper-some-missing): in its corner
        // while the others go round, over the whole thumbnail where none is left to show.
        <span className="arrangement-wallpaper-missing" data-testid="wallpaper-row-missing">
          <FileQuestion size={10} />
        </span>
      )}
    </span>
  );
}

/** The Wallpaper on and off. */
function switchKey({ on, view, run, keyText, keys }: WallpaperSwitchProps) {
  const model = wallpaperRowModel(view, on);
  const missing = missingOf(model);
  return (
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
      {picture(model, missing)}
      <span className="arrangement-wallpaper-words">{model.words}</span>
    </Button>
  );
}

/** The approved split control. Its caller owns the chooser’s state and placement. */
export function WallpaperRowView({
  onChoose,
  pickerExpanded = false,
  pickerControls,
  rail = false,
  ...props
}: WallpaperRowViewProps) {
  const model = wallpaperRowModel(props.view, props.on);
  // The chosen wallpaper's pictures gone or still to convert (QA24-WALLBLACK-1, bughunt S1-1): said here too, never a
  // silent black thumbnail. alpha.28's panel said it under the playlists at all times; the picker holds that panel's
  // tile marks, notice and Find…, so the shut row carries the tile's mark and the panel's words (shared/wallpaper-missing).
  const missing = missingOf(model);
  return (
    <div className="arrangement-wallpaper-row-container">
      <div
        className="arrangement-wallpaper-row"
        role="group"
        aria-label="Wallpaper"
        data-one-key={rail ? '' : undefined}
      >
        {!rail && switchKey(props)}
        {/* One button in the row and in the rail, so the keyboard stays on it as the column folds. */}
        <Button
          size="sm"
          className={rail ? 'arrangement-wallpaper-main' : 'arrangement-wallpaper-choose'}
          data-testid="wallpaper-choose"
          aria-expanded={pickerExpanded}
          aria-controls={pickerControls}
          {...(rail
            ? {
                'aria-label': model.words,
                'aria-describedby': missing ? WALLPAPER_ROW_MISSING_NOTE : undefined,
                'data-lit': props.on ? 'true' : undefined,
                'data-tip': pickerExpanded ? undefined : model.words,
              }
            : { 'aria-label': 'Choose the wallpaper', title: 'Choose the wallpaper' })}
          onClick={onChoose}
        >
          {rail ? (
            model.chosen ? (
              picture(model, missing)
            ) : (
              <WallpaperIcon size={18} aria-hidden="true" />
            )
          ) : (
            // In a face of its own: what is straight in a button gives with its press, and this turns as well.
            <span data-console-motion-paint30="" className="inline-flex">
              <TurningChevron open={pickerExpanded} from="down" />
            </span>
          )}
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

function useSwitch(platform: string) {
  const state = useShowState();
  const view = useWallpapers((wallpapers) => wallpapers.view);
  const keymap = useKeymapNow();
  const keyText = shortcutText('toggleWallpaper', platform, keymap);
  const all = ariaKeys('toggleWallpaper', platform, keymap)?.split(' ') ?? [];
  const others = keyText === '' ? all : all.slice(1);
  return {
    on: state?.wallpaper ?? false,
    view,
    keyText,
    keys: others.length > 0 ? others.join(' ') : undefined,
  };
}

/** The Wallpaper on and off at the chooser's foot, for the rail, whose one key opens the chooser. */
export function WallpaperSwitch({ platform, run }: Pick<WallpaperRowProps, 'platform' | 'run'>) {
  const now = useSwitch(platform);
  return (
    <div className="arrangement-wallpaper-row" data-one-key="">
      {switchKey({ ...now, run })}
    </div>
  );
}

export function WallpaperRow(props: WallpaperRowProps) {
  const now = useSwitch(props.platform);
  useEffect(() => {
    startWallpaperRow();
  }, []);
  return <WallpaperRowView {...props} {...now} />;
}
