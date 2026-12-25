/*
 * Hung and stale outputs (Session 23). The watchdog hears of a hang only from
 * Chromium's "unresponsive", which comes from input the page does not answer,
 * and an output takes no input: a page stuck in a loop showed its last frame
 * for good, with nobody told. Each output already reports every 2 s how it
 * draws and the engine revision it last painted; this watches those reports:
 *
 * - no report for REPORT_STALE_MS: the page is not running;
 * - a report that came BEHIND_MS or more after a change, still not showing
 *   it: the page runs but no longer draws.
 *
 * Either way the output is said to be stuck (the main process logs it and
 * crashes it into the watchdog's reload). Only visible, showing outputs are
 * judged, never in the first OPEN_GRACE_MS after one opens or reloads, and
 * once judged an output gets a grace again: the limits are generous so a
 * healthy screen is never reloaded.
 *
 * A slow page is not restarted for good (a23-heartbeat; alpha.22's Release run
 * 45524056204, the Intel build under Rosetta on CI's Mac VM, whose output sent
 * its first report after the grace and was restarted every 15-20 s, below the
 * watchdog's own give-up of more than 5 crashes a minute):
 *
 * - run translated, every output gets a warming page's limit (WARMING_STALE_MS);
 * - each restart of the same output doubles the grace after it, up to
 *   RESTART_GRACE_MAX_MS, until one comes RESTARTS_FORGET_MS after the last.
 *
 * Both only ever wait longer, so nothing is restarted sooner or more often than
 * before, and a page hung for good is still restarted.
 *
 * A page whose video is slow to start is not restarted for it (a-watchdog; the
 * F2 face on the Release gate's late Mac jobs: a page that said its video had no
 * first frame 2 s after it went up then did not paint the next change, its page
 * running; restarted 3 s after that change, the reloaded page drew nothing for
 * 8 s more, its first paint 12-14 s after the change either way): for STARTING_HEARD_MS
 * after a page says so (media:no-frame-yet, as Main accepts it), until it paints a
 * revision past the show's then (review11 W62), a change it has not painted is judged
 * at BEHIND_STARTING_MS, not BEHIND_MS. A page so frozen is restarted up to 12 s later
 * than before, 15-17 s after the change, only in that case; a silent one, one warming
 * up, one run translated and one drawing again are judged as before.
 *
 * A page whose videos are healthy gets a second check (the owner's ruling of
 * 10 Dec 2026, after CI's Mac in trial7: a hall screen whose video played on,
 * ready state 4, playing, 140 frames decoded, was restarted for a 3.3 s pause
 * in its painting, and a restart blinks the hall): found behind its show at a
 * report while every video it names is ready to play on (ready state 3 or 4),
 * playing, and has decoded more frames than at its report before, it is not
 * restarted then. It is restarted at its next report if that one is still
 * behind (healthy or not), or once that report is SECOND_CHECK_MS late, its
 * page no longer answering: about 5 to 6 s after the change, not 3 s. A page
 * that paints the change in between is never restarted. Only for the 3 s
 * limit: a silent page, one whose videos are not healthy at the report that
 * finds it behind, and one slow to start its video (BEHIND_STARTING_MS) are
 * judged as before; a crashed page is the watchdog's, as ever.
 *
 * Measuring only (a-heartlog; macp9's verdict: on CI's late Mac an output's
 * drawing stopped as its video started, its page idle, and a restart did not
 * cure it): a page found behind its show is said once, as that ends, with how
 * long it was behind, how it ended, and its videos. It judges nothing.
 *
 * A page warming its GPU up on a slow computer is not restarted for it (sc-warm; GitHub's Mac, run 49657544787: a
 * screen's warm-up held its page's main thread for 6-15 s, and Drashti's own watchdog killed it and loaded it again,
 * to warm up again). An output Main or a node has decided warms up (its graphics chip: outputs/warm-up/warm-up-choice.ts) is
 * judged as warming from when its window opens until its first report says otherwise: WARMING_STALE_MS, not the grace
 * and REPORT_STALE_MS. Once a page of it has reported, a page loaded again in its window is judged as before (it draws
 * the show at once, with no warm-up of its own, and says at once how it is). And a node hears each page's report as
 * Main does (hearReport), its word that it is warming and its videos with it: a node's warming outputs were judged at
 * REPORT_STALE_MS. A page hung for good is still restarted, past WARMING_STALE_MS.
 *
 * A change made while a page warmed up is judged from the page's first report that it no longer warms (sc-warm; GitHub's
 * Mac, run 49657544787: screen-languages' Extra display 2, its first frame 0.3 s before the report that found it 5.3 s
 * behind a change made while it warmed beside two others, was restarted): BEHIND_MS from that report, not from the
 * change, and its "s after the change" counts from there. A page that then does not paint it is restarted at its next
 * report BEHIND_MS or more past it, as before; a change made after it warmed up is judged as before.
 *
 * A page is judged as warming up, so never behind, at most WARMING_LONGEST_MS from its load, whatever it says (sc-secrev
 * W1: a page waits for its fonts without a limit, and says it warms until it draws, so one whose fonts never came was
 * never judged behind). Its silence is judged as before.
 *
 * A page that warms up again in its load (sc-run3fix: a stage screen made an audience one, its window open, warms its GPU
 * up then, black, saying so with the revision it painted before) is judged from when that warm-up began, at most
 * WARMING_LONGEST_MS from then, and that warm-up's end is counted as its load's is: from its load, a slide taken as it
 * warmed up 10 minutes in restarted it, black again. A main process held up meanwhile keeps its word that it warms.
 */

import { REPORTED_VIDEOS_MAX, type ReportedVideo } from '../../../shared/screens/screens';

/** No report for this long (they come every 2 s): stuck. */
export const REPORT_STALE_MS = 6000;
/**
 * While it warms up its GPU (Session 27), this long: a slow computer's warm-up can keep a page busy for
 * seconds at a time, and an output reloaded for it would only warm up again. Run translated, every output's
 * limit (a23-heartbeat): there a page's code, fonts and first drawing run slowly, and it skips its warm-up, so
 * nothing says it is busy (alpha.22's Release run on CI's Mac VM: an output silent past its 15 s grace twice).
 */
export const WARMING_STALE_MS = 30_000;
/**
 * A page is judged as warming up, so never behind its show, at most this long from its load, whatever it says (sc-secrev
 * W1), or from when it began to warm up again in its load (sc-run3fix): a page reports that it is warming until it
 * draws, and waits for its fonts without a limit, so one whose fonts never came was never judged behind. From then it
 * is judged as any page, a change made before then from then. Its silence is judged as before (WARMING_STALE_MS while
 * it says it warms). Over eight times a slow computer's longest warm-up (its cap, 8 s, and its settle, 6 s), and past
 * every warm-up the tests keep longer.
 */
export const WARMING_LONGEST_MS = 120_000;
/**
 * A page with no first frame this long from its load is judged stuck (sc-secrev W1): it records what it painted only
 * once it draws, so one whose fonts never came reports -1 for good, which no change can find behind. Past
 * WARMING_LONGEST_MS, and past the two minutes of -1 after a reload that review R2-S1 keeps unjudged.
 */
export const FIRST_FRAME_LONGEST_MS = 180_000;
/** A report this long after a change, and it still has not painted it: stuck. */
export const BEHIND_MS = 3000;
/**
 * A page found behind while its videos are healthy (the owner, 10 Dec 2026) is restarted at its next report, still
 * behind, or once that report is this late after the one that found it (reports come every 2 s): its second check.
 */
export const SECOND_CHECK_MS = 3000;
/**
 * The same, for a page that said its video had no first frame yet (a-watchdog): the open grace. On the gate's late Mac
 * such a page's first paint came 12-14 s after the change, and a reload drew nothing sooner.
 */
export const BEHIND_STARTING_MS = 15_000;
/**
 * How long a page's word that its video had no first frame yet counts (a-watchdog), from when Main heard it; less once
 * it paints a revision past the show's then (review11 W62).
 */
export const STARTING_HEARD_MS = 20_000;
/** Nothing is judged this soon after an output opens or reloads (fonts, the first snapshot). */
export const OPEN_GRACE_MS = 15_000;
/**
 * The longest grace an output restarted again and again gets (a23-heartbeat): 15 s, then 30 s, then 60 s after each
 * reload. Over four times the slowest first paint after a reload measured (13.5 s: the Intel build under Rosetta on
 * a Mac's loaded efficiency cores; 11.4 s on CI's Mac VM); any longer, a hall screen hung for good would wait over a
 * minute between tries.
 */
export const RESTART_GRACE_MAX_MS = 60_000;
/**
 * A restart this long after the same output's last one starts its count afresh (a23-heartbeat): three times the
 * longest gap between restarts in a row (60 s of grace, 30 s of silence and the reload), so a page restarted again
 * and again keeps its count, and one hang much later in a service gets the first grace again.
 */
export const RESTARTS_FORGET_MS = 5 * 60_000;
/** How often the outputs are looked at. */
export const CHECK_EVERY_MS = 1000;
/** After this many restarts of the same output in a row the operator is told (a23-heartbeat). */
export const RESTARTS_TOLD = 4;

/** The grace after `restarts` restarts of the same output in a row (a23-heartbeat): 15 s, 30 s, then 60 s. */
export function graceAfter(restarts: number, openMs = OPEN_GRACE_MS, maxMs = RESTART_GRACE_MAX_MS): number {
  return Math.min(openMs * 2 ** Math.max(0, restarts), maxMs);
}

/** The e2e tests' graces (DRASHTI_TEST_HEARTBEAT_FAST, never when packaged; review SA4): 3 s, then 6 s at most. */
export const TEST_GRACES = { openMs: 3000, maxMs: 6000 } as const;

interface Seen {
  /** When it opened (or reloaded, or was last judged stuck). */
  since: number;
  /** When its page loaded (sc-secrev W1): as `since`, but kept through a stall of the main process. */
  loadedAt: number;
  reportAt: number | null;
  paintedRev: number;
  /** Still warming up its GPU, unseen (Session 27): it runs, and draws the show only once done. */
  warming: boolean;
  /**
   * When its warm-up began (sc-run3fix): its load, or its first report that it warms up again after a warm-up that ended
   * in this load. Judged as warming up WARMING_LONGEST_MS from then at most.
   */
  warmingSince: number;
  /**
   * When its first report that it no longer warms came, after it warmed up (sc-warm): a change made before is judged
   * from then. Null while it warms, and for a page that never did.
   */
  warmedAt: number | null;
  /**
   * Since when its reports have drawn the show without a break (a23-heartbeat, review S1): null until one does, and
   * again after a report a change behind (BEHIND_MS or more) or a gap in its reports longer than its limit.
   */
  drewAt: number | null;
  /** It has drawn the show since it opened or reloaded (review SA1): only a page that has not is kept (A). */
  drew: boolean;
  /** The videos its last report named (a-heartlog): null, not known. */
  videos: ReportedVideo[] | null;
  /** The videos its report before that named (the owner, 10 Dec 2026: are they still decoding?). */
  videosBefore: ReportedVideo[] | null;
  /**
   * Found behind its show at the report of this time while its videos were healthy (the owner, 10 Dec 2026): held
   * for its second check. Null otherwise.
   */
  held: number | null;
  /** Found behind its show (a-heartlog), not yet said: null while it is not. */
  behind: Behind | null;
}

/** A page found behind its show (a-heartlog, measuring only): said once, as that ends. */
interface Behind {
  /** When the first change it had not painted came. */
  changedAt: number;
  /** The report that found it (BEHIND_MS or more after that change). */
  foundAt: number;
  paintedRev: number;
  engineRev: number;
  videos: ReportedVideo[] | null;
}

const VIDEO_KEYS: readonly string[] = ['readyState', 'paused', 'at', 'decoded'];

/**
 * A page's videos as checked (a-heartlog; a page is never trusted): at most REPORTED_VIDEOS_MAX, each exactly its four
 * keys, a whole ready state of 0 to 4, paused true or false, a place of 0 s or more and a whole count of frames decoded;
 * anything else is null, not known.
 */
export function videosIn(raw: unknown): ReportedVideo[] | null {
  if (!Array.isArray(raw) || raw.length > REPORTED_VIDEOS_MAX) return null;
  const videos: ReportedVideo[] = [];
  for (const v of raw as unknown[]) {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) return null;
    const keys = Object.keys(v);
    if (keys.length !== VIDEO_KEYS.length || keys.some((key) => !VIDEO_KEYS.includes(key))) return null;
    const { readyState, paused, at, decoded } = v as Record<string, unknown>;
    if (
      typeof readyState !== 'number' ||
      !Number.isInteger(readyState) ||
      readyState < 0 ||
      readyState > 4 ||
      typeof paused !== 'boolean' ||
      typeof at !== 'number' ||
      !Number.isFinite(at) ||
      at < 0 ||
      typeof decoded !== 'number' ||
      !Number.isInteger(decoded) ||
      decoded < 0
    )
      return null;
    videos.push({ readyState, paused, at, decoded });
  }
  return videos;
}

/** A page's videos in the log's words (a-heartlog): ready state 2 or more is its first frame, as the page counts it. */
function videoWords(videos: readonly ReportedVideo[] | null): string {
  if (videos === null) return 'not known';
  if (videos.length === 0) return 'none';
  return videos
    .map(
      (v) =>
        `ready state ${String(v.readyState)}, ${v.paused ? 'paused' : 'playing'} at ${String(v.at)} s, ${
          v.readyState >= 2 ? 'first frame' : 'no first frame'
        }, ${String(v.decoded)} decoded`,
    )
    .join(' | ');
}

/**
 * A page's videos healthy (the owner, 10 Dec 2026: ready, playing, frames decoded): one or more, each ready to play on
 * (ready state 3 or 4), playing, and with more frames decoded than at the page's report before, which named as many.
 * Not known, none, or anything less: not healthy.
 */
export function videosHealthy(
  videos: readonly ReportedVideo[] | null,
  before: readonly ReportedVideo[] | null,
): boolean {
  if (videos === null || before === null || videos.length === 0 || videos.length !== before.length)
    return false;
  return videos.every((v, i) => {
    const was = before[i];
    return was !== undefined && v.readyState >= 3 && !v.paused && v.decoded > was.decoded;
  });
}

/** Seconds, to a tenth. */
function seconds(ms: number): string {
  return (ms / 1000).toFixed(1);
}

export interface HeartbeatDeps {
  now(): number;
  /** The engine's revision now. */
  engineRev(): number;
  /** The outputs to judge now: those visible and showing. */
  judged(): string[];
  /** It is stuck: log it and restart it, the `inARow`th time in a row (a23-heartbeat: 1 for the first). */
  stuck(screenId: string, reason: string, inARow: number): void;
  /**
   * The operator is told (a23-heartbeat): this output was restarted `restarts` times in a row, RESTARTS_TOLD or more;
   * or null, it no longer is.
   */
  told?(screenId: string, restarts: number | null): void;
  /**
   * Held for the owner (QA23-HEARTBEAT-1, A): given, an output restarted RESTARTS_TOLD times in a row and judged stuck
   * once more is kept as it is instead of restarted, and not judged again until it is back or tried afresh.
   */
  keep?(screenId: string, reason: string, restarts: number): void;
  /** Held for the owner (QA23-HEARTBEAT-1, A): a kept output reported having painted the show, back by itself. */
  back?(screenId: string): void;
  /**
   * Drashti runs translated (an Intel build under Rosetta, x64 under Windows' emulation; a23-heartbeat): every
   * output's reports may come as far apart as a warming one's.
   */
  translated?: boolean;
  /**
   * Whether this computer's outputs warm their GPU up as they load (sc-warm: Chromium's word on a graphics chip,
   * outputs/warm-up/warm-up-choice.ts): then one is judged as warming from when its window opens until a page of it first
   * reports, as that report says from then. Left out, none is.
   */
  warmsUp?(screenId: string): boolean;
  /** The e2e tests' shorter graces (DRASHTI_TEST_HEARTBEAT_FAST, never when packaged; review SA4). */
  graces?: { openMs: number; maxMs: number };
  /**
   * Measuring only (a-heartlog): a page found behind its show (a change unpainted BEHIND_MS or more at a report), said
   * once as that ends (it drew again, was restarted, loaded again or closed): how long, and its videos when found and at
   * the end. Never asked while it is still behind, nor for a page warming up or before its first frame.
   */
  behind?(screenId: string, words: string): void;
}

export class OutputHeartbeat {
  private readonly seen = new Map<string, Seen>();
  /** Each output's restarts in a row (a23-heartbeat): how many, and when the last one was. */
  private readonly restarts = new Map<string, { count: number; at: number }>();
  /** The outputs the operator is told of, restarted RESTARTS_TOLD times in a row or more (a23-heartbeat). */
  private readonly toldOf = new Set<string>();
  /** Held for the owner (QA23-HEARTBEAT-1, A): outputs kept as they are, not judged until back or tried afresh. */
  private readonly kept = new Set<string>();
  /** When each recent engine revision happened. */
  private readonly revAt = new Map<number, number>();
  /** The outputs a page of which has reported since their window opened (sc-warm): judged as warming no longer. */
  private readonly heard = new Set<string>();
  /** When each output's page last said its video had no first frame yet, and the show's revision then (a-watchdog). */
  private readonly startingAt = new Map<string, { at: number; rev: number }>();
  private checkedAt: number | null = null;

  constructor(private readonly deps: HeartbeatDeps) {}

  /** An output opened or reloaded: judged again only after the grace. */
  opened(screenId: string): void {
    this.behindEnds(screenId, 'its page loaded again');
    this.fresh(screenId);
  }

  /** Its page as just opened: judged again only after the grace. */
  private fresh(screenId: string): void {
    this.seen.set(screenId, {
      since: this.deps.now(),
      loadedAt: this.deps.now(),
      reportAt: null,
      paintedRev: -1,
      // Warming as Main or the node decided it would, until a page of it first reports (sc-warm).
      warming: !this.heard.has(screenId) && (this.deps.warmsUp?.(screenId) ?? false),
      warmingSince: this.deps.now(),
      warmedAt: null,
      drewAt: null,
      drew: false,
      videos: null,
      videosBefore: null,
      held: null,
      behind: null,
    });
  }

  /** Measuring only (a-heartlog): its time behind its show ends, said once, `how`. */
  private behindEnds(screenId: string, how: string, s = this.seen.get(screenId)): void {
    const b = s?.behind;
    if (!s || !b) return;
    s.behind = null;
    this.deps.behind?.(
      screenId,
      `was behind its show for ${seconds(this.deps.now() - b.changedAt)} s, then ${how} (found ${seconds(
        b.foundAt - b.changedAt,
      )} s after the change, painted revision ${String(b.paintedRev)} of ${String(b.engineRev)}). Its videos when found: ${videoWords(
        b.videos,
      )}. At the end: ${videoWords(s.videos)}.`,
    );
  }

  /** Its window closed: one made again for the screen starts afresh, its restarts forgotten. */
  closed(screenId: string): void {
    this.behindEnds(screenId, 'its window closed');
    this.seen.delete(screenId);
    this.heard.delete(screenId);
    this.startingAt.delete(screenId);
    this.restarts.delete(screenId);
    this.kept.delete(screenId);
    this.untell(screenId);
  }

  /** Tried afresh (a23-heartbeat: Try again, or the watchdog's own try): its restarts forgotten. */
  afresh(screenId: string): void {
    this.restarts.delete(screenId);
    this.kept.delete(screenId);
    this.untell(screenId);
  }

  /** The operator is told it no longer keeps being restarted, if they were told it did. */
  private untell(screenId: string): void {
    if (this.toldOf.delete(screenId)) this.deps.told?.(screenId, null);
  }

  /** The longest grace (the e2e tests' shorter one under their switch). */
  private get maxGraceMs(): number {
    return this.deps.graces?.maxMs ?? RESTART_GRACE_MAX_MS;
  }

  /** How many times in a row this output was restarted (a23-heartbeat): none once RESTARTS_FORGET_MS passed. */
  restartsInARow(screenId: string): number {
    const r = this.restarts.get(screenId);
    return r && this.deps.now() - r.at < RESTARTS_FORGET_MS ? r.count : 0;
  }

  /** When an output opened (or was last judged) and last reported, for Ready? (Session 55, Part 8); null if unknown. */
  lastSeen(screenId: string): { since: number; reportAt: number | null } | null {
    const s = this.seen.get(screenId);
    return s ? { since: s.since, reportAt: s.reportAt } : null;
  }

  /**
   * Its page said its video had no first frame 2 s after it went up (a-watchdog; media:no-frame-yet, only as Main
   * accepts it: the showing still up): it runs, its picture slow to start. For STARTING_HEARD_MS, until it paints a
   * revision past the show's now (review11 W62), a change it has not painted is judged at BEHIND_STARTING_MS; its
   * silence, warming and the rest are judged as before.
   */
  starting(screenId: string): void {
    this.startingAt.set(screenId, { at: this.deps.now(), rev: this.deps.engineRev() });
  }

  /** The engine changed (its revision now). */
  changed(rev: number): void {
    this.revAt.set(rev, this.deps.now());
    // Only the recent past matters: a few minutes of changes at most.
    if (this.revAt.size > 2000) {
      const cut = rev - 1000;
      for (const r of this.revAt.keys()) if (r < cut) this.revAt.delete(r);
    }
  }

  /**
   * An output's 2-second report. One still warming up its GPU (a slow computer can take long past the grace)
   * is running, so alive, but not yet drawing the show: it is not judged behind until it does.
   */
  report(screenId: string, paintedRev: number, warming = false, videos: ReportedVideo[] | null = null): void {
    const now = this.deps.now();
    const s = this.seen.get(screenId) ?? {
      since: now,
      loadedAt: now,
      reportAt: null,
      paintedRev: -1,
      warming: false,
      warmingSince: now,
      warmedAt: null,
      drewAt: null,
      drew: false,
      videos: null,
      videosBefore: null,
      held: null,
      behind: null,
    };
    const gap = s.reportAt === null ? null : now - s.reportAt;
    s.reportAt = now;
    s.paintedRev = paintedRev;
    // Warming up again after a warm-up that ended in this load (sc-run3fix: a stage screen made an audience one): judged
    // as warming from now, and this warm-up's end counted. Its load's warm-up is judged from its load, as before.
    if (!s.warming && warming && s.warmedAt !== null) {
      s.warmingSince = now;
      s.warmedAt = null;
    }
    // Its first report that it no longer warms (sc-warm): a change made before is judged from now.
    if (s.warming && !warming) s.warmedAt ??= now;
    s.warming = warming;
    this.heard.add(screenId);
    s.videosBefore = s.videos;
    s.videos = videos;
    this.seen.set(screenId, s);
    // Drawing the show (a23-heartbeat): running, and no change behind by BEHIND_MS or more (one younger is in time,
    // review S3). Its streak starts again after a report that is not, or a gap longer than its limit.
    // A page reports -1 until its first frame (review R2-S1): that is not drawing. why() and lateBy() are untouched, so no
    // judgement changes.
    const late = this.lateBy(s);
    // Warming up as it says, WARMING_LONGEST_MS from its warm-up's start at most (sc-secrev W1, sc-run3fix).
    const warm = this.warmingNow(s, now);
    const drawing = !warm && paintedRev >= 0 && (late === null || late < BEHIND_MS);
    // The grace from its warm-up's end only defers the judgement (sc-secrev K1): it has drawn the show (its streak, the
    // keep rule, being back) only once in time by the change's own clock, so one that never paints is still kept.
    const owed = this.lateBy(s, true);
    const drew = drawing && (owed === null || owed < BEHIND_MS);
    if (!drew || (gap !== null && gap > this.staleLimit(s))) s.drewAt = null;
    if (drew) {
      s.drewAt ??= now;
      s.drew = true;
    }
    // Measuring only (a-heartlog): found behind as why() would judge it (a change unpainted BEHIND_MS or more), and
    // said once as it draws again; a restart, a reload or its window closing says it otherwise. Nothing is judged here.
    if (s.behind === null && !warm && late !== null && late >= BEHIND_MS)
      s.behind = {
        changedAt: now - late,
        foundAt: now,
        paintedRev,
        engineRev: this.deps.engineRev(),
        videos,
      };
    else if (drawing) this.behindEnds(screenId, 'drew again by itself, seen at its next report', s);
    // Held for the owner (QA23-HEARTBEAT-1, A): one kept as it is is back by itself at its first report drawing the show.
    if (drew && this.kept.delete(screenId)) this.deps.back?.(screenId);
    // Said to keep restarting: no longer once it has drawn the show and kept reporting for longer than the longest grace
    // (review S1), so a page that paints after each reload and stops again stays said. Its count is kept, so a page
    // that stops again soon is said to at once.
    if (this.toldOf.has(screenId) && s.drewAt !== null && now - s.drewAt > this.maxGraceMs)
      this.untell(screenId);
  }

  /** When the computer went to sleep (Electron's powerMonitor 'suspend'), until it woke. */
  private asleepAt: number | null = null;

  /** The computer goes to sleep (ALPHA30-DEFERRED #13): from now until it wakes, no page's limits run. */
  asleep(): void {
    this.asleepAt = this.deps.now();
  }

  /**
   * The computer woke (Electron's 'resume'; ALPHA30-DEFERRED #13, alpha.29): the limits still running pause for the time
   * it slept, the 120 s a page warming up is judged as warming (WARMING_LONGEST_MS) and the 180 s one with no first frame
   * yet has for it (FIRST_FRAME_LONGEST_MS). Before, a page warming up or with no first frame as the computer slept was
   * judged, and restarted, as soon as the grace a stall starts again ended on waking. Its time awake is kept, so a limit
   * already over is not given more; a stall of the main process alone still counts (secrev 18 T1: the pages ran
   * through it). One that loaded or began to warm up while it slept (a dark wake) is judged from the wake, never later
   * (sc-rvmaxk-2, secrev of #13). Main's next check may come before or after this.
   */
  awake(): void {
    if (this.asleepAt === null) return;
    const now = this.deps.now();
    const sleptMs = Math.max(0, now - this.asleepAt);
    this.asleepAt = null;
    for (const s of this.seen.values()) {
      if (s.warming) s.warmingSince = Math.min(now, s.warmingSince + sleptMs);
      if (s.paintedRev < 0) s.loadedAt = Math.min(now, s.loadedAt + sleptMs);
    }
  }

  /** Look at every judged output once (every CHECK_EVERY_MS). */
  check(): void {
    const now = this.deps.now();
    // Or set back (alpha.31): each grace began in what is now to come, and no output would be judged until then.
    const late = this.checkedAt !== null && Math.abs(now - this.checkedAt) > CHECK_EVERY_MS * 2.5;
    this.checkedAt = now;
    // The main process itself was held up (a stall, the computer asleep), or the computer's clock was set: what the
    // outputs did not say meanwhile proves nothing. Every output starts its grace again.
    if (late) {
      // Not whether it drew the show since its last restart (review SA1): a stall says nothing of that. Nor whether it
      // was behind its show, nor its videos (a-heartlog, measuring only). Nor its word that it warms up (sc-run3fix:
      // forgotten, a page warming as Main stalled was judged silent at 6 s, not 30 s), nor since when.
      for (const [screenId, was] of [...this.seen]) {
        this.fresh(screenId);
        const s = this.seen.get(screenId);
        if (s) {
          s.drew = was.drew;
          s.videos = was.videos;
          s.behind = was.behind;
          s.warming = was.warming;
          s.warmingSince = was.warmingSince;
          s.warmedAt = was.warmedAt;
          s.loadedAt = was.loadedAt;
        }
      }
      return;
    }
    // Its count forgotten, RESTARTS_FORGET_MS with no restart (a23-heartbeat): no longer said to keep restarting. Not
    // while it is kept as it is (QA23-HEARTBEAT-1, A): it still does not answer.
    for (const screenId of [...this.toldOf])
      if (!this.kept.has(screenId) && this.restartsInARow(screenId) === 0) this.untell(screenId);
    for (const screenId of this.deps.judged()) {
      const s = this.seen.get(screenId);
      if (!s) {
        this.opened(screenId);
        continue;
      }
      if (this.kept.has(screenId)) continue;
      const inARow = this.restartsInARow(screenId);
      if (now - s.since < graceAfter(inARow, this.deps.graces?.openMs, this.maxGraceMs)) continue;
      const limit = this.behindLimit(screenId, s, now);
      const reason = this.why(s, now, limit);
      if (!reason) {
        s.held = null;
        continue;
      }
      // Its videos healthy as it is found behind (the owner, 10 Dec 2026): restarted only at its second check.
      if (limit === BEHIND_MS && this.heldForSecondCheck(s, now)) continue;
      // Held for the owner (QA23-HEARTBEAT-1, A): restarted RESTARTS_TOLD times in a row already and not drawing the show
      // since its last restart (the slow page A is for), it is kept as it is. One that drew and then stopped (a hang a
      // reload cures for a while) is restarted as before (review SA1).
      if (this.deps.keep && inARow >= RESTARTS_TOLD && !s.drew) {
        this.kept.add(screenId);
        this.deps.keep(screenId, reason, inARow);
        continue;
      }
      // Judged: a longer grace while it restarts, the longer the more times in a row (a23-heartbeat).
      const count = inARow + 1;
      this.restarts.set(screenId, { count, at: now });
      this.fresh(screenId);
      this.deps.stuck(screenId, reason, count);
      // Measuring only (a-heartlog): said after the restart's own line.
      this.behindEnds(screenId, 'restarted', s);
      // Restarted again and again (a23-heartbeat): the operator is told, so a hall screen reloading is never silent.
      if (count >= RESTARTS_TOLD) {
        this.toldOf.add(screenId);
        this.deps.told?.(screenId, count);
      }
    }
  }

  /** How long a page may go without a report (warming, or run translated: a23-heartbeat). */
  private staleLimit(s: Seen): number {
    return s.warming || this.deps.translated === true ? WARMING_STALE_MS : REPORT_STALE_MS;
  }

  /**
   * How long after the first change it has not painted its last report came; null when it painted them all, or has not
   * painted its first frame yet (-1: only its silence counts then, as before).
   *
   * The first change is the first one recorded after the revision it painted (alpha.24 bug hunt S2-3): live captions,
   * and the operator's levels and mutes, alone are revisions the engine tells no listener of (show-engine.ts), so the
   * revision right after the one painted is often not recorded, and a page that stopped painting while captions ran
   * was never judged behind. A page that paints is never judged by a caption it has not painted yet: only the show's
   * changes are recorded, each judged BEHIND_MS after it came, as before.
   *
   * One made while the page warmed up is judged from its first report that it no longer warms, or from
   * WARMING_LONGEST_MS after its warm-up began if that came first (sc-warm, sc-secrev W1, sc-run3fix: see above). That
   * only defers the judgement: by its own clock (`ownClock`), as whether it has drawn the show is read (sc-secrev K1).
   */
  private lateBy(s: Seen, ownClock = false): number | null {
    if (s.reportAt === null || s.paintedRev < 0 || s.paintedRev >= this.deps.engineRev()) return null;
    let first: { rev: number; at: number } | null = null;
    for (const [rev, at] of this.revAt)
      if (rev > s.paintedRev && (first === null || rev < first.rev)) first = { rev, at };
    if (first === null) return null;
    // By the change's own clock (sc-secrev K1): whether it has drawn the show, never deferred.
    if (ownClock) return s.reportAt - first.at;
    return s.reportAt - Math.max(first.at, this.warmedFrom(s) ?? first.at);
  }

  /**
   * Judged as warming up (never behind): as its page says, WARMING_LONGEST_MS from its warm-up's start at most (sc-secrev
   * W1; sc-run3fix: its load, or when it began to warm up again in it).
   */
  private warmingNow(s: Seen, now: number): boolean {
    return s.warming && now - s.warmingSince < WARMING_LONGEST_MS;
  }

  /**
   * When it was no longer judged as warming up (sc-warm, sc-secrev W1): its first report that it no longer warms, or
   * WARMING_LONGEST_MS from its warm-up's start (sc-run3fix), whichever came first; null for a page that never warmed up.
   */
  private warmedFrom(s: Seen): number | null {
    const longest = s.warmingSince + WARMING_LONGEST_MS;
    if (s.warmedAt !== null) return Math.min(s.warmedAt, longest);
    return s.warming ? longest : null;
  }

  /**
   * How long a change may go unpainted (a-watchdog): BEHIND_STARTING_MS within STARTING_HEARD_MS of its page saying its
   * video had no first frame yet, said by this page (not one before it loaded again), while it has painted nothing past
   * the show's revision then (review11 W62: painting that revision itself, as on the gate's Mac, is not drawing again);
   * BEHIND_MS otherwise.
   */
  private behindLimit(screenId: string, s: Seen, now: number): number {
    const word = this.startingAt.get(screenId);
    return word !== undefined &&
      word.at >= s.since &&
      now - word.at < STARTING_HEARD_MS &&
      s.paintedRev <= word.rev
      ? BEHIND_STARTING_MS
      : BEHIND_MS;
  }

  /**
   * Behind its show (why() said so, at BEHIND_MS), held for its second check (the owner, 10 Dec 2026)? Only a page
   * still reporting: a silent one is restarted as before. Found behind while its videos are healthy, it is held; held,
   * it is restarted at its next report (why() still says it is behind) or once that report is SECOND_CHECK_MS late.
   */
  private heldForSecondCheck(s: Seen, now: number): boolean {
    const reportAt = s.reportAt;
    if (reportAt === null || now - reportAt > this.staleLimit(s)) return false;
    if (s.held === null) {
      if (!videosHealthy(s.videos, s.videosBefore)) return false;
      s.held = reportAt;
      return true;
    }
    return reportAt === s.held && now - s.held < SECOND_CHECK_MS;
  }

  private why(s: Seen, now: number, behindMs: number): string | null {
    const heardAt = s.reportAt ?? s.since;
    if (now - heardAt > this.staleLimit(s)) return `no report for ${Math.round((now - heardAt) / 1000)} s`;
    if (this.warmingNow(s, now)) return null;
    // No first frame FIRST_FRAME_LONGEST_MS from its load (sc-secrev W1). Not before the show has a revision (a node's
    // mirror is at -1 until its first snapshot).
    if (s.paintedRev < 0 && this.deps.engineRev() >= 0 && now - s.loadedAt >= FIRST_FRAME_LONGEST_MS)
      return `no first frame ${Math.round((now - s.loadedAt) / 1000)} s after its load`;
    // The first change it has not painted, and how long before its last report that came.
    const behind = this.lateBy(s);
    return behind !== null && behind >= behindMs
      ? `painted revision ${s.paintedRev} of ${this.deps.engineRev()}, ${Math.round(behind / 1000)} s after the change`
      : null;
  }
}

/**
 * A page's 2-second report as Main and a node hear it (sc-warm): its painted revision, its word that it is still warming
 * its GPU up, and its videos (videosIn), into `beat`. A report without a finite painted revision says nothing.
 */
export function hearReport(
  beat: Pick<OutputHeartbeat, 'report'>,
  screenId: string,
  r: { paintedRev?: unknown; warming?: unknown; videos?: unknown },
): void {
  // A finite number only (sc-secrev W2): NaN or Infinity would be judged as no revision at all, or as every one.
  if (typeof r.paintedRev !== 'number' || !Number.isFinite(r.paintedRev)) return;
  beat.report(screenId, r.paintedRev, r.warming === true, videosIn(r.videos));
}
