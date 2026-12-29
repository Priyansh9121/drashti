import { useEffect, useRef } from 'react';
import { Words31 } from '../../ui/movement/Answers31';
import { videoCueReady } from '../../../../shared/video-and-sound/video-cue';
import { shortcutText } from '../../../../shared/controls/keymap';
import { addFileMenuItems, type FileTarget } from '../../files/file-menu';
import { useEngine } from '../../engine/engine-store';
import { Button } from '../../ui/buttons/Button';
import { cx } from '../../ui/drawing/cx';
import { Film } from '../../ui/drawing/icons';
import { dispatch } from '../actions';
import { useMode } from '../top-bar/mode-store';
import { ariaKeys } from './layer-clears';

function cueMenu(target: FileTarget) {
  if (target.kind !== 'video' || !target.mediaId) return [];
  const mediaId = target.mediaId;
  const playlist =
    target.playlistId && target.itemId ? { playlistId: target.playlistId, itemId: target.itemId } : undefined;
  return [
    {
      label: 'Cue',
      icon: Film,
      onSelect: () => void dispatch({ type: 'cueVideo', mediaId, ...(playlist ? { playlist } : {}) }),
    },
  ];
}

/** One first-frame preview, copied from LIVE's already loaded element, never another decoder. */
function CuedFrame({ id, ready, preparing }: { id: string; ready: boolean; preparing: boolean }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    if (!ready) return;
    let frame = 0;
    const draw = () => {
      const video = document.querySelector<HTMLVideoElement>(`video[data-cue-id="${CSS.escape(id)}"]`);
      const canvas = ref.current;
      if (!canvas) return;
      if (
        !video ||
        video.seeking ||
        video.dataset['state'] !== 'ready' ||
        video.readyState < HTMLMediaElement.HAVE_CURRENT_DATA ||
        video.videoWidth === 0
      ) {
        frame = requestAnimationFrame(draw);
        return;
      }
      const scale = Math.min(canvas.width / video.videoWidth, canvas.height / video.videoHeight);
      const width = video.videoWidth * scale,
        height = video.videoHeight * scale;
      canvas
        .getContext('2d')
        ?.drawImage(video, (canvas.width - width) / 2, (canvas.height - height) / 2, width, height);
    };
    draw();
    return () => cancelAnimationFrame(frame);
  }, [id, ready]);
  return (
    <canvas
      ref={ref}
      width={128}
      height={72}
      role="img"
      aria-label="Cued first frame"
      className={cx(
        'col-start-1 row-span-2 row-start-1 h-10 w-18 shrink-0 rounded-sm bg-black object-contain @max-[28rem]/cue:row-span-1 @max-[28rem]/cue:row-start-1 @max-[28rem]/cue:h-7 @max-[28rem]/cue:w-12',
        // Still black while it prepares: at LIVE's narrowest its room goes to the state words (below).
        preparing && '@max-[20rem]/cue:hidden',
      )}
    />
  );
}

export function VideoCueStrip() {
  useEffect(() => addFileMenuItems(cueMenu, { at: 'more' }), []);
  const cue = useEngine((s) => s.state?.videoCue);
  const mode = useMode((s) => s.mode);
  if (!cue || mode !== 'pro') return null;
  const ready = videoCueReady(cue);
  const platform =
    typeof navigator !== 'undefined' && /\bMac/u.test(navigator.userAgent) ? 'darwin' : 'win32';
  const said = `${cue.automatic ? 'Next video · Crossfade' : 'Cued video'} · ${cue.label}`;
  // At narrow widths the card is one row, as alpha.28 promised about its Go: the first frame, the name, the state, Go
  // and Cancel. The name gives way first (its whole words are in its title, as a slide line's are); the state words,
  // Go and Cancel stay whole. Below 20 rem (alpha.29's 300 px LIVE, CUE-CARD-ROWS) "Preparing first frame…" needs the
  // room of the first frame, still black until it is ready, so that box is left out while it prepares. Only the
  // first-frame error has a full-width row of its own under them. Noto Sans' Windows metrics exceed a 16 px line at
  // this size: 20 px lines contain the words. The buttons keep the same right edge and top edge in every state.
  const row = !cue.error;
  const preparing = !ready && !cue.error;
  return (
    <div className="@container/cue">
      <div
        data-testid="video-cue"
        className={cx(
          'grid grid-cols-[4.5rem_minmax(0,1fr)_auto_auto] grid-rows-[auto_auto] items-start gap-x-2 rounded-md border border-line bg-panel-2 p-2 text-xs',
          '@max-[28rem]/cue:grid-cols-[3rem_minmax(0,1fr)_auto_auto_auto] @max-[28rem]/cue:p-1',
          preparing && '@max-[20rem]/cue:grid-cols-[minmax(0,1fr)_auto_auto_auto]',
          cue.error && '@max-[28rem]/cue:gap-y-1',
        )}
      >
        <CuedFrame id={cue.id} ready={ready} preparing={preparing} />
        <div
          className={cx(
            'col-start-2 row-start-1 min-w-0 truncate leading-5 font-semibold @max-[28rem]/cue:col-start-2 @max-[28rem]/cue:self-center',
            cue.error && '@max-[28rem]/cue:col-span-2',
            preparing && '@max-[20rem]/cue:col-start-1',
          )}
          title={said}
        >
          {said}
        </div>
        <div
          className={cx(
            'col-start-2 row-start-2 min-w-0 leading-5',
            row
              ? '@max-[28rem]/cue:col-start-3 @max-[28rem]/cue:row-start-1 @max-[28rem]/cue:self-center @max-[28rem]/cue:whitespace-nowrap'
              : '@max-[28rem]/cue:col-span-full @max-[28rem]/cue:col-start-1 @max-[28rem]/cue:row-start-2',
            preparing && '@max-[20rem]/cue:col-start-2',
          )}
          role="status"
        >
          <div className={cue.error ? 'text-warning-fg' : 'text-muted'}>
            <Words31>{cue.error ?? (ready ? 'Cue ready' : 'Preparing first frame…')}</Words31>
          </div>
        </div>
        <Button
          size="sm"
          variant="primary"
          aria-label="Go cued video"
          aria-keyshortcuts={cue.automatic ? undefined : ariaKeys('goVideoCue', platform)}
          title={cue.automatic ? 'Go cued video' : `Go cued video (${shortcutText('goVideoCue', platform)})`}
          className={cx(
            'col-start-3 row-span-2 row-start-1 @max-[28rem]/cue:col-start-4 @max-[28rem]/cue:row-span-1 @max-[28rem]/cue:row-start-1',
            preparing && '@max-[20rem]/cue:col-start-3',
          )}
          // A show control (alpha.24, the bug hunt's S3-1): it changes the screens at once and never moves.
          instant
          disabled={!ready}
          onClick={() => void dispatch({ type: 'goVideoCue', cueId: cue.id })}
        >
          Go
        </Button>
        <Button
          size="sm"
          aria-label="Cancel video cue"
          className={cx(
            'col-start-4 row-span-2 row-start-1 @max-[28rem]/cue:col-start-5 @max-[28rem]/cue:row-span-1 @max-[28rem]/cue:row-start-1',
            preparing && '@max-[20rem]/cue:col-start-4',
          )}
          instant
          onClick={() => void dispatch({ type: 'cancelVideoCue' })}
        >
          Cancel
        </Button>
      </div>
    </div>
  );
}
