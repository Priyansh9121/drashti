import { audioOnlyTracks } from './audio-only-tracks';
import type { DrashtiBridge } from '../../../shared/bridge';
import type { CorrectionLimits, PlaybackClip, PlaybackSeek } from '../../../shared/media';
import {
  mediaUrl,
  PICTURE_LIMITS,
  playbackBounds,
  playbackCorrection,
  playbackOffset,
  playbackPosition,
} from '../../../shared/media';
import { engineNow } from './clock';
import { scheduleGoCheck } from './schedule-go-check';

/**
 * A late start caught up (Session 57, C3's review M1; render/DeckStep.tsx alone asks): a deck's first clip whose first
 * frame came in after the engine's time had it there (a cold jump: each screen's own decoding), played from that frame
 * at `at`, `lateMs` behind the engine's time. It plays a little faster, `maxRate` at most, until it is where the engine's
 * time has it, never jumping there: its start is seen whole, and every screen, the slide's sounds and the engine's next
 * step are on the same time again within the clip (or its hold, going round after it). A step's hold that starts late
 * because its clip ended late makes up the rest the same way. For muted pictures only, with no time bar (a deck's clips
 * and holds): a sound or a video the time bar moves is never sped up this way (C3T-4).
 */
export interface PlaybackCatchUp {
  /** When it plays from that frame (the engine's time). */
  at: number;
  /** How far behind the engine's time it is then (ms). */
  lateMs: number;
  /** The fastest it may play to catch up (1.1: a tenth faster). */
  maxRate: number;
}

/** How much of its lateness a late start has made up by `now` (ms): at its fastest from `at`, until none is left. */
function caughtUpMs(c: PlaybackCatchUp, now: number): number {
  return Math.min(Math.max(0, c.lateMs), Math.max(0, now - c.at) * Math.max(0, c.maxRate - 1));
}

/**
 * How much later than the engine's time a late start still ends (ms), with `spanMs` of it to play from its first frame
 * (by the engine's time): its lateness, less what it makes up meanwhile at its fastest; none when it makes it all up.
 */
export function catchUpLeftMs(lateMs: number, spanMs: number, maxRate: number): number {
  const rate = Math.max(1, maxRate);
  return Math.max(0, lateMs - (Math.max(0, spanMs) * (rate - 1)) / rate);
}

/** What a media element said as it failed (Session 60, Q60-31): its MediaError's code and Chromium's message. */
export interface PlaybackError {
  code: number;
  message: string;
}

export interface PlaybackOptions {
  mediaId: string;
  /** A later try at loading it (a node's copy that landed after the first try failed). */
  attempt?: number;
  /**
   * A deck's clip only (Session 57, item 6; render/DeckStep.tsx alone asks): the element may hold this very file
   * already, loaded ahead and paused at its first frame (the next click's, or the next slide's first): it plays from
   * there, at once, rather than loading it again. Left out (every other caller), the file is loaded afresh, as before,
   * whatever the element holds.
   */
  reuseLoadedSource?: boolean;
  /**
   * S5 Cue only: warm the decoder at zero rate during an armed future start, still held at its first frame; its Go
   * check is a task ahead of the page's ordinary ones (render/schedule-go-check.ts), on every page (a24-cuelive-mac5).
   */
  prepareScheduledStart?: boolean;
  /** LIVE alone: every later start's check ahead of ordinary page tasks, not only a cue's Go. */
  prioritizeScheduledStart?: boolean;
  /**
   * A deck's clip or hold that may start late and catch up (`timing().catchUp`; render/DeckStep.tsx alone asks): its
   * pace is set from its first moving frame, not the next check. Left out (every other caller), nothing more listens to
   * it than before (C3T-1).
   */
  catchesUp?: boolean;
  /** When the playback started (ms since the epoch, main-process clock). */
  startedAt: number;
  /** The file has its first frame (or sound), at the right point. */
  onFrame?: () => void;
  /**
   * The file cannot be loaded or played: the element's MediaError (its code, 1 to 4, and Chromium's own words), or 0
   * and no words where an error came with none.
   */
  onError?: (error: PlaybackError) => void;
  /** Sound: the audio player plays it; every other window keeps media muted (the default). */
  audible?: boolean;
  /** When to jump, and how much the speed may change to catch up (pictures by default). */
  limits?: CorrectionLimits;
  /**
   * QA22-FADE-1 (alpha.23; program/sound.ts alone asks: the stream's own sound in a crossfade), read at every check:
   * while it gives limits, a playing file out of step is brought back by speed alone, its pitch kept: no re-aim after
   * its start or a landing and no jump for a small move the engine sends. It jumps only when further off than those
   * limits' `jumpOver`, and a loop still goes round at its end. Left out (every other caller), or null: as before.
   */
  ease?: () => CorrectionLimits | null;
  /**
   * How it plays now (Session 14), read at every check so a change lands
   * without loading the file again: whether it loops, its start and end
   * points, and a jump to a marker (or the time bar's move, paused or not:
   * Session 54). Left out: the element's own loop, the whole file. A deck's first clip that came in late (Session
   * 57) says so (`catchUp`).
   */
  timing?: () => { loop: boolean; clip?: PlaybackClip; seek?: PlaybackSeek; catchUp?: PlaybackCatchUp };
  /**
   * An operator window preview's copy of a large picture (s60-video4k2; render/still-copy.ts holdsStill), read at each
   * check once it has its first frame: while it says so, the copy is paused where it is and decodes no further, not
   * going round a loop either (a pause on the time bar still holds it where it waits, as before); sent somewhere new by
   * the engine (a skip, a marker, the time bar's move), it is put there once and stays paused. Once it no longer says
   * so, it is brought back as any late picture is (a jump) and plays on. Left out (every other caller): as before.
   */
  still?: () => boolean;
}

/**
 * What takes this page's pictures onto another clock as they play (a22-x86sync, QA23-X86SYNC-1): set by the stream's
 * picture page alone (program/main.tsx: render/cue-clock.ts StreamPictureClock, its pictures on its silent graph while
 * it captures). It is given each muted picture as its playback starts, and the let-go it returns runs once that
 * playback has stopped and let go of its file. None on every other page (the hall's screens, LIVE, the stage, the
 * display copies, a paired computer's): their pictures play as before. A sound that is heard is never given.
 */
let pictureClock: ((v: HTMLMediaElement) => () => void) | null = null;

/** The stream's picture page only: its pictures' clock (or none again: tests). */
export function setPictureClock(take: ((v: HTMLMediaElement) => () => void) | null): void {
  pictureClock = take;
}

/** A playback: call it to stop; resync() checks it against the clock at once (after a jump). */
export type Playback = (() => void) & { resync: () => void };

/** How often a playing file is checked against the shared clock. */
const CHECK_MS = 250;
/** How long after a sound lands before where it plays says how well the jump was aimed. */
const SETTLE_MS = 300;
/** Held at an end point: further from it than this (one frame at 60 Hz), it is put exactly there. */
const HOLD_TOLERANCE = 1 / 60;
/**
 * An armed cue already where it waits (s): Chromium keeps media time in whole µs, and a held cue's one more seek
 * (render/cue-presentation.ts, RESEEK_STEP_S) leaves it 2 µs past its trim, in the same frame.
 */
const SAME_PLACE_S = 0.000_01;
/** How far before an end point (seconds) the stop is aimed, half a frame. */
const HOLD_EARLY = 0.008;
/** In step: within two frames (at 30 a second) of the clock. */
const IN_STEP = 2 / 30;
/** A file still out of step once it has played on after landing is aimed again at once, so many times in a row. */
const REAIMS = 2;
/**
 * A picture whose jumps land slowly (owner item 6, s60-video4k: a 4K download decoded in software, its keyframes
 * seconds apart, so a seek decodes every frame from the one before where it lands: 0.4–2.5 s on CI, against the
 * quarter of a second off that makes a picture jump) is brought back by up to this much faster or slower after a
 * landing, and jumps again only when it is further off than its landings take, by more than its jump point. Aimed at
 * most half a second ahead, each such jump had landed further behind than it started, so it jumped again and again,
 * standing still each time. A picture has no pitch to keep, and a quarter faster for a few seconds is seen far less.
 */
const SLOW_PICTURE_RATE_CHANGE = 0.25;
/** How many of a picture's latest landings say how long its jumps take (the slowest of them). */
const LANDINGS_KEPT = 3;
/**
 * The longest one landing alone is taken to say a picture's jumps take (s; V02, review S1 of s60-video4k): CI's slowest
 * software 4K landing (n-video4k.md). One landing slower (a disk spinning up, a moment's load) set the jump point by its
 * full size: the picture chased its sound by speed for about 4 s for every second it was off by less, and made none of
 * the jumps whose landings would let it go. Two of the latest that slow say this computer's jumps really take so long:
 * the slower but one of them is taken then, so a weak computer is still brought back by speed, never jumping again and
 * again (owner item 6).
 */
const LANDING_ALONE_MOST = 2.5;
/** The furthest ahead (s) a sound's jump is aimed, and a picture's after one landing slower than LANDING_ALONE_MOST. */
const LEAD_MOST = 0.5;
/**
 * The furthest ahead (s) a picture's jump is aimed (Seek S1 + S4, alpha.27): LANDING_ALONE_MOST, the slowest landing
 * one alone is trusted to say a picture's jumps take. rc1's full native run #1 (the representative 1080p case): Back
 * targets inside a buffered span took 2.3 s to land on CI's Windows (Forward 1.5-1.8 s, Black's Back 1.3-1.7 s), and the
 * most a jump there needed, its landing and playing on, was 2.26 s. Aimed at most LEAD_MOST ahead, Back landed 1.7 s
 * behind and was brought back by speed (SLOW_PICTURE_RATE_CHANGE), about 4 s for every second: matched after 9.2-9.5 s.
 * 2 s would leave Windows' Back a quarter second behind; past 2.5 s a landing alone is an outlier (V02), not learned.
 */
const PICTURE_LEAD_MOST = LANDING_ALONE_MOST;
/**
 * A cue held before its Go (S5) is woken at least this often (ms; a24-cue306). Chromium lets go of a paused player's
 * decoder once it has been idle 15 s, looked at every 5 s (renderer_web_media_player_delegate.cc), unless its video fills
 * most of its page (web_media_player_impl.cc, OnIdleTimeout): LIVE's preview does not, nor does the sound window's
 * audio, so Go had to set them up again inside its 120 ms lead, and LIVE started up to 207 ms late on CI's Mac. A play
 * marks a player not idle; the pause after it starts its 15 s again.
 */
const KEEP_AWAKE_MS = 10_000;

/**
 * Play a library file in a media element, starting where a playback that
 * began at `startedAt` is now, and keeping it there: every window follows
 * the same clock, so outputs stay in step with each other and with the
 * sound, and a window that opens late (or reloads) joins at the right point.
 * Looping follows the element's `loop`. Returns a function that stops it and
 * lets go of the file.
 */
/** Files whose length this page has told the main process (once each). */
const toldLength = new Set<string>();

/**
 * Tell the main process how long a file is, once per page: a stage screen
 * shows the time left on the background video or the sound (only the
 * outputs' and the audio player's reports are kept).
 */
function tellLength(mediaId: string, seconds: number): void {
  // Phones' pages draw with this renderer too, and have no bridge.
  const bridge = (globalThis as { drashti?: DrashtiBridge }).drashti;
  if (!bridge || !Number.isFinite(seconds) || seconds <= 0 || toldLength.has(mediaId)) return;
  toldLength.add(mediaId);
  void bridge.media.reportLength(mediaId, Math.round(seconds * 1000)).catch(() => undefined);
}

export function startPlayback(v: HTMLMediaElement, options: PlaybackOptions): Playback {
  const { mediaId, attempt, startedAt, onFrame, onError, audible = false, limits = PICTURE_LIMITS } = options;
  // Caption bands find this Scene's actual element, including slide/box videos and a node's later copy.
  if ('dataset' in v) {
    v.dataset['captionMedia'] = mediaId;
    v.dataset['captionStartedAt'] = String(startedAt);
  }
  /** How it plays now: a loop between start and end points is done here, not by the element. */
  const clock = () => {
    const t = options.timing?.();
    if (t?.clip && v.loop) v.loop = false;
    const seek = later(t?.seek, t?.clip);
    // A late start (Session 57): as far on as it has caught up by now (it plays a little faster to get there, below).
    const gained = t?.catchUp && !seek?.paused ? caughtUpMs(t.catchUp, engineNow()) : 0;
    return {
      startedAt: startedAt - gained,
      loop: t ? t.loop : v.loop,
      clip: t?.clip,
      seek: seek && gained > 0 ? { ...seek, at: seek.at - gained } : seek,
      catchUp: t?.catchUp,
    };
  };
  /**
   * A late start still catching up (Session 57): how much faster than 1x it plays, spread over the next check so it
   * lands on the engine's time as that comes, not past it; and its fastest. Null when none is, or while it waits.
   */
  const catchingUp = (c: ReturnType<typeof clock>): { extra: number; maxRate: number } | null => {
    const up = c.catchUp;
    if (!up || c.seek?.paused) return null;
    const now = engineNow();
    const extra = (caughtUpMs(up, now + CHECK_MS) - caughtUpMs(up, now)) / CHECK_MS;
    return extra > 0 ? { extra, maxRate: up.maxRate } : null;
  };
  /** From its first moving frame, not the next check (up to a quarter of a second at 1x). */
  const paceAtStart = () => {
    const up = catchingUp(clock());
    const rate = up ? Math.min(up.maxRate, 1 + up.extra) : null;
    if (rate !== null && v.playbackRate !== rate) v.playbackRate = rate;
  };
  // A start still to come (Session 54, C2): a deck's video or sound a moment after its click, a step's hold once its
  // clip is over. It waits at its point, paused, every screen alike, until the engine's time gets there, and is
  // checked again just then (until then it played at once, and was pulled back at every check).
  let starting: { at: number; cancel: () => void } | null = null;
  const later = (
    seek: PlaybackSeek | undefined,
    clip: PlaybackClip | undefined,
  ): PlaybackSeek | undefined => {
    const at = seek ? seek.at : startedAt;
    if (seek?.paused || at <= engineNow()) return seek;
    if (starting?.at !== at) {
      if (starting) starting.cancel();
      const cancel = scheduleGoCheck(
        () => {
          starting = null;
          check();
        },
        // A whole ms at least (a24-review-cuelive3 SHOULD-1): never early by Date.now's whole ms, and a clock that
        // stands still (the warm-up's pause, a test's hold) with Go less than a ms ahead is asked every ms, not in a
        // 0 ms loop of priority tasks.
        Math.max(0, Math.ceil(at - engineNow())),
        // A cue's Go on every page (a24-cuelive-mac5): an ordinary timer waits behind work queued before it is due,
        // a rendering step most of all (on CI's Mac the stream's ran 62 ms after Go and started 87 ms late).
        options.prioritizeScheduledStart === true || options.prepareScheduledStart === true,
        // A cue's Go alone (goearly): checked 25 ms early as well on a visible page, which is held until Go and starts
        // it there, so work begun just before Go waits behind the start (render/schedule-go-check.ts).
        options.prepareScheduledStart === true ? at : undefined,
      );
      starting = { at, cancel };
    }
    return { at, toMs: seek ? seek.toMs : (clip?.startMs ?? 0), paused: true };
  };
  let wrap: ReturnType<typeof setTimeout> | null = null;
  let hold: ReturnType<typeof setTimeout> | null = null;
  // How far ahead to aim a jump each way (Seek S1 + S4): how long the last jump that way took to land (`seek`), and
  // the rest of the lead it needed once it played on (`settle`, below), so the next one lands in step. A picture
  // learns Back and Forward apart (CI's Windows: Back 2.3 s, Forward 1.6 s; Black's 1.5 s and 0.6 s); a way not jumped
  // yet is aimed as the other was, as every jump was aimed by the last before. A sound has one lead, as before (each
  // of its jumps is `forward`).
  type Way = 'back' | 'forward';
  const leads: Record<Way, { seek: number; settle: number; known: boolean }> = {
    back: { seek: 0, settle: 0, known: false },
    forward: { seek: 0, settle: 0, known: false },
  };
  // The way of the last jump, and the furthest ahead what it teaches may aim (s): a picture's at most
  // PICTURE_LEAD_MOST, but a landing slower than LANDING_ALONE_MOST (a disk spinning up, a moment's load: V02's
  // outlier) teaches no more than LEAD_MOST, as before: trusted, a 3 s outlier would aim its quick next jump 2.5 s
  // ahead, eased back for 10 s.
  let way: Way = 'forward';
  let leadMost = LEAD_MOST;
  let seekFrom = 0;
  // How long its latest jumps took to land (s), as they took (s60-video4k): a picture's slowest says whether a jump is
  // worth its landing (slowLanding below, which takes one slow landing alone at no more than LANDING_ALONE_MOST, V02).
  const landings: number[] = [];
  // A file takes a moment more to play on after landing (a sound most): how far off its last jump still
  // was once it played on, learned so a clip looping every few seconds keeps step (pictures too, Sessions
  // 31–36: a video's first loop, aimed by nothing learned yet, came round 0.16 s late). Each way's `settle`.
  let settleFrom = 0;
  // How far ahead the last jump was aimed (Session 52): that, less how far off it is once it has played on, is
  // the lead the jump needed (the seek's own time and the rest).
  let aimed = 0;
  // Its start, once it plays (Sessions 31–36): a moment later, where it plays says whether it began in step
  // (a busy computer's sound device starts late). Not learned from: a jump lands as jumps do.
  let startFrom = 0;
  // How many times in a row it has been aimed again, out of step once it played on.
  let reaims = 0;
  // A file the engine has sent somewhere new (Session 51: resync(); pictures too since 52), not yet checked.
  let sent = false;
  const lead = (going: Way) => {
    const learned = leads[going].known ? leads[going] : leads[going === 'back' ? 'forward' : 'back'];
    return learned.seek + learned.settle;
  };
  // How long a seek takes to land, and a sound to settle, are lengths of time on this computer (each video
  // aims its next jump by them); where a video should be is always the engine's time (clock()). A jump to `to`
  // inside a loop going `round` lands where `to` and its lead come to, wrapped round to the loop's start.
  const jump = (to: number, round?: { start: number; length: number }) => {
    const goes = (ahead: number) =>
      round ? round.start + ((to - round.start + ahead) % round.length) : to + ahead;
    // A jump back goes back from where it is, aimed as Back's are (a loop going round among them).
    way = !audible && goes(lead('back')) < v.currentTime ? 'back' : 'forward';
    // eslint-disable-next-line no-restricted-properties -- a length of time: when this seek began, to see how long it takes to land
    seekFrom = performance.now();
    aimed = lead(way);
    v.currentTime = goes(aimed);
  };
  const landed = () => {
    if (seekFrom > 0) {
      // eslint-disable-next-line no-restricted-properties -- a length of time: how long the seek took to land
      const took = (performance.now() - seekFrom) / 1000;
      leadMost = audible || took > LANDING_ALONE_MOST ? LEAD_MOST : PICTURE_LEAD_MOST;
      leads[way].seek = Math.min(leadMost, took);
      leads[way].known = true;
      landings.push(took);
      if (landings.length > LANDINGS_KEPT) landings.shift();
      // eslint-disable-next-line no-restricted-properties -- a length of time: when it began to settle after its jump
      settleFrom = performance.now();
    }
    seekFrom = 0;
    // A newer jump received while this seek was landing is checked now, without waiting for the interval.
    if (sent) check();
  };
  // Two of its latest landings past LANDING_ALONE_MOST together have shown this computer's jumps take so long (U15).
  let slowJumps = false;
  /**
   * A picture whose jumps land slower than its jump point (s60-video4k): how long the slowest of its latest landings
   * took (s), one alone counted at no more than LANDING_ALONE_MOST (V02): past it, the slower but one of the latest if
   * that too is past it. Null for a sound (heard: as before), or a picture whose jumps land in time (as before).
   * Once two together have been past it (U15), one alone counts as it took: capped, a slow computer jumped once more
   * each time, stood still as long again and landed as far behind.
   */
  const slowLanding = (): number | null => {
    if (audible) return null;
    const [first = 0, second = 0] = [...landings].sort((a, b) => b - a);
    if (second > LANDING_ALONE_MOST) slowJumps = true;
    const slowest =
      second > LANDING_ALONE_MOST ? second : slowJumps ? first : Math.min(first, LANDING_ALONE_MOST);
    return slowest > limits.jumpOver ? slowest : null;
  };
  let framed = false;
  // Held still by its last check (s60-video4k2, options.still).
  let heldStill = false;
  const expected = () => playbackPosition(clock(), v.duration, engineNow());
  const frame = () => {
    if (framed) return;
    framed = true;
    onFrame?.();
  };
  // A check that found its data not in (after its first frame) runs again the moment it can play (Session 58,
  // deck-show.spec.ts:504: a deck's video whose click came while its data was not in waited for the next
  // quarter-second check, up to 250 ms late). Nothing changes for one already ready.
  const READY_EVENTS = ['loadeddata', 'canplay', 'seeked'] as const;
  let waitingToPlay = false;
  const canPlay = () => {
    if (!waitingToPlay) return;
    waitingToPlay = false;
    for (const event of READY_EVENTS) v.removeEventListener(event, canPlay);
    check();
  };
  const whenItCanPlay = () => {
    if (waitingToPlay) return;
    waitingToPlay = true;
    for (const event of READY_EVENTS) v.addEventListener(event, canPlay);
  };
  const failed = () => {
    onError?.({ code: v.error?.code ?? 0, message: v.error?.message ?? '' });
  };
  const whenFrame = () => {
    if (v.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) frame();
    else v.addEventListener('loadeddata', frame, { once: true });
  };
  const onPlaying = () => {
    // Played and paused again in one task (a held cue's wake, keepAwake): its word comes with it paused, and is no
    // start. Its start after Go is measured as any is.
    if (v.paused) return;
    v.removeEventListener('playing', onPlaying);
    // eslint-disable-next-line no-restricted-properties -- a length of time: when it began to play
    if (seekFrom === 0 && settleFrom === 0) startFrom = performance.now();
  };
  // A cue held before its Go (a24-cue306): when it was last woken, or first held; and whether its clock has run since
  // (its Go: a pause of the time bar after it waits as any paused file does, never woken).
  let wokeAt: number | null = null;
  let gone = false;
  /**
   * Keep a held cue's player from Chromium's idle release (KEEP_AWAKE_MS), woken at the last check before it has been
   * still that long: in one task, played at rate 0 and paused again, its own rate given back. Chromium's player is given
   * the rate before it plays (as the Go lead's warm-up is), so nothing moves and nothing sounds, and it is paused on the
   * same frame before anything else runs; its events come after, with it paused (onPlaying above, BackgroundMedia's
   * start word and every other listener read it so). Its Go then finds the same player, and only its rate changes.
   */
  const keepAwake = () => {
    // eslint-disable-next-line no-restricted-properties -- a length of time: how long a held cue has been still
    const now = performance.now();
    if (wokeAt === null) {
      wokeAt = now;
      return;
    }
    if (now - wokeAt < KEEP_AWAKE_MS - CHECK_MS || !v.paused || v.seeking || v.ended) return;
    wokeAt = now;
    const rate = v.playbackRate;
    v.playbackRate = 0;
    void v.play().catch(() => undefined);
    v.pause();
    v.playbackRate = rate;
  };
  const onMetadata = () => {
    if (audible) audioOnlyTracks(v);
    tellLength(mediaId, v.duration);
    const at = expected();
    // Within a moment of where it is, it plays from there at once: a file just loaded is at its start, and one loaded
    // ahead may wait decoded at the frame its clock starts it from (C3, Session 58: a click on a deck slide's row, past
    // the deck's own transition), where a seek to the same place would only be a wait for that frame again.
    if (Math.abs(at - v.currentTime) > 0.05) {
      v.addEventListener('seeked', whenFrame, { once: true });
      v.currentTime = at;
    } else whenFrame();
    // A file that has already played to its end (or end point) holds its last frame, and one the time bar has paused
    // (Session 54) waits where it is: neither plays.
    const c = clock();
    if (!c.seek?.paused && (c.loop || at < playbackBounds(c.clip, v.duration).end))
      void v.play().catch(() => undefined);
  };
  /** Played once, an end point before the file's own end (seconds); null when it loops or plays to the end. */
  const endPoint = (c: ReturnType<typeof clock>): number | null => {
    if (c.loop) return null;
    const { end } = playbackBounds(c.clip, v.duration);
    return end < v.duration - 0.01 ? end : null;
  };
  /** Held at its end point: paused there, exactly (within a frame). */
  const holdAt = (end: number) => {
    if (!v.paused) v.pause();
    if (Math.abs(v.currentTime - end) > HOLD_TOLERANCE) v.currentTime = end;
  };
  /**
   * Played once to an end point: stopped the moment the element itself gets there, timed from where
   * it plays and how fast, not at the next check (up to a quarter of a second past it). Aimed a
   * little early, so a timer that comes late still stops it within two frames.
   */
  const armHold = () => {
    if (hold || v.paused || v.seeking) return;
    const end = endPoint(clock());
    if (end === null) return;
    const left = (end - v.currentTime) / (v.playbackRate || 1);
    if (left > CHECK_MS / 1000 + 0.05) return;
    // eslint-disable-next-line no-restricted-syntax -- stops at a clip's end point when its own position reaches it; check() holds it there by the engine's time too
    hold = setTimeout(
      () => {
        hold = null;
        const point = endPoint(clock());
        if (point === null || v.paused || v.seeking) return;
        // Not there yet (it stalled a moment): aim again from where it is.
        if ((point - v.currentTime) / (v.playbackRate || 1) > HOLD_EARLY * 1.5) armHold();
        else holdAt(point);
      },
      Math.max(0, (left - HOLD_EARLY) * 1000),
    );
  };
  /** A jump, a new speed or playing again: the stop is timed afresh. */
  const rearm = () => {
    if (hold) clearTimeout(hold);
    hold = null;
    armHold();
  };
  const check = () => {
    if (!framed || v.seeking || v.readyState < HTMLMediaElement.HAVE_CURRENT_DATA) {
      // Only a video that had its first frame and whose data is not in now: before its first frame, frame() starts
      // it (a deck's cold first clip paints that frame, then plays, its own way: DeckStep.tsx's FirstClip, C3T-2), and
      // a seek still landing is checked when it lands, as before.
      if (framed && !v.seeking) whenItCanPlay();
      // A copy held still no longer (s60-video4k2) whose idle player Chromium let go meanwhile (15 s paused): played,
      // so its data comes in and its next check brings it back.
      if (heldStill && framed && !v.seeking && options.still?.() !== true) {
        heldStill = false;
        if (v.paused) void v.play().catch(() => undefined);
      }
      return;
    }
    const moved = sent;
    sent = false;
    const c = clock();
    const at = playbackPosition(c, v.duration, engineNow());
    // Paused by the time bar (Session 54): held where it waits, exactly, as at an end point, every screen and the
    // audio player alike, until Play sends it on from there (a jump, landing as every jump does).
    if (c.seek?.paused) {
      if (wrap) clearTimeout(wrap);
      wrap = null;
      const intended = options.timing?.().seek;
      const beginsAt = intended?.at ?? startedAt;
      if (options.prepareScheduledStart && !intended?.paused && beginsAt > engineNow()) {
        // The existing Go lead warms play() without moving the held frame or making sound. At Go only the
        // rate changes: starting a paused decoder there presented its first motion 65–122 ms late on CI. Within
        // SAME_PLACE_S it is there: a seek back from a cue's one more seek could land after Go (review M2).
        if (Math.abs(v.currentTime - at) > SAME_PLACE_S) v.currentTime = at;
        if (v.playbackRate !== 0) v.playbackRate = 0;
        if (v.paused) void v.play().catch(() => undefined);
        return;
      }
      // A jump while paused (the time bar's move, or one frame back or on, alpha.20) lands exactly where it was sent,
      // however near: one frame of a 60 a second video is 1/60 s, the hold's own margin.
      if (moved) {
        if (!v.paused) v.pause();
        if (v.currentTime !== at) v.currentTime = at;
      } else holdAt(at);
      if (options.prepareScheduledStart && intended?.paused === true && !gone) keepAwake();
      return;
    }
    gone = true;
    // An operator preview's copy of a large picture while a screen here shows it (s60-video4k2): paused where it is,
    // its decoder idle, no loop going round; put once where the engine sends it. Played on, and brought back by a
    // jump below, once it is held no longer.
    if (options.still?.() === true) {
      heldStill = true;
      if (wrap) clearTimeout(wrap);
      wrap = null;
      // A held copy measures nothing (mount S4): a jump landed a moment before, measured after the hold, would teach a
      // lead at its cap (LEAD_MOST), and the jump back would land that far ahead (as resync() says).
      settleFrom = 0;
      startFrom = 0;
      if (!v.paused) v.pause();
      if (moved && Math.abs(v.currentTime - at) > HOLD_TOLERANCE) v.currentTime = at;
      return;
    }
    heldStill = false;
    const { start, end } = playbackBounds(c.clip, v.duration);
    const point = endPoint(c);
    // An end point is held once the clock gets there, or once the element has (a moment ahead of the
    // clock, which is near it). Not a file the engine has just sent back from there (Session 51: a sound a
    // marker sent 0.3 s before it was held, silent while the clock played that last stretch; a screen's
    // picture, frozen, until Session 52): it plays it, from a jump.
    if (
      point !== null &&
      (at >= point - 0.01 ||
        (!moved && v.paused && v.currentTime >= point - HOLD_TOLERANCE && at >= point - limits.jumpOver))
    ) {
      holdAt(point);
      return;
    }
    // Played once to its end: the file's own end comes by itself (it plays on to it and holds its last
    // frame, even a moment behind the clock). A jump there (Session 50: Forward 15 s near
    // the end) puts it there at once, holding it, rather than playing on to it.
    if (!c.loop && at >= end - 0.01) {
      if (end - v.currentTime > limits.jumpOver) holdAt(end);
      return;
    }
    const span = end - start;
    const offset = playbackOffset(v.currentTime, at, span, c.loop);
    // QA22-FADE-1 (alpha.23): the stream's own sound in a crossfade is brought back by speed alone, by its own limits.
    const ease = options.ease?.() ?? null;
    // A picture whose jumps land slowly (s60-video4k) jumps only when further off than its slowest landing by more than
    // its own jump point (just landed, it is about that far off: another jump would leave it no nearer), and is
    // otherwise brought back by speed, up to SLOW_PICTURE_RATE_CHANGE. A crossfade's easing (ease) goes first.
    const slow = slowLanding();
    const correction = playbackCorrection(
      offset,
      ease ??
        (slow === null
          ? limits
          : {
              jumpOver: limits.jumpOver + slow,
              maxRateChange: Math.max(limits.maxRateChange, SLOW_PICTURE_RATE_CHANGE),
            }),
    );
    // eslint-disable-next-line no-restricted-properties -- a length of time: how long it has played on since it landed or began
    const now = performance.now();
    // Once it has played on a moment after landing (or before it jumps again): where it plays says how much
    // further (or less far) to aim next time; after its start, whether it began in step. Still out of step
    // then, it is aimed again at once (Sessions 31–36): catching up at 2% a second, a sound 0.3 s behind
    // took 12 s, and a busy computer's never did.
    let measured: number | null = null;
    if (settleFrom > 0 && (correction.seek || now - settleFrom >= SETTLE_MS)) {
      settleFrom = 0;
      // The lead that jump needed: what it was aimed with, less how far off it played on. The seek's own time is
      // learned as it lands; the rest is how long it takes to play on. Worked out from the lead it had before, as
      // if this seek had taken as long as the last (until Session 52), a first jump, aimed by nothing learned yet,
      // learned its seek's time twice: aimed again, it landed about as far ahead as it had landed behind (0.09 s
      // with seeks of 0.1 s), and a start put right that way used up its re-aims there.
      leads[way].settle = Math.min(leadMost, Math.max(0, aimed - offset)) - leads[way].seek;
      measured = offset;
    }
    if (startFrom > 0 && (correction.seek || now - startFrom >= SETTLE_MS)) {
      startFrom = 0;
      measured = offset;
    }
    let reaim = false;
    // Easing (a crossfade's sound, QA22-FADE-1): never aimed again, a landing or a start measured as ever (so no stale
    // measurement aims it after the fade), and never jumped for a small move the engine sends (a cue's Go among them,
    // program/sound.ts's resync): a jump is silent until it lands, 1.9 s on CI's two-core Windows. Nor a picture whose
    // jumps land slowly (s60-video4k): another landing would stand it still longer than it is off; brought back by
    // speed instead.
    if (measured !== null && !correction.seek) {
      reaim = ease === null && slow === null && Math.abs(measured) > IN_STEP && reaims < REAIMS;
      reaims = reaim ? reaims + 1 : 0;
    } else if (ease === null && slow === null && moved && !correction.seek && Math.abs(offset) > IN_STEP) {
      // Sent a little way (Session 51), less than the half second that makes a sound jump: it lands there by a
      // jump too, measured as every landing is, not eased at 2% a second (0.3 s took 15 s). A picture less than
      // its quarter of a second alike (Session 52: 0.2 s took 4 s at 5%).
      reaim = true;
    }
    // Aiming ahead past the end of a loop wraps round to its start.
    if (correction.seek || reaim) {
      // A slow picture's catching-up speed (s60-video4k, up to SLOW_PICTURE_RATE_CHANGE) is not carried across its
      // jump: it lands at its own speed, as a picture whose speed changes by its own few percent does near enough.
      if (slow !== null && Math.abs(v.playbackRate - 1) > limits.maxRateChange) v.playbackRate = 1;
      jump(at, c.loop && span > 0 ? { start, length: span } : undefined);
    } else {
      // Faster or slower by up to its limits while easing, at the pitch it has (Chromium's default, asked to be sure).
      if (ease !== null && !v.preservesPitch) v.preservesPitch = true;
      // A late start catching up (Session 57) plays that much faster on top, never more than its fastest.
      const up = catchingUp(c);
      // A prepared cue (S5) starts at its own speed at Go, however late this check: a first rate of 1.02-1.03 started
      // its clock about 24 ms after it on CI (Chromium's time-stretch fills first), against 2 ms at 1 (a22-cue, 57
      // starts). Brought into step, as every picture is, from its next check.
      const preparedStart = options.prepareScheduledStart === true && v.playbackRate === 0;
      const paced = up ? Math.min(up.maxRate, correction.rate + up.extra) : correction.rate;
      const rate = preparedStart ? 1 : paced;
      if (v.playbackRate !== rate) v.playbackRate = rate;
    }
    // Paused where the clock says it plays: it plays on, once any jump is made (Session 51). Held at its own end
    // (`ended`), play() would start it again from the top, so one taken back from there (Back 15 s, a marker) used
    // to wait for the next check, up to a quarter of a second late and at a different moment on each screen; now
    // it plays from where it lands, at once. One that got to its end a moment before the clock (no jump) waits.
    if (v.paused && !v.ended) void v.play().catch(() => undefined);
    // A loop goes round by a jump, aimed as every jump is, from where the clock is, a moment before its end
    // (Sessions 31–36): left to the element's own loop, a whole file came round late, a picture 0.08 s and a
    // sound 0.2 to 0.3 s on a Mac, so a looping video's sound fell further behind each time round.
    if (c.loop && span > 0 && !wrap) {
      const left = end - v.currentTime;
      if (left < CHECK_MS / 1000 + 0.05)
        // eslint-disable-next-line no-restricted-syntax -- sends a loop round when its own position reaches its end; check() keeps it in step by the engine's time too
        wrap = setTimeout(
          () => {
            wrap = null;
            const round = clock();
            const bounds = playbackBounds(round.clip, v.duration);
            const length = bounds.end - bounds.start;
            if (!round.loop || length <= 0 || round.seek?.paused) return;
            const there = playbackPosition(round, v.duration, engineNow());
            // A new time round may be aimed again as a start may: whatever the landings before it used up
            // (CI's Mac: a sound landed 0.2 s off just after two aimed again, and was left to its 2%).
            reaims = 0;
            jump(there, { start: bounds.start, length });
            // Held up past the file's own end (a busy moment) with its own loop off (start and end points), it had
            // stopped there: it plays on from where it lands at once (Session 51), not frozen (and silent) until
            // the next check, up to a quarter of a second.
            if (v.paused) void v.play().catch(() => undefined);
          },
          Math.max(0, ((left - HOLD_EARLY) / v.playbackRate) * 1000),
        );
    }
    armHold();
  };
  v.muted = !audible;
  // The stream's picture page: a muted picture onto its silent graph's clock while it captures (none elsewhere).
  const unclock = audible ? null : (pictureClock?.(v) ?? null);
  v.addEventListener('playing', onPlaying);
  if (options.catchesUp === true) v.addEventListener('playing', paceAtStart);
  v.addEventListener('loadedmetadata', onMetadata, { once: true });
  v.addEventListener('error', failed);
  v.addEventListener('seeked', landed);
  for (const event of ['seeked', 'playing', 'ratechange']) v.addEventListener(event, rearm);
  // eslint-disable-next-line no-restricted-syntax -- checks every 250 ms that the video is where the engine's time says (check)
  const timer = setInterval(check, CHECK_MS);
  const url = mediaUrl(mediaId, attempt);
  // A deck's clip loaded ahead (Session 57, item 6): the same file, with no error, is played from where it is; what
  // its load would have told comes now (its length known, its first frame in), or as it comes (its events, above).
  // One that failed is loaded again, as any file is.
  if (options.reuseLoadedSource === true && v.getAttribute('src') === url && !v.error) {
    if (v.readyState >= HTMLMediaElement.HAVE_METADATA) {
      v.removeEventListener('loadedmetadata', onMetadata);
      onMetadata();
    }
  } else v.src = url;
  const stop = () => {
    if ('dataset' in v) {
      delete v.dataset['captionMedia'];
      delete v.dataset['captionStartedAt'];
    }
    clearInterval(timer);
    if (starting) starting.cancel();
    if (wrap) clearTimeout(wrap);
    if (hold) clearTimeout(hold);
    v.removeEventListener('loadedmetadata', onMetadata);
    v.removeEventListener('playing', onPlaying);
    v.removeEventListener('playing', paceAtStart);
    v.removeEventListener('error', failed);
    v.removeEventListener('loadeddata', frame);
    waitingToPlay = false;
    for (const event of READY_EVENTS) v.removeEventListener(event, canPlay);
    v.removeEventListener('seeked', whenFrame);
    v.removeEventListener('seeked', landed);
    for (const event of ['seeked', 'playing', 'ratechange']) v.removeEventListener(event, rearm);
    // Let go of the file and the decoder now, not when the element is collected.
    v.pause();
    v.removeAttribute('src');
    v.load();
    // Then its sound, of a picture that no longer plays (a22-x86sync).
    unclock?.();
  };
  return Object.assign(stop, {
    resync: () => {
      if (wrap) clearTimeout(wrap);
      if (hold) clearTimeout(hold);
      wrap = null;
      hold = null;
      if (framed) {
        // A file the engine has sent somewhere new (Session 51: a skip, a jump to a marker; or new start or end
        // points while it plays) lands there by a jump, however short (check()), and may be aimed again, as a
        // start and each time round a loop may, whatever the landings before it used up. A landing or a start
        // not yet measured, or a seek still landing, is not measured: from the new place it would seem 15 or
        // 30 s off. On CI's Windows, skips pressed that quickly taught the sound a lead at its 0.5 s cap, and
        // with its re-aims used up just before, Forward 15 s landed 0.4 s ahead and was eased back at 2% a
        // second. A screen's picture alike since Session 52, every screen the same: it landed up to 0.45 s
        // ahead for up to a quarter of a second, or a seek's time behind, easing back. Before its first frame
        // nothing is aimed again here: its start is aimed by the clock and measured as a start is
        // (BackgroundMedia.tsx's and SlideView.tsx's videos ask as they mount).
        seekFrom = 0;
        settleFrom = 0;
        startFrom = 0;
        reaims = 0;
        sent = true;
      }
      check();
    },
  });
}
