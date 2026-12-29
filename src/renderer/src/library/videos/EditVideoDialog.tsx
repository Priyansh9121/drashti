import { ClipExportPanel } from '../../video-analysis/ClipExportPanel';
import { ProxyInfo } from '../../video-analysis/ProxyInfo';
import type { MediaMarkers } from '../../../../shared/markers';
import { useAnalysis } from '../../video-analysis/use-analysis';
import { Waveform } from '../../video-analysis/Waveform';
import { SceneSuggestions } from '../../video-analysis/SceneSuggestions';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { mediaUrl, STILL_WIDTH } from '../../../../shared/video-and-sound/media';
import type { SoundTrack } from '../../../../shared/video-and-sound/media-details';
import {
  flipAcross,
  flipUpDown,
  turnClockwise,
  typedCrop,
  type PixelSize,
} from '../../../../shared/slides/picture-look';
import {
  PLAIN_VIDEO_EDIT,
  parseVideoEditTime,
  videoEditRecipeSchema,
  videoEditTime,
  type VideoEditFrame,
  type VideoEditRecipe,
  type VideoEditSnapshot,
} from '../../../../shared/video-and-sound/video-edit';
import {
  CLIP_PARTS_MOST,
  TRIM_TIME_WORDS,
  checkClipParts,
  clipPartsSummary,
  parseTrimTime,
  trimSeconds,
} from '../../../../shared/playlists/clip-parts';
import { insetCard } from '../../ui/lists/cards';
import { Button } from '../../ui/buttons/Button';
import {
  Camera,
  Crop,
  FlipAcross,
  FlipDown,
  Pause,
  Play,
  Plus,
  RotateCw,
  SlidersHorizontal,
  X,
} from '../../ui/drawing/icons';
import { saveWaitEndsAt, saveWaitsFor } from '../../../../shared/library/save-waits';
import { useEngine } from '../../engine/engine-store';
import { useStream } from '../../stream/stream-store';
import { Dialog } from '../../ui/dialogs/Dialog';
import { Field, Select, Slider, TextInput } from '../../ui/panels/Field';
import { engineNow } from '../../render/timer/clock';
import { pulsePressed31 } from '../../motion/showpieces/pulse';
import { refreshStill } from '../../render/video/stills';
import { addEditVideoToMenu, closeEditVideo, useEditVideo } from './edit-video';
import { EditedPicture } from './EditedPicture';
import { openSoundPicture } from './sound-picture';
import { whileHeld } from '../../ui/buttons/while-held';
import { MoreAbout } from '../../ui/panels/MoreAbout';
import { Toggle } from '../../ui/buttons/Toggle';
import { WaitWords } from '../../ui/numbers/Waiting';
import { TypedNumber, TypedNumberField } from '../../stage/TypedNumberField';

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));

export function EditVideoDialog() {
  const file = useEditVideo((s) => s.file);
  useEffect(() => addEditVideoToMenu(), []);
  useEffect(() => window.drashti.media.onVideoEdit((edit) => refreshStill(edit.mediaId)), []);
  return file ? <LoadEditor key={file.id} mediaId={file.id} name={file.name} /> : null;
}

export function LoadEditor({ mediaId, name }: { mediaId: string; name: string }) {
  const [edit, setEdit] = useState<VideoEditSnapshot | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    void window.drashti.media.videoEdit(mediaId).then(
      (result) => {
        if (!active) return;
        if (result.ok) {
          setEdit(result.edit);
          setProblem(null);
        } else setProblem(result.message);
      },
      () => {
        if (active) setProblem('The video editor could not open. Close it and try again.');
      },
    );
    return () => {
      active = false;
    };
  }, [mediaId, attempt]);
  if (edit) return <Editor initial={edit} name={name} />;
  return (
    <Dialog
      title={`Edit Video: ${name}`}
      onClose={closeEditVideo}
      testId="edit-video"
      footer={
        <>
          <Button onClick={() => setAttempt((n) => n + 1)}>Try again</Button>
          <Button onClick={closeEditVideo}>Cancel</Button>
        </>
      }
    >
      <p role={problem ? 'alert' : 'status'}>{problem ?? <WaitWords>Opening the video…</WaitWords>}</p>
    </Dialog>
  );
}

async function thumbnail(video: HTMLVideoElement): Promise<Uint8Array> {
  if (video.seeking)
    await new Promise<void>((resolve, reject) => {
      video.addEventListener('seeked', () => resolve(), { once: true });
      video.addEventListener('error', () => reject(new Error('The chosen frame could not be read.')), {
        once: true,
      });
    });
  if (video.readyState < 2 || video.videoWidth <= 0)
    throw new Error('Wait for the preview to show its frame, then choose it again.');
  const canvas = document.createElement('canvas');
  canvas.width = Math.min(STILL_WIDTH, video.videoWidth);
  canvas.height = Math.max(1, Math.round((canvas.width * video.videoHeight) / video.videoWidth));
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('The thumbnail could not be drawn. Try choosing the frame again.');
  ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.82));
  if (!blob) throw new Error('The thumbnail could not be kept. Try choosing the frame again.');
  return new Uint8Array(await blob.arrayBuffer());
}

/**
 * A trim time (alpha.24): seconds as the number fields took them, or a time such as 10:00 or 1:20:00
 * (shared/playlists/clip-parts.ts). `ms` is the time it holds, or null while its words are not a time (`helpId`: the row's
 * NotATime says so). A new time from outside (Reset edits, the video's length arriving) replaces the words unless they already say that time.
 */
function TrimTime({
  label,
  ms,
  onTime,
  focusName,
  here,
  helpId,
}: {
  label: string;
  ms: number | null;
  onTime: (ms: number | null) => void;
  /** Its name for the editor's focus moves (data-focus-name). */
  focusName?: string;
  /** A key beside it that takes the time the preview stands at. */
  here?: { label: string; atMs: number; disabled: boolean };
  helpId: string;
}) {
  const [field, setField] = useState(() => ({ ms, text: ms === null ? '' : trimSeconds(ms) }));
  if (field.ms !== ms)
    setField({ ms, text: ms !== null && parseTrimTime(field.text) !== ms ? trimSeconds(ms) : field.text });
  return (
    <Field label={label}>
      <div className="flex gap-2">
        <TextInput
          value={field.text}
          className="w-full min-w-0"
          data-focus-name={focusName}
          aria-invalid={ms === null}
          aria-describedby={ms === null ? helpId : undefined}
          onChange={(e) => {
            const text = e.currentTarget.value;
            setField((f) => ({ ...f, text }));
            onTime(parseTrimTime(text));
          }}
        />
        {here && (
          <Button size="sm" className="h-8" disabled={here.disabled} onClick={() => onTime(here.atMs)}>
            {here.label}
          </Button>
        )}
      </div>
    </Field>
  );
}

/** Under a row of times, once for all of it: a line under one field alone pushed it off its neighbours' line. */
const NotATime = ({ id }: { id: string }) => (
  <p id={id} data-field-error="" className="col-span-full text-xs text-danger-fg">
    {TRIM_TIME_WORDS}
  </p>
);

/** A part kept beyond Start and End, for Export clip… only: either time null while its words are not a time. */
interface AddedPart {
  key: number;
  startMs: number | null;
  endMs: number | null;
}

const sections = ['Trim', 'Picture', 'Sound', 'Speed and fades', 'Export'] as const;
type Section = (typeof sections)[number];

function Editor({ initial, name }: { initial: VideoEditSnapshot; name: string }) {
  const [kept, setKept] = useState(initial);
  const [draft, setDraft] = useState(() => structuredClone(initial.recipe));
  const [section, setSection] = useState<Section>('Trim');
  const [duration, setDuration] = useState<number | null>(null);
  const [size, setSize] = useState<PixelSize | null>(null);
  const [original, setOriginal] = useState(false);
  const [cropping, setCropping] = useState(false);
  const [position, setPosition] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [jump, setJump] = useState('0:00');
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [discard, setDiscard] = useState(false);
  const [jpeg, setJpeg] = useState<Uint8Array | undefined>();
  const [tracks, setTracks] = useState<SoundTrack[]>([]);
  /*
   * Parts of this video beyond Start and End, joined into one clip by Export clip… (alpha.24; the owner: "one video can
   * be cut in 2 parts and merged … from 0 to 10 and 20 to 30 but in 1 video"). Never saved: they last while this window
   * is open, and Save keeps Start and End as before.
   */
  const [parts, setParts] = useState<AddedPart[]>([]);
  const partKey = useRef(0);
  /*
   * Where the keyboard goes once the parts are drawn again (a24-review-vidparts S1): a new part's start field (also
   * when it is the tenth and Add a part is disabled), or Add a part after ×, never the page. Restore during the parts'
   * commit: an older preview's passive effect can run after Add requests focus but before its new field exists. The
   * layout effect also precedes the keeper's recovery when the tenth part disables Add.
   */
  const partsBox = useRef<HTMLDivElement>(null);
  const focusAfter = useRef<string | null>(null);
  useLayoutEffect(() => {
    const name = focusAfter.current;
    if (name === null) return;
    focusAfter.current = null;
    partsBox.current?.querySelector<HTMLElement>(`[data-focus-name="${name}"]`)?.focus();
  }, [parts]);
  /** Start's or End's words are not a time: Save and Export wait for one there. */
  const [badTrim, setBadTrim] = useState({ start: false, end: false });
  const video = useRef<HTMLVideoElement>(null);
  const [sceneBase, setSceneBase] = useState<MediaMarkers | null>(null);
  const [sceneDraft, setSceneDraft] = useState<MediaMarkers | null>(null);
  const analysisReading = useAnalysis(initial.mediaId, draft.audioTrack ?? 0);
  const analysis = analysisReading.result?.ok ? analysisReading.result.analysis : null;
  const sceneTimes =
    sceneDraft?.markers
      .filter((marker) => !sceneBase?.markers.some((saved) => saved.atMs === marker.atMs))
      .map((marker) => marker.atMs) ?? [];
  const dirty =
    JSON.stringify(draft) !== JSON.stringify(kept.recipe) || jpeg !== undefined || sceneTimes.length > 0;
  const firstEnd = draft.trim.endMs ?? duration;
  // Part 1 is Start and End; the parts as Export clip… joins them, in time order, or why not.
  const partsCheck =
    parts.length === 0
      ? null
      : checkClipParts([{ startMs: draft.trim.startMs ?? 0, endMs: firstEnd }, ...parts], duration);
  const exportProblem =
    badTrim.start || badTrim.end ? TRIM_TIME_WORDS : partsCheck?.ok === false ? partsCheck.message : null;
  const addPart = () => {
    const from = Math.max(firstEnd ?? 0, ...parts.map((part) => part.endMs ?? 0));
    partKey.current += 1;
    const key = partKey.current;
    focusAfter.current = `part-${String(key)}-start`;
    setParts((all) => [...all, { key, startMs: from, endMs: Math.max(from, duration ?? from) }]);
  };
  const setPart = (key: number, change: Partial<AddedPart>) =>
    setParts((all) => all.map((part) => (part.key === key ? { ...part, ...change } : part)));
  useEffect(() => {
    let active = true;
    void window.drashti.media.markers(initial.mediaId).then(
      (points) => {
        if (active) {
          setSceneBase(points);
          setSceneDraft(points);
        }
      },
      () => {
        if (active)
          setProblem('The saved markers could not be read. Open this editor again before keeping scenes.');
      },
    );
    return () => {
      active = false;
    };
  }, [initial.mediaId]);
  const prepared = useRef<HTMLVideoElement>(null);
  const [savedPreview, setSavedPreview] = useState(false);
  const canPreviewSaved =
    kept.state === 'ready' && kept.readyMediaId !== null && kept.readyMediaId !== initial.mediaId;
  const showSaved = savedPreview && canPreviewSaved;
  useEffect(() => {
    const player = showSaved ? prepared.current : video.current;
    return () => player?.pause();
  }, [showSaved]);
  useEffect(
    () =>
      window.drashti.media.onVideoEdit((next) => {
        if (next.mediaId === kept.mediaId && next.revision === kept.revision) setKept(next);
      }),
    [kept.mediaId, kept.revision],
  );
  useEffect(() => {
    let active = true;
    void window.drashti.media.details(initial.mediaId).then(
      (result) => {
        if (active && result.ok) setTracks(result.details.read?.sounds ?? []);
      },
      () => undefined,
    );
    return () => {
      active = false;
    };
  }, [initial.mediaId]);
  const close = () => {
    video.current?.pause();
    prepared.current?.pause();
    closeEditVideo();
  };
  const requestClose = () => {
    if (!saving) {
      if (dirty) setDiscard(true);
      else close();
    }
  };
  const seek = (ms: number) => {
    const player = video.current;
    if (!player || !Number.isFinite(ms) || ms < 0 || (duration !== null && ms > duration)) return;
    player.pause();
    player.currentTime = ms / 1000;
    setPosition(ms);
    setJump(videoEditTime(ms));
  };
  const save = async (): Promise<boolean> => {
    if (saving) return false;
    if (badTrim.start || badTrim.end) {
      setProblem('Type Start and End as seconds, such as 600, or as a time, such as 10:00, then Save again.');
      return false;
    }
    const start = draft.trim.startMs ?? 0;
    const end = draft.trim.endMs ?? duration;
    if (duration !== null && (start >= duration || (end !== null && (end > duration || end <= start)))) {
      setProblem('The start and end must be inside the video, with the end after the start.');
      return false;
    }
    const checked = videoEditRecipeSchema.safeParse(draft);
    if (!checked.success) {
      setProblem('Check the crop, time, speed and fade fields, then try Save again.');
      return false;
    }
    if (end !== null && Object.values(draft.fades).some((ms) => ms > (end - start) / draft.speed)) {
      setProblem('A fade is longer than this video’s playing time. Shorten the fade, then Save again.');
      return false;
    }
    setSaving(true);
    setProblem(null);
    try {
      const result = await window.drashti.media.setVideoEdit({
        mediaId: kept.mediaId,
        revision: kept.revision,
        recipe: checked.data,
        ...(jpeg ? { thumbnailJpeg: jpeg } : {}),
        ...(sceneTimes.length ? { sceneMarkers: sceneTimes } : {}),
      });
      if (!result.ok) {
        setProblem(result.message);
        return false;
      }
      pulsePressed31({ mine: true });
      setKept(result.edit);
      setDraft(structuredClone(result.edit.recipe));
      setJpeg(undefined);
      if (sceneDraft) setSceneBase(sceneDraft);
      const points = await window.drashti.media.markers(initial.mediaId).catch(() => null);
      if (points) {
        setSceneBase(points);
        setSceneDraft(points);
      }
      refreshStill(result.edit.mediaId);
      return true;
    } catch {
      setProblem('The video edits could not be saved. Keep this window open and try Save again.');
      return false;
    } finally {
      setSaving(false);
    }
  };
  const number = (
    label: string,
    value: number,
    change: (n: number) => void,
    min: number,
    max: number,
    step: number,
  ) => (
    <TypedNumberField
      key={label}
      label={label}
      value={value}
      min={min}
      max={max}
      step={step}
      onChange={(n) => change(clamp(n, min, max))}
    />
  );
  /** A share of the picture: moved by hand, or typed. */
  const level = (
    key: 'zoom' | 'x' | 'y' | 'brightness' | 'contrast' | 'colour',
    label: string,
    min: number,
    max: number,
  ) => {
    const value = Math.round(draft.picture[key] * 100);
    const take = (percent: number) =>
      setDraft((r) => ({ ...r, picture: { ...r.picture, [key]: clamp(percent / 100, min, max) } }));
    const span = { min: min * 100, max: max * 100, value };
    return (
      <Field key={key} label={label}>
        <Slider
          {...span}
          format={(n) => `${String(n)}%`}
          readout={
            <TypedNumber
              {...span}
              id={`edit-video-${key}`}
              aria-label={`${label}, in percent`}
              unit="%"
              onChange={take}
            />
          }
          onChange={(e) => take(Number(e.currentTarget.value))}
        />
      </Field>
    );
  };
  const reshape = (how: (picture: VideoEditRecipe['picture']) => VideoEditRecipe['picture']) =>
    setDraft((r) => ({ ...r, picture: how(r.picture) }));
  const goTo = () => {
    const ms = parseVideoEditTime(jump);
    if (ms === null || (duration !== null && ms > duration))
      setProblem('Type a time inside the video, such as 1:23.500.');
    else {
      setProblem(null);
      seek(ms);
    }
  };
  const chooseThumb = async () => {
    const player = video.current;
    if (!player) return;
    player.pause();
    try {
      const bytes = await thumbnail(player);
      setJpeg(bytes);
      setDraft((r) => ({ ...r, thumbnailMs: Math.round(player.currentTime * 1000) }));
      setProblem(null);
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'Choose the thumbnail frame again.');
    }
  };
  return (
    <>
      <Dialog
        title={`Edit Video: ${name}`}
        subtitle="It shows with your edits the next time it goes up. The original is never changed."
        note={!saving && !dirty && kept.state !== 'failed' && 'Nothing changed yet.'}
        onClose={requestClose}
        size="full"
        testId="edit-video"
        bodyClassName="min-h-0 overflow-auto"
        footer={
          <>
            <Button
              disabled={saving}
              onClick={() => {
                setDraft(structuredClone(PLAIN_VIDEO_EDIT));
                setParts([]);
                setBadTrim({ start: false, end: false });
                setJpeg(undefined);
                setSceneDraft(sceneBase);
                setProblem(null);
              }}
            >
              Reset edits
            </Button>
            <Button disabled={saving} onClick={requestClose}>
              Cancel
            </Button>
            <Button
              variant="primary"
              waits={saving}
              disabled={!dirty && kept.state !== 'failed'}
              onClick={() => {
                void save();
              }}
            >
              {saving ? 'Saving…' : 'Save'}
            </Button>
          </>
        }
      >
        <fieldset disabled={saving} className="grid min-w-0 items-start gap-x-6 gap-y-4 lg:grid-cols-2">
          <div className="min-w-0 space-y-3">
            {kept.state === 'preparing' && <PreparationWaits />}
            {kept.message && (
              <p className="text-sm text-danger-fg" role="alert">
                {kept.message}
              </p>
            )}
            <div
              data-testid="edit-video-picture"
              className="relative aspect-video max-h-[40vh] w-full overflow-hidden rounded-md bg-black"
            >
              {showSaved ? (
                <video
                  ref={prepared}
                  data-testid="edit-video-prepared-preview"
                  aria-label="Private saved edit preview"
                  controls
                  muted
                  playsInline
                  preload="auto"
                  src={mediaUrl(kept.readyMediaId ?? initial.mediaId)}
                  onError={() =>
                    setProblem('The saved preview could not play. Press Prepare again to rebuild it.')
                  }
                  className="h-full w-full object-contain"
                />
              ) : (
                <EditedPicture
                  picture={original ? PLAIN_VIDEO_EDIT.picture : draft.picture}
                  size={size}
                  video={video}
                  cropping={
                    cropping && section === 'Picture' && !original
                      ? (update) => reshape((p) => ({ ...p, crop: update(p.crop) }))
                      : null
                  }
                >
                  <video
                    ref={video}
                    data-testid="edit-video-preview"
                    aria-label="The video with your changes, seen here only"
                    crossOrigin="anonymous"
                    muted
                    playsInline
                    preload="auto"
                    src={mediaUrl(initial.mediaId)}
                    className="h-full w-full object-fill"
                    onLoadedMetadata={(e) => {
                      const player = e.currentTarget;
                      if (Number.isFinite(player.duration)) setDuration(Math.round(player.duration * 1000));
                      if (player.videoWidth > 0)
                        setSize({ width: player.videoWidth, height: player.videoHeight });
                      player.currentTime = (kept.recipe.trim.startMs ?? 0) / 1000;
                    }}
                    onTimeUpdate={(e) => setPosition(Math.round(e.currentTarget.currentTime * 1000))}
                    onPlay={() => setPlaying(true)}
                    onPause={() => setPlaying(false)}
                    onError={() =>
                      setProblem(
                        'The video could not play here. Check Media information, then try opening the video again.',
                      )
                    }
                  />
                </EditedPicture>
              )}
            </div>
            <div className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-xs text-muted">
              <p>
                {showSaved
                  ? 'Preview of the last saved edits. Save draft changes to prepare another preview.'
                  : `${original ? 'As it was filmed' : 'As the screens will show it, but for fades, speed and sound'} · ${videoEditTime(position)}${duration === null ? '' : ` of ${videoEditTime(duration)}`}`}
              </p>
              <p role="status" data-testid="edit-video-status">
                {kept.state === 'preparing'
                  ? 'Preparing'
                  : kept.state === 'failed'
                    ? 'Could not prepare the video'
                    : 'Ready for next showing'}
              </p>
            </div>
            {canPreviewSaved && (
              <div className="flex gap-2" role="group" aria-label="Private preview file">
                <Button aria-pressed={!showSaved} onClick={() => setSavedPreview(false)}>
                  Preview these changes
                </Button>
                <Button aria-pressed={showSaved} onClick={() => setSavedPreview(true)}>
                  Preview saved edits
                </Button>
                <Button
                  disabled={saving || dirty}
                  onClick={() => {
                    setSavedPreview(false);
                    void save();
                  }}
                >
                  Prepare again
                </Button>
              </div>
            )}
            {!showSaved && (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <Button
                    icon={playing ? Pause : Play}
                    aria-label={playing ? 'Pause the preview' : 'Play the preview'}
                    onClick={() => {
                      const player = video.current;
                      if (!player) return;
                      if (player.paused)
                        void player
                          .play()
                          .catch(() =>
                            setProblem('The preview could not start. Try opening the video again.'),
                          );
                      else player.pause();
                    }}
                  >
                    {playing ? 'Pause' : 'Play'}
                  </Button>
                  <Button aria-pressed={original} {...whileHeld(setOriginal)}>
                    Hold to see the original
                  </Button>
                  <div className="flex items-center gap-2">
                    <Field label="Go to time" hint="such as 1:23.500" layout="inline">
                      <TextInput
                        value={jump}
                        className="w-24"
                        onChange={(e) => setJump(e.currentTarget.value)}
                        onKeyDown={(e) => {
                          if (e.key !== 'Enter') return;
                          e.preventDefault();
                          goTo();
                        }}
                      />
                    </Field>
                    <Button onClick={goTo}>Jump</Button>
                  </div>
                </div>
                <Waveform
                  analysis={analysis}
                  startMs={draft.trim.startMs ?? 0}
                  endMs={draft.trim.endMs ?? duration ?? analysis?.durationMs ?? 0}
                  playheadMs={position}
                />
                {analysisReading.result && !analysisReading.result.ok && (
                  <p role="alert" className="text-xs text-danger-fg">
                    {analysisReading.result.message}
                  </p>
                )}
                {(analysis?.state === 'failed' || (analysisReading.result && !analysisReading.result.ok)) && (
                  <Button onClick={analysisReading.retry}>Retry analysis</Button>
                )}
                <Field label="Move along the video">
                  <Slider
                    min={0}
                    max={duration ?? 1}
                    step={1}
                    value={Math.min(position, duration ?? 1)}
                    disabled={duration === null}
                    className="w-full"
                    format={videoEditTime}
                    // As wide as the sound over it, its handle under the line there: the time stands under the picture.
                    readout={<></>}
                    onChange={(e) => seek(Number(e.currentTarget.value))}
                  />
                </Field>
              </>
            )}
          </div>
          <div className="min-w-0 space-y-3">
            <div className="flex flex-wrap gap-2" role="group" aria-label="Video edit sections">
              {sections.map((s) => (
                <Button key={s} aria-pressed={section === s} onClick={() => setSection(s)}>
                  {s}
                </Button>
              ))}
            </div>
            <section aria-label={section} {...insetCard('space-y-3')}>
              {section === 'Trim' && (
                <>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <TrimTime
                      label="Start (seconds)"
                      helpId="edit-video-trim-help"
                      here={{ label: 'Start here', atMs: position, disabled: showSaved }}
                      ms={badTrim.start ? null : (draft.trim.startMs ?? 0)}
                      onTime={(ms) => {
                        setBadTrim((b) => ({ ...b, start: ms === null }));
                        if (ms !== null) setDraft((r) => ({ ...r, trim: { ...r.trim, startMs: ms } }));
                      }}
                    />
                    <TrimTime
                      label="End (seconds)"
                      helpId="edit-video-trim-help"
                      here={{ label: 'End here', atMs: position, disabled: showSaved }}
                      ms={badTrim.end ? null : (draft.trim.endMs ?? duration ?? 0)}
                      onTime={(ms) => {
                        setBadTrim((b) => ({ ...b, end: ms === null }));
                        if (ms !== null) setDraft((r) => ({ ...r, trim: { ...r.trim, endMs: ms } }));
                      }}
                    />
                    {(badTrim.start || badTrim.end) && <NotATime id="edit-video-trim-help" />}
                  </div>
                  <p className="text-xs text-muted">
                    Move along the video and press Start here and End here, or type a time: 10:00, or seconds,
                    such as 600.
                  </p>
                  <div ref={partsBox} className="space-y-3">
                    {parts.map((part, at) => {
                      const n = String(at + 2);
                      const helpId = `edit-video-part-${String(part.key)}-help`;
                      return (
                        <div
                          key={part.key}
                          role="group"
                          aria-label={`Part ${n}`}
                          className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-end gap-3"
                          data-testid="clip-part"
                        >
                          <TrimTime
                            label={`Part ${n} start`}
                            helpId={helpId}
                            ms={part.startMs}
                            onTime={(ms) => setPart(part.key, { startMs: ms })}
                            focusName={`part-${String(part.key)}-start`}
                          />
                          <TrimTime
                            label={`Part ${n} end`}
                            helpId={helpId}
                            ms={part.endMs}
                            onTime={(ms) => setPart(part.key, { endMs: ms })}
                          />
                          <Button
                            icon={X}
                            aria-label={`Remove part ${n}`}
                            onClick={() => {
                              focusAfter.current = 'add-part';
                              setParts((all) => all.filter((p) => p.key !== part.key));
                            }}
                          >
                            Remove
                          </Button>
                          {(part.startMs === null || part.endMs === null) && <NotATime id={helpId} />}
                        </div>
                      );
                    })}
                    <Button
                      icon={Plus}
                      disabled={parts.length + 1 >= CLIP_PARTS_MOST}
                      onClick={addPart}
                      data-focus-name="add-part"
                    >
                      Add a part
                    </Button>
                  </div>
                  <MoreAbout label="What parts are for">
                    <p>
                      Export clip… joins the parts into one new video, in time order. Part 1 is Start and End.
                    </p>
                    <p>Save keeps Start and End only; the other parts go when this window closes.</p>
                    <p>A row of a playlist that has its own start and end keeps them.</p>
                  </MoreAbout>
                  {partsCheck && (
                    <p
                      role="status"
                      className={partsCheck.ok ? 'text-xs text-muted' : 'text-xs text-danger-fg'}
                      data-testid="clip-parts-check"
                    >
                      {partsCheck.ok ? clipPartsSummary(partsCheck.parts) : partsCheck.message}
                    </p>
                  )}
                  {sceneDraft && (
                    <SceneSuggestions
                      key={kept.revision}
                      analysis={analysis}
                      points={sceneDraft}
                      onChange={setSceneDraft}
                    />
                  )}
                  {sceneTimes.length > 0 && (
                    <div className="flex items-center gap-2 text-xs text-muted">
                      <p role="status">
                        {sceneTimes.length} scene marker{sceneTimes.length === 1 ? '' : 's'} will be added on
                        Save.
                      </p>
                      <Button size="sm" onClick={() => setSceneDraft(sceneBase)}>
                        Clear kept scenes
                      </Button>
                    </div>
                  )}
                  <Button
                    icon={Camera}
                    disabled={showSaved}
                    onClick={() => {
                      void chooseThumb();
                    }}
                  >
                    Use this frame as library thumbnail
                  </Button>
                  <p className="text-xs text-muted">
                    {draft.thumbnailMs === null
                      ? 'The library uses its usual thumbnail.'
                      : `Chosen library frame: ${videoEditTime(draft.thumbnailMs)}`}
                  </p>
                </>
              )}
              {section === 'Picture' && (
                <>
                  <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
                    <Field label="Frame shape" layout="inline">
                      <Select
                        value={draft.picture.frame ?? 'source'}
                        onChange={(e) => {
                          const frame = e.currentTarget.value as VideoEditFrame;
                          setDraft((r) => ({ ...r, picture: { ...r.picture, frame } }));
                        }}
                      >
                        <option value="source">Original shape</option>
                        <option value="16:9">16:9</option>
                        <option value="4:3">4:3</option>
                        <option value="1:1">Square (1:1)</option>
                        <option value="9:16">Vertical (9:16)</option>
                      </Select>
                    </Field>
                    <Toggle
                      label="Blurred fill behind the video"
                      checked={draft.picture.fill}
                      onChange={(on) => {
                        const fill = on;
                        setDraft((r) => ({ ...r, picture: { ...r.picture, fill } }));
                      }}
                    />
                  </div>
                  <p className="text-xs text-muted">
                    Original shape follows your crop and rotation. The blurred fill shows round the video in a
                    frame of another shape.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Button icon={RotateCw} onClick={() => reshape(turnClockwise)}>
                      Rotate 90°
                    </Button>
                    <Button icon={FlipAcross} onClick={() => reshape(flipAcross)}>
                      Flip across
                    </Button>
                    <Button icon={FlipDown} onClick={() => reshape(flipUpDown)}>
                      Flip up and down
                    </Button>
                    <Button
                      icon={Crop}
                      aria-pressed={cropping}
                      disabled={!size || showSaved}
                      onClick={() => setCropping((on) => !on)}
                    >
                      {cropping ? 'Done cropping' : 'Crop'}
                    </Button>
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {(['x', 'y', 'w', 'h'] as const).map((key) =>
                      number(
                        `Crop ${key === 'x' ? 'left' : key === 'y' ? 'top' : key === 'w' ? 'width' : 'height'} (%)`,
                        Math.round(draft.picture.crop[key] * 1000) / 10,
                        (n) => reshape((p) => ({ ...p, crop: typedCrop(p.crop, key, n / 100) })),
                        key === 'w' || key === 'h' ? 5 : 0,
                        key === 'w' || key === 'h' ? 100 : 95,
                        0.1,
                      ),
                    )}
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    {level('zoom', 'Zoom', 1, 4)}
                    {level('brightness', 'Brightness', -0.5, 0.5)}
                    {level('x', 'Move left or right', -1.5, 1.5)}
                    {level('contrast', 'Contrast', -0.5, 0.5)}
                    {level('y', 'Move up or down', -1.5, 1.5)}
                    {level('colour', 'Colour', -1, 1)}
                  </div>
                </>
              )}
              {section === 'Sound' && (
                <>
                  <Field label="Audio track">
                    <Select
                      value={draft.audioTrack === null ? '' : String(draft.audioTrack)}
                      onChange={(e) => {
                        const audioTrack =
                          e.currentTarget.value === '' ? null : Number(e.currentTarget.value);
                        setDraft((r) => ({ ...r, audioTrack }));
                      }}
                    >
                      <option value="">Default audio</option>
                      {tracks.map((track, index) => (
                        <option
                          key={index}
                          value={String(index)}
                        >{`Track ${String(index + 1)} · ${track.language ?? track.title ?? track.codecName}`}</option>
                      ))}
                    </Select>
                  </Field>
                  <Toggle
                    label="Reduce steady background noise in a talk"
                    checked={draft.noiseReduction}
                    onChange={(on) => {
                      const noiseReduction = on;
                      setDraft((r) => ({ ...r, noiseReduction }));
                    }}
                  />
                  <p className="text-xs text-muted">
                    Bass, Treble, Voice boost and delays have a window of their own; they change the sound at
                    once, without Save.
                  </p>
                  <Button
                    icon={SlidersHorizontal}
                    onClick={() => openSoundPicture({ id: initial.mediaId, name, kind: 'video' })}
                  >
                    Sound and picture…
                  </Button>
                </>
              )}
              {section === 'Speed and fades' && (
                <>
                  <Field label="Speed">
                    <Select
                      value={String(draft.speed)}
                      onChange={(e) => {
                        const speed = Number(e.currentTarget.value);
                        setDraft((r) => ({ ...r, speed }));
                      }}
                    >
                      {[0.5, 0.75, 1, 1.25, 1.5, 1.75, 2].map((speed) => (
                        <option key={speed} value={String(speed)}>
                          {String(speed)}×
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <div className="grid grid-cols-2 items-end gap-3">
                    {(['pictureInMs', 'pictureOutMs', 'soundInMs', 'soundOutMs'] as const).map((key) =>
                      number(
                        `${key === 'pictureInMs' ? 'Picture fade in' : key === 'pictureOutMs' ? 'Picture fade out to black' : key === 'soundInMs' ? 'Sound fade in' : 'Sound fade out'} (seconds)`,
                        draft.fades[key] / 1000,
                        (n) =>
                          setDraft((r) => ({ ...r, fades: { ...r.fades, [key]: Math.round(n * 1000) } })),
                        0,
                        60,
                        0.1,
                      ),
                    )}
                  </div>
                </>
              )}
              {section === 'Export' && (
                <>
                  <ClipExportPanel
                    mediaId={initial.mediaId}
                    startMs={draft.trim.startMs ?? 0}
                    endMs={draft.trim.endMs ?? duration}
                    revision={kept.revision}
                    dirty={dirty}
                    ready={kept.state === 'ready'}
                    {...(partsCheck?.ok ? { parts: partsCheck.parts } : {})}
                    problem={exportProblem}
                  />
                  {kept.state === 'ready' && kept.readyMediaId ? (
                    <ProxyInfo mediaId={kept.readyMediaId} />
                  ) : (
                    <p className="text-xs text-muted">
                      Wait for the saved edits to be ready before checking their lighter playing copy.
                    </p>
                  )}
                </>
              )}
            </section>
            {problem && (
              <p role="alert" className="text-sm text-danger-fg">
                {problem}
              </p>
            )}
          </div>
        </fieldset>
      </Dialog>
      {discard && (
        <Dialog
          title="Keep these video edits?"
          onClose={() => setDiscard(false)}
          footer={
            <>
              {/* Asked as Keep your changes? asks it (ui/dialogs/KeepChanges.tsx; alpha.27, ui-dialogs11): Keep editing quiet at
                  the left, throwing the edits away in the danger colour, Save changes last. */}
              <Button variant="ghost" className="mr-auto" onClick={() => setDiscard(false)}>
                Keep editing
              </Button>
              <Button variant="danger" onClick={close}>
                Discard changes
              </Button>
              <Button
                variant="primary"
                onClick={() => {
                  setDiscard(false);
                  void save().then((ok) => {
                    if (ok) close();
                  });
                }}
              >
                Save changes
              </Button>
            </>
          }
        >
          <p>The changes in this window have not been saved.</p>
        </Dialog>
      )}
    </>
  );
}

/**
 * Why Save's preparation waits now (alpha.22, shared/library/save-waits.ts, as the main process holds it): only while a video
 * or a sound plays, or the stream is on air or recording; never for a still slide, a picture or the Wallpaper up, nor
 * (alpha.23) a video or a sound that has played to its end and stays up: drawn again at that end, nothing else
 * changing then.
 */
function PreparationWaits() {
  const state = useEngine((s) => s.state);
  const status = useStream((s) => s.status);
  const [drawn, redraw] = useState(0);
  const now = engineNow();
  const why = saveWaitsFor(
    state,
    {
      onAir: status !== null && status.live.state !== 'off',
      recording: status !== null && status.recording.state !== 'off',
    },
    now,
  );
  const endsAt = saveWaitEndsAt(state, now);
  useEffect(() => {
    // Drawn again at that end, and again after (a timer that came a moment early waits again: `drawn`).
    if (endsAt === null) return;
    const timer = setTimeout(
      () => {
        redraw((n) => n + 1);
      },
      Math.max(0, endsAt - engineNow()) + 20,
    );
    return () => {
      clearTimeout(timer);
    };
  }, [endsAt, drawn]);
  return (
    <p className="text-xs text-muted" data-testid="edit-video-waiting">
      {why ?? 'Preparation waits only while a video or a sound plays, or the stream is on air or recording.'}
    </p>
  );
}
