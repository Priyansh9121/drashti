import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  BEHIND_MS,
  BEHIND_STARTING_MS,
  CHECK_EVERY_MS,
  FIRST_FRAME_LONGEST_MS,
  OPEN_GRACE_MS,
  OutputHeartbeat,
  REPORT_STALE_MS,
  RESTART_GRACE_MAX_MS,
  RESTARTS_FORGET_MS,
  RESTARTS_TOLD,
  STARTING_HEARD_MS,
  WARMING_LONGEST_MS,
  WARMING_STALE_MS,
  graceAfter,
  hearReport,
  videosIn,
} from './heartbeat';
import type { ReportedVideo } from '../../../shared/screens/screens';

/* Hung and stale outputs (Session 23): judged from the reports they already send. */

let now = 0;
let rev = 0;
let judged: string[] = [];
let stuck: { screenId: string; reason: string; at: number; inARow: number }[] = [];
/** What the operator was told of outputs restarted again and again (a23-heartbeat). */
let told: { screenId: string; restarts: number | null }[] = [];
/** Held for the owner (QA23-HEARTBEAT-1, A): the outputs kept as they are instead of restarted, and back by themselves. */
let kept: { screenId: string; reason: string; restarts: number; at: number }[] = [];
let back: { screenId: string; at: number }[] = [];
/** Measuring only (a-heartlog): what was said of each page found behind its show, as that ended. */
let said: { screenId: string; words: string; at: number }[] = [];
/** The videos each report names (a-heartlog); null: not known, as before. */
let videos: ReportedVideo[] | null = null;
let beat: OutputHeartbeat;

/**
 * Time passes, with a check every second and a report every 2 s from each output in `reporting` (still
 * warming up its GPU when `warming`).
 */
function run(ms: number, reporting: Record<string, () => number> = {}, warming = false) {
  for (let t = 0; t < ms; t += CHECK_EVERY_MS) {
    now += CHECK_EVERY_MS;
    if (now % 2000 === 0)
      for (const [id, painted] of Object.entries(reporting)) beat.report(id, painted(), warming, videos);
    beat.check();
  }
}

/**
 * A heartbeat as Main makes one, its output 'hall' just opened; `translated` as under Rosetta (a23-heartbeat). Every
 * test measures as Main does (a-heartlog), so all of them show that measuring judges nothing differently; `measures`
 * false leaves it out, as node-app's heartbeat does.
 */
function make(
  translated = false,
  keeps = false,
  graces?: { openMs: number; maxMs: number },
  measures = true,
) {
  beat = new OutputHeartbeat({
    now: () => now,
    engineRev: () => rev,
    judged: () => judged,
    stuck: (screenId, reason, inARow) => stuck.push({ screenId, reason, at: now, inARow }),
    told: (screenId, restarts) => told.push({ screenId, restarts }),
    ...(measures
      ? { behind: (screenId: string, words: string) => said.push({ screenId, words, at: now }) }
      : {}),
    ...(keeps
      ? {
          keep: (screenId: string, reason: string, restarts: number) =>
            kept.push({ screenId, reason, restarts, at: now }),
          back: (screenId: string) => back.push({ screenId, at: now }),
        }
      : {}),
    translated,
    ...(graces ? { graces } : {}),
  });
  beat.opened('hall');
}

/** Time passes, a check every second, until the heartbeat judges one more output stuck (at most `ms`): when. */
function untilStuck(ms = 10 * 60_000, reporting: Record<string, () => number> = {}): number {
  const before = stuck.length;
  for (let t = 0; t < ms && stuck.length === before; t += CHECK_EVERY_MS) run(CHECK_EVERY_MS, reporting);
  return now;
}

/** The watchdog's reload of a restarted output, a second after: its page loads again (index.ts's opened()). */
function reloaded(screenId = 'hall') {
  run(1000);
  beat.opened(screenId);
}

beforeEach(() => {
  now = 0;
  rev = 0;
  judged = ['hall'];
  stuck = [];
  told = [];
  kept = [];
  back = [];
  said = [];
  videos = null;
  make();
});

describe('the outputs’ heartbeat', () => {
  it('the limits are generous: a few report gaps and a change painted late are well inside them', () => {
    expect(REPORT_STALE_MS).toBeGreaterThanOrEqual(3 * 2000);
    expect(BEHIND_MS).toBeGreaterThanOrEqual(90 * (1000 / 30));
    expect(OPEN_GRACE_MS).toBeGreaterThanOrEqual(10_000);
  });

  it('a healthy output is never judged stuck, through many changes', () => {
    let painted = 0;
    for (let i = 0; i < 200; i++) {
      rev++;
      beat.changed(rev);
      painted = rev;
      run(1000, { hall: () => painted });
    }
    expect(stuck).toEqual([]);
  });

  it('an output still warming up its GPU is alive, and never judged behind meanwhile (Session 27)', () => {
    // A slow computer (an Intel build under Rosetta): warming up long past the open grace, the show changing.
    for (let i = 0; i < 40; i++) {
      rev++;
      beat.changed(rev);
      run(1000, { hall: () => 0 }, true);
    }
    expect(stuck).toEqual([]);
    // Drawing now: judged as any output, behind and all.
    rev++;
    beat.changed(rev);
    run(6000, { hall: () => 0 });
    expect(stuck.map((s) => s.reason)).toEqual([expect.stringMatching(/^painted revision 0 of/u)]);
  });

  it('a warming output’s reports may come far apart on a slow computer; silent for 30 s, it is stuck', () => {
    run(OPEN_GRACE_MS, { hall: () => 0 }, true);
    // A main thread busy for 10 s at a time (the warm-up on an emulated GPU): alive.
    for (let i = 0; i < 4; i++) {
      run(10_000);
      beat.report('hall', 0, true);
    }
    expect(stuck).toEqual([]);
    run(WARMING_STALE_MS + 1000);
    expect(stuck.map((s) => s.reason)).toEqual([expect.stringMatching(/^no report for 3\d s$/u)]);
  });

  it('an output whose reports stop is stuck about 6 s later, once, then given time to come back', () => {
    run(20_000, { hall: () => rev });
    expect(stuck).toEqual([]);
    run(REPORT_STALE_MS + 1000);
    expect(stuck).toHaveLength(1);
    expect(stuck[0]?.reason).toMatch(/^no report for \d+ s$/u);
    // Restarting: not judged again within the grace, even though it is still silent.
    run(OPEN_GRACE_MS - 2000);
    expect(stuck).toHaveLength(1);
  });

  it('an output that reports but stops painting is stuck once a report comes 3 s after a change', () => {
    run(20_000, { hall: () => rev });
    const frozen = rev;
    rev++;
    beat.changed(rev);
    run(2000, { hall: () => frozen });
    expect(stuck).toEqual([]);
    run(2000, { hall: () => frozen });
    expect(stuck).toHaveLength(1);
    expect(stuck[0]?.reason).toContain(`painted revision ${frozen} of ${rev}`);
  });

  // alpha.24 bug hunt S2-3: live captions (and a level dragged) are revisions Main's listeners never hear of, so the
  // revision after the last one painted was never in the heartbeat's list, and a page that stopped painting while
  // captions ran was never judged behind.
  it('an output that stops painting while live captions run is stuck once a report comes 3 s after a show change', () => {
    run(20_000, { hall: () => rev });
    const frozen = rev;
    // A caption, never told to the heartbeat: the page stops painting before it.
    rev++;
    run(1000, { hall: () => frozen });
    // Next (a show change), then a caption every second.
    rev++;
    beat.changed(rev);
    const changedAt = now;
    for (let i = 0; i < 10 && stuck.length === 0; i++) {
      rev++;
      run(1000, { hall: () => frozen });
    }
    expect(stuck).toHaveLength(1);
    // Judged at the first report 3 s after the show change, as without captions.
    expect(stuck[0]?.at).toBe(changedAt + BEHIND_MS);
    expect(stuck[0]?.reason).toMatch(
      new RegExp(`^painted revision ${String(frozen)} of \\d+, 3 s after the change$`, 'u'),
    );
  });

  it('a healthy output is never judged stuck while live captions run fast: 10 a second through 10 minutes of show changes', () => {
    let painted = rev;
    for (let s = 0; s < 600; s++) {
      // Ten captions a second; each report names the one before the last (the last came just now, not painted yet).
      rev += 10;
      painted = rev - 1;
      // A show change every 5 s, after the captions: painted only by the next report, a second later.
      if (s % 5 === 0) {
        rev++;
        beat.changed(rev);
      }
      run(1000, { hall: () => painted });
    }
    expect(stuck).toEqual([]);
  });

  it('a page reporting before its first frame (-1) while the show changes is judged by its silence only, as before', () => {
    for (let i = 0; i < 30; i++) {
      rev++;
      beat.changed(rev);
      run(2000, { hall: () => -1 });
    }
    expect(stuck).toEqual([]);
  });

  it('an output that is not visible or not showing is never judged; nor is one just opened', () => {
    judged = [];
    run(60_000);
    expect(stuck).toEqual([]);
    judged = ['hall'];
    beat.opened('hall');
    run(OPEN_GRACE_MS - 1000);
    expect(stuck).toEqual([]);
  });

  it('after the main process itself was held up, silence proves nothing', () => {
    run(20_000, { hall: () => rev });
    // Ten seconds with no check at all (a stall, a sleep), then checks again with reports.
    now += 10_000;
    beat.check();
    run(4000, { hall: () => rev });
    expect(stuck).toEqual([]);
  });

  it.each([3_600_000, 86_400_000, 10 * 365 * 86_400_000])(
    'the computer’s clock set back by %d ms: an output that then hangs, or stops painting, is still stuck (alpha.31)',
    (by) => {
      for (const reporting of [{}, { hall: () => 3 }] as Record<string, () => number>[]) {
        now = 2 * by;
        rev = 3;
        stuck = [];
        make();
        run(60_000, { hall: () => rev });
        now -= by;
        run(20_000, { hall: () => rev });
        expect(stuck).toEqual([]);
        rev = 4;
        beat.changed(rev);
        const from = now;
        expect(
          untilStuck(60_000, reporting) - from,
          'the hall is black and nothing restarts it',
        ).toBeLessThan(20_000);
      }
    },
  );
});

/**
 * Today's heartbeat (Session 23, before a23-heartbeat), for a page that paints every change at once: judged once its
 * 15 s grace is over and nothing has come for more than 6 s, then the same grace again. When it restarted the page.
 */
function restartsBefore(reportsAt: ReadonlySet<number>, until: number): number[] {
  let since = 0;
  let heardAt: number | null = null;
  const at: number[] = [];
  for (let t = CHECK_EVERY_MS; t <= until; t += CHECK_EVERY_MS) {
    if (reportsAt.has(t)) heardAt = t;
    if (t - since < 15_000 || t - (heardAt ?? since) <= 6000) continue;
    at.push(t);
    since = t;
    heardAt = null;
  }
  return at;
}

describe('a slow output page is not restarted for good (a23-heartbeat: an Intel build under Rosetta, alpha.22)', () => {
  it('under translation, an output’s reports may come as far apart as a warming one’s; silent past 30 s, it is stuck', () => {
    make(true);
    run(20_000, { hall: () => rev });
    // A translated page's main thread busy for 25 s at a time (its code, its fonts): alive.
    for (let i = 0; i < 4; i++) {
      run(25_000);
      beat.report('hall', rev);
    }
    expect(stuck).toEqual([]);
    const last = now;
    expect(untilStuck() - last).toBe(WARMING_STALE_MS + 1000);
    expect(stuck.map((s) => s.reason)).toEqual(['no report for 31 s']);
  });

  it('under translation, a page slow to send its first report is not restarted at the 15 s grace; one never heard from is, after 31 s', () => {
    make(true);
    // CI's Rosetta Mac: the output's first report came 15-20 s after it opened, and it was restarted each time.
    run(25_000);
    beat.report('hall', rev);
    run(20_000, { hall: () => rev });
    expect(stuck).toEqual([]);
    // Loaded again, and never heard from since.
    beat.opened('hall');
    const opened = now;
    expect(untilStuck() - opened).toBe(WARMING_STALE_MS + 1000);
    expect(stuck.map((s) => s.reason)).toEqual(['no report for 31 s']);
  });

  it('not translated, the limits are as before: stuck 7 s after the last report, and a page never heard from 15 s after it opens', () => {
    run(20_000, { hall: () => rev });
    const last = now;
    expect(untilStuck() - last).toBe(REPORT_STALE_MS + 1000);
    expect(stuck.map((s) => s.reason)).toEqual(['no report for 7 s']);
    // Another output opened and never heard from: judged as soon as its grace is over, as before.
    judged = ['hall', 'side'];
    beat.opened('side');
    const opened = now;
    expect(untilStuck(60_000, { hall: () => rev }) - opened).toBe(OPEN_GRACE_MS);
    expect(stuck.at(-1)).toEqual({
      screenId: 'side',
      reason: 'no report for 15 s',
      at: opened + OPEN_GRACE_MS,
      inARow: 1,
    });
  });

  it('each restart of the same output doubles its next grace, up to 60 s: never heard from, it is restarted 15 s after it opens, then 30 s and 60 s after each reload', () => {
    const after: number[] = [];
    let openedAt = now;
    for (let i = 0; i < 4; i++) {
      after.push(untilStuck() - openedAt);
      reloaded();
      openedAt = now;
    }
    expect(after).toEqual([OPEN_GRACE_MS, 2 * OPEN_GRACE_MS, RESTART_GRACE_MAX_MS, RESTART_GRACE_MAX_MS]);
    expect(RESTART_GRACE_MAX_MS).toBe(60_000);
  });

  it('under translation too, the grace after each restart grows, and the 30 s limit still holds within it', () => {
    make(true);
    const after: number[] = [];
    let openedAt = now;
    for (let i = 0; i < 4; i++) {
      after.push(untilStuck() - openedAt);
      reloaded();
      openedAt = now;
    }
    expect(after).toEqual([31_000, 31_000, 60_000, 60_000]);
  });

  it('the count is each output’s own: another output’s restarts do not lengthen its grace', () => {
    judged = ['hall', 'side'];
    beat.opened('side');
    const hall = { hall: () => rev };
    // The side screen is never heard from: restarted twice.
    untilStuck(undefined, hall);
    reloaded('side');
    untilStuck(undefined, hall);
    reloaded('side');
    expect(stuck.map((s) => s.screenId)).toEqual(['side', 'side']);
    // The hall's reports stop: stuck 7 s after, as before; its first restart, so 30 s of grace after its reload.
    judged = ['hall'];
    untilStuck();
    reloaded();
    const opened = now;
    expect(untilStuck() - opened).toBe(2 * OPEN_GRACE_MS);
    expect(stuck.map((s) => s.screenId)).toEqual(['side', 'side', 'hall', 'hall']);
  });

  it('back for less than 5 minutes, a page keeps its count; back for longer, its next restart is a first one again', () => {
    const hall = { hall: () => rev };
    // Restarted twice in a row (never heard from), then back for 2 minutes.
    untilStuck();
    reloaded();
    untilStuck();
    reloaded();
    run(2 * 60_000, hall);
    // Its reports stop: restarted (the third in a row), so 60 s of grace after the reload.
    untilStuck();
    reloaded();
    let opened = now;
    expect(untilStuck() - opened).toBe(RESTART_GRACE_MAX_MS);
    reloaded();
    // Back for longer than RESTARTS_FORGET_MS: the next restart is a first one, 30 s of grace after it.
    run(RESTARTS_FORGET_MS, hall);
    untilStuck();
    reloaded();
    opened = now;
    expect(untilStuck() - opened).toBe(2 * OPEN_GRACE_MS);
    expect(stuck).toHaveLength(6);
  });

  it('an output closed and made again starts afresh: 15 s of grace', () => {
    untilStuck();
    reloaded();
    untilStuck();
    beat.closed('hall');
    beat.opened('hall');
    const opened = now;
    expect(untilStuck() - opened).toBe(OPEN_GRACE_MS);
  });

  it('a healthy screen is never restarted, translated or not, even after a restart earlier: reports every 2 s through an hour of changes', () => {
    for (const translated of [false, true]) {
      now = 0;
      rev = 0;
      stuck = [];
      make(translated);
      // One restart early on (a hang its reload cured), then an hour of the show changing every 3 s.
      untilStuck();
      reloaded();
      let painted = rev;
      for (let i = 0; i < 1200; i++) {
        rev++;
        beat.changed(rev);
        painted = rev;
        run(3000, { hall: () => painted });
      }
      expect(stuck).toHaveLength(1);
    }
  });

  it('a page is never restarted more often than before, translated or not, however its reports come (100 made-up pages, 30 minutes each)', () => {
    let seed = 23;
    const random = () => {
      seed = (seed * 1_103_515_245 + 12_345) % 2 ** 31;
      return seed / 2 ** 31;
    };
    const until = 30 * 60_000;
    let before = 0;
    const totals = { untranslated: 0, translated: 0 };
    for (let page = 0; page < 100; page++) {
      // Reports every 2 s, with gaps now and then: most short, some long (a busy page), some for a minute.
      const reportsAt = new Set<number>();
      for (let t = 2000; t <= until; t += random() < 0.9 ? 2000 : 2000 * Math.ceil(random() * 30))
        reportsAt.add(t);
      const today = restartsBefore(reportsAt, until).length;
      before += today;
      for (const translated of [false, true]) {
        now = 0;
        rev = 0;
        stuck = [];
        make(translated);
        for (let t = 0; t < until; t += CHECK_EVERY_MS) {
          now += CHECK_EVERY_MS;
          if (reportsAt.has(now)) beat.report('hall', rev);
          beat.check();
        }
        expect(stuck.length).toBeLessThanOrEqual(today);
        totals[translated ? 'translated' : 'untranslated'] += stuck.length;
      }
    }
    // Not an empty proof: before, these pages were restarted, and they still are, only less often.
    expect(before).toBeGreaterThan(100);
    expect(totals.untranslated).toBeGreaterThan(0);
    expect(totals.untranslated).toBeLessThan(before);
    expect(totals.translated).toBeLessThan(totals.untranslated);
  });

  it('a truly hung page (no reports at all) is still restarted, translated or not, again after each grace while it stays hung', () => {
    for (const translated of [false, true]) {
      now = 0;
      rev = 0;
      stuck = [];
      make(translated);
      run(20_000, { hall: () => rev });
      const last = now;
      // Hung for good: its first restart comes at once after the limit, and each reload is judged again.
      const at: number[] = [];
      for (let i = 0; i < 4; i++) {
        at.push(untilStuck() - last);
        reloaded();
      }
      expect(at[0]).toBe(translated ? WARMING_STALE_MS + 1000 : REPORT_STALE_MS + 1000);
      expect(at).toHaveLength(4);
      expect(at.at(-1)).toBeLessThan(4 * 60_000);
    }
  });
});

describe('the operator is told of an output restarted again and again (a23-heartbeat)', () => {
  /** Restarted `n` times in a row, never heard from, each reloaded a second after. */
  const restartedInARow = (n: number) => {
    for (let i = 0; i < n; i++) {
      untilStuck();
      reloaded();
    }
  };

  it('each restart says which it is in a row; from the 4th the operator is told, with the count, on each restart after', () => {
    restartedInARow(3);
    expect(told).toEqual([]);
    restartedInARow(2);
    expect(stuck.map((s) => s.inARow)).toEqual([1, 2, 3, 4, 5]);
    expect(told).toEqual([
      { screenId: 'hall', restarts: 4 },
      { screenId: 'hall', restarts: 5 },
    ]);
    expect(RESTARTS_TOLD).toBe(4);
  });

  it('told, it is told no more only once it has drawn the show and kept reporting for over a minute (review S1)', () => {
    restartedInARow(4);
    rev++;
    beat.changed(rev);
    // A report behind the show (4 s after the change, not painted) is not drawing.
    run(4000, { hall: () => rev - 1 });
    // Drawing the show: one report is not enough, nor 60 s of them.
    run(2000, { hall: () => rev });
    run(RESTART_GRACE_MAX_MS - 2000, { hall: () => rev });
    expect(told).toEqual([{ screenId: 'hall', restarts: 4 }]);
    run(4000, { hall: () => rev });
    expect(told.at(-1)).toEqual({ screenId: 'hall', restarts: null });
    expect(told).toHaveLength(2);
    // Its count is kept: silent again within 5 minutes, its next restart is the 5th in a row, said at once.
    untilStuck();
    expect(stuck.at(-1)?.inARow).toBe(5);
    expect(told.at(-1)).toEqual({ screenId: 'hall', restarts: 5 });
  });

  it('a page that draws the show after each reload and then stops again stays told the whole time (review S1)', () => {
    restartedInARow(4);
    for (let i = 0; i < 3; i++) {
      // It draws for 20 s after its reload, then stops: restarted again.
      run(20_000, { hall: () => rev });
      untilStuck();
      reloaded();
    }
    expect(stuck.map((s) => s.inARow)).toEqual([1, 2, 3, 4, 5, 6, 7]);
    expect(told.map((t) => t.restarts)).toEqual([4, 5, 6, 7]);
  });

  it('told, a page that reports but has not painted its first frame (paintedRev -1) is not drawing: still told after 2 minutes of it (review R2-S1)', () => {
    restartedInARow(4);
    run(2 * 60_000, { hall: () => -1 });
    expect(told).toEqual([{ screenId: 'hall', restarts: 4 }]);
    // Nor is it judged for it, as before (why() is unchanged).
    expect(stuck).toHaveLength(4);
  });

  it('a gap in its reports longer than the limit starts its minute of drawing again (review S1)', () => {
    restartedInARow(4);
    // Inside its 60 s grace: 30 s drawing, 10 s silent, then drawing again.
    run(30_000, { hall: () => rev });
    run(10_000);
    run(40_000, { hall: () => rev });
    expect(told).toEqual([{ screenId: 'hall', restarts: 4 }]);
    run(24_000, { hall: () => rev });
    expect(told.at(-1)).toEqual({ screenId: 'hall', restarts: null });
  });

  it('while the show changes, a report that has not yet painted a change younger than 3 s still counts as drawing (review S3)', () => {
    restartedInARow(4);
    let painted = rev;
    // The show changes every 3 s and each change is painted 1 s later: always a little behind, never late.
    for (let i = 0; i < 30; i++) {
      rev++;
      beat.changed(rev);
      run(1000, { hall: () => painted });
      painted = rev;
      run(2000, { hall: () => painted });
    }
    expect(told.at(-1)).toEqual({ screenId: 'hall', restarts: null });
    expect(stuck).toHaveLength(4);
  });

  it('tried afresh (Try again, or the watchdog’s own try), its count starts again and it is told no more', () => {
    restartedInARow(4);
    beat.afresh('hall');
    expect(told.at(-1)).toEqual({ screenId: 'hall', restarts: null });
    // Its reload: the first grace, and the next restart is a first one.
    beat.opened('hall');
    const opened = now;
    expect(untilStuck() - opened).toBe(OPEN_GRACE_MS);
    expect(stuck.at(-1)?.inARow).toBe(1);
    expect(told).toHaveLength(2);
    // Tried afresh when it was never told: nothing to say.
    beat.afresh('hall');
    expect(told).toHaveLength(2);
  });

  it('its count forgotten (5 minutes with no restart) or its window closed, it is told no more', () => {
    restartedInARow(4);
    // Not judged meanwhile (its display away, say): 5 minutes on, its count is forgotten.
    judged = [];
    run(RESTARTS_FORGET_MS - 2000);
    expect(told).toHaveLength(1);
    run(2000);
    expect(told.at(-1)).toEqual({ screenId: 'hall', restarts: null });
    // Judged again from a first restart; told again only at the 4th.
    judged = ['hall'];
    beat.opened('hall');
    restartedInARow(4);
    expect(told.map((t) => t.restarts)).toEqual([4, null, 4]);
    beat.closed('hall');
    expect(told.at(-1)).toEqual({ screenId: 'hall', restarts: null });
  });
});

describe('held for the owner (QA23-HEARTBEAT-1, A): a page restarted 4 times in a row and stuck again is kept as it is', () => {
  /** Restarted `n` times in a row, never heard from, each reloaded a second after. */
  const restartedInARow = (n: number) => {
    for (let i = 0; i < n; i++) {
      untilStuck();
      reloaded();
    }
  };

  it('the 5th time it is judged stuck it is kept, not restarted, and not judged again however long it stays silent', () => {
    make(false, true);
    restartedInARow(4);
    const fourth = now;
    // Its reload's 60 s of grace, and stuck again: kept.
    run(RESTART_GRACE_MAX_MS);
    expect(stuck).toHaveLength(4);
    expect(kept).toEqual([
      { screenId: 'hall', reason: 'no report for 60 s', restarts: 4, at: fourth + 60_000 },
    ]);
    run(20 * 60_000);
    expect(stuck).toHaveLength(4);
    expect(kept).toHaveLength(1);
    // The operator was told at the 4th restart, and still is.
    expect(told).toEqual([{ screenId: 'hall', restarts: 4 }]);
  });

  it('kept, it is back by itself at its first report drawing the show, with no reload; a report a change behind is not drawing', () => {
    make(false, true);
    restartedInARow(4);
    run(RESTART_GRACE_MAX_MS);
    expect(kept).toHaveLength(1);
    // A slow page catching up: a report 4 s after a change it has not painted, then one having painted it.
    rev++;
    beat.changed(rev);
    run(4000);
    beat.report('hall', rev - 1);
    expect(back).toEqual([]);
    run(1000);
    beat.report('hall', rev);
    expect(back).toEqual([{ screenId: 'hall', at: now }]);
    // Still said to keep restarting until it has drawn the show for over a minute (review S1).
    run(RESTART_GRACE_MAX_MS - 2000, { hall: () => rev });
    expect(told).toEqual([{ screenId: 'hall', restarts: 4 }]);
    run(4000, { hall: () => rev });
    expect(told.at(-1)).toEqual({ screenId: 'hall', restarts: null });
    expect(stuck).toHaveLength(4);
    expect(kept).toHaveLength(1);
  });

  it('only a page that has not drawn the show since its last restart is kept: one that drew and then stopped is restarted (review SA1)', () => {
    make(false, true);
    restartedInARow(4);
    // Its reload draws the show for 10 s, then stops: restarted, the 5th in a row, not kept.
    run(10_000, { hall: () => rev });
    untilStuck();
    expect(stuck.at(-1)?.inARow).toBe(5);
    expect(kept).toEqual([]);
    // That reload never draws: kept.
    reloaded();
    run(RESTART_GRACE_MAX_MS);
    expect(kept.map((k) => k.restarts)).toEqual([5]);
    expect(stuck).toHaveLength(5);
    // Kept and back by itself, then stopped again: it drew since its last restart, so it is restarted again.
    beat.report('hall', rev);
    expect(back).toHaveLength(1);
    untilStuck();
    expect(stuck.at(-1)?.inARow).toBe(6);
    expect(kept).toHaveLength(1);
  });

  it('kept, reports before its first frame (paintedRev -1) are not drawing: never back for 2 minutes of them, so the watchdog’s try still comes (review R2-MA1)', () => {
    make(false, true);
    restartedInARow(4);
    run(RESTART_GRACE_MAX_MS);
    expect(kept).toHaveLength(1);
    run(2 * 60_000, { hall: () => -1 });
    expect(back).toEqual([]);
    expect(told).toEqual([{ screenId: 'hall', restarts: 4 }]);
    expect(stuck).toHaveLength(4);
  });

  it('restarted 4 times in a row, a report or two before its first frame then silence: kept, not restarted (review R2-MA1)', () => {
    make(false, true);
    restartedInARow(4);
    run(4000, { hall: () => -1 });
    run(RESTART_GRACE_MAX_MS);
    expect(stuck).toHaveLength(4);
    expect(kept.map((k) => k.restarts)).toEqual([4]);
  });

  it('a stall of the main process does not forget that a page drew the show (review SA1)', () => {
    make(false, true);
    restartedInARow(4);
    run(10_000, { hall: () => rev });
    // Ten seconds with no check at all (a stall), then it stops: restarted, not kept.
    now += 10_000;
    beat.check();
    untilStuck();
    expect(stuck.at(-1)?.inARow).toBe(5);
    expect(kept).toEqual([]);
  });

  it('tried afresh (Try again, or the watchdog’s own try 2 minutes on), it is judged from the first grace and restarted as before', () => {
    make(false, true);
    restartedInARow(4);
    run(RESTART_GRACE_MAX_MS);
    beat.afresh('hall');
    beat.opened('hall');
    const opened = now;
    expect(untilStuck() - opened).toBe(OPEN_GRACE_MS);
    expect(stuck.at(-1)?.inARow).toBe(1);
    expect(kept).toHaveLength(1);
    expect(back).toEqual([]);
  });

  it('a kept page whose window closes is forgotten: one made again starts afresh', () => {
    make(false, true);
    restartedInARow(4);
    run(RESTART_GRACE_MAX_MS);
    beat.closed('hall');
    beat.opened('hall');
    const opened = now;
    expect(untilStuck() - opened).toBe(OPEN_GRACE_MS);
    expect(stuck.at(-1)?.inARow).toBe(1);
  });

  it('without it (the owner’s B or C), the 5th time is a restart as before, and so is every one after', () => {
    restartedInARow(6);
    expect(stuck.map((s) => s.inARow)).toEqual([1, 2, 3, 4, 5, 6]);
    expect(kept).toEqual([]);
  });
});

describe('the e2e tests’ shorter limits (DRASHTI_TEST_HEARTBEAT_FAST, never when packaged; review SA4)', () => {
  it('the graces are 3 s, then 6 s: a page never heard from is restarted at its 6 s limit after each reload', () => {
    expect(graceAfter(0, 3000, 6000)).toBe(3000);
    expect(graceAfter(1, 3000, 6000)).toBe(6000);
    expect(graceAfter(3, 3000, 6000)).toBe(6000);
    expect(graceAfter(3)).toBe(RESTART_GRACE_MAX_MS);
    make(false, false, { openMs: 3000, maxMs: 6000 });
    const after: number[] = [];
    let openedAt = now;
    for (let i = 0; i < 4; i++) {
      after.push(untilStuck() - openedAt);
      reloaded();
      openedAt = now;
    }
    expect(after).toEqual([7000, 7000, 7000, 7000]);
  });
});

// a-watchdog (alpha.27 A; the F2 face, Release gate's late Mac jobs): an output whose video had no first frame 2 s after
// it went up (media:no-frame-yet) did not paint the next change, its page running ("at check"). It was restarted 3-4 s
// after that change, and the reloaded page drew nothing for 8 s more, its first paint 12-14 s after the change: the
// restart showed nothing sooner.
describe('a page that said its video had no first frame yet gets 15 s to paint a change, not 3 s (a-watchdog)', () => {
  it('the limits: 15 s after the change, the open grace; the page’s word counts for 20 s', () => {
    expect(BEHIND_STARTING_MS).toBe(15_000);
    expect(BEHIND_STARTING_MS).toBe(OPEN_GRACE_MS);
    expect(STARTING_HEARD_MS).toBe(20_000);
    expect(BEHIND_STARTING_MS).toBeGreaterThan(BEHIND_MS);
  });

  it('(a) it said so, then reports a change unpainted: not stuck 3 to 14 s after the change; stuck at 15 s, in today’s words', () => {
    run(20_000, { hall: () => rev });
    const frozen = rev;
    // As on the gate's Mac: its video went up and was painted; 2 s on, no first frame; then the next change.
    beat.starting('hall');
    run(1000, { hall: () => frozen });
    rev++;
    beat.changed(rev);
    const changedAt = now;
    // Reports 1, 3, 5 … 13 s after the change: a page without its word is restarted at the one 3 s after.
    run(BEHIND_STARTING_MS - 1000, { hall: () => frozen });
    expect(stuck).toEqual([]);
    run(1000, { hall: () => frozen });
    expect(stuck).toEqual([
      {
        screenId: 'hall',
        reason: `painted revision ${String(frozen)} of ${String(rev)}, 15 s after the change`,
        at: changedAt + BEHIND_STARTING_MS,
        inARow: 1,
      },
    ]);
  });

  it('(a) it paints the change in time (14 s after it): never stuck, and later changes are judged at 3 s again once its word is 20 s old', () => {
    run(20_000, { hall: () => rev });
    let painted = rev;
    beat.starting('hall');
    const saidAt = now;
    run(1000, { hall: () => painted });
    rev++;
    beat.changed(rev);
    run(BEHIND_STARTING_MS - 1000, { hall: () => painted });
    painted = rev;
    run(STARTING_HEARD_MS, { hall: () => painted });
    expect(stuck).toEqual([]);
    expect(now - saidAt).toBeGreaterThan(STARTING_HEARD_MS);
    const frozen = rev;
    rev++;
    beat.changed(rev);
    const changedAt = now;
    expect(untilStuck(60_000, { hall: () => frozen })).toBe(changedAt + BEHIND_MS);
  });

  it('(a) it paints a change after its word: the word counts no more, and a change it then does not paint is restarted at 3 s, as today (review11 W62)', () => {
    run(20_000, { hall: () => rev });
    // Its word, said with the show's revision painted (as on the gate's Mac): painting that revision is not drawing again.
    beat.starting('hall');
    const saidAt = now;
    let painted = rev;
    run(1000, { hall: () => painted });
    rev++;
    beat.changed(rev);
    run(4000, { hall: () => painted });
    expect(stuck).toEqual([]);
    // It paints that change 5 s after its word: drawing again.
    painted = rev;
    run(6000, { hall: () => painted });
    const frozen = rev;
    rev++;
    beat.changed(rev);
    const changedAt = now;
    // Still within its word's 20 s, even past 3 s after this change.
    expect(changedAt + BEHIND_MS - saidAt).toBeLessThan(STARTING_HEARD_MS);
    expect(untilStuck(60_000, { hall: () => frozen })).toBe(changedAt + BEHIND_MS);
    expect(stuck[0]?.reason).toBe(
      `painted revision ${String(frozen)} of ${String(rev)}, 3 s after the change`,
    );
  });

  it('(b) its word 20 s old or older counts no more: a change unpainted then is restarted at 3 s, as today', () => {
    run(20_000, { hall: () => rev });
    beat.starting('hall');
    run(STARTING_HEARD_MS + 1000, { hall: () => rev });
    const frozen = rev;
    rev++;
    beat.changed(rev);
    const changedAt = now;
    expect(untilStuck(60_000, { hall: () => frozen })).toBe(changedAt + BEHIND_MS);
    expect(stuck[0]?.reason).toBe(
      `painted revision ${String(frozen)} of ${String(rev)}, 3 s after the change`,
    );
  });

  it('(b) its word runs out while it is behind: restarted as its 20 s end, never later than 15 s after the change', () => {
    run(20_000, { hall: () => rev });
    beat.starting('hall');
    const saidAt = now;
    // The change 11 s after its word: 15 s would be 26 s after the word, past the word's 20 s.
    run(11_000, { hall: () => rev });
    const frozen = rev;
    rev++;
    beat.changed(rev);
    const changedAt = now;
    const at = untilStuck(60_000, { hall: () => frozen });
    expect(at).toBe(saidAt + STARTING_HEARD_MS);
    expect(at - changedAt).toBeLessThan(BEHIND_STARTING_MS);
    expect(stuck[0]?.reason).toBe(
      `painted revision ${String(frozen)} of ${String(rev)}, 9 s after the change`,
    );
  });

  it('(b) a page said so again and again: still restarted 15 s after the first change it did not paint', () => {
    run(20_000, { hall: () => rev });
    const frozen = rev;
    beat.starting('hall');
    run(1000, { hall: () => frozen });
    rev++;
    beat.changed(rev);
    const changedAt = now;
    for (let i = 0; i < 20 && stuck.length === 0; i++) {
      beat.starting('hall');
      rev++;
      beat.changed(rev);
      run(1000, { hall: () => frozen });
    }
    expect(stuck.map((s) => s.at)).toEqual([changedAt + BEHIND_STARTING_MS]);
  });

  it('(c) silent while its video starts (its page not running): stuck 6 s after its last report, as today', () => {
    run(20_000, { hall: () => rev });
    const lastReportAt = now;
    beat.starting('hall');
    rev++;
    beat.changed(rev);
    const at = untilStuck(60_000);
    expect(at).toBe(lastReportAt + REPORT_STALE_MS + 1000);
    expect(stuck[0]?.reason).toBe('no report for 7 s');
  });

  it('(d) one screen’s word is its own: another screen not painting is restarted at 3 s, as today', () => {
    judged = ['hall', 'side'];
    beat.opened('side');
    run(20_000, { hall: () => rev, side: () => rev });
    const frozen = rev;
    beat.starting('hall');
    run(1000, { hall: () => frozen, side: () => frozen });
    rev++;
    beat.changed(rev);
    const changedAt = now;
    run(BEHIND_STARTING_MS, { hall: () => frozen, side: () => frozen });
    expect(stuck.map((s) => [s.screenId, s.at - changedAt])).toEqual([
      ['side', BEHIND_MS],
      ['hall', BEHIND_STARTING_MS],
    ]);
  });

  it('(d) a word from before its page loaded again counts no more: the new page is judged at 3 s, as today', () => {
    run(20_000, { hall: () => rev });
    beat.starting('hall');
    const saidAt = now;
    // Its page loads again (the watchdog's reload, or a crash), 2 s on; it paints, then stops as its grace ends.
    run(2000, { hall: () => rev });
    beat.opened('hall');
    run(OPEN_GRACE_MS - 3000, { hall: () => rev });
    const frozen = rev;
    run(1000, { hall: () => frozen });
    rev++;
    beat.changed(rev);
    const changedAt = now;
    // Judged 3 s after the change, while the old page's word is not yet 20 s old.
    expect(changedAt + BEHIND_MS - saidAt).toBeLessThan(STARTING_HEARD_MS);
    expect(untilStuck(60_000, { hall: () => frozen })).toBe(changedAt + BEHIND_MS);
  });

  it('(e) still warming up its GPU, with its word: never judged behind, and silent for 30 s it is stuck, as today', () => {
    run(OPEN_GRACE_MS, { hall: () => 0 }, true);
    beat.starting('hall');
    for (let i = 0; i < 40; i++) {
      rev++;
      beat.changed(rev);
      run(1000, { hall: () => 0 }, true);
    }
    expect(stuck).toEqual([]);
    beat.starting('hall');
    for (let i = 0; i < 4; i++) {
      run(10_000);
      beat.report('hall', 0, true);
    }
    expect(stuck).toEqual([]);
    run(WARMING_STALE_MS + 1000);
    expect(stuck.map((s) => s.reason)).toEqual([expect.stringMatching(/^no report for 3\d s$/u)]);
  });

  it('(f) a word Main refuses (not a screen, not a video, or the video no longer up) opens no 15 s: index.ts tells the heartbeat only past every refusal', () => {
    const index = readFileSync(join(__dirname, '..', '..', 'index.ts'), 'utf8');
    const from = index.indexOf('handle(IPC.media.noFrameYet,');
    const to = index.indexOf('handle(IPC.media.playsHere,');
    expect(from).toBeGreaterThan(0);
    expect(to).toBeGreaterThan(from);
    const handler = index.slice(from, to);
    // Told once, right after the last refusal (the video no longer up), never before one.
    expect(handler).toMatch(
      /\n\s+if \(file\?\.kind !== 'video' \|\| !stillUp\(engine\.drawn, mediaId, startedAt\)\) return null;\n\s+heartbeat\.starting\(screenId\);\n/u,
    );
    expect(handler.split('return null;').slice(0, 3).join('')).not.toContain('heartbeat.starting(');
    expect(index.split('heartbeat.starting(').length).toBe(2);
    // Without the word (refused), a page not painting is restarted at 3 s, as today.
    run(20_000, { hall: () => rev });
    const frozen = rev;
    run(1000, { hall: () => frozen });
    rev++;
    beat.changed(rev);
    const changedAt = now;
    expect(untilStuck(60_000, { hall: () => frozen })).toBe(changedAt + BEHIND_MS);
  });
});

/** A video as a page reports it (a-heartlog). */
function video(readyState: number, paused: boolean, at: number, decoded: number): ReportedVideo {
  return { readyState, paused, at, decoded };
}

describe('measuring only (a-heartlog; macp9: an output stopped drawing as its video started on CI’s late Mac): a page found behind its show is said once, as that ends', () => {
  it('found behind and restarted: one line after the restart, with how long, the revisions, and its videos when found and at the end', () => {
    run(20_000, { hall: () => rev });
    const frozen = rev;
    rev++;
    beat.changed(rev);
    const changedAt = now;
    // The video goes up on it and is still starting; its page stops drawing.
    videos = [video(1, true, 0, 0)];
    run(2000, { hall: () => frozen });
    videos = [video(2, false, 0.4, 3)];
    run(2000, { hall: () => frozen });
    expect(stuck).toHaveLength(1);
    expect(said).toHaveLength(1);
    expect(said[0]?.screenId).toBe('hall');
    expect(said[0]?.at).toBe(stuck[0]?.at);
    expect(said[0]?.words).toBe(
      `was behind its show for ${((now - changedAt) / 1000).toFixed(1)} s, then restarted (found 4.0 s after the change, painted revision ${String(frozen)} of ${String(rev)}). ` +
        'Its videos when found: ready state 2, playing at 0.4 s, first frame, 3 decoded. ' +
        'At the end: ready state 2, playing at 0.4 s, first frame, 3 decoded.',
    );
  });

  it('the restarts, and what the operator is told, come exactly as without measuring, report for report (the same made-up pages, measured and not; review12 nit)', () => {
    const pages = (measures: boolean) => {
      now = 0;
      rev = 0;
      stuck = [];
      told = [];
      kept = [];
      back = [];
      said = [];
      make(false, true, undefined, measures);
      let seed = 7;
      const random = () => {
        seed = (seed * 1103515245 + 12345) % 2147483648;
        return seed / 2147483648;
      };
      let painted = 0;
      let stopFor = 0;
      for (let s = 0; s < 1200; s++) {
        if (random() < 0.3) {
          rev++;
          beat.changed(rev);
        }
        // Mostly drawing; now and then it stops drawing for 1 to 12 s, or a report does not come.
        if (stopFor === 0 && random() < 0.04) stopFor = 1 + Math.floor(random() * 12);
        if (stopFor > 0) stopFor--;
        else painted = rev;
        videos = random() < 0.5 ? [video(Math.floor(random() * 5), random() < 0.5, s / 10, s)] : null;
        if (random() < 0.9) run(1000, { hall: () => painted });
        else run(1000);
        if (stuck.length > 0 && stuck[stuck.length - 1]?.at === now) {
          run(1000);
          beat.opened('hall');
        }
      }
      return { stuck: [...stuck], told: [...told], kept: [...kept], back: [...back], said: said.length };
    };
    const measured = pages(true);
    const not = pages(false);
    expect(measured.stuck.length).toBeGreaterThan(0);
    expect(measured.told.length).toBeGreaterThan(0);
    expect(measured.said).toBeGreaterThan(0);
    expect(not.said).toBe(0);
    expect(measured.stuck).toEqual(not.stuck);
    expect(measured.told).toEqual(not.told);
    expect(measured.kept).toEqual(not.kept);
    expect(measured.back).toEqual(not.back);
  });

  it('behind within its grace and drawing again by itself: never restarted, one line saying so at its next report, however many reports it was behind', () => {
    rev++;
    beat.changed(rev);
    run(2000, { hall: () => rev });
    const frozen = rev;
    rev++;
    beat.changed(rev);
    const changedAt = now;
    videos = [video(0, true, 0, 0), video(4, false, 12.3, 370)];
    run(10_000, { hall: () => frozen });
    expect(said).toEqual([]);
    videos = [video(4, false, 2.5, 60), video(4, false, 22.3, 670)];
    run(2000, { hall: () => rev });
    expect(stuck).toEqual([]);
    expect(said).toHaveLength(1);
    expect(said[0]?.words).toBe(
      `was behind its show for ${((now - changedAt) / 1000).toFixed(1)} s, then drew again by itself, seen at its next report (found 4.0 s after the change, painted revision ${String(frozen)} of ${String(rev)}). ` +
        'Its videos when found: ready state 0, paused at 0 s, no first frame, 0 decoded | ready state 4, playing at 12.3 s, first frame, 370 decoded. ' +
        'At the end: ready state 4, playing at 2.5 s, first frame, 60 decoded | ready state 4, playing at 22.3 s, first frame, 670 decoded.',
    );
    // Drawing on: nothing more is said.
    run(20_000, { hall: () => rev });
    expect(said).toHaveLength(1);
  });

  it('a page always in time, or a change younger than 3 s at a report, is never said to be behind', () => {
    let painted = rev;
    for (let s = 0; s < 300; s++) {
      rev += 10;
      painted = rev - 1;
      if (s % 5 === 0) {
        rev++;
        beat.changed(rev);
      }
      run(1000, { hall: () => painted });
    }
    expect(stuck).toEqual([]);
    expect(said).toEqual([]);
  });

  it('a page still warming up, or before its first frame (-1), is never said to be behind', () => {
    for (let i = 0; i < 10; i++) {
      rev++;
      beat.changed(rev);
      run(1000, { hall: () => 0 }, true);
    }
    for (let i = 0; i < 10; i++) {
      rev++;
      beat.changed(rev);
      run(2000, { hall: () => -1 });
    }
    expect(said).toEqual([]);
  });

  it('videos not known (a node’s output, or a page from before): said so; a page with none: said so', () => {
    run(20_000, { hall: () => rev });
    const frozen = rev;
    rev++;
    beat.changed(rev);
    run(4000, { hall: () => frozen });
    expect(said[0]?.words).toMatch(/\. Its videos when found: not known\. At the end: not known\.$/u);
    run(1000);
    beat.opened('hall');
    run(20_000, { hall: () => rev });
    const again = rev;
    rev++;
    beat.changed(rev);
    videos = [];
    run(4000, { hall: () => again });
    beat.closed('hall');
    expect(said).toHaveLength(2);
    expect(said[1]?.words).toMatch(/\. Its videos when found: none\. At the end: none\.$/u);
  });

  it('its page loaded again or its window closed while behind: said so, once', () => {
    rev++;
    beat.changed(rev);
    run(2000, { hall: () => rev });
    let frozen = rev;
    rev++;
    beat.changed(rev);
    run(4000, { hall: () => frozen });
    beat.opened('hall');
    expect(said).toHaveLength(1);
    expect(said[0]?.words).toMatch(/^was behind its show for \d+\.\d s, then its page loaded again \(/u);
    run(2000, { hall: () => rev });
    frozen = rev;
    rev++;
    beat.changed(rev);
    run(4000, { hall: () => frozen });
    beat.closed('hall');
    beat.closed('hall');
    expect(said).toHaveLength(2);
    expect(said[1]?.words).toMatch(/^was behind its show for \d+\.\d s, then its window closed \(/u);
  });

  it('a stall of the main process neither ends nor starts it: said once, as the page draws again', () => {
    rev++;
    beat.changed(rev);
    run(2000, { hall: () => rev });
    const frozen = rev;
    rev++;
    beat.changed(rev);
    run(4000, { hall: () => frozen });
    now += 10_000;
    beat.check();
    run(4000, { hall: () => frozen });
    expect(said).toEqual([]);
    run(2000, { hall: () => rev });
    expect(stuck).toEqual([]);
    expect(said).toHaveLength(1);
    expect(said[0]?.words).toMatch(/^was behind its show for \d+\.\d s, then drew again by itself/u);
  });

  it('kept as it is (QA23-HEARTBEAT-1, A), its time behind goes on: said once, as it draws again by itself', () => {
    make(false, true);
    rev = 5;
    beat.changed(rev);
    // After each reload its page reports only revision 0 painted: behind at once, and restarted each time.
    for (let i = 0; i < RESTARTS_TOLD; i++) {
      untilStuck(10 * 60_000, { hall: () => 0 });
      reloaded();
    }
    expect(said).toHaveLength(RESTARTS_TOLD);
    for (const s of said) expect(s.words).toMatch(/, then restarted \(/u);
    said = [];
    run(RESTART_GRACE_MAX_MS + 10_000, { hall: () => 0 });
    expect(kept).toHaveLength(1);
    expect(said).toEqual([]);
    run(2000, { hall: () => rev });
    expect(back).toHaveLength(1);
    expect(said).toHaveLength(1);
    expect(said[0]?.words).toMatch(/^was behind its show for \d+\.\d s, then drew again by itself/u);
  });

  it('a page’s videos are checked (a page is never trusted): at most 4, each exactly its four numbers in range; anything else is not known', () => {
    expect(videosIn([{ readyState: 4, paused: false, at: 1.5, decoded: 30 }])).toEqual([
      video(4, false, 1.5, 30),
    ]);
    expect(videosIn([])).toEqual([]);
    for (const bad of [
      undefined,
      null,
      'videos',
      {},
      [null],
      [{ readyState: 5, paused: false, at: 0, decoded: 0 }],
      [{ readyState: 1.5, paused: false, at: 0, decoded: 0 }],
      [{ readyState: 1, paused: 'no', at: 0, decoded: 0 }],
      [{ readyState: 1, paused: false, at: -1, decoded: 0 }],
      [{ readyState: 1, paused: false, at: Number.NaN, decoded: 0 }],
      [{ readyState: 1, paused: false, at: 0, decoded: -1 }],
      [{ readyState: 1, paused: false, at: 0, decoded: 0, src: 'file:///a.mp4' }],
      [{ readyState: 1, paused: false, at: 0 }],
      Array.from({ length: 5 }, () => ({ readyState: 1, paused: false, at: 0, decoded: 0 })),
    ])
      expect(videosIn(bad)).toBeNull();
  });
});

/*
 * The owner's ruling (10 Dec 2026, after CI's Mac in trial7, run 48409565121, Mac part 3): a hall screen whose video
 * reports healthy (ready, playing, frames decoded) is restarted only after it stays stuck through two checks, about
 * 6 s, not 3 s; a crashed or unresponsive screen still restarts at once. On CI the app logged "Output 'Extra display 1'
 * is stuck (painted revision 6 of 7, 3 s after the change): restarting it" while its video was ready state 4, playing
 * at 5.5 s, first frame, 140 decoded: a 3.3 s pause in its painting on a loaded Mac VM blinked the hall.
 */
describe('a page whose videos are healthy gets a second check before it is restarted (the owner, 10 Dec 2026)', () => {
  /** Its one video, as CI's hall said it: ready state 4, playing, 50 more frames decoded at each report (25 a second). */
  let decoded = 0;
  function healthy(): ReportedVideo[] {
    decoded += 50;
    return [video(4, false, decoded / 25, decoded)];
  }
  /** Time passes a second at a time; before each report its videos are `next()` (healthy by default). */
  function playing(ms: number, painted: () => number, next: () => ReportedVideo[] | null = healthy) {
    for (let t = 0; t < ms; t += CHECK_EVERY_MS) {
      if ((now + CHECK_EVERY_MS) % 2000 === 0) videos = next();
      run(CHECK_EVERY_MS, { hall: painted });
    }
  }
  /** CI's hall: revision 6 painted, its video playing; then the 7th, just after a report, which it does not paint. */
  function frozenAtSix(next: () => ReportedVideo[] | null = healthy): number {
    decoded = 0;
    rev = 6;
    beat.changed(rev);
    playing(21_000, () => rev, next);
    rev = 7;
    beat.changed(rev);
    return now;
  }

  it('RED (CI’s Mac, trial7): painted revision 6 of 7, its video ready, playing and decoding: not restarted at the report 3 s after the change; restarted at the next, 5 s after it', () => {
    const changedAt = frozenAtSix();
    // Reports 1, 3 and 5 s after the change. Today: restarted at the one 3 s after it.
    playing(4000, () => 6);
    expect(stuck).toEqual([]);
    playing(1000, () => 6);
    expect(stuck).toEqual([
      {
        screenId: 'hall',
        reason: 'painted revision 6 of 7, 5 s after the change',
        at: changedAt + 5000,
        inARow: 1,
      },
    ]);
  });

  it('RED: a hall that pauses its painting 3.3 s and then paints the change (CI’s case, caught up) is never restarted', () => {
    frozenAtSix();
    playing(4000, () => 6);
    playing(60_000, () => rev);
    expect(stuck).toEqual([]);
  });

  it('RED: found behind with its video healthy, then silent (its page no longer answering): restarted when its next report is 3 s late, 6 s after the change, not at the 6 s silence limit', () => {
    const changedAt = frozenAtSix();
    playing(3000, () => 6);
    expect(stuck).toEqual([]);
    // No report after the one 3 s after the change.
    expect(untilStuck(30_000)).toBe(changedAt + 6000);
    expect(stuck.map((s) => s.reason)).toEqual(['painted revision 6 of 7, 3 s after the change']);
  });

  it('its video not healthy at the report that finds it behind: restarted there, 3 s after the change, as today', () => {
    const cases: [string, () => ReportedVideo[] | null][] = [
      ['videos not known', () => null],
      ['no video', () => []],
      ['paused', () => [video(4, true, 5.5, 140)]],
      ['ready state 2 (a frame, no more yet)', () => [video(2, false, 5.5, (decoded += 50))]],
      ['no first frame', () => [video(1, false, 0, 0)]],
      ['decoding nothing more since its last report', () => [video(4, false, 5.5, 140)]],
      ['one of two videos paused', () => [video(4, false, 5.5, (decoded += 50)), video(4, true, 2, 60)]],
    ];
    for (const [what, next] of cases) {
      now = 0;
      stuck = [];
      videos = null;
      make();
      const changedAt = frozenAtSix(next);
      while (stuck.length === 0 && now < changedAt + 30_000) playing(CHECK_EVERY_MS, () => 6, next);
      expect(
        stuck.map((s) => ({ at: s.at, reason: s.reason })),
        what,
      ).toEqual([{ at: changedAt + 3000, reason: 'painted revision 6 of 7, 3 s after the change' }]);
    }
  });

  it('its videos healthy at the first check and not at the second: restarted at the second, as stuck through both', () => {
    const changedAt = frozenAtSix();
    playing(4000, () => 6);
    expect(stuck).toEqual([]);
    playing(
      1000,
      () => 6,
      () => [video(4, true, 5.5, decoded)],
    );
    expect(stuck.map((s) => ({ at: s.at, reason: s.reason }))).toEqual([
      { at: changedAt + 5000, reason: 'painted revision 6 of 7, 5 s after the change' },
    ]);
  });

  it('silent from the start (its page not running): stuck 6 s after its last report, with healthy videos as without', () => {
    frozenAtSix();
    const lastReport = now - 1000;
    expect(untilStuck(30_000)).toBe(lastReport + REPORT_STALE_MS + 1000);
    expect(stuck[0]?.reason).toMatch(/^no report for 7 s$/u);
  });

  it('its word that its video had no first frame yet (a-watchdog) still gives 15 s, and no more: a second check is for the 3 s limit only', () => {
    const changedAt = frozenAtSix();
    // Its word with revision 7 the show's (as on the gate's Mac), its video healthy all along.
    beat.starting('hall');
    while (stuck.length === 0 && now < changedAt + 60_000) playing(CHECK_EVERY_MS, () => 6);
    expect(stuck.map((s) => ({ at: s.at, reason: s.reason }))).toEqual([
      { at: changedAt + BEHIND_STARTING_MS, reason: 'painted revision 6 of 7, 15 s after the change' },
    ]);
  });

  it('a change painted between the two checks starts afresh: a later change unpainted is judged from its own first check', () => {
    frozenAtSix();
    playing(4000, () => 6);
    playing(2000, () => rev);
    const frozen = rev;
    rev = 8;
    beat.changed(rev);
    const changedAt = now;
    playing(4000, () => frozen);
    expect(stuck).toEqual([]);
    playing(2000, () => frozen);
    expect(stuck.map((s) => s.at)).toEqual([changedAt + 5000]);
  });
});

describe('an output warming up on a slow computer is not restarted for it (sc-warm; GitHub’s Mac, run 49657544787)', () => {
  /*
   * There a hall screen's warm-up held its page's main thread for 6-15 s. A node's outputs were judged at the 6 s limit
   * (its report path left out the page's word that it was warming), and an output that had sent no report yet at the
   * 15 s grace (Main's own, its warm-up begun before its first report) was restarted then: killed, loaded again, and
   * warming up again. An output Main has decided warms up is judged as warming until it says otherwise; a page that says
   * it is warming is judged so on a node as on Main; and a page hung for good is still restarted past 30 s.
   */
  const withWarmUps = (warms: boolean) => {
    beat = new OutputHeartbeat({
      now: () => now,
      engineRev: () => rev,
      judged: () => judged,
      stuck: (screenId, reason, inARow) => stuck.push({ screenId, reason, at: now, inARow }),
      warmsUp: () => warms,
    });
    beat.opened('hall');
  };

  it('an output Main decided warms up, never heard from, is not restarted at the 15 s grace, only past 30 s', () => {
    withWarmUps(true);
    const opened = now;
    run(25_000);
    expect(stuck).toEqual([]);
    expect(untilStuck() - opened).toBe(WARMING_STALE_MS + 1000);
    expect(stuck.map((s) => s.reason)).toEqual(['no report for 31 s']);
  });

  it('its first report says how it is: a page that says it no longer warms up is judged at 6 s again', () => {
    withWarmUps(true);
    run(20_000, { hall: () => rev });
    const last = now;
    expect(untilStuck() - last).toBe(REPORT_STALE_MS + 1000);
    expect(stuck.map((s) => s.reason)).toEqual(['no report for 7 s']);
  });

  it('an output that skips its warm-up (no graphics chip), never heard from, is restarted at the 15 s grace as before', () => {
    withWarmUps(false);
    const opened = now;
    expect(untilStuck() - opened).toBe(OPEN_GRACE_MS);
    expect(stuck.map((s) => s.reason)).toEqual(['no report for 15 s']);
  });

  it('loaded again once it has reported, it is judged as before: a page loaded again draws the show at once and says so', () => {
    withWarmUps(true);
    run(20_000, { hall: () => rev });
    beat.opened('hall');
    const opened = now;
    expect(untilStuck() - opened).toBe(OPEN_GRACE_MS);
    expect(stuck.map((s) => s.reason)).toEqual(['no report for 15 s']);
  });

  it('loaded again before it ever reported (it crashed as it warmed up), it is judged as warming still', () => {
    withWarmUps(true);
    run(10_000);
    beat.opened('hall');
    const opened = now;
    run(25_000);
    expect(stuck).toEqual([]);
    expect(untilStuck() - opened).toBe(WARMING_STALE_MS + 1000);
  });

  it('a window made again for the screen starts afresh: judged as warming until a page of it reports', () => {
    withWarmUps(true);
    run(20_000, { hall: () => rev });
    beat.closed('hall');
    beat.opened('hall');
    const opened = now;
    run(25_000);
    expect(stuck).toEqual([]);
    expect(untilStuck() - opened).toBe(WARMING_STALE_MS + 1000);
  });

  it('a page’s report as Main and a node hear it: one that says it is warming is not restarted 6 s after it, only past 30 s', () => {
    make();
    run(4000);
    hearReport(beat, 'hall', { paintedRev: -1, warming: true });
    const last = now;
    run(25_000);
    expect(stuck).toEqual([]);
    expect(untilStuck() - last).toBe(WARMING_STALE_MS + 1000);
    // Its word and its videos go with it, read as Main's own path has always read them; anything else is not known.
    const heard: unknown[][] = [];
    const fake = { report: (...args: unknown[]) => heard.push(args) };
    const playing = { readyState: 4, paused: false, at: 1, decoded: 30 };
    hearReport(fake, 'hall', { paintedRev: 3, warming: true, videos: [playing] });
    hearReport(fake, 'hall', { paintedRev: 4, warming: 'yes', videos: 'none' });
    expect(heard).toEqual([
      ['hall', 3, true, [playing]],
      ['hall', 4, false, null],
    ]);
  });

  it('Main and a node both hear each page’s report through hearReport (a node left out its word that it was warming)', () => {
    const node = readFileSync(join(__dirname, '..', '..', 'node-mode', 'node-app.ts'), 'utf8');
    const index = readFileSync(join(__dirname, '..', '..', 'index.ts'), 'utf8');
    for (const [name, source] of [
      ['node-app.ts', node],
      ['index.ts', index],
    ] as const) {
      expect(source.split('heartbeat.report(').length, `${name}: heartbeat.report( called directly`).toBe(1);
      expect(source, `${name}: hearReport(heartbeat, screenId, r)`).toContain(
        'hearReport(heartbeat, screenId, r)',
      );
    }
  });

  it('Main and a node each tell the heartbeat whether their outputs warm up', () => {
    const node = readFileSync(join(__dirname, '..', '..', 'node-mode', 'node-app.ts'), 'utf8');
    const index = readFileSync(join(__dirname, '..', '..', 'index.ts'), 'utf8');
    expect(index).toMatch(
      /new OutputHeartbeat\(\{[\s\S]{0,4000}?\n\s+warmsUp: \(\) => !warmUps\.drawsWithoutChip\(\),/u,
    );
    expect(node).toMatch(
      /new OutputHeartbeat\(\{[\s\S]{0,4000}?\n\s+warmsUp: \(\) => !deps\.warmUps\.drawsWithoutChip\(\),/u,
    );
  });
});

describe('a change made while a page warmed up is judged from its first report that it no longer warms (sc-warm; GitHub’s Mac, run 49657544787)', () => {
  /*
   * There screen-languages' Extra display 2 warmed up 9.3 s and settled, two other outputs warming up beside it on the
   * slow GPU; the show changed meanwhile. Its first frame came 0.3 s before its next report, and that report was 5.3 s
   * after a change made while it warmed: found behind its show, restarted, killed and loaded again. A change made while
   * a page warms starts its 3 s at the page's first report that it no longer warms; a page that then does not paint it is
   * still restarted 3 s on; a change made after is judged as before.
   */
  /** Warming past the grace (reports at 2 s, 4 s ... 24 s), the show changing at 16 s: then its first report not warming. */
  function changedWhileWarming(): { changed: number; warmed: number } {
    run(16_000, { hall: () => 0 }, true);
    rev++;
    beat.changed(rev);
    const changed = now;
    run(8_000, { hall: () => 0 }, true);
    run(2_000, { hall: () => 0 });
    return { changed, warmed: now };
  }

  it('its first report not warming, 10 s after the change, is not behind; painted 2 s on, it is never restarted', () => {
    const { changed, warmed } = changedWhileWarming();
    expect(warmed - changed).toBe(10_000);
    expect(stuck).toEqual([]);
    run(30_000, { hall: () => rev });
    expect(stuck).toEqual([]);
    expect(said).toEqual([]);
  });

  it('a page that then does not paint it is restarted 3 s after that report (its next report past it)', () => {
    const { warmed } = changedWhileWarming();
    expect(untilStuck(20_000, { hall: () => 0 }) - warmed).toBe(4000);
    expect(stuck.map((s) => s.reason)).toEqual(['painted revision 0 of 1, 4 s after the change']);
  });

  it('a change made after it warmed up is judged as before: restarted at its first report 3 s or more after it', () => {
    run(16_000, { hall: () => 0 }, true);
    run(12_000, { hall: () => rev });
    const frozen = rev;
    rev++;
    beat.changed(rev);
    const changed = now;
    expect(untilStuck(20_000, { hall: () => frozen }) - changed).toBe(4000);
    expect(stuck.map((s) => s.reason)).toEqual(['painted revision 0 of 1, 4 s after the change']);
  });
});

describe('a page is judged as warming up, never behind, at most WARMING_LONGEST_MS from its load, whatever it says (sc-secrev W1)', () => {
  /*
   * A page reports `warming: !drawing`, and waits for its fonts without a limit: one whose fonts never came would say it
   * is warming for good, and was never judged behind (on Main since Session 27; on a node too since cdf97beb2c). From
   * WARMING_LONGEST_MS after its page loaded it is judged behind as any page: a change made before then from then.
   * Its silence is judged as before (30 s while it says it is warming): a silent page was never hidden.
   */
  /** Time passes, reports every 2 s saying it is still warming up, painting nothing, until it is stuck (at most `ms`). */
  function warmingUntilStuck(ms: number): number {
    const before = stuck.length;
    for (let t = 0; t < ms && stuck.length === before; t += CHECK_EVERY_MS)
      run(CHECK_EVERY_MS, { hall: () => 0 }, true);
    return now;
  }

  it('saying it warms up for good, a change made at 10 s is judged from WARMING_LONGEST_MS: restarted 4 s after', () => {
    run(10_000, { hall: () => 0 }, true);
    rev++;
    beat.changed(rev);
    expect(warmingUntilStuck(4 * WARMING_LONGEST_MS)).toBe(WARMING_LONGEST_MS + 4000);
    expect(stuck.map((s) => s.reason)).toEqual(['painted revision 0 of 1, 4 s after the change']);
  });

  it('within WARMING_LONGEST_MS of its load a page that says it warms up is never judged behind, as before', () => {
    for (let i = 0; i < 110; i++) {
      rev++;
      beat.changed(rev);
      run(1000, { hall: () => 0 }, true);
    }
    expect(now).toBeLessThan(WARMING_LONGEST_MS);
    expect(stuck).toEqual([]);
  });

  it('its silence is judged as before: saying it warms up, silent past 30 s, it is stuck, before and after that time', () => {
    run(WARMING_LONGEST_MS + 10_000, { hall: () => 0 }, true);
    const last = now;
    expect(stuck).toEqual([]);
    expect(untilStuck() - last).toBe(WARMING_STALE_MS + 1000);
  });

  it('loaded again, its time starts afresh from its load', () => {
    run(50_000, { hall: () => 0 }, true);
    beat.opened('hall');
    const loaded = now;
    rev++;
    beat.changed(rev);
    expect(warmingUntilStuck(4 * WARMING_LONGEST_MS) - loaded).toBe(WARMING_LONGEST_MS + 4000);
  });
});

describe('a page’s report is heard only with a painted revision that is a finite number (sc-secrev W2)', () => {
  it('NaN, Infinity and anything not a number say nothing; -1 (no first frame yet) and 0 are heard as before', () => {
    const heard: unknown[][] = [];
    const fake = { report: (...args: unknown[]) => heard.push(args) };
    for (const paintedRev of [
      Number.NaN,
      Number.POSITIVE_INFINITY,
      Number.NEGATIVE_INFINITY,
      '3',
      null,
      undefined,
    ])
      hearReport(fake, 'hall', { paintedRev, warming: false });
    expect(heard).toEqual([]);
    hearReport(fake, 'hall', { paintedRev: -1, warming: true });
    hearReport(fake, 'hall', { paintedRev: 0 });
    expect(heard).toEqual([
      ['hall', -1, true, null],
      ['hall', 0, false, null],
    ]);
  });
});

describe('a page that warms up, says it is done and never paints is still kept after RESTARTS_TOLD restarts in a row (sc-secrev K1)', () => {
  /*
   * sc-secrev's K1 on 97d4d79209 (SC-SECREV-REPORT-14): its first report that it no longer warms was in time by the grace
   * from its warm-up's end, so it counted as having drawn the show, and a page that never painted was restarted every
   * ~61 s for good instead of being kept as it is (QA23-HEARTBEAT-1, A). The grace defers the judgement only; it has
   * drawn the show only once in time by the change's own clock. On W1's path (warming for good, its 120 s over) too.
   * Main decided it warms up; the show changes every 5 s; Drashti's watchdog loads a restarted page again 1 s after.
   */
  function loads(warmsFor: (sinceLoad: number) => boolean, painted: () => number = () => 0): void {
    const reload: { at: number | null } = { at: null };
    let loadedAt = 0;
    beat = new OutputHeartbeat({
      now: () => now,
      engineRev: () => rev,
      judged: () => (kept.length > 0 ? [] : ['hall']),
      warmsUp: () => true,
      stuck: (screenId, reason, inARow) => {
        stuck.push({ screenId, reason, at: now, inARow });
        reload.at = now + 1000;
      },
      keep: (screenId, reason, restarts) => kept.push({ screenId, reason, restarts, at: now }),
    });
    beat.opened('hall');
    while (now < 15 * 60_000 && kept.length === 0) {
      now += 1000;
      if (now % 5000 === 0) beat.changed(++rev);
      if (reload.at !== null && now >= reload.at) {
        reload.at = null;
        loadedAt = now;
        beat.opened('hall');
      }
      const sinceLoad = now - loadedAt;
      if (reload.at === null && sinceLoad % 2000 === 0) beat.report('hall', painted(), warmsFor(sinceLoad));
      beat.check();
    }
  }

  it('warming up 20 s at each load, then never painting: kept after RESTARTS_TOLD restarts (sc-secrev’s case)', () => {
    loads((sinceLoad) => sinceLoad < 20_000);
    expect(stuck).toHaveLength(RESTARTS_TOLD);
    expect(kept).toHaveLength(1);
  });

  it('warming up 6 s at each load, then never painting: kept after RESTARTS_TOLD restarts', () => {
    loads((sinceLoad) => sinceLoad < 6000);
    expect(stuck).toHaveLength(RESTARTS_TOLD);
    expect(kept).toHaveLength(1);
  });

  it('saying it warms up for good, its painted revision stuck: kept after RESTARTS_TOLD restarts (W1’s 120 s)', () => {
    loads(() => true);
    expect(stuck).toHaveLength(RESTARTS_TOLD);
    expect(kept).toHaveLength(1);
  });

  it('one that paints within 2 s of its warm-up’s end is never restarted, as 97d4d79209 made it', () => {
    let painting = false;
    loads(
      (sinceLoad) => {
        painting = sinceLoad >= 22_000;
        return sinceLoad < 20_000;
      },
      () => (painting ? rev : 0),
    );
    expect(stuck).toEqual([]);
    expect(kept).toEqual([]);
  });
});

describe('a page with no first frame is judged FIRST_FRAME_LONGEST_MS after its load (sc-secrev W1)', () => {
  /*
   * sc-secrev's second finding on W1 (0f3b4084c2): a page records what it painted only once it draws (usePaintTiming),
   * so one whose fonts never came reports no first frame (-1) for good, saying it warms: no change is ever found behind
   * it, and W1's 120 s never judged it. 180 s, not 120: R2-S1 keeps a page reporting -1 for 2 minutes after its reload
   * unjudged. Main decided it warms up; the show changes every 5 s; Drashti's watchdog loads a restarted page again 1 s
   * after.
   */
  function loads(warmsMs: number | null, mirror = false): void {
    const reload: { at: number | null } = { at: null };
    let loadedAt = 0;
    if (mirror) rev = -1;
    beat = new OutputHeartbeat({
      now: () => now,
      engineRev: () => rev,
      judged: () => (kept.length > 0 ? [] : ['hall']),
      warmsUp: () => true,
      stuck: (screenId, reason, inARow) => {
        stuck.push({ screenId, reason, at: now, inARow });
        reload.at = now + 1000;
      },
      keep: (screenId, reason, restarts) => kept.push({ screenId, reason, restarts, at: now }),
    });
    beat.opened('hall');
    while (now < 20 * 60_000 && kept.length === 0) {
      now += 1000;
      // A node's mirror before its first snapshot has no revision at all.
      if (!mirror && now % 5000 === 0) beat.changed(++rev);
      if (reload.at !== null && now >= reload.at) {
        reload.at = null;
        loadedAt = now;
        beat.opened('hall');
      }
      const sinceLoad = now - loadedAt;
      const warming = warmsMs === null || sinceLoad < warmsMs;
      if (reload.at === null && sinceLoad % 2000 === 0) beat.report('hall', warming ? -1 : rev, warming);
      beat.check();
    }
  }

  it('warming for good with no first frame: restarted FIRST_FRAME_LONGEST_MS after each load, then kept', () => {
    loads(null);
    expect(stuck).toHaveLength(RESTARTS_TOLD);
    expect(stuck[0]?.at).toBe(FIRST_FRAME_LONGEST_MS);
    expect(stuck[0]?.reason).toBe('no first frame 180 s after its load');
    expect(kept).toHaveLength(1);
  });

  it('warming 115 s, then painting every change: never restarted', () => {
    loads(115_000);
    expect(stuck).toEqual([]);
    expect(kept).toEqual([]);
  });

  it('a node’s page before its mirror’s first snapshot (no revision yet, -1) is not judged for it', () => {
    loads(null, true);
    expect(stuck).toEqual([]);
    expect(kept).toEqual([]);
  });
});

describe('a page that warms up again in its load is judged from when that warm-up began, its end counted (sc-run3fix)', () => {
  /*
   * A stage screen draws the show without warming its GPU up. Made an audience one (Screens: its group's role, or its
   * display's job), its window stays open and its page warms up then, black, up to the warm-up's cap and settle, saying
   * so with the revision it painted before. W1's 120 s from its load judged it behind while it warmed, and only its
   * load's warm-up's end was counted: a slide taken meanwhile restarted it, black again. Its warm-up is judged from when
   * it began, and its end counted as its load's is.
   */
  /**
   * Its warm-up at its load (8 s), then drawing the show until `at`; then it warms up again, its picture as it was (its
   * first report saying so at `at` + 2 s), and a slide is taken 1 s after that report. When it said it warms again.
   */
  function warmsAgain(at: number): number {
    run(8000, { hall: () => 0 }, true);
    run(at - 8000, { hall: () => rev });
    const painted = rev;
    run(2000, { hall: () => painted }, true);
    const warming = now;
    run(1000, { hall: () => painted }, true);
    rev++;
    beat.changed(rev);
    return warming;
  }

  /** Reports every 2 s, still warming up, its picture as it was (0), until it is stuck (at most `ms`): when. */
  function warmingUntilStuck(ms = 4 * WARMING_LONGEST_MS): number {
    const before = stuck.length;
    for (let t = 0; t < ms && stuck.length === before; t += CHECK_EVERY_MS)
      run(CHECK_EVERY_MS, { hall: () => 0 }, true);
    return now;
  }

  it('warming again 10 min in, a slide taken 1 s in: not restarted within WARMING_LONGEST_MS of that warm-up, judged after', () => {
    const warming = warmsAgain(10 * 60_000);
    run(warming + WARMING_LONGEST_MS - now, { hall: () => 0 }, true);
    expect(stuck).toEqual([]);
    expect(warmingUntilStuck() - warming).toBe(WARMING_LONGEST_MS + 4000);
    expect(stuck.map((s) => s.reason)).toEqual(['painted revision 0 of 1, 4 s after the change']);
  });

  it('warming again 8 s, 10 min in: its end is counted, so painted at its next report it is never restarted nor behind', () => {
    warmsAgain(10 * 60_000);
    run(6000, { hall: () => 0 }, true);
    // Its first report not warming goes before its first frame: its picture as it was.
    run(2000, { hall: () => 0 });
    run(30_000, { hall: () => rev });
    expect(stuck).toEqual([]);
    expect(said).toEqual([]);
  });

  it('warming again 8 s, 60 s after its load: its end is counted too, never restarted nor behind', () => {
    warmsAgain(60_000);
    run(6000, { hall: () => 0 }, true);
    run(2000, { hall: () => 0 });
    run(30_000, { hall: () => rev });
    expect(stuck).toEqual([]);
    expect(said).toEqual([]);
  });

  it('a stall of the main process while it warms up keeps its 30 s silence: not stuck at the grace’s end', () => {
    run(10_000, { hall: () => -1 }, true);
    // Ten seconds with no check at all (a stall), then the page is silent, its warm-up holding it.
    now += 10_000;
    beat.check();
    const stalled = now;
    expect(untilStuck() - stalled).toBe(WARMING_STALE_MS + 1000);
    expect(stuck.map((s) => s.reason)).toEqual(['no report for 31 s']);
  });

  // A stall keeps when its warm-up began, as it keeps its load (sc-rvmaxk, secrev 18 T1: its probes P1 and P2).
  it('a stall of the main process as it warms up from its load: judged WARMING_LONGEST_MS from its load, not the stall', () => {
    run(10_000, { hall: () => 0 }, true);
    rev++;
    beat.changed(rev);
    run(80_000, { hall: () => 0 }, true);
    // Ten seconds with no check at all (a stall), then one check.
    now += 10_000;
    beat.check();
    expect(warmingUntilStuck()).toBe(WARMING_LONGEST_MS + 4000);
    expect(stuck.map((s) => s.reason)).toEqual(['painted revision 0 of 1, 4 s after the change']);
  });

  it('a stall of the main process as it warms up again: judged WARMING_LONGEST_MS from that warm-up, not the stall', () => {
    const warming = warmsAgain(10 * 60_000);
    run(80_000 - 1000, { hall: () => 0 }, true);
    now += 10_000;
    beat.check();
    expect(warmingUntilStuck() - warming).toBe(WARMING_LONGEST_MS + 4000);
    expect(stuck.map((s) => s.reason)).toEqual(['painted revision 0 of 1, 4 s after the change']);
  });
});

describe('the computer asleep (Electron’s suspend, then resume) does not count against a page’s WARMING_LONGEST_MS or FIRST_FRAME_LONGEST_MS (ALPHA30-DEFERRED #13)', () => {
  /*
   * sc-run3's LOW finding on sc-warm's join 0cf236b06b (the owner: "fix the real bugs … this goes in 29 only"): time the
   * computer slept counted against the 120 s a page is judged as warming up and the 180 s it has for its first frame,
   * so a page warming up, or with no first frame yet, as the computer slept was judged behind, or with no first frame,
   * as soon as the grace a stall starts again ended on waking, and restarted. Main now says when the computer sleeps and
   * wakes (asleep, awake): the limits still running pause for the time it slept. A stall of the main process alone still
   * counts against them (secrev 18 T1, above: the pages ran through it), and a limit already over is not given more.
   */
  const ASLEEP_MS = 10 * 60_000;

  /** Time passes, a check every second and reports every 2 s, until one more output is stuck (at most `ms`): when. */
  function reportingUntilStuck(ms: number, painted: () => number, warming: boolean): number {
    const before = stuck.length;
    for (let t = 0; t < ms && stuck.length === before; t += CHECK_EVERY_MS)
      run(CHECK_EVERY_MS, { hall: painted }, warming);
    return now;
  }

  it('warming up 60 s with a change made at 10 s, asleep 10 min: judged from WARMING_LONGEST_MS awake, not at its grace’s end', () => {
    run(10_000, { hall: () => 0 }, true);
    rev++;
    beat.changed(rev);
    run(50_000, { hall: () => 0 }, true);
    beat.asleep();
    now += ASLEEP_MS;
    // Woken: Electron's resume before Main's next check.
    beat.awake();
    run(50_000, { hall: () => 0 }, true);
    expect(stuck, 'not judged within its 120 s awake').toEqual([]);
    // As without the sleep, 4 s past its 120 s (WARMING_LONGEST_MS + 4000 above), the time asleep not counted.
    expect(reportingUntilStuck(4 * WARMING_LONGEST_MS, () => 0, true)).toBe(
      ASLEEP_MS + WARMING_LONGEST_MS + 4000,
    );
    expect(stuck.map((s) => s.reason)).toEqual(['painted revision 0 of 1, 4 s after the change']);
  });

  it('no first frame 100 s, asleep 10 min: judged FIRST_FRAME_LONGEST_MS awake from its load, not at its grace’s end', () => {
    rev = 1;
    beat.changed(rev);
    run(100_000, { hall: () => -1 }, false);
    beat.asleep();
    now += ASLEEP_MS;
    // Woken: Main's check first this time, then Electron's resume.
    beat.check();
    beat.awake();
    run(70_000, { hall: () => -1 }, false);
    expect(stuck, 'not judged within its 180 s awake').toEqual([]);
    expect(reportingUntilStuck(4 * FIRST_FRAME_LONGEST_MS, () => -1, false)).toBe(
      ASLEEP_MS + FIRST_FRAME_LONGEST_MS,
    );
    expect(stuck.map((s) => s.reason)).toEqual(['no first frame 180 s after its load']);
  });

  it('a limit already over as it slept is not given more: warmed up and painting, it is judged as any page', () => {
    run(10_000, { hall: () => 0 }, true);
    run(20_000, { hall: () => rev }, false);
    beat.asleep();
    now += ASLEEP_MS;
    beat.awake();
    run(20_000, { hall: () => rev }, false);
    rev++;
    beat.changed(rev);
    const changed = now;
    // Painting nothing more: behind as any page (BEHIND_MS, its second check), the sleep changing nothing.
    expect(reportingUntilStuck(60_000, () => rev - 1, false) - changed).toBeLessThan(10_000);
  });

  it('Main and a node each tell the heartbeat when the computer sleeps and wakes (Electron’s powerMonitor)', () => {
    const node = readFileSync(join(__dirname, '..', '..', 'node-mode', 'node-app.ts'), 'utf8');
    const index = readFileSync(join(__dirname, '..', '..', 'index.ts'), 'utf8');
    expect(index).toMatch(/powerMonitor\.on\('suspend', \(\) => \{\n\s+heartbeat\.asleep\(\);/u);
    expect(index).toMatch(/powerMonitor\.on\('resume', \(\) => \{\n\s+heartbeat\.awake\(\);/u);
    expect(node).toMatch(/const asleep = \(\): void => \{\n\s+heartbeat\.asleep\(\);/u);
    expect(node).toMatch(/const awake = \(\): void => \{\n\s+heartbeat\.awake\(\);/u);
    expect(node).toContain("powerMonitor.on('suspend', asleep);");
    expect(node).toContain("powerMonitor.on('resume', awake);");
  });

  it('woken with no word that it slept (no suspend heard), or a second time: nothing is moved', () => {
    run(10_000, { hall: () => 0 }, true);
    rev++;
    beat.changed(rev);
    run(50_000, { hall: () => 0 }, true);
    beat.awake();
    beat.asleep();
    beat.awake();
    beat.awake();
    // As without any sleep: 4 s past its 120 s from its load.
    expect(reportingUntilStuck(4 * WARMING_LONGEST_MS, () => 0, true)).toBe(WARMING_LONGEST_MS + 4000);
  });

  it('a stall of the main process with no suspend heard (secrev 18 T1’s case) still counts against WARMING_LONGEST_MS: the pages ran through it', () => {
    run(10_000, { hall: () => 0 }, true);
    rev++;
    beat.changed(rev);
    run(50_000, { hall: () => 0 }, true);
    // Twenty seconds with no check at all (a stall), and no suspend or resume: one check, every grace started again.
    now += 20_000;
    beat.check();
    // As without the stall: 4 s past its 120 s from its load, the stall counted.
    expect(reportingUntilStuck(4 * WARMING_LONGEST_MS, () => 0, true)).toBe(WARMING_LONGEST_MS + 4000);
    expect(stuck.map((s) => s.reason)).toEqual(['painted revision 0 of 1, 4 s after the change']);
  });

  it('a page reloaded while the computer slept (a dark wake), warming up with no first frame: its 120 s and its 180 s run from the wake, never past it', () => {
    rev = 1;
    beat.changed(rev);
    run(10_000, { hall: () => -1 }, true);
    beat.asleep();
    // Six minutes into the sleep the page loads again and says it warms up; two minutes more asleep.
    now += 6 * 60_000;
    beat.opened('hall');
    beat.report('hall', -1, true);
    now += 2 * 60_000;
    beat.awake();
    const woke = now;
    // Warming up WARMING_LONGEST_MS from the wake, then judged by FIRST_FRAME_LONGEST_MS from it (sc-rvmaxk-2's nit:
    // the whole sleep added to a load begun in it put both past the wake by the six minutes).
    expect(reportingUntilStuck(4 * FIRST_FRAME_LONGEST_MS, () => -1, true)).toBe(
      woke + FIRST_FRAME_LONGEST_MS,
    );
    expect(stuck.map((s) => s.reason)).toEqual(['no first frame 180 s after its load']);
  });
});
