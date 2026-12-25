import type { EngineState } from '../engine/state';
import type { RenderSlide, SlideElement } from '../slides/model';
import { deckPictures, deckSounds } from '../decks/deck-show';

/*
 * The pictures and videos a show state draws (Session 13): what a node must
 * have copies of to show it, and what Main puts first in each node's list.
 * Sound is never needed on a node (Main's audio player makes all of it).
 */

function fromElements(elements: readonly SlideElement[], out: Set<string>): void {
  for (const e of elements) if (e.kind === 'image' || e.kind === 'video') out.add(e.mediaId);
}

/** A slide's pictures and videos: its elements', and a deck's steps' clips, last frames and holds (Session 54, C2). */
function fromSlide(slide: RenderSlide, out: Set<string>): void {
  if (slide.backdrop?.kind === 'picture') out.add(slide.backdrop.mediaId);
  fromElements(slide.elements, out);
  for (const id of deckPictures(slide.deck)) out.add(id);
}

/**
 * Every media id up now: drawn on the screens, or sounding on the audio layer (with the music's other
 * tracks). Media deleted from the library stays served while it is up (Session 26a).
 */
export function mediaUpNow(state: EngineState): Set<string> {
  const out = new Set(mediaInState(state).now);
  // A deck's sounds on the slide up (Session 54, C2).
  for (const id of deckSounds(state.layers.slide?.slide.deck)) out.add(id);
  const audio = state.layers.audio;
  if (audio?.mediaId) out.add(audio.mediaId);
  for (const t of audio?.music?.tracks ?? []) out.add(t.mediaId);
  return out;
}

/** Media ids drawn now (`now`) and those Next would bring (`next`), each once, `now` first. */
export function mediaInState(state: EngineState): { now: string[]; next: string[] } {
  const now = new Set<string>();
  for (const id of state.videoStart?.mediaIds ?? []) now.add(id);
  if (state.videoCue) now.add(state.videoCue.background.mediaId);
  if (state.videoCrossfade) now.add(state.videoCrossfade.from.mediaId);
  const bg = state.layers.background;
  if (bg?.kind === 'media') now.add(bg.mediaId);
  if (state.layers.slide) fromSlide(state.layers.slide.slide, now);
  // The picture-in-picture box's picture or video (Session 50); a video input is no media.
  const box = state.layers.pip?.source;
  if (box?.kind === 'media') now.add(box.mediaId);
  // The chosen wallpaper's pictures (Session 55, Part 6): drawn whenever nothing is up, and under the Wallpaper.
  for (const id of state.chosenWallpaper?.pictures ?? []) now.add(id);
  // The stage's own background travels to its nodes too, and stays served while already up if deleted.
  const stageBackground = state.stage?.off ? undefined : state.stage?.layout?.backgroundMedia;
  if (stageBackground) now.add(stageBackground.mediaId);
  // A lower third's logo (alpha.28), and the one just taken off while its out plays.
  const logo = state.layers.lowerThird?.logo ?? state.lowerThirdOff?.layer.logo;
  if (logo) now.add(logo.media);
  const next = new Set<string>();
  const n = state.next;
  if (n?.kind === 'slide') {
    fromSlide(n.slide, next);
    if (n.background) next.add(n.background.mediaId);
  } else if (n?.kind === 'media' && n.media !== 'audio') next.add(n.mediaId);
  for (const id of now) next.delete(id);
  return { now: [...now], next: [...next] };
}
