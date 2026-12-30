import { ClipExportPanel } from '../../video-analysis/ClipExportPanel';
import { ProxyInfo } from '../../video-analysis/ProxyInfo';
import type { MediaMarkers } from '../../../../shared/markers';
import type { RowTrimView } from '../../../../shared/video-and-sound/trim';
import { useAnalysis } from '../../video-analysis/use-analysis';
import { Waveform } from '../../video-analysis/Waveform';
import { SceneSuggestions } from '../../video-analysis/SceneSuggestions';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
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
  videoEditNeedsCopy,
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
} from '../../../../shared/playlists/clip-parts';
import { insetCard } from '../../ui/lists/cards';
import { Button } from '../../ui/buttons/Button';
import {
  Camera,
  Captions,
  Download,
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
import { useQuitAsks } from '../../ui/dialogs/quit-asks';
import { VideoCaptionMenu } from '../../video-captions/VideoCaptionControl';
import { menuBelow, type MenuPlace } from '../../ui/dialogs/Menu';
import { cx } from '../../ui/drawing/cx';
import { MarkerList } from '../../markers/MarkerList';
import { SavePart, useKeyframe } from '../../markers/SavePart';
import { TrimFields, TrimStrip, trimTime, useTrimPoints } from '../../markers/trim-points';
import { useWorkProps30 } from '../../operator/start/operator-work';
import { useMode } from '../../operator/top-bar/mode-store';
import { exportMedia } from '../import/export-file';
import { pushRemoval } from '../undo/undo';
import { Field, Select, Slider, TextInput } from '../../ui/panels/Field';
import { engineNow } from '../../render/timer/clock';
import { pulsePressed31 } from '../../motion/showpieces/pulse';
import { refreshStill } from '../../render/video/stills';
import { closeEditVideo, useEditVideo } from './edit-video';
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
  const row = useEditVideo((s) => s.row);
  useEffect(() => window.drashti.media.onVideoEdit((edit) => refreshStill(edit.mediaId)), []);
  return file ? (
    <LoadEditor key={row?.itemId ?? file.id} mediaId={file.id} name={file.name} row={row} />
  ) : null;
}

/** Simple Mode has the trim and the markers of its rows alone: nothing of the video's other edits is read. */
const trimAlone = (mediaId: string): VideoEditSnapshot => ({
  mediaId,
  revision: 0,
  recipe: PLAIN_VIDEO_EDIT,
  state: 'ready',
  readyMediaId: mediaId,
  message: null,
});

export function LoadEditor({
  mediaId,
  name,
  row = null,
}: {
  mediaId: string;
  name: string;
  /** Opened from a playlist's row: the trim is that row's own. */
  row?: RowTrimView | null;
}) {
  const simple = useMode((s) => s.mode === 'simple');
  const [read, setEdit] = useState<VideoEditSnapshot | null>(null);
  const edit = simple ? trimAlone(mediaId) : read;
  const [problem, setProblem] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (simple) return;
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
  }, [mediaId, attempt, simple]);
  if (edit) return <Editor initial={edit} name={name} from={row} simple={simple} />;
  return (
    <Dialog
      title={`Edit video: ${name}`}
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
 * A part's time (alpha.24): shown as 1:23.5, typed so or as seconds (shared/playlists/clip-parts.ts). `ms` is the time it
 * holds, or null while its words are not a time (`helpId`: its row's NotATime says so).
 */
function TrimTime({
  label,
  ms,
  onTime,
  focusName,
  helpId,
}: {
  label: string;
  ms: number | null;
  onTime: (ms: number | null) => void;
  /** Its name for the editor's focus moves (data-focus-name). */
  focusName?: string;
  helpId: string;
}) {
  const [field, setField] = useState(() => ({ ms, text: ms === null ? '' : trimTime(ms) }));
  if (field.ms !== ms)
    setField({ ms, text: ms !== null && parseTrimTime(field.text) !== ms ? trimTime(ms) : field.text });
  return (
    <Field label={label}>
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

/** Trim first and alone on its page; the rest behind a page each, never in its way (alpha.33). */
const sections = ['Trim', 'Picture', 'Sound', 'Speed and fades', 'Export', 'More'] as const;
type Section = (typeof sections)[number];
const SIMPLE_SECTIONS: readonly Section[] = ['Trim', 'More'];

/** A recipe without its trim, which the window keeps by itself. */
const lookOf = (recipe: VideoEditRecipe) => JSON.stringify({ ...recipe, trim: null });
/** What of a recipe the hall sees and hears: all but the library's thumbnail. */
const shownOf = (recipe: VideoEditRecipe) => lookOf({ ...recipe, thumbnailMs: null });
const asKept = (markers: MediaMarkers | null) => JSON.stringify(markers?.markers ?? []);

function Editor({
  initial,
  name,
  from,
  simple,
}: {
  initial: VideoEditSnapshot;
  name: string;
  from: RowTrimView | null;
  simple: boolean;
}) {
  const id = useId();
  const exportWork = useWorkProps30('markers-export');
  const [row, setRow] = useState(from);
  const [keptTrim, setKeptTrim] = useState(() => row?.markers ?? initial.recipe.trim);
  const [markerName, setMarkerName] = useState('');
  const [captionsAt, setCaptionsAt] = useState<MenuPlace | null>(null);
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
  const video = useRef<HTMLVideoElement>(null);
  const [sceneBase, setSceneBase] = useState<MediaMarkers | null>(row?.markers ?? null);
  const [sceneDraft, setSceneDraft] = useState<MediaMarkers | null>(row?.markers ?? null);
  /** The markers kept from the scenes Drashti found: added to the video's own at Save. */
  const [scenes, setScenes] = useState<ReadonlySet<string>>(new Set());
  const trim = useTrimPoints(video, keptTrim, duration);
  const trimMoved = trim.startMoved || trim.endMoved;
  const lookChanged = lookOf(draft) !== lookOf(kept.recipe) || jpeg !== undefined;
  const markersChanged = asKept(sceneDraft) !== asKept(sceneBase);
  /** These changes are the original's: a row on a cut an earlier Drashti made has them only once it plays the original. */
  const leavesCut = row !== null && row.mediaId !== row.sourceId && shownOf(draft) !== shownOf(kept.recipe);
  const dirty = trimMoved || lookChanged || markersChanged || markerName.trim() !== '';
  const firstEnd = duration === null ? trim.ends.endMs : trim.to;
  // Part 1 is Start and End; the parts as Export clip… joins them, in time order, or why not.
  const partsCheck =
    parts.length === 0 ? null : checkClipParts([{ startMs: trim.from, endMs: firstEnd }, ...parts], duration);
  const exportProblem = trim.problem ?? (partsCheck?.ok === false ? partsCheck.message : null);
  const keyframeMs = useKeyframe(initial.mediaId, trim.from, section === 'Export');
  useQuitAsks('editVideo', dirty, discard || saving, () => setDiscard(true));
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
    if (from) return;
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
  }, [initial.mediaId, from]);
  const prepared = useRef<HTMLVideoElement>(null);
  const [savedPreview, setSavedPreview] = useState(false);
  const canPreviewSaved =
    kept.state === 'ready' && kept.readyMediaId !== null && kept.readyMediaId !== initial.mediaId;
  const showSaved = savedPreview && canPreviewSaved && section === 'More';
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
    if (simple) return;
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
  }, [initial.mediaId, simple]);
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
  const readMarkers = (points: MediaMarkers) => {
    setScenes(new Set());
    setSceneBase(points);
    setSceneDraft(points);
  };
  /** The row's own start and end, and the video's named markers. */
  const saveRow = async (at: RowTrimView): Promise<string | null> => {
    const result = await window.drashti.media.applyRowTrim(at.itemId, {
      mediaId: at.mediaId,
      kind: 'video',
      points: { ...trim.ends, markers: sceneDraft?.markers ?? at.markers.markers },
      ...(leavesCut ? { onOriginal: true as const } : {}),
    });
    if (!result.ok) return result.message;
    const now = await window.drashti.media.rowTrim(at.itemId);
    if (now) {
      setRow(now);
      setKeptTrim(now.markers);
      trim.put(now.markers);
      readMarkers(now.markers);
    }
    return null;
  };
  const saveVideo = async (recipe: VideoEditRecipe, again: boolean, back = false): Promise<string | null> => {
    // Put back, the markers stay as they were saved.
    const markers = (back ? sceneBase : sceneDraft)?.markers ?? [];
    const found = markers.filter((m) => scenes.has(m.id));
    const own = markers.filter((m) => !scenes.has(m.id));
    const result = await window.drashti.media.setVideoEdit({
      mediaId: kept.mediaId,
      revision: kept.revision,
      recipe,
      ...(jpeg && !back ? { thumbnailJpeg: jpeg } : {}),
      ...(!row && JSON.stringify(own) !== asKept(sceneBase) ? { markers: own } : {}),
      ...(!row && found.length ? { sceneMarkers: found.map((m) => m.atMs) } : {}),
      ...(again ? { again } : {}),
    });
    if (!result.ok) return result.message;
    setKept(result.edit);
    setDraft(structuredClone(result.edit.recipe));
    setJpeg(undefined);
    refreshStill(result.edit.mediaId);
    if (row) return null;
    setKeptTrim(result.edit.recipe.trim);
    trim.put(result.edit.recipe.trim);
    const points = await window.drashti.media.markers(initial.mediaId).catch(() => null);
    if (points) readMarkers(points);
    return null;
  };
  /** `again`: the edited file is made anew though nothing changed. */
  const save = async (again = false): Promise<boolean> => {
    if (saving) return false;
    if (trim.problem) {
      setSection('Trim');
      setProblem(trim.problem);
      return false;
    }
    const checked = videoEditRecipeSchema.safeParse(row ? draft : { ...draft, trim: trim.ends });
    if (!checked.success) {
      setProblem('Check the crop, time, speed and fade fields, then try Save again.');
      return false;
    }
    if (
      duration !== null &&
      Object.values(draft.fades).some((ms) => ms > (trim.to - trim.from) / draft.speed)
    ) {
      setProblem('A fade is longer than this video’s playing time. Shorten the fade, then Save again.');
      return false;
    }
    setSaving(true);
    setProblem(null);
    try {
      const part = () => (row && (trimMoved || markersChanged || leavesCut) ? saveRow(row) : null);
      const look = () =>
        !row || lookChanged || again || kept.state === 'failed'
          ? saveVideo(checked.data, again || kept.state === 'failed')
          : null;
      // The look first: a row's new trim can have the edited file made anew, which is a newer edit than this window's. A
      // row that must leave its cut does so first: refused while that cut is up, nothing is saved.
      const refused = leavesCut ? ((await part()) ?? (await look())) : ((await look()) ?? (await part()));
      if (refused !== null) {
        setProblem(refused);
        return false;
      }
      pulsePressed31({ mine: true });
      // A trim is done when it is saved. The other edits stay open, to be looked at as they are made.
      if (!lookChanged && !again && kept.state !== 'failed') close();
      return true;
    } catch {
      setProblem('The video edits could not be saved. Keep this window open and try Save again.');
      return false;
    } finally {
      setSaving(false);
    }
  };
  const edited = videoEditNeedsCopy(kept.recipe) || kept.recipe.thumbnailMs !== null;
  const wasTrimmed = row ? row.canReset : keptTrim.startMs !== null || keptTrim.endMs !== null;
  const undraft = () => {
    setDraft(structuredClone(kept.recipe));
    trim.put(keptTrim);
    setParts([]);
    setJpeg(undefined);
    setSceneDraft(sceneBase);
    setMarkerName('');
    setProblem(null);
  };
  /** At once, without Save: the row's trim; from Media (or a row with none) the video's edits; nothing saved: the draft. */
  const putBack = async () => {
    if (!wasTrimmed && !edited) {
      undraft();
      return;
    }
    setSaving(true);
    try {
      if (row && wasTrimmed) {
        const before = row.markers;
        const result = await window.drashti.media.resetRowTrim(row.itemId, row.mediaId);
        if (!result.ok) {
          setProblem(result.message);
          return;
        }
        pushRemoval({
          text: `Took the trim off “${name}”`,
          restore: async () => {
            const now = await window.drashti.media.rowTrim(row.itemId);
            return now
              ? window.drashti.media.applyRowTrim(row.itemId, {
                  mediaId: now.mediaId,
                  kind: 'video',
                  points: { ...before, markers: now.markers.markers },
                })
              : { ok: false, message: 'That playlist row is gone.' };
          },
        });
      } else {
        const before = kept.recipe;
        const revision = kept.revision + 1;
        const refused = await saveVideo(
          { ...structuredClone(PLAIN_VIDEO_EDIT), ...(row ? { trim: before.trim } : {}) },
          false,
          true,
        );
        if (refused !== null) {
          setProblem(refused);
          return;
        }
        pushRemoval({
          text: `Took the edits off “${name}”`,
          // The library's thumbnail was a picture of its own: it is chosen again.
          restore: () =>
            window.drashti.media.setVideoEdit({
              mediaId: kept.mediaId,
              revision,
              recipe: { ...before, thumbnailMs: null },
            }),
        });
      }
      if ((row && wasTrimmed) || !edited) close();
    } catch {
      setProblem('It could not be put back. Keep this window open and try again.');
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
        title={`Edit video: ${name}`}
        subtitle={
          simple
            ? 'This trim is for this row only. The original is never changed.'
            : row
              ? 'The trim is for this row only; the other changes are for every place that plays this video.'
              : 'Every place that plays this video has what you change here. The original is never changed.'
        }
        note={
          !saving && !dirty && !wasTrimmed && !edited && kept.state !== 'failed' && 'Nothing changed yet.'
        }
        onClose={requestClose}
        size="full"
        testId="edit-video"
        bodyClassName="min-h-0 overflow-auto"
        footer={
          <>
            {(dirty || wasTrimmed || edited) && (
              <Button disabled={saving} onClick={() => void putBack()}>
                Put it back as it was
              </Button>
            )}
            <Button disabled={saving} onClick={requestClose}>
              Cancel
            </Button>
            <Button
              variant="primary"
              data-testid="markers-save"
              waits={saving}
              disabled={!dirty && kept.state !== 'failed'}
              onClick={() => {
                void save();
              }}
            >
              {saving ? 'Saving…' : trimMoved && !lookChanged && !markersChanged ? 'Trim' : 'Save'}
            </Button>
          </>
        }
      >
        <fieldset
          disabled={saving}
          // The keyboard begins in here, so I and O work from the first moment.
          tabIndex={-1}
          data-autofocus=""
          aria-label="The video’s edits"
          onKeyDown={(e) => {
            if (!showSaved) trim.key(e.nativeEvent);
          }}
          className={cx(
            'grid min-w-0 items-start gap-x-6 gap-y-3 outline-none',
            section !== 'Trim' && 'lg:grid-cols-2',
          )}
        >
          <div className="col-span-full flex flex-wrap gap-2" role="group" aria-label="Video edit sections">
            {(simple ? SIMPLE_SECTIONS : sections).map((s) => (
              <Button key={s} aria-pressed={section === s} onClick={() => setSection(s)}>
                {s === 'More' && simple ? 'Markers' : s}
              </Button>
            ))}
          </div>
          <div className="min-w-0 space-y-3">
            {kept.state === 'preparing' && section !== 'Trim' && (
              <>
                <p className="text-xs text-muted">Until its edited file is made, the original plays.</p>
                <PreparationWaits />
              </>
            )}
            {kept.message && (
              <p className="text-sm text-danger-fg" role="alert">
                {kept.message}
              </p>
            )}
            <div
              data-testid="edit-video-picture"
              onClick={() => {
                const player = video.current;
                if (section !== 'Trim' || !player) return;
                if (player.paused) void player.play().catch(() => undefined);
                else player.pause();
              }}
              className={cx(
                'relative w-full overflow-hidden rounded-md bg-black',
                section === 'Trim' // The dialog is 56rem tall at most: past 31, the start and the end went under its foot.
                  ? 'h-[clamp(8rem,calc(100vh-27rem),31rem)]'
                  : 'aspect-video max-h-[40vh]',
              )}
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
                      player.currentTime = trim.from / 1000;
                    }}
                    onTimeUpdate={(e) => {
                      setPosition(Math.round(e.currentTarget.currentTime * 1000));
                      trim.moved();
                    }}
                    onSeeking={trim.seeking}
                    onPlay={() => setPlaying(true)}
                    onPause={() => {
                      setPlaying(false);
                      trim.paused();
                    }}
                    onError={() =>
                      setProblem(
                        'The video could not play here. Check Media information, then try opening the video again.',
                      )
                    }
                  />
                </EditedPicture>
              )}
            </div>
            {section === 'Trim' && duration !== null && (
              <TrimStrip
                mediaId={initial.mediaId}
                trim={trim}
                durationMs={duration}
                playheadMs={position}
                onSeek={seek}
              />
            )}
            {section === 'Trim' && <TrimFields trim={trim} durationMs={duration} onSeek={seek} />}
            {section !== 'Trim' && (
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
            )}
            {canPreviewSaved && section === 'More' && (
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
                    void save(true);
                  }}
                >
                  Prepare again
                </Button>
              </div>
            )}
            {!showSaved && section !== 'Trim' && (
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
                  {section === 'Picture' && (
                    <Button aria-pressed={original} {...whileHeld(setOriginal)}>
                      Hold to see the original
                    </Button>
                  )}
                  {section === 'More' && (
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
                  )}
                </div>
                {(section === 'Sound' || section === 'Speed and fades') && (
                  <SoundAlong
                    mediaId={initial.mediaId}
                    audioStream={draft.audioTrack ?? 0}
                    startMs={trim.from}
                    endMs={duration === null ? null : trim.to}
                    playheadMs={position}
                  />
                )}
                {section === 'Export' && duration !== null && (
                  <TrimStrip
                    mediaId={initial.mediaId}
                    trim={trim}
                    durationMs={duration}
                    playheadMs={position}
                    keyframeMs={keyframeMs}
                    onSeek={seek}
                  />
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
          {section === 'Trim' && problem && (
            <p role="alert" className="text-sm text-danger-fg" data-testid="markers-problem">
              {problem}
            </p>
          )}
          {section !== 'Trim' && (
            <div className="min-w-0 space-y-3">
              <section aria-label={section} {...insetCard('space-y-3')}>
                {section === 'More' && (
                  <>
                    {sceneDraft && (
                      <MarkerList
                        markers={sceneDraft.markers}
                        name={markerName}
                        onName={setMarkerName}
                        onChange={(markers) => setSceneDraft({ ...sceneDraft, markers })}
                        onShow={seek}
                        now={() => Math.round((video.current?.currentTime ?? 0) * 1000)}
                      />
                    )}
                    {!simple && sceneDraft && (
                      <Scenes
                        key={kept.revision}
                        mediaId={initial.mediaId}
                        audioStream={draft.audioTrack ?? 0}
                        points={sceneDraft}
                        onChange={(points) => {
                          const added = points.markers.filter((m) => !sceneDraft.markers.includes(m));
                          setScenes((was) => new Set([...was, ...added.map((m) => m.id)]));
                          setSceneDraft(points);
                        }}
                      />
                    )}
                    {!simple && (
                      <>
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
                        <Button icon={Captions} onClick={(e) => setCaptionsAt(menuBelow(e.currentTarget))}>
                          Captions…
                        </Button>
                      </>
                    )}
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
                      Original shape follows your crop and rotation. The blurred fill shows round the video in
                      a frame of another shape.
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
                    {JSON.stringify(draft.picture) !== JSON.stringify(PLAIN_VIDEO_EDIT.picture) && (
                      <Button
                        variant="ghost"
                        onClick={() =>
                          setDraft((r) => ({ ...r, picture: structuredClone(PLAIN_VIDEO_EDIT.picture) }))
                        }
                      >
                        Put the picture back
                      </Button>
                    )}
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
                      Bass, Treble, Voice boost and delays have a window of their own; they change the sound
                      at once, without Save.
                    </p>
                    <Button
                      icon={SlidersHorizontal}
                      onClick={() => openSoundPicture({ id: initial.mediaId, name, kind: 'video' })}
                    >
                      Sound and picture…
                    </Button>
                    {(draft.audioTrack !== null || draft.noiseReduction) && (
                      <Button
                        variant="ghost"
                        onClick={() => setDraft((r) => ({ ...r, audioTrack: null, noiseReduction: false }))}
                      >
                        Put the sound back
                      </Button>
                    )}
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
                    {(draft.speed !== 1 || Object.values(draft.fades).some((ms) => ms !== 0)) && (
                      <Button
                        variant="ghost"
                        onClick={() => setDraft((r) => ({ ...r, speed: 1, fades: PLAIN_VIDEO_EDIT.fades }))}
                      >
                        Put the speed and fades back
                      </Button>
                    )}
                  </>
                )}
                {section === 'Export' && (
                  <>
                    <div ref={partsBox} className="space-y-3">
                      {parts.map((part, at) => {
                        const n = String(at + 2);
                        const helpId = `${id}-part-${String(part.key)}`;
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
                        Export clip… joins the parts into one new video, in time order. Part 1 is the trim.
                      </p>
                      <p>The other parts are for the export only, and go when this window closes.</p>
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
                    <ClipExportPanel
                      mediaId={initial.mediaId}
                      startMs={trim.from}
                      endMs={firstEnd}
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
                    <SavePart
                      mediaId={initial.mediaId}
                      kind="video"
                      trim={trim}
                      keyframeMs={keyframeMs}
                      onProblem={setProblem}
                    />
                    {/* A row whose trim an earlier Drashti made a file of: that file, copied where the operator chooses. */}
                    {row && row.mediaId !== row.sourceId && (
                      <Button
                        {...exportWork}
                        icon={Download}
                        data-testid="markers-export"
                        onClick={() => void exportMedia(row.mediaId, 'markers-export')}
                      >
                        Export this row’s trimmed video…
                      </Button>
                    )}
                  </>
                )}
              </section>
              {problem && (
                <p role="alert" className="text-sm text-danger-fg" data-testid="markers-problem">
                  {problem}
                </p>
              )}
            </div>
          )}
        </fieldset>
      </Dialog>
      {captionsAt && (
        <VideoCaptionMenu mediaId={initial.mediaId} at={captionsAt} onClose={() => setCaptionsAt(null)} />
      )}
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

/** The video's sound along its time, the trim bright: read only where it is looked at. */
function SoundAlong({
  mediaId,
  audioStream,
  startMs,
  endMs,
  playheadMs,
}: {
  mediaId: string;
  audioStream: number;
  startMs: number;
  endMs: number | null;
  playheadMs: number;
}) {
  const { result, retry } = useAnalysis(mediaId, audioStream);
  const analysis = result?.ok ? result.analysis : null;
  const refused = result?.ok === false ? result.message : null;
  return (
    <>
      <Waveform
        analysis={analysis}
        startMs={startMs}
        endMs={endMs ?? analysis?.durationMs ?? 0}
        playheadMs={playheadMs}
      />
      {refused !== null && (
        <p role="alert" className="text-xs text-danger-fg">
          {refused}
        </p>
      )}
      {(analysis?.state === 'failed' || refused !== null) && <Button onClick={retry}>Retry analysis</Button>}
    </>
  );
}

function Scenes({
  mediaId,
  audioStream,
  points,
  onChange,
}: {
  mediaId: string;
  audioStream: number;
  points: MediaMarkers;
  onChange: (points: MediaMarkers) => void;
}) {
  const { result } = useAnalysis(mediaId, audioStream);
  return (
    <SceneSuggestions analysis={result?.ok ? result.analysis : null} points={points} onChange={onChange} />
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
