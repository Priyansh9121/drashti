import { useEffect, useState } from 'react';
import { markerTime } from '../../../shared/markers';
import type { TrimMediaKind } from '../../../shared/video-and-sound/trim';
import { Button } from '../ui/buttons/Button';
import { Checkbox } from '../ui/buttons/Toggle';
import { Download } from '../ui/drawing/icons';
import { insetCard } from '../ui/lists/cards';
import { WaitWords } from '../ui/numbers/Waiting';
import { showSave, stopSave, useSaves } from './save-store';
import type { TrimPoints } from './trim-points';

/** Where a part saved from `startMs` begins: the clean frame at or before it (asked once typing stops). */
export function useKeyframe(mediaId: string, startMs: number, video: boolean): number | null {
  const [found, setFound] = useState<{ startMs: number; atMs: number | null } | null>(null);
  useEffect(() => {
    // From the very beginning: no clean frame to look for.
    if (!video || startMs <= 0) return;
    let live = true;
    const t = setTimeout(() => {
      void window.drashti.media.keyframe(mediaId, startMs).then((r) => {
        if (live) setFound({ startMs, atMs: r.ok ? r.atMs : null });
      });
    }, 300);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [mediaId, startMs, video]);
  if (startMs <= 0) return 0;
  return found?.startMs === startMs ? found.atMs : null;
}

/** Save as MP4… (a video's part copied as it is) or Save as M4A… (a sound's), beside the start and end chosen. */
export function SavePart({
  mediaId,
  kind,
  trim,
  keyframeMs = null,
  onProblem,
}: {
  mediaId: string;
  kind: TrimMediaKind;
  trim: TrimPoints;
  /** A video's clean frame the copy begins at (useKeyframe), null until it is found. */
  keyframeMs?: number | null;
  onProblem: (problem: string | null) => void;
}) {
  const isVideo = kind === 'video';
  const [addToLibrary, setAddToLibrary] = useState(false);
  const [saveId, setSaveId] = useState<string | null>(null);
  const saveJob = useSaves((s) => (saveId ? (s.jobs.find((j) => j.id === saveId) ?? null) : null));
  const save = async () => {
    onProblem(trim.problem);
    if (trim.problem) return;
    const result = await window.drashti.media.saveTrim({ mediaId, kind, ...trim.ends, addToLibrary });
    if (!result.ok) onProblem(result.message);
    else if (result.job) setSaveId(result.job.id);
  };
  return (
    <section {...insetCard('space-y-2')} aria-label={isVideo ? 'Save as MP4' : 'Save as M4A'}>
      {!isVideo && (
        <p className="text-sm">
          Save the selected part as a new AAC audio copy in M4A. The original stays as it is.
        </p>
      )}
      {isVideo && (
        <p className="text-sm" data-testid="markers-keyframe">
          {trim.from <= 0 ? (
            'Saved from the beginning.'
          ) : keyframeMs === null ? (
            <WaitWords>Finding the nearest clean frame…</WaitWords>
          ) : keyframeMs >= trim.from ? (
            `Saved from ${markerTime(keyframeMs)}, a clean frame.`
          ) : (
            `Saved from ${markerTime(keyframeMs)}, the nearest clean frame.`
          )}{' '}
          <span className="text-muted">
            The part is copied as it is (the picture and the sound unchanged), so it begins at a clean frame,
            at or just before the start.
          </span>
        </p>
      )}
      <div className="flex flex-wrap items-center gap-3">
        <Checkbox
          label="Also add it to the library"
          data-testid="markers-add-to-library"
          checked={addToLibrary}
          onChange={(e) => {
            setAddToLibrary(e.target.checked);
          }}
        />
        <span className="flex-1" />
        <Button
          type="button"
          icon={Download}
          data-testid={isVideo ? 'markers-save-mp4' : 'markers-save-m4a'}
          busy={saveJob?.state === 'saving' || saveJob?.state === 'waiting'}
          onClick={() => void save()}
        >
          {isVideo ? 'Save as MP4…' : 'Save as M4A…'}
        </Button>
      </div>
      {saveJob && (
        <div
          className="flex flex-wrap items-center gap-2 text-sm"
          data-testid="markers-save-state"
          data-state={saveJob.state}
          role="status"
        >
          <span className="min-w-0 flex-1">
            {saveJob.state === 'waiting'
              ? `Waiting to save “${saveJob.name}”${saveJob.note ? `: ${saveJob.note}` : ''}`
              : saveJob.state === 'saving'
                ? `Saving “${saveJob.name}”… ${String(Math.round((saveJob.progress ?? 0) * 100))}%`
                : saveJob.state === 'done'
                  ? `Saved “${saveJob.name}”${saveJob.added ? ', and added to the library' : ''}.`
                  : saveJob.state === 'stopped'
                    ? 'Stopped: nothing was kept.'
                    : `Could not save it: ${saveJob.message ?? ''}`}
          </span>
          {(saveJob.state === 'saving' || saveJob.state === 'waiting') && (
            <Button type="button" size="sm" onClick={() => void stopSave(saveJob.id)}>
              Stop
            </Button>
          )}
          {saveJob.state === 'done' && (
            <Button type="button" size="sm" onClick={() => void showSave(saveJob.id)}>
              Show the file
            </Button>
          )}
        </div>
      )}
    </section>
  );
}
