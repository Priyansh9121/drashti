import {
  type EngineState,
  isLayerEmpty,
  LAYER_NAMES,
  type LayerName,
  type Layers,
  LOWER_THIRD_TAKEOVER_CHAIN_MAX,
  LOWER_THIRD_TAKEOVER_CHAIN_MS,
  type LowerThirdLayer,
  type LowerThirdTakeover,
  type MessageItem,
  type SlideLayer,
} from '../../../shared/engine/state';
import type { EngineAction } from './actions';
import { lastChange } from '../../../shared/decks/deck-show';
import { asPressed } from '../../../shared/slides/transition-registry';
import { withRecent } from '../../../shared/stage/stage-message';

/** How long a message taken off stays among those leaving (its out is far shorter): then it is let go. */
const LEAVING_MS = 10_000;

/**
 * The messages with a look of their own taken off at `at` join those leaving (Session 55): their outs play from then.
 * A message with the standard band goes at once, as every message did before; when the band's last one goes, the
 * state says when (alpha.27: a lower third on air moves back down from then).
 */
function leaving(state: EngineState, gone: readonly MessageItem[], at: number | undefined): EngineState {
  const bandGone =
    at !== undefined &&
    gone.some((m) => m.look === undefined) &&
    !state.layers.messages.some((m) => m.look === undefined);
  const now = bandGone ? { ...state, standardBandOff: at } : state;
  const was = now.messagesOff ?? [];
  const kept = at === undefined ? was : was.filter((m) => at - m.at < LEAVING_MS);
  const off =
    at === undefined ? [] : gone.filter((m) => m.look !== undefined).map((message) => ({ message, at }));
  if (off.length === 0 && kept.length === was.length) return now;
  return {
    ...now,
    messagesOff: [...kept.filter((m) => !off.some((o) => o.message.id === m.message.id)), ...off],
  };
}

/** Deep equality for plain JSON data, whatever order an object has its keys in; one left out is as one undefined. */
export function sameData(a: unknown, b: unknown): boolean {
  if (Object.is(a, b) || a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const one = a as Record<string, unknown>;
  const other = b as Record<string, unknown>;
  return (
    Object.keys(one).every((key) => sameData(one[key], other[key])) &&
    Object.keys(other).every((key) => Object.hasOwn(one, key) || other[key] === undefined)
  );
}

function withLayers(state: EngineState, layers: Partial<Layers>): EngineState {
  return { ...state, layers: { ...state.layers, ...layers } };
}

function clearLayer(state: EngineState, layer: LayerName): EngineState {
  const next = isLayerEmpty(state.layers, layer)
    ? state
    : withLayers(state, { [layer]: layer === 'messages' ? [] : null });
  if (layer !== 'lowerThird') return next;
  const released = state.lowerThirdTakeover ? { ...next, lowerThirdTakeover: null } : next;
  return state.lowerThirdTakeovers ? { ...released, lowerThirdTakeovers: null } : released;
}

/** The Takes into `layer` (the one up, most recent first): the engine's list where it is that one's, else its one. */
function takeoversInto(state: EngineState, layer: LowerThirdLayer): LowerThirdTakeover[] {
  const listed = state.lowerThirdTakeovers;
  if (listed && listed[0]?.toId === layer.id) return listed;
  const one = state.lowerThirdTakeover;
  return one?.toId === layer.id ? [one] : [];
}

/**
 * The Takes kept with a new one into the lower third up: those before it that began within
 * LOWER_THIRD_TAKEOVER_CHAIN_MS (one of them could still be handing over), at most LOWER_THIRD_TAKEOVER_CHAIN_MAX in
 * all. Null where none is (and only set where the state had a list, so a state without one keeps its shape).
 */
function withTakeovers(
  state: EngineState,
  next: EngineState,
  takeover: LowerThirdTakeover | null,
  before: LowerThirdTakeover[],
): EngineState {
  const kept = takeover
    ? before
        .filter((t) => takeover.at - t.at < LOWER_THIRD_TAKEOVER_CHAIN_MS)
        .slice(0, LOWER_THIRD_TAKEOVER_CHAIN_MAX - 1)
    : [];
  if (takeover && kept.length > 0) return { ...next, lowerThirdTakeovers: [takeover, ...kept] };
  return state.lowerThirdTakeovers ? { ...next, lowerThirdTakeovers: null } : next;
}

function upsert<T extends { id: string }>(items: T[], item: T): T[] | null {
  const index = items.findIndex((i) => i.id === item.id);
  if (index === -1) return [...items, item];
  if (sameData(items[index], item)) return null;
  return items.map((i, n) => (n === index ? item : i));
}

/**
 * The slide up, when it is the one at this place, shown again or with new content (imported again, it has another id).
 * Never the one up when that is gone from the order (alpha.31): the slide in its place now is another. With a sound's
 * row live over it, its number is not kept up with changes to the slides: by its id then.
 */
export function theOneUp(
  { live, layers: { slide: up } }: EngineState,
  presentationId: string,
  slideIndex: number,
  id: string,
): SlideLayer | null {
  if (up?.presentationId !== presentationId) return null;
  const is =
    live.presentationId === null
      ? up.slide.id === id
      : up.slideIndex === slideIndex && live.goneAt === undefined;
  return is ? up : null;
}

/**
 * The show engine's pure state transition. Returns the same object when an
 * action changes nothing, so callers can skip broadcasting.
 */
export function reduce(state: EngineState, action: EngineAction): EngineState {
  switch (action.type) {
    case 'videoStart/set':
      return sameData(state.videoStart, action.start) ? state : { ...state, videoStart: action.start };
    case 'videoCue/set':
      return sameData(state.videoCue, action.cue) ? state : { ...state, videoCue: action.cue };
    case 'videoCrossfade/set':
      return sameData(state.videoCrossfade, action.fade) ? state : { ...state, videoCrossfade: action.fade };
    case 'slide/show': {
      const {
        presentationId,
        slideIndex,
        slideCount,
        arrangementId,
        playlist,
        slide,
        notes,
        at,
        transition,
        inputMissing,
        fileMissing,
        soundMissing,
        clips,
        seeks: given,
        deck,
      } = action;
      const live = state.live;
      const sameCursor =
        live.presentationId === presentationId &&
        live.slideIndex === slideIndex &&
        live.goneAt === undefined &&
        live.slideCount === slideCount &&
        live.arrangementId === arrangementId &&
        sameData(live.playlist, playlist);
      const current = theOneUp(state, presentationId, slideIndex, slide.id);
      const samePlace = current !== null;
      // The video input its cue named that is not on this computer (Session 51): as the action says (its cues as they
      // found it, restart recovery's, an edit's), or, left out, as the slide up said.
      const missing =
        inputMissing === undefined ? (samePlace ? current.inputMissing : undefined) : inputMissing;
      // The same for its background cue's file that is missing (Session 52), and its sound cue's (Session 53).
      const gone = fileMissing === undefined ? (samePlace ? current.fileMissing : undefined) : fileMissing;
      const unheard =
        soundMissing === undefined ? (samePlace ? current.soundMissing : undefined) : soundMissing;
      // Its videos' points as the library has them now (Session 52): new ones are new content, as an edit is.
      const sameSlide =
        samePlace &&
        current.slideIndex === slideIndex &&
        current.notes === notes &&
        sameData(current.slide, slide) &&
        current.inputMissing === (missing ?? undefined) &&
        current.fileMissing === (gone ?? undefined) &&
        current.soundMissing === (unheard ?? undefined) &&
        sameData(current.clips, clips);
      if (sameCursor && sameSlide) return state;
      // New content for the live slide (an edit or a re-import) keeps its time, so its videos carry on,
      // and how it came on (a dissolve is not run again); and where the time bar left its videos (Session 54).
      const up = state.layers.slide;
      const shownAt = samePlace ? current.shownAt : at;
      const came = samePlace ? current.transition : asPressed(transition, at, up && lastChange(up));
      // A deck's slide up (Session 54, C2) keeps its step and its media where they are: shown again (a click on the
      // slide up) or with new content, it never starts again.
      const stepped = samePlace && current.step !== undefined;
      const seeks = stepped ? current.seeks : (given ?? (samePlace ? current.seeks : undefined));
      const step = stepped
        ? { step: current.step, stepAt: current.stepAt, stepFromMs: current.stepFromMs }
        : deck
          ? { step: deck.step, stepAt: deck.stepAt, stepFromMs: deck.stepFromMs }
          : null;
      return {
        ...state,
        live: sameCursor ? live : { presentationId, slideIndex, slideCount, arrangementId, playlist },
        // A slide up again: nothing is leaving any more (Session 27).
        slideOff: null,
        layers: sameSlide
          ? state.layers
          : {
              ...state.layers,
              slide: {
                presentationId,
                slideIndex,
                slide,
                shownAt,
                notes,
                ...(came ? { transition: came } : {}),
                ...(missing ? { inputMissing: missing } : {}),
                ...(gone ? { fileMissing: gone } : {}),
                ...(unheard ? { soundMissing: unheard } : {}),
                ...(clips ? { clips } : {}),
                ...(seeks ? { seeks } : {}),
                ...(step?.step !== undefined ? { step: step.step } : {}),
                ...(step?.stepAt !== undefined ? { stepAt: step.stepAt } : {}),
                ...(step?.stepFromMs ? { stepFromMs: step.stepFromMs } : {}),
              },
            },
      };
    }
    case 'slide/put':
      // In the slide's place, the live position as it was; a slide up again: nothing is leaving any more.
      return sameData(state.layers.slide, action.layer) && state.slideOff === null
        ? state
        : { ...state, slideOff: null, layers: { ...state.layers, slide: action.layer } };
    case 'live/move': {
      const { slideIndex, slideCount, arrangementId, goneAt } = action;
      const live = state.live;
      const playlist = action.playlist ?? live.playlist;
      if (
        live.slideIndex === slideIndex &&
        live.goneAt === goneAt &&
        live.slideCount === slideCount &&
        live.arrangementId === arrangementId &&
        sameData(live.playlist, playlist)
      )
        return state;
      const slide = state.layers.slide;
      return {
        ...state,
        live: {
          presentationId: live.presentationId,
          slideIndex,
          ...(goneAt === undefined ? {} : { goneAt }),
          slideCount,
          arrangementId,
          playlist,
        },
        layers:
          slide?.presentationId === live.presentationId && slide.slideIndex !== slideIndex
            ? { ...state.layers, slide: { ...slide, slideIndex } }
            : state.layers,
      };
    }
    case 'live/item': {
      const live = state.live;
      if (live.presentationId === null && sameData(live.playlist, action.playlist)) return state;
      return {
        ...state,
        live: {
          presentationId: null,
          slideIndex: null,
          slideCount: 0,
          arrangementId: null,
          playlist: action.playlist,
        },
      };
    }
    case 'quote/set':
      return { ...state, quote: action.quote };
    case 'calendar/set':
      return { ...state, calendar: action.calendar };
    case 'cue/set':
      return { ...state, cue: action.cue };
    case 'next/set':
      return sameData(state.next, action.next) ? state : { ...state, next: action.next };
    case 'upcoming/set':
      return sameData(state.upcoming, action.upcoming) ? state : { ...state, upcoming: action.upcoming };
    case 'stage/message': {
      // Its size, flash and time (Session 55); the words join the last few, a tap away. Hidden: the last few stay.
      const call = action.text === null ? null : (action.call ?? null);
      if (state.stageMessage === action.text && sameData(state.stageCall ?? null, call)) return state;
      return {
        ...state,
        stageMessage: action.text,
        stageCall: call,
        ...(action.text === null ? {} : { stageRecent: withRecent(state.stageRecent, action.text) }),
      };
    }
    case 'stage/recent':
      return sameData(state.stageRecent ?? [], action.recent)
        ? state
        : { ...state, stageRecent: action.recent };
    case 'timers/define': {
      const runs = new Map(state.timers.map((t) => [t.id, t]));
      const timers = action.timers.map((d) => {
        const was = runs.get(d.id);
        return { ...d, startedAt: was?.startedAt ?? null, elapsedMs: was?.elapsedMs ?? 0 };
      });
      return sameData(state.timers, timers) ? state : { ...state, timers };
    }
    case 'timer/run': {
      const { timerId, run } = action;
      const current = state.timers.find((t) => t.id === timerId);
      if (!current || (current.startedAt === run.startedAt && current.elapsedMs === run.elapsedMs))
        return state;
      return { ...state, timers: state.timers.map((t) => (t.id === timerId ? { ...t, ...run } : t)) };
    }
    case 'layer/clear': {
      const cleared = clearLayer(state, action.layer);
      // The lower third taken off on its own (Session 44): its out plays from then, as hiding it does.
      if (action.layer === 'lowerThird')
        return cleared === state || !state.layers.lowerThird || action.at === undefined
          ? cleared
          : { ...cleared, lowerThirdOff: { layer: state.layers.lowerThird, at: action.at } };
      // Messages taken off together (Clear messages, Session 55): each with a look of its own plays its out.
      if (action.layer === 'messages') return leaving(cleared, state.layers.messages, action.at);
      // The picture-in-picture box taken off on its own (Session 50): its out plays from then, as Take off's does.
      if (action.layer === 'pip')
        return cleared === state || !state.layers.pip || action.at === undefined
          ? cleared
          : { ...cleared, pipOff: { layer: state.layers.pip, at: action.at } };
      // The slide taken off on its own, and when: a lower third leaves with a short fade (Session 27).
      const off = state.layers.slide;
      if (action.layer !== 'slide' || cleared === state || !off || action.at === undefined) return cleared;
      return { ...cleared, slideOff: { layer: off, at: action.at } };
    }
    case 'layers/clearAll': {
      // Everything at once, and at once: no lower third fades, a Look's or one of the Lower Thirds (Session 44),
      // and no picture-in-picture box plays its out (Session 50); no message plays its out and the timer for the
      // audience goes too (Session 55).
      let cleared = LAYER_NAMES.reduce<EngineState>((s, layer) => clearLayer(s, layer), state);
      if (cleared.layers.timer) cleared = withLayers(cleared, { timer: null });
      if ((cleared.messagesOff?.length ?? 0) > 0) cleared = { ...cleared, messagesOff: [] };
      if (cleared.timerOff) cleared = { ...cleared, timerOff: null };
      return cleared.slideOff === null && cleared.lowerThirdOff === null && cleared.pipOff === null
        ? cleared
        : { ...cleared, slideOff: null, lowerThirdOff: null, pipOff: null };
    }
    case 'lowerThird/show': {
      // The same one again (its words or look changed while up) keeps its time: its in does not play again.
      const was = state.layers.lowerThird;
      const layer = was?.id === action.layer.id ? { ...action.layer, shownAt: was.shownAt } : action.layer;
      if (sameData(was, layer) && state.lowerThirdOff === null) return state;
      const lowerThirdTakeover =
        was?.id === layer.id
          ? (state.lowerThirdTakeover ?? null)
          : was
            ? { from: was, at: layer.shownAt, toId: layer.id }
            : null;
      const next = { ...withLayers(state, { lowerThird: layer }), lowerThirdOff: null, lowerThirdTakeover };
      // The same one again keeps its Takes; another keeps those before it that could still be handing over (a rapid
      // Take: each screen carries a running handover on from where its outgoing one is).
      if (was?.id === layer.id) return next;
      return withTakeovers(state, next, lowerThirdTakeover, was ? takeoversInto(state, was) : []);
    }
    case 'lowerThird/hide': {
      const was = state.layers.lowerThird;
      if (!was) return state;
      // Its Takes stay (those that could still be handing over), so a screen where a handover into it still runs takes
      // both out together (no jump).
      const into = takeoversInto(state, was).filter((t) => action.at - t.at < LOWER_THIRD_TAKEOVER_CHAIN_MS);
      const next = {
        ...withLayers(state, { lowerThird: null }),
        lowerThirdOff: { layer: was, at: action.at },
        lowerThirdTakeover: null,
      };
      return into.length > 0
        ? { ...next, lowerThirdTakeovers: into }
        : state.lowerThirdTakeovers
          ? { ...next, lowerThirdTakeovers: null }
          : next;
    }
    case 'pip/set':
      // A box up (Session 50): nothing is leaving any more.
      return sameData(state.layers.pip, action.layer) && state.pipOff === null
        ? state
        : { ...withLayers(state, { pip: action.layer }), pipOff: null };
    case 'pip/hide': {
      const was = state.layers.pip;
      if (!was) return state;
      return { ...withLayers(state, { pip: null }), pipOff: { layer: was, at: action.at } };
    }
    case 'translationHidden/set':
      return (state.translationHidden ?? false) === action.hidden
        ? state
        : { ...state, translationHidden: action.hidden };
    case 'blackout/set':
      return state.blackout === action.on ? state : { ...state, blackout: action.on };
    case 'wallpaper/set':
      return state.wallpaper === action.on ? state : { ...state, wallpaper: action.on };
    case 'chosenWallpaper/set':
      return sameData(state.chosenWallpaper ?? null, action.wallpaper)
        ? state
        : { ...state, chosenWallpaper: action.wallpaper };
    case 'captions/set':
      return sameData(state.captions ?? null, action.captions)
        ? state
        : { ...state, captions: action.captions };
    case 'show/put':
      return state.live === action.live && state.layers === action.layers
        ? state
        : {
            ...state,
            live: action.live,
            layers: action.layers,
            // A lower third put back is up again: no out plays (Session 44); a box too (Session 50), and a timer for
            // the audience (Session 55).
            lowerThirdOff: action.layers.lowerThird ? null : state.lowerThirdOff,
            lowerThirdTakeover: null,
            ...(state.lowerThirdTakeovers ? { lowerThirdTakeovers: null } : {}),
            pipOff: action.layers.pip ? null : state.pipOff,
            ...(action.layers.timer ? { timerOff: null } : {}),
          };
    case 'background/set':
      return sameData(state.layers.background, action.background)
        ? state
        : withLayers(state, { background: action.background });
    case 'audio/set':
      return sameData(state.layers.audio, action.audio) ? state : withLayers(state, { audio: action.audio });
    case 'advance/set':
      return sameData(state.autoAdvance, action.autoAdvance)
        ? state
        : { ...state, autoAdvance: action.autoAdvance };
    case 'repeat/set':
      return sameData(state.repeat, action.repeat) ? state : { ...state, repeat: action.repeat };
    case 'pictures/set': {
      // Which can draw no see-through pixel (X11): left out of the state while none is known.
      const opaque = action.opaque ?? [];
      const samePictures = sameData(state.pictures, action.pictures);
      const sameOpaque = sameData(state.opaquePictures ?? [], opaque);
      if (samePictures && sameOpaque) return state;
      return {
        ...state,
        ...(samePictures ? {} : { pictures: action.pictures }),
        ...(sameOpaque ? {} : { opaquePictures: opaque }),
      };
    }
    case 'videoShapes/set':
      // Sound and picture…'s Shape (alpha.20, x55): left out of the state until a video has one.
      return sameData(state.videoShapes ?? {}, action.shapes)
        ? state
        : { ...state, videoShapes: action.shapes };
    case 'zoom/set':
      return sameData(state.liveZoom, action.liveZoom) ? state : { ...state, liveZoom: action.liveZoom };
    case 'message/show': {
      // Its time on the screens: one already up keeps its own (an update never plays the entrance again), and its
      // time to go by itself (Session 55).
      const was = state.layers.messages.find((m) => m.id === action.message.id);
      const shownAt = was?.shownAt ?? action.message.shownAt ?? action.at;
      const until = was ? was.until : action.message.until;
      const { until: _asked, ...given } = action.message;
      const message: MessageItem = {
        ...given,
        ...(shownAt === undefined ? {} : { shownAt }),
        ...(until === undefined ? {} : { until }),
      };
      const messages = upsert(state.layers.messages, message);
      const shown = messages ? withLayers(state, { messages }) : state;
      // The band's last standard message given a look of its own (alpha.27, the A wave): the band has gone, as when it
      // is taken off, so a lower third on air moves back down from then.
      const bandGone =
        action.at !== undefined &&
        was !== undefined &&
        was.look === undefined &&
        message.look !== undefined &&
        !shown.layers.messages.some((m) => m.look === undefined);
      const up = bandGone ? { ...shown, standardBandOff: action.at } : shown;
      // Up again: no longer leaving.
      const off = up.messagesOff ?? [];
      return off.some((m) => m.message.id === message.id)
        ? { ...up, messagesOff: off.filter((m) => m.message.id !== message.id) }
        : up;
    }
    case 'message/hide': {
      const gone = state.layers.messages.filter((m) => m.id === action.messageId);
      if (gone.length === 0) return state;
      const kept = withLayers(state, {
        messages: state.layers.messages.filter((m) => m.id !== action.messageId),
      });
      return leaving(kept, gone, action.at);
    }
    case 'timer/show': {
      const was = state.layers.timer ?? null;
      if (sameData(was, action.layer) && !state.timerOff) return state;
      return { ...withLayers(state, { timer: action.layer }), timerOff: null };
    }
    case 'timer/hide': {
      const was = state.layers.timer ?? null;
      if (!was) return state;
      return {
        ...withLayers(state, { timer: null }),
        timerOff: action.at === undefined ? null : { layer: was, at: action.at },
      };
    }
    case 'look/set':
      return sameData(state.look, action.look) ? state : { ...state, look: action.look };
    case 'videoFiles/set':
      return sameData(state.videoFiles ?? null, action.files)
        ? state
        : { ...state, videoFiles: action.files };
    case 'access/stop':
      return state.stopped ? state : { ...state, stopped: { at: action.at } };
    case 'stage/set':
      return sameData(state.stage, action.stage) ? state : { ...state, stage: action.stage };
    case 'sound/set':
      return sameData(state.sound, action.sound) ? state : { ...state, sound: action.sound };
  }
}
