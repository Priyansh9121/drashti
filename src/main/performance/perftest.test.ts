import { describe, expect, it } from 'vitest';
import { openDatabase } from '../db/base/database';
import { PresentationRepo } from '../db/library/presentations';
import { SEED_KEY, seedPlaceholders } from '../db/base/seed';
import {
  coldStartLine,
  overlapCheck,
  paceOf,
  PERF_PRESENTATION,
  quickImport,
  rawChanges,
  seedPerfLibrary,
  segmentsLine,
  settle,
  settleLine,
} from './perftest';

describe("the performance check's own library (Session 50)", () => {
  it('seeds the placeholder presentations it measures with, once: a new library has none now', () => {
    const db = openDatabase(':memory:');
    const repo = new PresentationRepo(db);
    expect(repo.list()).toEqual([]);
    expect(seedPerfLibrary(db)).toBe(true);
    // Its slide changes go round the three slides of one; an operator's edits change the other's words.
    const measured = repo.list().find((p) => p.name === PERF_PRESENTATION);
    expect(measured?.slideCount).toBe(3);
    expect(repo.list().filter((p) => p.id !== measured?.id)).toHaveLength(1);
    expect(seedPerfLibrary(db)).toBe(false);
    expect(repo.list()).toHaveLength(2);
    db.close();
  });

  it('seeds them into its library even when the library started without them (it is the check’s alone)', () => {
    const db = openDatabase(':memory:');
    // As a library that opened without the placeholders is marked: a later start never adds them by itself.
    db.prepare('INSERT INTO app_meta (key, value) VALUES (?, ?)').run(SEED_KEY, 'none');
    expect(seedPlaceholders(db)).toBe(false);
    expect(seedPerfLibrary(db)).toBe(true);
    const names = new PresentationRepo(db).list().map((p) => p.name);
    expect(names).toContain(PERF_PRESENTATION);
    expect(names).toHaveLength(2);
    db.close();
  });
});

describe("the performance check's import overlap (Session 17)", () => {
  it('reads the pace the slides really kept, never quicker than asked', () => {
    // Every 2 s as asked, each change taking a little to answer.
    expect(paceOf([0, 2012, 4020, 6035, 8047], 2000)).toBe(2012);
    // The plain check's 40 ms, with one change missing (a double gap) and one late.
    expect(paceOf([0, 52, 104, 208, 259, 330], 40)).toBe(52);
    // Too few changes to tell: as asked.
    expect(paceOf([0], 2000)).toBe(2000);
    expect(paceOf([0, 30], 40)).toBe(40);
  });

  it('does not fail a quick computer whose import is over before two changes could come', () => {
    // CI's Mac: 400 files in about a second, one change at the import's start (run 37594049559).
    const quick = overlapCheck(1, 1100, 2, 2012);
    expect(quick.ok).toBe(true);
    expect(quick.name).toBe('the import overlapped at least 2 slide changes (if it lasted 4.0 s or more)');
    expect(quick.detail).toBe('1 in 1.1 s, quicker than 2 changes take: nothing to judge');
  });

  it('calls an import quick only when fewer changes came than asked, in less time than they take', () => {
    // Windows CI with 40 files: 2.0 s, one change; the slide-change lines then judge every change.
    expect(quickImport(1, 2011, 2, 2012)).toBe(true);
    // CI's Mac with 400 files, masks-video: 2 changes in 4.2 s, with one slow change before the
    // import putting the bar at 4.3 s. Two came, so they are judged, and nothing says otherwise.
    expect(quickImport(2, 4167, 2, 2150)).toBe(false);
    expect(overlapCheck(2, 4167, 2, 2150)).toEqual({
      name: 'the import overlapped at least 2 slide changes (if it lasted 4.3 s or more)',
      ok: true,
      detail: '2 in 4.2 s',
    });
    // A long import with one change is not quick: the slides stopped.
    expect(quickImport(1, 12_300, 2, 2012)).toBe(false);
  });

  it('still fails an import long enough for two changes that overlapped fewer: the slides stopped', () => {
    const stalled = overlapCheck(1, 12_300, 2, 2012);
    expect(stalled.ok).toBe(false);
    expect(stalled.detail).toBe('1 in 12.3 s');
    // Long enough by a whisker, and the second change came.
    expect(overlapCheck(2, 4100, 2, 2012).ok).toBe(true);
    expect(overlapCheck(1, 4100, 2, 2012).ok).toBe(false);
    // Windows CI's slower import, slides kept going (6 in that run).
    expect(overlapCheck(6, 12_300, 2, 2012)).toMatchObject({ ok: true, detail: '6 in 12.3 s' });
  });

  it("measures the plain check's 10 changes against its real pace, not the 40 ms asked", () => {
    // A 0.45 s import at a 52 ms pace: the 10th change would start at 0.47 s, so none is owed.
    expect(overlapCheck(9, 450, 10, 52).ok).toBe(true);
    expect(overlapCheck(9, 450, 10, 52).name).toBe(
      'the import overlapped at least 10 slide changes (if it lasted 0.5 s or more)',
    );
    // A second's import at that pace owes 10 at least (it would get about 20).
    expect(overlapCheck(19, 1000, 10, 52).ok).toBe(true);
    expect(overlapCheck(4, 1000, 10, 52).ok).toBe(false);
  });
});

describe("the performance check's cold start (Session 26h)", () => {
  const startedAt = 1_000_000;

  it('says when each step came after Drashti started, and the slowest slide change, never judged', () => {
    const line = coldStartLine(
      {
        openedAt: startedAt + 2140,
        presentationAt: startedAt + 2390,
        warmedAt: startedAt + 2480,
        liveAt: startedAt + 2610,
        settledAt: startedAt + 3060,
        changes: [212, 9, 8, 11, 7, 10, 8, 9, 12, 8],
        note: '',
      },
      startedAt,
    );
    expect(line).toBe(
      'cold start (not judged): the operator window opened settled 2.1 s after Drashti started, a presentation open at 2.4 s, the LIVE picture warmed up at 2.5 s, LIVE showing at 2.6 s, all drawn at 3.1 s; its slide changes, to the LIVE picture: n=10 median 9 ms, slowest 212 ms',
    );
  });

  it('says what did not come, and why it stopped short', () => {
    const line = coldStartLine(
      {
        openedAt: startedAt + 1500,
        presentationAt: null,
        warmedAt: null,
        liveAt: null,
        settledAt: null,
        changes: [],
        note: 'no “Language test slides” in the library list',
      },
      startedAt,
    );
    expect(line).toContain(
      'a presentation open at never, the LIVE picture warmed up at never, LIVE showing at never',
    );
    expect(line).toContain('no slide changes drawn (no “Language test slides” in the library list)');
  });
});

describe('where both sides of a Performance pair start measuring (Sessions 31–36)', () => {
  /** A computer settling on a pretend clock: its outputs warm up at `warmAt`, its main process's worst turn in each second waited from `worstFrom`. */
  function computer(warmAt: number | null, worstFrom: (windowStart: number) => number) {
    let t = 0;
    let windowStart = 0;
    return {
      probe: {
        now: () => t,
        sleep: (ms: number) => {
          t += ms;
          return Promise.resolve();
        },
        warming: () => Promise.resolve(warmAt === null || t < warmAt ? 1 : 0),
        quiet: {
          reset: () => {
            windowStart = t;
          },
          worst: () => worstFrom(windowStart),
        },
      },
    };
  }

  it('begins once every output has warmed up and the main process has had a quiet second', async () => {
    const { probe } = computer(2100, (from) => (from < 3000 ? 64 : 12));
    const settled = await settle(probe);
    expect(settled).toEqual({ settled: true, ms: 4100, warmedAt: 2100, worst: [64, 12] });
    expect(settleLine(settled)).toBe(
      'measuring began once settled, 4.1 s after the outputs were ready: they warmed up at 2.1 s, then the main process was quiet for a second (its worst turn each second: 64, 12 ms)',
    );
  });

  it('begins at once on a computer already settled', async () => {
    const { probe } = computer(0, () => 8);
    const settled = await settle(probe);
    expect(settled).toEqual({ settled: true, ms: 1000, warmedAt: 0, worst: [8] });
  });

  it('measures anyway after 20 s, saying what never settled', async () => {
    const warm = await settle(computer(null, () => 8).probe);
    expect(warm.settled).toBe(false);
    expect(warm.warmedAt).toBeNull();
    expect(settleLine(warm)).toBe('measuring began unsettled, after 20.0 s: an output was still warming up');
    const busy = await settle(computer(500, () => 80).probe);
    expect(busy.settled).toBe(false);
    expect(busy.worst.every((w) => w === 80)).toBe(true);
    expect(settleLine(busy)).toMatch(
      /^measuring began unsettled, after 20\.\d s: the outputs warmed up at 0\.5 s, but the main process was never quiet for a second \(its worst turn each second: 80, 80, .*80 ms\)$/u,
    );
  });
});

describe("the hot path's segments (Sessions 31–36, PERF-2)", () => {
  it('reads each change at its own revision: key to main, main to frame, frame to the next', () => {
    const samples = [10, 11, 12, 13].map((rev, i) => ({
      rev,
      sentAt: 1000 + i * 40,
      during: i > 1,
      after: false,
    }));
    // Revision 12 shares its frame with 13: only 13 was painted.
    const paints = [
      { rev: 10, sentAt: 1002, committedAt: 1004, paintedAt: 1012, nextAt: 1029 },
      { rev: 11, sentAt: 1043, committedAt: 1045, paintedAt: 1050, nextAt: 1066 },
      { rev: 13, sentAt: 1123, committedAt: 1125, paintedAt: 1133, nextAt: 1150 },
    ];
    const raw = rawChanges(samples, paints);
    expect(raw[0]).toEqual({
      rev: 10,
      during: false,
      after: false,
      keyAt: 1000,
      mainAt: 1002,
      committedAt: 1004,
      paintedAt: 1012,
      nextAt: 1029,
    });
    expect(raw[2]).toMatchObject({ rev: 12, mainAt: null, paintedAt: null });
    expect(segmentsLine(raw)).toBe(
      'segments (ms): key to main n=3 median 3, p95 3, p99 3; main to frame n=3 median 10, p95 10, p99 10; frame to the next n=3 median 17, p95 17, p99 17',
    );
  });

  it('says a segment it has nothing for as a dash', () => {
    expect(segmentsLine([])).toBe(
      'segments (ms): key to main n=0 median -, p95 -, p99 -; main to frame n=0 median -, p95 -, p99 -; frame to the next n=0 median -, p95 -, p99 -',
    );
  });
});
