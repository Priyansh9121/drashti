import type { EngineState, VideoClips, VideoSeeks } from '../../../shared/engine/state';
import {
  PLAIN_VIDEO_EDIT,
  type VideoEditSnapshot,
  type VideoEditRecipe,
} from '../../../shared/video-and-sound/video-edit';
import { playingNow } from '../../../shared/engine/playing';
import { insideTrim, videoEditTimes } from '../../../shared/video-and-sound/video-edit-time';

export type VideoEditPreparation =
  { state: EngineState; message?: never } | { state?: never; message: string };
export interface VideoEditResolution {
  sourceId?(mediaId: string): string;
  renditionOf(mediaId: string): { sourceId: string; recipe: VideoEditRecipe } | null;
  lengthOf(mediaId: string): number | null;
  available?(mediaId: string): boolean;
}

/** Resolve at the show boundary only. The renderer plays the immutable file with its ordinary clock. */
export function prepareVideoEdits(
  previous: EngineState,
  next: EngineState,
  read: (mediaId: string) => VideoEditSnapshot | null,
  restoring = false,
  resolution?: VideoEditResolution,
): VideoEditPreparation {
  if (restoring) return { state: next };
  const key = (p: ReturnType<typeof playingNow>[number], state: EngineState, mediaId = p.mediaId) =>
    `${p.ref.layer}/${mediaId}/${String(p.clock.startedAt)}/${p.ref.layer === 'slide' ? (state.layers.slide?.slide.id ?? '') : ''}`;
  const wasPlaying = playingNow(previous);
  const before = new Set(wasPlaying.map((p) => key(p, previous)));
  let shownBySource: Map<string, ReturnType<typeof playingNow>[number]> | undefined;
  const mapKey = (layer: string, id: string) => `${layer}/${id}`;
  const sourceId = (id: string) => resolution?.sourceId?.(id) ?? resolution?.renditionOf(id)?.sourceId ?? id;
  const edits = new Map<string, { id: string; times: ReturnType<typeof videoEditTimes> }>();
  try {
    for (const p of playingNow(next)) {
      if (before.has(key(p, next))) continue;
      if (resolution) {
        shownBySource ??= new Map(
          wasPlaying.map((old) => [key(old, previous, sourceId(old.mediaId)), old] as const),
        );
        const logicalId = sourceId(p.mediaId);
        const held = shownBySource.get(key(p, next, logicalId));
        if (held && held.mediaId !== p.mediaId) {
          const made = resolution.renditionOf(held.mediaId)?.recipe;
          const recipe = made ?? PLAIN_VIDEO_EDIT;
          // A file merged into the one the library had as it played (alpha.33) is the same file: its length is known.
          const length = resolution.lengthOf(logicalId) ?? (made ? null : (held.durationMs ?? null));
          if (length === null)
            return {
              message:
                'The shown video’s source length is unavailable. Keep the current showing and try again.',
            };
          const times = videoEditTimes(recipe, length);
          edits.set(mapKey(p.ref.layer, p.mediaId), {
            id: held.mediaId,
            times: { ...times, durationMs: held.durationMs ?? times.durationMs },
          });
          continue;
        }
        if (resolution.renditionOf(p.mediaId)) continue;
      }
      const edit = read(p.mediaId);
      if (!edit) continue;
      // Its edited file is not made (yet, or it could not be): the original plays meanwhile, between its start and end
      // points. A press is never refused for it (alpha.33).
      if (edit.state !== 'ready' || !edit.readyMediaId) continue;
      if (edit.readyMediaId === p.mediaId) continue;
      if (!resolution)
        return {
          message:
            'The edited video’s playing file is not available yet. Open Edit video… and try Save again.',
        };
      if (resolution.available && !resolution.available(edit.readyMediaId))
        return { message: 'The edited video’s file is missing. Open Edit video… and try Save again.' };
      // A row's own trim reaches past the one this file was made with (its fades', or an earlier Drashti's): the
      // original has all of it.
      if (!insideTrim(p.clock.clip, edit.recipe.trim)) continue;
      const length = resolution.lengthOf(edit.mediaId);
      if (length === null)
        return { message: 'The source video’s length is unavailable. Open Edit video… and save it again.' };
      edits.set(mapKey(p.ref.layer, p.mediaId), {
        id: edit.readyMediaId,
        times: videoEditTimes(edit.recipe, length),
      });
    }
    if (edits.size === 0) return { state: next };
    const clips = (values: VideoClips | undefined, layer: string): VideoClips | undefined =>
      values
        ? Object.fromEntries(
            Object.entries(values).map(([id, value]): [string, VideoClips[string]] => {
              const e = edits.get(mapKey(layer, id));
              return e ? [e.id, e.times.clip(value) ?? value] : [id, value];
            }),
          )
        : undefined;
    const seeks = (values: VideoSeeks | undefined, layer: string): VideoSeeks | undefined =>
      values
        ? Object.fromEntries(
            Object.entries(values).map(([id, value]): [string, VideoSeeks[string]] => {
              const e = edits.get(mapKey(layer, id));
              return e ? [e.id, e.times.seek(value) ?? value] : [id, value];
            }),
          )
        : undefined;
    const layers = { ...next.layers };
    const bg = layers.background;
    if (bg?.kind === 'media' && bg.media === 'video') {
      const e = edits.get(mapKey('background', bg.mediaId));
      if (e)
        layers.background = {
          ...bg,
          mediaId: e.id,
          durationMs: e.times.durationMs,
          ...(bg.clip ? { clip: e.times.clip(bg.clip) } : {}),
          ...(bg.seek ? { seek: e.times.seek(bg.seek) } : {}),
          ...(bg.marks ? { marks: e.times.marks(bg.marks) } : {}),
        };
    }
    const audio = layers.audio;
    const sound = audio?.mediaId ? edits.get(mapKey('audio', audio.mediaId)) : null;
    if (audio && sound)
      layers.audio = {
        ...audio,
        mediaId: sound.id,
        durationMs: sound.times.durationMs,
        ...(audio.clip ? { clip: sound.times.clip(audio.clip) } : {}),
        ...(audio.seek ? { seek: sound.times.seek(audio.seek) } : {}),
        ...(audio.marks ? { marks: sound.times.marks(audio.marks) } : {}),
      };
    const slide = layers.slide;
    if (slide) {
      const elements = slide.slide.elements.map((el) =>
        el.kind === 'video' && edits.has(mapKey('slide', el.mediaId))
          ? { ...el, mediaId: edits.get(mapKey('slide', el.mediaId))?.id ?? el.mediaId }
          : el,
      );
      const deck = slide.slide.deck;
      const preparedDeck = deck
        ? {
            ...deck,
            media: deck.media.map((media) => {
              const edit = edits.get(mapKey('slide', media.mediaId));
              return edit
                ? { ...media, mediaId: edit.id, ...(media.clip ? { clip: edit.times.clip(media.clip) } : {}) }
                : media;
            }),
          }
        : undefined;
      layers.slide = {
        ...slide,
        slide: { ...slide.slide, elements, ...(preparedDeck ? { deck: preparedDeck } : {}) },
        ...(slide.clips ? { clips: clips(slide.clips, 'slide') } : {}),
        ...(slide.seeks ? { seeks: seeks(slide.seeks, 'slide') } : {}),
      };
    }
    const pip = layers.pip;
    if (pip?.source.kind === 'media' && pip.source.media === 'video') {
      const e = edits.get(mapKey('pip', pip.source.mediaId));
      if (e)
        layers.pip = {
          ...pip,
          source: { ...pip.source, mediaId: e.id },
          ...(pip.clips ? { clips: clips(pip.clips, 'pip') } : {}),
          ...(pip.seeks ? { seeks: seeks(pip.seeks, 'pip') } : {}),
        };
    }
    return { state: { ...next, layers } };
  } catch (error) {
    return {
      message:
        error instanceof Error && error.message.includes('row’s trim')
          ? error.message
          : 'The saved video edits could not be read. Open Edit video… and save them again.',
    };
  }
}
