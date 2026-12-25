import { memo, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import { Words31 } from '../../ui/movement/Answers31';
import { OperatorSkeleton30 } from '../../operator/start/OperatorSkeleton';
import { mediaUrl } from '../../../../shared/video-and-sound/media';
import type { MediaSummary } from '../../../../shared/playlists/playlists';
import type { VideoInput } from '../../../../shared/video-and-sound/video-inputs';
import { loadMedia, useMedia } from '../../library/list/library-store';
import { MediaStill } from '../../render/video/MediaStill';
import { MissingBadge, UnplayableBadge } from '../../ui/drawing/Badge';
import { Dialog } from '../../ui/dialogs/Dialog';
import { TextInput } from '../../ui/panels/Field';
import { Music, Search } from '../../ui/drawing/icons';
import { nearing31 } from '../../ui/lists/in-sight';
import { Near31 } from '../../ui/Near';
import { LineFigure } from '../../ui/drawing/LineFigure';
import { EmptyState, Loading } from '../../ui/panels/States';
import { nothingHas } from '../../ui/drawing/text';
import { Truncate } from '../../ui/lists/Truncate';
import { InputPicture, useSmallPicture } from '../../video-inputs/InputPicture';
import { NO_INPUTS, useVideoInputs } from '../../video-inputs/video-inputs-store';

/*
 * Choosing a picture or video from the library to put on the slide (or
 * behind it), or a sound for it. Media is imported into the library first,
 * by dragging it onto the library. Behind the slide, one of this computer's video inputs too (Session 51), by
 * its name: on another computer, that computer's input of the same name goes up.
 */

const KIND = { image: 'Picture', video: 'Video', audio: 'Sound' } as const;

/** A picture's or video's own size, for its proportions on the slide (null if it cannot be read). */
export async function naturalSize(media: {
  id: string;
  kind: 'image' | 'video';
}): Promise<{ width: number; height: number } | null> {
  const timeout = new Promise<null>((resolve) => setTimeout(() => resolve(null), 3000));
  if (media.kind === 'image') {
    const img = new window.Image();
    img.src = mediaUrl(media.id);
    const size = img.decode().then(
      () => ({ width: img.naturalWidth, height: img.naturalHeight }),
      () => null,
    );
    return Promise.race([size, timeout]);
  }
  const video = document.createElement('video');
  video.muted = true;
  video.preload = 'metadata';
  const size = new Promise<{ width: number; height: number } | null>((resolve) => {
    video.onloadedmetadata = () => resolve({ width: video.videoWidth, height: video.videoHeight });
    video.onerror = () => resolve(null);
  });
  video.src = mediaUrl(media.id);
  const found = await Promise.race([size, timeout]);
  video.removeAttribute('src');
  video.load();
  return found;
}

/** One of this computer's video inputs to choose (Session 51), with its small live picture. */
function InputChoice({ input, onChoose }: { input: VideoInput; onChoose: (name: string) => void }) {
  const capture = useSmallPicture(input.device);
  return (
    <li>
      <button
        type="button"
        data-testid="input-choice"
        aria-label={`Video input: ${input.name}`}
        onClick={() => {
          onChoose(input.name);
        }}
        className="w-full overflow-hidden rounded-lg border-2 border-line bg-black bg-clip-padding text-left hover:border-field"
      >
        <InputPicture capture={capture} className="pointer-events-none w-full" />
        <span className="flex h-7 items-center gap-2 bg-panel-2 px-2 text-xs text-muted">
          <Truncate text={input.name} className="min-w-0 flex-1" />
        </span>
      </button>
    </li>
  );
}

/** A tile draws its picture so far from sight (px): two rows and more, so the wheel finds them there. */
const nearing = nearing31('ul', 400);

/**
 * One picture, video or sound to choose. Its picture, and what is seen until that has come, are drawn once it is near:
 * with 3,000 in the Library, all asked for at once, those in sight came 4.5 s after the press, and half a second after it
 * so. Its place, its name and its button are there from the first, for the search, the keyboard and a screen reader.
 */
const Choice = memo(function Choice({
  media: m,
  busy,
  onChoose,
}: {
  media: MediaSummary;
  busy: boolean;
  onChoose: (media: MediaSummary) => void;
}) {
  const badge = m.missing ? <MissingBadge /> : m.unplayable && <UnplayableBadge />;
  return (
    <li>
      <button
        type="button"
        data-testid="media-choice"
        aria-label={`${KIND[m.kind]}: ${m.name}${m.missing ? ' (missing)' : ''}`}
        disabled={m.missing || busy}
        onClick={() => {
          onChoose(m);
        }}
        className="w-full overflow-hidden rounded-lg border-2 border-line bg-black bg-clip-padding text-left hover:border-field disabled:opacity-50"
      >
        <Near31
          nearing={nearing}
          className="pointer-events-none relative flex aspect-video w-full items-center justify-center"
          data-a11y-picture
        >
          {m.kind === 'audio' ? (
            <Music size={36} aria-hidden="true" className="text-muted" />
          ) : (
            !m.missing && (
              <>
                <MediaStill mediaId={m.id} media={m.kind} />
                <OperatorSkeleton30 identity={`media-choice-${m.id}`} />
              </>
            )
          )}
        </Near31>
        {badge ? (
          <span className="flex h-7 items-center gap-2 bg-panel-2 px-2 text-xs text-muted">
            <Truncate text={m.name} className="min-w-0 flex-1" />
            {badge}
          </span>
        ) : (
          <Truncate text={m.name} className="h-7 bg-panel-2 px-2 text-xs leading-7 text-muted" />
        )}
      </button>
    </li>
  );
});

export function MediaPicker({
  title,
  onChoose,
  onChooseInput,
  onClose,
  sounds = false,
  busy = false,
  picturesOnly = false,
  playableOnly = false,
  importButton,
}: {
  title: string;
  onChoose: (media: MediaSummary) => void;
  /** Offer this computer's video inputs too (Session 51: a slide's background), each chosen by its name. */
  onChooseInput?: (name: string) => void;
  onClose: () => void;
  /** Offer sounds (and videos, for their sound) instead of pictures and videos. */
  sounds?: boolean;
  /** A chosen picture or video is being placed; Cancel still closes the picker. */
  busy?: boolean;
  picturesOnly?: boolean;
  /** Only existing files the screens can play, for a stage background chosen from Media. */
  playableOnly?: boolean;
  /** The way to bring files in, for a window that can (the slide editor's cannot), shown while Media has none. */
  importButton?: ReactNode;
}) {
  const inputs = useVideoInputs((s) => s.inputs) ?? NO_INPUTS;
  const media = useMedia((s) => s.media);
  const loaded = useMedia((s) => s.loaded || s.initialReadSettled);
  const [query, setQuery] = useState('');
  useEffect(() => {
    void loadMedia();
  }, []);
  const shown = useMemo(
    () =>
      media.filter(
        (m) =>
          (picturesOnly
            ? m.kind === 'image'
            : sounds
              ? m.kind === 'audio' || m.kind === 'video'
              : m.kind === 'image' || m.kind === 'video') &&
          m.name.toLowerCase().includes(query.trim().toLowerCase()) &&
          (!playableOnly || (!m.missing && !m.unplayable)),
      ),
    [media, query, sounds, picturesOnly, playableOnly],
  );
  return (
    <Dialog
      title={title}
      size="lg"
      onClose={onClose}
      testId="media-picker"
      bodyClassName="flex min-h-0 flex-col gap-3"
    >
      <TextInput
        disabled={busy}
        aria-label={sounds ? 'Find a sound by name' : 'Find a picture or video by name'}
        placeholder="Find by name"
        data-search31=""
        value={query}
        data-autofocus=""
        onChange={(e) => {
          setQuery(e.target.value);
        }}
      />
      {busy && (
        <p role="status" data-testid="media-picker-busy" className="text-sm text-muted">
          <Words31>Putting it on the slide…</Words31>
        </p>
      )}
      {onChooseInput && !sounds && inputs.length > 0 && (
        <section
          aria-label="Video inputs on this computer"
          className="ring-room31 max-h-48 shrink-0 overflow-y-auto"
        >
          <h3 className="pb-1 text-xs font-bold text-muted">Video inputs on this computer</h3>
          <ul
            className="grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-3"
            data-testid="picker-inputs"
          >
            {inputs.map((input) => (
              <InputChoice key={input.id} input={input} onChoose={onChooseInput} />
            ))}
          </ul>
        </section>
      )}
      <div className="relative flex min-h-52 flex-col">
        {shown.length === 0 ? (
          loaded &&
          (query.trim() !== '' ? (
            <EmptyState icon={Search} title={nothingHas(query)} />
          ) : (
            <EmptyState
              figure={<LineFigure name={sounds ? 'stand' : 'reels'} />}
              title={`No ${sounds ? 'sounds' : picturesOnly ? 'pictures' : 'pictures or videos'} in Media yet`}
              action={importButton}
            >
              {importButton
                ? 'Bring some in, then choose one here.'
                : 'Import some in Drashti’s main window, under Library. Then choose one here.'}
            </EmptyState>
          ))
        ) : (
          <ul
            className="ring-room31 grid grid-cols-[repeat(auto-fill,minmax(10rem,1fr))] gap-3 overflow-y-auto"
            aria-label={sounds ? 'Sounds' : 'Pictures and videos'}
          >
            {shown.map((m) => (
              <Choice key={m.id} media={m} busy={busy} onChoose={onChoose} />
            ))}
          </ul>
        )}
        {!loaded && (
          <Loading
            unseen
            label={
              sounds
                ? 'Looking for sounds…'
                : `Looking for ${picturesOnly ? 'pictures' : 'pictures and videos'}…`
            }
          />
        )}
        <OperatorSkeleton30 identity="media-picker" pending={!loaded} shape="tiles" />
      </div>
    </Dialog>
  );
}
