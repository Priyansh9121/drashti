import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  COMBINE_TRANSITION_MS,
  type CombineInto,
  type CombineTransition,
} from '../../../../shared/video-and-sound/video-copies';
import { formatDuration } from '../../../../shared/words/format';
import { MediaStill } from '../../render/video/MediaStill';
import { PictureBox } from '../../ui/Near';
import { insetCard } from '../../ui/lists/cards';
import { Button, IconButton } from '../../ui/buttons/Button';
import { Dialog } from '../../ui/dialogs/Dialog';
import { Field, Select } from '../../ui/panels/Field';
import { ArrowDown, ArrowUp, Trash2 } from '../../ui/drawing/icons';
import { Progress } from '../../ui/numbers/Progress';
import { focusQuietly } from '../../ui/dialogs/quiet-focus';
import { Checkbox } from '../../ui/buttons/Toggle';
import { Truncate } from '../../ui/lists/Truncate';
import { Waiting } from '../../ui/numbers/Waiting';
import {
  acceptsCombinedVideo,
  closeCombineVideos,
  combineJobWords,
  combineDestination,
  combineRequest,
  exportWords,
  followCombines,
  isGoing,
  leftWords,
  lengthWords,
  moved,
  stopCombine,
  useCombines,
  type CombineVideo,
} from './combine-videos';
import { usePlaylists } from '../../playlists/panel/playlist-store';
import { showInMedia } from '../list/library-store';

/** The transition's lengths offered: 0.5 to 3 s (COMBINE_TRANSITION_MS), by half seconds. */
const LENGTHS = [500, 1000, 1500, 2000, 2500, 3000] as const;

/**
 * Combine videos… (alpha.22): its window, from Media's right-click menu or the open playlist's (combine27). Mounted
 * and loaded by operator/LazyDialogs.tsx.
 */
export function Combine({
  initial,
  left,
  into,
}: {
  initial: CombineVideo[];
  left: number;
  into: CombineInto | null;
}) {
  const [order, setOrder] = useState(initial);
  /** Where a video was just removed: the keyboard goes to the row in its place, on its Remove, or an arrow of two left. */
  const removedAt = useRef<number | null>(null);
  const rows = useRef<HTMLOListElement>(null);
  useLayoutEffect(() => {
    if (removedAt.current === null) return;
    const row = rows.current?.children[Math.min(removedAt.current, order.length - 1)];
    removedAt.current = null;
    const key = [...(row?.querySelectorAll<HTMLElement>('button:enabled') ?? [])].at(-1);
    if (key) focusQuietly(key);
  }, [order]);
  const playlists = usePlaylists((s) => s.tree);
  const destinations = playlists.filter(acceptsCombinedVideo);
  const [playlistId, setPlaylistId] = useState(into?.playlistId ?? '');
  const destination = destinations.some((p) => p.id === playlistId)
    ? combineDestination(into, playlistId)
    : null;
  const [transition, setTransition] = useState<CombineTransition>('dissolve');
  const [transitionMs, setTransitionMs] = useState<number>(COMBINE_TRANSITION_MS.usual);
  const [saveCopy, setSaveCopy] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const jobs = useCombines((s) => s.jobs) ?? [];
  const unread = useCombines((s) => s.unread);
  // Export…'s words, by combine.
  const [exported, setExported] = useState<Record<string, string>>({});
  useEffect(() => void followCombines(), []);
  const ids = order.map((v) => v.id);
  // The same videos in the same order already waiting or combining: not asked twice.
  const going = jobs.some((job) => isGoing(job) && job.mediaIds.join(' ') === ids.join(' '));
  const length = lengthWords(order, transition, transitionMs);
  const combine = async () => {
    if (destination === null) {
      setMessage('Choose a playlist for the combined video.');
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      const result = await window.drashti.media.combineVideos(
        combineRequest(ids, transition, transitionMs, saveCopy, destination, into?.itemIds),
      );
      if (!result.ok) setMessage(result.message);
      else await followCombines();
    } catch {
      setMessage(
        'The videos could not be queued. Check them and the drive’s free space, then Combine again.',
      );
    } finally {
      setBusy(false);
    }
  };
  // Export… (media:export-file, the one helper a22-save-trim's rows use too): its words beside the combine.
  const exportJob = async (id: string, mediaId: string) => {
    try {
      const words = exportWords(await window.drashti.media.exportFile(mediaId));
      if (words) setExported((now) => ({ ...now, [id]: words }));
    } catch {
      setExported((now) => ({ ...now, [id]: 'The video could not be exported. Try Export… again.' }));
    }
  };
  return (
    <Dialog
      title="Combine videos"
      onClose={closeCombineVideos}
      testId="combine-videos"
      footer={
        <>
          {/* Close before Combine, the main action last, as in every dialog (alpha.27, ui-dialogs11). */}
          <Button onClick={closeCombineVideos}>Close</Button>
          <Button
            variant="primary"
            busy={busy}
            disabled={going || destination === null}
            onClick={() => void combine()}
          >
            Combine
          </Button>
        </>
      }
    >
      <div className="space-y-3">
        <p className="text-sm text-muted">
          They play one after the other, in this order, as one new video. Your own videos stay as they are
          {initial.length > 2 && ', and one you remove here stays in Media'}. While a video or a sound plays,
          the stream is on air or a recording goes on, it waits.
        </p>
        {jobs.length > 0 && (
          <ul className="space-y-2" aria-label="Combines">
            {jobs.map((job) => {
              const [line, ...more] = combineJobWords(job);
              return (
                <li
                  key={job.id}
                  {...insetCard('space-y-1 p-2 text-sm', false)}
                  data-testid="combine-videos-job"
                  data-state={job.state}
                >
                  <p role="status" className={job.state === 'failed' ? 'text-danger-fg' : undefined}>
                    {job.state === 'preparing' && <Waiting kind="making" className="mr-1.5" />}
                    {line}
                  </p>
                  {more.map((words) => (
                    <p key={words} className="text-xs text-muted">
                      {words}
                    </p>
                  ))}
                  {exported[job.id] && <p className="text-xs text-muted">{exported[job.id]}</p>}
                  {job.state === 'preparing' && (
                    <Progress value={job.progress ?? 0} label={`Combining “${job.name}”`} />
                  )}
                  {isGoing(job) && (
                    <p className="text-xs text-muted">
                      You can close this window: it goes on, and Drashti says when the video is ready.
                    </p>
                  )}
                  <div className="flex flex-wrap gap-2">
                    {/* Once the new video is in Media (saving its copy to a file), there is nothing left to stop. */}
                    {isGoing(job) && job.mediaId === null && (
                      <Button size="sm" onClick={() => void stopCombine(job.id)}>
                        Stop
                      </Button>
                    )}
                    {job.state === 'done' && job.mediaId && (
                      <>
                        <Button
                          size="sm"
                          onClick={() => {
                            closeCombineVideos();
                            void showInMedia(job.mediaId ?? '');
                          }}
                        >
                          Show in Media
                        </Button>
                        <Button size="sm" onClick={() => void exportJob(job.id, job.mediaId ?? '')}>
                          Export…
                        </Button>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
        {leftWords(left) && <p className="text-sm text-warning-fg">{leftWords(left)}</p>}
        <ol ref={rows} className="space-y-1" aria-label="Videos, in the order they play">
          {order.map((video, at) => (
            <li
              key={video.id}
              className="flex items-center gap-2 rounded-sm border border-line px-2 py-1"
              data-testid="combine-videos-row"
            >
              <span className="w-5 shrink-0 text-right text-xs text-muted tabular-nums" aria-hidden="true">
                {at + 1}
              </span>
              <PictureBox
                aria-hidden="true"
                data-a11y-picture
                className="relative aspect-video h-9 shrink-0 overflow-hidden rounded-sm bg-black"
              >
                <MediaStill mediaId={video.id} media="video" />
              </PictureBox>
              <Truncate text={video.name} className="min-w-0 flex-1 text-sm" />
              {video.durationMs ? (
                <span className="shrink-0 text-xs text-muted tabular-nums">
                  {formatDuration(video.durationMs)}
                </span>
              ) : null}
              <IconButton
                icon={ArrowUp}
                size="sm"
                label={`Move “${video.name}” up`}
                disabled={at === 0}
                onClick={() => setOrder((now) => moved(now, at, -1))}
              />
              <IconButton
                icon={ArrowDown}
                size="sm"
                label={`Move “${video.name}” down`}
                disabled={at === order.length - 1}
                onClick={() => setOrder((now) => moved(now, at, 1))}
              />
              {initial.length > 2 && (
                <IconButton
                  icon={Trash2}
                  size="sm"
                  label={`Remove “${video.name}”${order.length > 2 ? '' : ': two videos are the fewest to combine'}`}
                  disabled={order.length <= 2}
                  onClick={() => {
                    removedAt.current = at;
                    setOrder((now) => now.filter((v) => v !== video));
                  }}
                />
              )}
            </li>
          ))}
        </ol>
        {length && <p className="text-sm text-muted">{length}</p>}
        {/* The owner, 24 Nov 2026: "transition between 2 merged videos". */}
        <div className="flex flex-wrap gap-3">
          <Field label="Transition">
            <Select value={transition} onChange={(e) => setTransition(e.target.value as CombineTransition)}>
              <option value="dissolve">Dissolve</option>
              <option value="fade-black">Fade through black</option>
              <option value="cut">Cut</option>
            </Select>
          </Field>
          {transition !== 'cut' && (
            <Field label="Length">
              <Select value={String(transitionMs)} onChange={(e) => setTransitionMs(Number(e.target.value))}>
                {LENGTHS.map((ms) => (
                  <option key={ms} value={String(ms)}>
                    {`${String(ms / 1000)} s`}
                  </option>
                ))}
              </Select>
            </Field>
          )}
        </div>
        {transition !== 'cut' && (
          <p className="text-xs text-muted">
            The same transition goes between each two. A video too short for it is joined with a plain cut
            there: a video between two others needs twice the transition’s length.
          </p>
        )}
        <Field label="Save combined video in playlist">
          <Select value={playlistId} disabled={busy || going} onChange={(e) => setPlaylistId(e.target.value)}>
            <option value="">Choose a playlist first…</option>
            {destinations.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </Field>
        {destinations.length === 0 && (
          <p className="text-sm text-muted">Create a playlist, then come back to combine your videos.</p>
        )}
        {/* The owner, 24 Nov 2026: "export button as well to download". */}
        <div>
          <Checkbox
            label="Also save a copy to a file"
            checked={saveCopy}
            onChange={(e) => setSaveCopy(e.target.checked)}
          />
        </div>
        {(message ?? unread) && (
          <p role="alert" className="text-sm text-danger-fg">
            {message ?? 'The list of combines could not be read. Open Combine videos… again.'}
          </p>
        )}
      </div>
    </Dialog>
  );
}
