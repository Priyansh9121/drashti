import type { EngineState } from '../../../shared/engine/state';
import { MEDIA_ID_PATTERN } from '../../../shared/video-and-sound/media';
import { STARTING_WORDS_MS } from '../../../shared/screens/no-picture';
import { deckClipUp, type NotOnScreen, startingLine } from '../../../shared/screens/not-on-screens';
import { REPORTED_DECK_CLIPS_MAX, type ReportedDeckClip } from '../../../shared/screens/screens';
import { whereWords } from '../../media/playing/cannot-play';

/*
 * A deck's clip slow to show its first frame on a hall screen (alpha.28, the owner's "Measure, then show" of 10 Dec;
 * macp9's P9 face: on CI's late Mac a deck's click clip had no first frame for seconds, and LIVE, which plays it, said
 * nothing). Each screen's 2-second report names the deck clips on its page and how ready each is (its element's
 * readyState: output/report-videos.ts). From STARTING_WORDS_MS after the step went up, as for a slide's own video, LIVE
 * says "Starting on the screen “…”…" for a screen whose report says the step's clip has no first frame (ready state
 * under 2), and no longer at its first report that says it has one (its page reports at once as the frame comes). Only
 * said: nothing drawn changes, and the heartbeat judges the page as before. A slide's own videos say so themselves
 * (render/video/no-picture.ts tellStarting), so they are not measured here.
 */

/** An element's readyState from which its first frame is there (HTMLMediaElement.HAVE_CURRENT_DATA). */
const FIRST_FRAME_READY = 2;

/** A screen's deck clips as Main checks them (a page is never trusted): anything but this shape is not known (null). */
export function deckClipsIn(raw: unknown): ReportedDeckClip[] | null {
  if (!Array.isArray(raw) || raw.length > REPORTED_DECK_CLIPS_MAX) return null;
  const clips: ReportedDeckClip[] = [];
  for (const c of raw as unknown[]) {
    if (typeof c !== 'object' || c === null || Object.keys(c).length !== 2) return null;
    const { mediaId, readyState } = c as { mediaId?: unknown; readyState?: unknown };
    if (typeof mediaId !== 'string' || !MEDIA_ID_PATTERN.test(mediaId)) return null;
    if (typeof readyState !== 'number' || !Number.isInteger(readyState) || readyState < 0 || readyState > 4)
      return null;
    clips.push({ mediaId, readyState });
  }
  return clips;
}

const seconds = (ms: number): string => (ms / 1000).toFixed(1);

/**
 * Which screens have no first frame of the deck's step clip up now, by their reports: LIVE's line for it
 * (list), told again by Main as it changes. One clip at a time, the step's; a new step, or none, forgets the screens.
 */
export class DeckClipStarting {
  /** The clip measured (its file, when its step went up), or null. */
  private clip: { mediaId: string; startedAt: number } | null = null;
  /** The screens named for it, with their names when named. */
  private readonly named = new Map<string, string>();

  /**
   * A screen's report: its deck clips (null: not known) at `now` (the engine's clock), with the show then. Whether
   * LIVE's line changed, and a line for Main's log as a screen is named, or as its clip then draws.
   */
  heard(
    screenId: string,
    clips: ReportedDeckClip[] | null,
    state: EngineState | null,
    now: number,
    screenName: string,
  ): { changed: boolean; log: string | null } {
    const up = deckClipUp(state);
    const playing = up !== null && now < up.endsAt ? up : null;
    let changed = this.follow(playing);
    if (!playing) return { changed, log: null };
    const after = now - playing.startedAt;
    const mine = clips?.find((c) => c.mediaId === playing.mediaId);
    const waiting = mine !== undefined && mine.readyState < FIRST_FRAME_READY && after >= STARTING_WORDS_MS;
    const was = this.named.has(screenId);
    if (waiting && !was) {
      this.named.set(screenId, screenName);
      return {
        changed: true,
        log: `A deck’s clip had no first frame on the screen “${screenName}” ${seconds(after)} s after its step went up (ready state ${String(mine.readyState)}): ${playing.mediaId}`,
      };
    }
    if (waiting || !was) return { changed, log: null };
    this.named.delete(screenId);
    changed = true;
    // Its first frame came: how long after its step went up, the number CI's runs are read by.
    const drew = mine !== undefined && mine.readyState >= FIRST_FRAME_READY;
    return {
      changed,
      log: drew
        ? `A deck’s clip drew on the screen “${screenName}” ${seconds(after)} s after its step went up: ${playing.mediaId}`
        : null,
    };
  }

  /** The show changed: a clip no longer up is forgotten. Whether LIVE's line changed. */
  showChanged(state: EngineState | null): boolean {
    return this.follow(deckClipUp(state));
  }

  /** That screen's page loads again (it draws its videos afresh), or its window closed: no longer named. */
  screenGone(screenId: string): boolean {
    return this.named.delete(screenId);
  }

  /** Whether LIVE names any screen now. */
  naming(): boolean {
    return this.named.size > 0;
  }

  /** LIVE's line, the screens by their names now (`nameOf`; undefined: gone, its name when named). */
  list(nameOf: (screenId: string) => string | undefined): NotOnScreen[] {
    if (this.clip === null) return [];
    // As LIVE's other lines (HallWords): a screen gone is not named, one named by its id still is.
    const where = [...this.named].flatMap(([id, name]) => {
      const now = nameOf(id) ?? (id === name ? name : undefined);
      return now === undefined ? [] : [{ screen: now }];
    });
    if (where.length === 0) return [];
    const { mediaId, startedAt } = this.clip;
    return [{ mediaId, startedAt, lines: [], starting: startingLine(whereWords(where)) }];
  }

  /** Measure `clip` from now: another clip (or none) forgets the screens named. Whether LIVE's line changed. */
  private follow(clip: { mediaId: string; startedAt: number } | null): boolean {
    if (clip?.mediaId === this.clip?.mediaId && clip?.startedAt === this.clip?.startedAt) return false;
    this.clip = clip ? { mediaId: clip.mediaId, startedAt: clip.startedAt } : null;
    const had = this.named.size > 0;
    this.named.clear();
    return had;
  }
}
