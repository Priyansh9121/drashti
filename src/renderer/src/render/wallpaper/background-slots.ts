import type { VideoCue, VideoCrossfade } from '../../../../shared/video-and-sound/video-cue';
import type { BackgroundLayer, InputBackground } from '../../../../shared/engine/state';

/*
 * Which background images and videos an output keeps while the background
 * changes. The one on screen stays until the next one has its first frame,
 * so changing background never flashes black; clearing is immediate. A
 * background that a dissolving slide brings dissolves in over the old one
 * once it is ready. A video input (Session 50) comes and goes the same way, as a video does.
 */

export type MediaLayer = Extract<BackgroundLayer, { kind: 'media' }>;

/** What a slot shows: an image or a video from the library, or a video input, live (Session 50). */
export type SlotLayer = MediaLayer | InputBackground;

export interface Slot {
  /** One playback: a file (or an input) and when it started. The same key is the same playback, carrying on. */
  key: string;
  layer: SlotLayer;
  /**
   * 'loaded' (a video, alpha.20): its data is in and it is drawn over the picture before, which stays until the video
   * has been presented on the screen ('ready'): shown the moment its data was in, in the same drawing that took the
   * picture away, it gave the hall a black frame (CI x54-1121-023510-80364, Main's own readback).
   */
  state: 'loading' | 'loaded' | 'ready' | 'failed';
  /** Decoded privately; it stays hidden until this showing is the live background. */
  cued?: true;
  /**
   * Its Go is sent, its moment still to come, and the page draws the scene before it (cued-start.ts): it is not the
   * background here yet, and taken back until then (Clear, Oops, Black-out) it goes with its cue (a33).
   */
  armed?: true;
  /** How many times it has been tried again (a node's copy that landed late); left out the first time. */
  attempt?: number;
  /**
   * Its file's landings and the GPU processes started when the try that failed began, as its page counted them (Q60-31;
   * F17: not when its error came, which can be after the word of a new GPU process): it is tried again only for one
   * after that. Left out: as many as its tries (a landing or a restart before it is not told apart).
   */
  failedAt?: number;
  /**
   * It had its first frame here and failed while it played (Q60-31): drawn as it was, never black, until the show
   * takes it off (the page has told Main) or the next background has its first frame.
   */
  drawn?: true;
  /**
   * The first background a window heard of, as it opened (Session 23): shown whole, never faded in
   * from black, even part-way through the slide's dissolve.
   */
  joined?: true;
}

/** A slot of a file from the library, or of a video input (Session 50). */
export type MediaSlot = Slot & { layer: MediaLayer };
export type InputSlot = Slot & { layer: InputBackground };
export const isMediaSlot = (slot: Slot): slot is MediaSlot => slot.layer.kind === 'media';
export const isInputSlot = (slot: Slot): slot is InputSlot => slot.layer.kind === 'input';

export interface Slots {
  /** On screen (or failed, which shows nothing). */
  shown: Slot | null;
  /** Loading out of sight, until it can be shown. */
  incoming: Slot | null;
  /** Going away while `shown` dissolves in (a slide that dissolves brought a new background). */
  leaving: Slot | null;
  /** That dissolve: when it started (ms since the epoch) and how long it takes. */
  fade: { start: number; ms: number } | null;
}

export type SlotEvent =
  | { type: 'cue'; cue: VideoCue | null }
  | { type: 'activate'; key: string; at: number; fade?: VideoCrossfade | null }
  | { type: 'pairDone' }
  | { type: 'joinPair'; layer: MediaLayer; fade: VideoCrossfade }
  /**
   * `joined`: the first the window hears of the layer (it has just opened or reloaded). `hidden`: a cover was over what
   * is up until this change, or still is (was-covered.ts): it is never seen again, going out or while the new one loads.
   */
  | { type: 'layer'; layer: BackgroundLayer | null; joined?: boolean; hidden?: boolean }
  /** A video's data is in (alpha.20): drawn over what is there, which stays until it is presented ('ready'). */
  | { type: 'loaded'; key: string }
  /** `at`: when it became ready, to time its dissolve. */
  | { type: 'ready'; key: string; at?: number }
  /** `landed`: its file's landings and the GPU processes started, when the try that failed began (Q60-31, F17). */
  | { type: 'failed'; key: string; landed?: number }
  /** The file it failed on can be had now (a node's copy landed): try that playback again. */
  | { type: 'retry'; key: string }
  /** The dissolve that started at `start` has finished. */
  | { type: 'faded'; start: number };

export const NO_SLOTS: Slots = { shown: null, incoming: null, leaving: null, fade: null };

/** Whether a slot draws: ready, or failed while it played (drawn as it was until it is taken off). */
export const isDrawn = (slot: Slot): boolean => slot.state === 'ready' || slot.drawn === true;

/**
 * Whether the slot coming in is drawn, over the one on screen (which stays drawn): a video whose data is in, waiting
 * to be presented on the screen (alpha.20), unless a dissolve is on screen (it follows that, as a ready one does).
 */
export const drawnOver = (slots: Slots, slot: Slot): boolean =>
  slot === slots.incoming && slot.state === 'loaded' && slots.fade === null;

/** The background drawn on screen now, by its key (null: none, the screen's nothing-up showing instead). */
export const drawnKeyOf = (slots: Slots): string | null =>
  slots.shown && isDrawn(slots.shown) && !(slots.fade && slots.leaving && !isDrawn(slots.leaving))
    ? slots.shown.key
    : null;

/**
 * A file that failed (as it loaded: the one coming in; or while it played: the one on screen), if one did; none while
 * another is coming in, that one tried again (out of sight) or the next background, whose place it would take.
 */
const failedFile = (slots: Slots): Slot | null => {
  const coming = slots.incoming;
  if (coming?.state === 'failed' && coming.layer.kind === 'media') return coming;
  if (coming !== null && !coming.cued) return null;
  return slots.shown?.state === 'failed' && slots.shown.layer.kind === 'media' ? slots.shown : null;
};

export const slotKey = (layer: SlotLayer): string =>
  layer.kind === 'input'
    ? `input:${layer.inputId}@${layer.startedAt}`
    : `${layer.mediaId}@${layer.startedAt}`;

/**
 * On a node: the background failed (its copy had not arrived) and its file has landed since its last try; or a GPU
 * process stopped and another started (Sessions 31–36). It tries again once for each landing, so a try that fails
 * again never starts a loop of tries. The slot to try again, or null.
 */
export function retryAfterLanding(slots: Slots, landed: number): string | null {
  const failed = failedFile(slots);
  return failed !== null && landed > (failed.failedAt ?? failed.attempt ?? 0) ? failed.key : null;
}

/** A cued video, private until its Go, or gone and waiting for Go's moment: only 'activate' puts it on the screens. */
const waitsForGo = (slot: Slot): boolean =>
  slot.cued === true || (slot.layer.kind === 'media' && slot.layer.cueId !== undefined);

/**
 * A background that is ready goes on screen: dissolving in over the one there, when it came with a slide
 * that dissolves and that dissolve is not over at `at` (from where the slide began, or from `at` if it was
 * not ready then); otherwise at once. A video input's capture takes a moment to open (Session 50), the picture
 * before it staying meanwhile: it dissolves in from when it is ready, however late, never cut in. What dissolves out
 * is whatever is drawn there: one that failed while it played too, drawn as it was (Q60-31), never dropped to leave
 * the new one dissolving in from black (alpha.24, a24-bgblack).
 */
function arrive(slots: Slots, ready: Slot, at: number | undefined): Slots {
  const fade = ready.joined ? undefined : ready.layer.fade;
  if (fade && at !== undefined && (ready.layer.kind === 'input' || at < fade.at + fade.durationMs))
    return {
      shown: ready,
      incoming: null,
      leaving: slots.shown && isDrawn(slots.shown) ? slots.shown : null,
      fade: { start: Math.max(fade.at, at), ms: fade.durationMs },
    };
  return { shown: ready, incoming: null, leaving: null, fade: null };
}

/**
 * A cued video's showing coming in, given new settings with no cue id while it had one: Go has made it the background
 * and, before this page started it at Go's moment, the same video was put up again (going round, say: the engine
 * takes that as the same playback carrying on, its start and Go's moment kept, without the cue's id). It keeps its
 * cue's id, so the page still starts it at that moment (BackgroundMedia.tsx starts a slot coming in by it), its decoder
 * carrying on. Without it (a25 item 47, alpha.24's cuerace) it stayed coming in, out of sight, for ever: the screens
 * kept what was up before, and no next cue was ever prepared over it.
 */
function keepingGo(was: SlotLayer, layer: SlotLayer): SlotLayer {
  if (was.kind !== 'media' || !was.cueId || layer.kind !== 'media' || layer.cueId) return layer;
  return { ...layer, cueId: was.cueId };
}

export function slotsReducer(slots: Slots, event: SlotEvent): Slots {
  switch (event.type) {
    case 'joinPair':
      return {
        shown: { key: slotKey(event.layer), layer: event.layer, state: 'loading' },
        incoming: null,
        leaving: { key: slotKey(event.fade.from), layer: event.fade.from, state: 'loading' },
        fade: { start: event.fade.at, ms: event.fade.durationMs },
      };
    case 'pairDone':
      return slots.leaving?.layer.kind === 'media' &&
        slots.shown?.layer.kind === 'media' &&
        slots.shown.layer.cueId
        ? { ...slots, leaving: null, fade: null }
        : slots;
    case 'cue': {
      const cue = event.cue?.error ? null : event.cue;
      const held = slots.incoming?.cued ?? slots.incoming?.armed;
      if (!cue) return held ? { ...slots, incoming: null } : slots;
      const key = slotKey(cue.background);
      if (slots.shown?.key === key || slots.leaving?.key === key) return slots;
      if (slots.incoming?.key === key) {
        const { cued: _private, armed: _before, ...incoming } = slots.incoming;
        // Go already armed this showing: errors must use the ordinary take-off path.
        // It stays hidden in incoming until activate reaches the shared future moment.
        return {
          ...slots,
          incoming: {
            ...incoming,
            layer: cue.background,
            ...(cue.background.seek?.paused ? { cued: true as const } : { armed: true as const }),
          },
        };
      }
      if (slots.incoming && !held) return slots;
      // An active dissolve owns both decoders: a third one is never prepared over it.
      if (slots.leaving) return slots;
      return { ...slots, incoming: { key, layer: cue.background, state: 'loading', cued: true } };
    }
    case 'activate': {
      const coming = slots.incoming;
      if (coming?.key !== event.key || coming.cued || coming.state !== 'ready') return slots;
      if (event.fade)
        return {
          shown: coming,
          incoming: null,
          leaving: slots.shown ? { ...slots.shown, layer: event.fade.from } : null,
          fade: { start: event.fade.at, ms: event.fade.durationMs },
        };
      return arrive(slots, coming, event.at);
    }
    case 'layer': {
      const { layer } = event;
      if (layer?.kind !== 'media' && layer?.kind !== 'input')
        return slots.incoming?.cued ? { ...NO_SLOTS, incoming: slots.incoming } : NO_SLOTS;
      const key = slotKey(layer);
      // The same playback: new settings (fit, loop), and whatever was loading is not wanted any more.
      if (slots.shown?.key === key)
        return {
          ...slots,
          shown: { ...slots.shown, layer },
          incoming: slots.incoming?.cued ? slots.incoming : null,
        };
      if (slots.incoming?.key === key) {
        const { cued: _cued, armed: _armed, ...incoming } = slots.incoming;
        return {
          ...(event.hidden ? NO_SLOTS : slots),
          incoming: { ...incoming, layer: keepingGo(incoming.layer, layer) },
        };
      }
      // The picture going away is wanted again (Back during a dissolve): it comes back whole, at once.
      if (slots.leaving?.key === key)
        return { shown: { ...slots.leaving, layer }, incoming: null, leaving: null, fade: null };
      // Something new, loading out of sight. A dissolve still running carries on to its end, and the new
      // one follows it (Session 23): ended where it was, the picture stayed part-way through, dim. One that failed
      // while it played stays drawn as it was until the new one is ready (Q60-31).
      const shown = slots.shown && isDrawn(slots.shown) && !event.hidden ? slots.shown : null;
      return {
        shown,
        incoming: { key, layer, state: 'loading', ...(event.joined ? { joined: true as const } : {}) },
        leaving: shown && slots.fade ? slots.leaving : null,
        fade: shown ? slots.fade : null,
      };
    }
    case 'loaded': {
      // A page joining an existing S5 pair already owns both slots; keep its decoded-frame arrival.
      if (slots.shown?.key === event.key && slots.shown.state === 'loading')
        return { ...slots, shown: { ...slots.shown, state: 'ready' } };
      if (slots.leaving?.key === event.key && slots.leaving.state === 'loading')
        return { ...slots, leaving: { ...slots.leaving, state: 'ready' } };
      const incoming = slots.incoming;
      if (incoming?.key !== event.key || incoming.state !== 'loading') return slots;
      return { ...slots, incoming: { ...incoming, state: 'loaded' } };
    }
    case 'ready': {
      if (slots.shown?.key === event.key && slots.shown.state === 'loading')
        return { ...slots, shown: { ...slots.shown, state: 'ready' } };
      if (slots.leaving?.key === event.key && slots.leaving.state === 'loading')
        return { ...slots, leaving: { ...slots.leaving, state: 'ready' } };
      // A video input that could not start has started (Session 50: plugged in again): on at once, as nothing
      // was on screen for it meanwhile. A file that could not play stays so (a node's copy landing retries it).
      const failed = slots.shown;
      if (failed?.key === event.key && failed.state === 'failed' && failed.layer.kind === 'input')
        return { ...slots, shown: { ...failed, state: 'ready' } };
      const incoming = slots.incoming;
      if (incoming?.key !== event.key) return slots;
      // A file that could not play stays as it is: only a node's copy landing (or a new GPU process) tries it again.
      if (incoming.state === 'failed' && incoming.layer.kind === 'media') return slots;
      const ready: Slot = { ...incoming, state: 'ready' };
      // A dissolve still on screen finishes first (the picture part-way through never jumps back up);
      // this one follows it ('faded').
      if (slots.fade || waitsForGo(incoming)) return { ...slots, incoming: ready };
      return arrive(slots, ready, event.at);
    }
    case 'faded': {
      if (slots.fade?.start !== event.start) return slots;
      const done = { ...slots, leaving: null, fade: null };
      // A background that became ready meanwhile comes now, from where that dissolve ended. Never a cued video: put on
      // the screens here, the hall saw it held still in place of what was live (a33).
      return done.incoming?.state === 'ready' && !waitsForGo(done.incoming)
        ? arrive(done, done.incoming, slots.fade.start + slots.fade.ms)
        : done;
    }
    case 'retry': {
      // One that failed as it loaded loads again out of sight, the picture before still drawn (Q60-31).
      const coming = slots.incoming;
      if (coming?.key === event.key && coming.state === 'failed')
        return { ...slots, incoming: { ...coming, state: 'loading', attempt: (coming.attempt ?? 0) + 1 } };
      const failed = slots.shown?.key === event.key && slots.shown.state === 'failed' ? slots.shown : null;
      // Not failed, already being tried again, or the next background is coming in.
      if (!failed || (coming && !coming.cued)) return slots;
      const retry: Slot = {
        key: failed.key,
        layer: failed.layer,
        state: 'loading',
        attempt: (failed.attempt ?? 0) + 1,
        ...(failed.joined ? { joined: true as const } : {}),
      };
      // One that failed while it played, drawn as it was (Q60-31): tried again out of sight, still drawn meanwhile,
      // never black. One never drawn (an input that could not start, say) is tried again in its place, as before.
      if (failed.drawn) return { ...slots, incoming: retry };
      return { shown: null, incoming: retry, leaving: null, fade: null };
    }
    case 'failed': {
      // A file that cannot play as it loads (Q60-31): the picture before stays drawn, never black; the page tells
      // Main, which takes the file off (BackgroundMedia.tsx). A video input that cannot start shows nothing, as before.
      const incoming = slots.incoming;
      const at = event.landed === undefined ? {} : { failedAt: event.landed };
      if (incoming?.key === event.key) {
        if (incoming.layer.kind === 'media')
          return { ...slots, incoming: { ...incoming, state: 'failed', ...at } };
        return { shown: { ...incoming, state: 'failed' }, incoming: null, leaving: null, fade: null };
      }
      // One that fails while it plays stays drawn as it was until it is taken off (never black meanwhile).
      const shown = slots.shown;
      if (shown?.key === event.key)
        return {
          ...slots,
          shown: {
            ...shown,
            state: 'failed',
            ...at,
            ...(shown.state === 'ready' && shown.layer.kind === 'media' ? { drawn: true as const } : {}),
          },
        };
      return slots;
    }
  }
}
