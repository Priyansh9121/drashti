import { useWorkProps30 } from '../operator/start/operator-work';
import { useEffect, useRef, useState } from 'react';
import type { MediaMarkers, PlaybackMarker } from '../../../shared/markers';
import { mediaUrl } from '../../../shared/video-and-sound/media';
import type { MediaSummary } from '../../../shared/playlists/playlists';
import { type RowTrimView, trimmedTitle } from '../../../shared/video-and-sound/trim';
import { useEngine } from '../engine/engine-store';
import { pulsePressed31 } from '../motion/showpieces/pulse';
import { useTrimPreparing } from '../playlists/rows/PreparingMark';
import { exportMedia } from '../library/import/export-file';
import { rememberAudioTrim } from './audio-trim-undo';
import { Button } from '../ui/buttons/Button';
import { Dialog } from '../ui/dialogs/Dialog';
import { KeepChangesDialog } from '../ui/dialogs/KeepChanges';
import { useQuitAsks } from '../ui/dialogs/quit-asks';
import { plural } from '../ui/drawing/text';
import { MoreAbout } from '../ui/panels/MoreAbout';
import { MarkerList } from './MarkerList';
import { closeMarkers } from './markers-dialog';
import { SavePart } from './SavePart';
import { TrimFields, useTrimPoints } from './trim-points';

/*
 * Playback markers (Session 14, shared/markers.ts): a sound's start and end points and its named markers, set from the
 * sound in Media, or on its playlist row (which then plays a trimmed copy of its own). The preview here is silent, as
 * every window but the audio player is. A video's are in Edit video… (library/videos/EditVideoDialog.tsx, alpha.33),
 * of the same parts: trim-points.tsx, MarkerList.tsx, SavePart.tsx.
 */

/** `copies`: whether it offers Save as MP4… (a copy of the part): Pro Mode's, never Simple Mode's (Session 56). */
export function MarkersDialog({
  media,
  trim,
  copies,
}: {
  media: MediaSummary;
  trim: RowTrimView | null;
  copies: boolean;
}) {
  const [loaded, setLoaded] = useState<{ id: string; markers: MediaMarkers } | null>(null);
  useEffect(() => {
    if (trim) return;
    let live = true;
    void window.drashti.media.markers(media.id).then((markers) => {
      if (live) setLoaded({ id: media.id, markers });
    });
    return () => {
      live = false;
    };
  }, [media, trim]);
  if (trim)
    return <MarkersForm key={trim.itemId} media={media} start={trim.markers} copies={false} trim={trim} />;
  if (loaded?.id !== media.id) return null;
  return <MarkersForm key={media.id} media={media} start={loaded.markers} copies={copies} />;
}

function MarkersForm({
  media,
  start,
  copies,
  trim,
}: {
  media: MediaSummary;
  start: MediaMarkers;
  copies: boolean;
  trim?: RowTrimView;
}) {
  const exportWork = useWorkProps30('markers-export');
  const preview = useRef<HTMLAudioElement>(null);
  const [durationMs, setDurationMs] = useState<number | null>(null);
  const points = useTrimPoints(preview, start, durationMs);
  const [markers, setMarkers] = useState<PlaybackMarker[]>(start.markers);
  const [name, setName] = useState('');
  const [problem, setProblem] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const preparing = useTrimPreparing(trim?.itemId);
  // On the screens or the sound now: saving moves its points at once (the engine refreshes them).
  const playing = useEngine((s) => {
    const layers = s.state?.layers;
    const bg = layers?.background;
    return (bg?.kind === 'media' && bg.mediaId === media.id) || layers?.audio?.mediaId === media.id;
  });
  const shown = () => Math.round((preview.current?.currentTime ?? 0) * 1000);
  // What closing now would lose: each part typed or changed since it opened.
  const markersMoved =
    markers.filter((m) => !start.markers.some((x) => x.id === m.id && x.name === m.name && x.atMs === m.atMs))
      .length + start.markers.filter((x) => !markers.some((m) => m.id === x.id)).length;
  const lostParts = [
    ...(points.startMoved ? ['the start'] : []),
    ...(points.endMoved ? ['the end'] : []),
    ...(markersMoved > 0 ? [plural(markersMoved, 'marker')] : []),
    ...(name.trim() !== '' ? ['a new marker’s name'] : []),
  ];
  useQuitAsks(trim ? 'trim' : 'markers', lostParts.length > 0, asking || submitting, () => {
    setAsking(true);
  });
  const requestClose = () => {
    if (submitting) return;
    if (lostParts.length > 0) setAsking(true);
    else closeMarkers();
  };
  // Its Save makes the row a trimmed copy (alpha.22): its start, its end or its markers moved, and not the whole sound.
  const cuts =
    trim !== undefined &&
    (JSON.stringify(markers) !== JSON.stringify(start.markers) ||
      ((points.startMoved || points.endMoved) &&
        (points.from > 0 || (durationMs !== null && points.ends.endMs !== null && points.to < durationMs))));
  const save = async () => {
    if (submitting || preparing) return;
    if (points.problem) {
      setProblem(points.problem);
      return;
    }
    const kept = { ...points.ends, markers: [...markers].sort((a, b) => a.atMs - b.atMs) };
    setSubmitting(true);
    try {
      const result = trim
        ? await window.drashti.media.applyRowTrim(trim.itemId, {
            mediaId: trim.mediaId,
            kind: trim.kind,
            points: kept,
          })
        : await window.drashti.media.setMarkers(media.id, kept);
      if (result.ok) {
        pulsePressed31({ mine: true });
        if (trim?.kind === 'audio' && 'undoId' in result && typeof result.undoId === 'string') {
          rememberAudioTrim(media.name, trim.itemId, result.undoId);
        }
        closeMarkers();
      } else setProblem(result.message);
    } finally {
      setSubmitting(false);
    }
  };
  const reset = async () => {
    if (!trim) return;
    setSubmitting(true);
    try {
      const result = await window.drashti.media.resetRowTrim(trim.itemId, trim.mediaId);
      if (result.ok) closeMarkers();
      else setProblem(result.message);
    } finally {
      setSubmitting(false);
    }
  };
  const stop = async () => {
    if (!trim) return;
    setSubmitting(true);
    try {
      const result = await window.drashti.media.stopRowTrim(trim.itemId, trim.mediaId);
      setProblem(result.ok ? null : result.message);
    } finally {
      setSubmitting(false);
    }
  };
  return (
    <Dialog
      title={trim ? `Trim: ${media.name}` : `Start, end and markers: ${media.name}`}
      size="md"
      onClose={requestClose}
      closeLabel="Close markers"
      testId="markers-dialog"
      footer={
        <>
          {preparing && (
            <Button busy={submitting} onClick={() => void stop()}>
              Stop
            </Button>
          )}
          {trim?.canReset && (
            <Button busy={submitting} onClick={() => void reset()}>
              Reset to original
            </Button>
          )}
          {/* The row's trimmed sound, made: its file copied where the operator chooses, never made again (alpha.22). */}
          {trim && trim.mediaId !== trim.sourceId && (
            <Button
              {...exportWork}
              data-testid="markers-export"
              disabled={submitting || preparing}
              onClick={() => void exportMedia(trim.mediaId, 'markers-export')}
            >
              Export…
            </Button>
          )}
          <Button onClick={requestClose} disabled={submitting}>
            Cancel
          </Button>
          <Button
            variant="primary"
            type="submit"
            form="markers-form"
            data-testid="markers-save"
            busy={submitting}
            disabled={preparing}
          >
            {cuts ? 'Save trimmed audio' : 'Save'}
          </Button>
        </>
      }
    >
      <form
        id="markers-form"
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!submitting) void save();
        }}
        onKeyDown={(e) => {
          points.key(e.nativeEvent);
        }}
      >
        <audio
          ref={preview}
          src={mediaUrl(media.id)}
          controls
          muted
          preload="metadata"
          aria-label={`Preview of ${media.name} (silent)`}
          className="w-full"
          onLoadedMetadata={(e) => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0) setDurationMs(Math.round(d * 1000));
          }}
          onTimeUpdate={points.moved}
          onPause={points.paused}
        />
        <TrimFields
          trim={points}
          durationMs={durationMs}
          onSeek={(ms) => {
            if (preview.current) preview.current.currentTime = ms / 1000;
          }}
        />
        {/* A sound has no film to drag on: its start and end are taken where its player stands. */}
        <div className="flex gap-2">
          <Button type="button" size="sm" onClick={points.startHere}>
            Start here
          </Button>
          <Button type="button" size="sm" onClick={points.endHere}>
            End here
          </Button>
        </div>
        <div className="space-y-1">
          <p className="text-sm text-muted">
            {trim
              ? 'Only this row plays the trimmed sound. The original stays as it is.'
              : 'It plays from Start to End wherever it is used. The file itself is never cut.'}
          </p>
          <MoreAbout>
            {trim ? (
              <>
                <p>
                  {`Save makes a new sound (M4A) in Media, “${trimmedTitle(media.name, 'audio')}”, with a number after it if that name is taken.`}
                </p>
                <p>
                  It waits while a video or a sound plays, or the stream is on air or recording; the row says
                  so.
                </p>
              </>
            ) : (
              <p>
                {copies
                  ? 'While it plays, jump to a marker from under the live picture, or from a phone.'
                  : 'Its markers show on its time bar under the live picture.'}
              </p>
            )}
            <p>The preview here is silent.</p>
          </MoreAbout>
        </div>
        <MarkerList
          markers={markers}
          name={name}
          onName={setName}
          onChange={setMarkers}
          onShow={(ms) => {
            if (preview.current) preview.current.currentTime = ms / 1000;
          }}
          now={shown}
        />
        {copies && <SavePart mediaId={media.id} kind="audio" trim={points} onProblem={setProblem} />}
        {problem && (
          <p role="alert" className="text-sm text-danger-fg" data-testid="markers-problem">
            {problem}
          </p>
        )}
      </form>
      {asking && (
        <KeepChangesDialog
          name={`the markers of “${media.name}”`}
          lost={`You changed ${lostParts.join(', ').replace(/, ([^,]*)$/u, ' and $1')}.`}
          live={
            playing && !trim
              ? `“${media.name}” is playing now: saving moves its start, end and markers at once.`
              : undefined
          }
          onKeepEditing={() => {
            setAsking(false);
          }}
          onSave={() => {
            setAsking(false);
            void save();
          }}
          onThrowAway={() => {
            setAsking(false);
            closeMarkers();
          }}
        />
      )}
    </Dialog>
  );
}
