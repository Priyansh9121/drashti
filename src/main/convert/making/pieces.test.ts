import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { SOFTWARE } from './file-encoder';
import { makePieces, type Piece, type PieceEnd, type PieceJob, type PiecesDone, piecesRoom } from './pieces';
import { Written } from './written';

/*
 * A new video made in pieces side by side (alpha.31): how many go at once, what a show starting stops and keeps, and
 * what is done about one that cannot be made. FFmpeg is played here: each run waits until the test ends it.
 */
const CHIP = 'h264_videotoolbox';
let folder = '';
beforeEach(() => {
  folder = mkdtempSync(join(tmpdir(), 'drashti-pieces-'));
});
afterEach(() => {
  rmSync(folder, { recursive: true, force: true });
});

interface Going {
  name: string;
  encoder: string;
  threads: number;
  stopped: boolean;
  end(how?: Partial<PieceEnd> & { pictures?: number }): void;
}
function bench({ threads = 6, encodes = 3, encoder = SOFTWARE } = {}) {
  const now = {
    room: { threads, encodes, encoder } as ReturnType<PieceJob['room']>,
    stopping: false,
    progress: [] as number[],
    work: [] as number[],
  };
  const runs: Going[] = [];
  const live = new Set<Going>();
  let most = 0;
  const done: PiecesDone = { moments: new Map(), damaged: new Set(), slow: false };
  const up: { looked: () => void } = { looked: () => undefined };
  const job = {
    look: (again: () => void) => {
      up.looked = again;
    },
    ...{ folder, done },
    room: () => now.room,
    run: (args: string[], part: string, _lengthS: number, told: (seconds: number) => void) => {
      const [name = '', by = '', threads = ''] = args;
      let settle: (end: PieceEnd) => void = () => undefined;
      const ended = new Promise<PieceEnd>((resolve) => (settle = resolve));
      const going: Going = {
        ...{ name, encoder: by, threads: Number(threads), stopped: false },
        end: ({ pictures = 1, ...how } = {}) => {
          live.delete(going);
          if ((how.code ?? 0) === 0) writeFileSync(part, name);
          const packets = Array.from({ length: pictures }, (_, n) => ({ pts: n, dts: n, key: n === 0 }));
          const written = new Written();
          written.streams[0].push(...packets);
          settle({ code: 0, said: '', written, ...how });
        },
      };
      told(5);
      runs.push(going);
      live.add(going);
      most = Math.max(most, live.size);
      return {
        stop: () => {
          going.stopped = true;
          going.end({ code: null });
        },
        ended,
      };
    },
    stopping: () => now.stopping,
    progress: (done: number, work: number) => {
      now.progress.push(done);
      now.work.push(work);
    },
  };
  return { now, runs, live, job, up, most: () => most };
}
const piece = (name: string, more: Partial<Piece> = {}): Piece => ({
  ...{ name, from: [0], lengthS: 10, work: 10, oneThread: false },
  args: (_dest, encoder, threads) => [name, encoder, String(threads)],
  whole: ({ streams: [pictures] }) => pictures.length === 1,
  instead: () => [],
  ...more,
});
/** Let what has ended be seen (the maker looks again at once, and each second). */
const seen = () => new Promise((resolve) => setTimeout(resolve, 20));
const looked = () => new Promise((resolve) => setTimeout(resolve, 1100));

describe('makePieces', () => {
  it('makes as many at once as there is room for, and gives them back in their order', async () => {
    const { runs, live, job, most } = bench();
    const made = makePieces(
      ['a', 'b', 'c', 'd', 'e'].map((name) => piece(name)),
      job,
    );
    await seen();
    expect([...live].map((run) => run.name)).toEqual(['a', 'b', 'c']);
    runs[1]?.end();
    await seen();
    expect([...live].map((run) => run.name)).toEqual(['a', 'c', 'd']);
    for (let n = 0; n < 5; n++) {
      for (const run of [...live]) run.end();
      await seen();
    }
    expect((await made).pieces?.map((one) => one.name)).toEqual(['a', 'b', 'c', 'd', 'e']);
    expect(most()).toBe(3);
    expect(readdirSync(folder).sort()).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('one larger than 4K alone, and beside one going no more than there is free memory for (secread5)', async () => {
    const { now, runs, live, job } = bench();
    const large = { large: true };
    const made = makePieces(
      [piece('c'), piece('d'), piece('a', large), piece('b', large), piece('copy', { oneThread: true })],
      job,
    );
    await seen();
    // What needs little goes beside it; the others wait for it, wherever in the film it stands.
    expect([...live].map((run) => run.name)).toEqual(['copy', 'a']);
    runs[1]?.end();
    await seen();
    expect([...live].map((run) => run.name)).toEqual(['copy', 'b']);
    // No memory free for another: one goes all the same, the rest wait.
    now.room = { threads: 6, encodes: 3, encoder: SOFTWARE, more: 0 };
    runs[2]?.end();
    await seen();
    expect([...live].map((run) => run.name)).toEqual(['copy', 'c']);
    now.room = { threads: 6, encodes: 3, encoder: SOFTWARE, more: 1 };
    await looked();
    expect([...live].map((run) => run.name)).toEqual(['copy', 'c', 'd']);
    for (const run of [...live]) run.end();
    expect((await made).pieces).toHaveLength(5);
  });

  it('something put up: they stop, and go on one after the other on one thread; taken down, side by side again', async () => {
    const { now, runs, live, job, up } = bench();
    const made = makePieces(
      ['a', 'b', 'c', 'd'].map((name) => piece(name)),
      job,
    );
    await seen();
    expect(runs.map((run) => run.threads)).toEqual([2, 2, 2]);
    now.room = { threads: 1, encodes: 1, encoder: SOFTWARE };
    // Told of it: at once, not at the next second's look.
    up.looked();
    await seen();
    expect(runs.slice(0, 3).every((run) => run.stopped)).toBe(true);
    expect([...live].map((run) => [run.name, run.threads])).toEqual([['a', 1]]);
    [...live][0]?.end();
    await seen();
    expect([...live].map((run) => [run.name, run.threads])).toEqual([['b', 1]]);
    now.room = { threads: 6, encodes: 3, encoder: SOFTWARE };
    await looked();
    expect([...live].map((run) => [run.name, run.threads])).toEqual([
      ['b', 1],
      ['c', 2],
      ['d', 2],
    ]);
    for (const run of [...live]) run.end();
    expect((await made).pieces).toHaveLength(4);
  }, 10_000);

  it('sound and copies, one thread each, fill what the encodes leave; the last encode has all there is', async () => {
    const { live, job } = bench({ threads: 8, encodes: 2 });
    const light = (name: string) => piece(name, { oneThread: true });
    const made = makePieces([light('s1'), light('s2'), piece('a'), piece('b'), piece('c'), light('k')], job);
    await seen();
    expect([...live].map((run) => [run.name, run.threads])).toEqual([
      ['s1', 1],
      ['s2', 1],
      ['k', 1],
      ['a', 4],
    ]);
    live.values().next().value?.end();
    await seen();
    // Two threads are free now: enough for another encode.
    expect([...live].at(-1)).toMatchObject({ name: 'b', threads: 2 });
    for (const run of [...live]) run.end();
    await seen();
    expect([...live].map((run) => [run.name, run.threads])).toEqual([['c', 8]]);
    for (const run of [...live]) run.end();
    expect((await made).pieces).toHaveLength(6);
  });

  it('a show starting stops every one at once; going on makes only what was not finished', async () => {
    const first = bench();
    const wanted = ['a', 'b', 'c'].map((name) => piece(name));
    const stopped = makePieces(wanted, first.job);
    await seen();
    first.runs[0]?.end();
    await seen();
    first.now.stopping = true;
    await looked();
    expect(first.live.size).toBe(0);
    expect((await stopped).pieces).toBeNull();
    expect((await stopped).failed).toBeNull();
    expect(readdirSync(folder)).toEqual(['a']);
    const again = bench();
    again.job.done = first.job.done;
    const made = makePieces(wanted, again.job);
    await seen();
    expect(again.runs.map((run) => run.name)).toEqual(['b', 'c']);
    for (const run of again.runs) run.end();
    expect((await made).pieces?.map((one) => one.name)).toEqual(['a', 'b', 'c']);
  });

  it('the video chip makes one at a time, the processor the others beside it', async () => {
    const { live, job } = bench({ encoder: CHIP });
    const made = makePieces([piece('s', { oneThread: true }), piece('a'), piece('b'), piece('c')], job);
    const by = () => Object.fromEntries([...live].map((run) => [run.name, run.encoder]));
    await seen();
    expect(by()).toEqual({ s: SOFTWARE, a: CHIP, b: SOFTWARE });
    [...live].find((run) => run.name === 'b')?.end();
    await seen();
    expect(by()).toEqual({ s: SOFTWARE, a: CHIP, c: SOFTWARE });
    for (const run of [...live]) run.end();
    expect((await made).pieces).toHaveLength(4);
  });

  it('one the video chip cannot make is made by the processor, once; one that cannot be made at all stops the rest', async () => {
    const { runs, live, job } = bench({ encoder: CHIP, threads: 4, encodes: 2 });
    const made = makePieces([piece('a'), piece('b', { from: [1] }), piece('c')], job);
    await seen();
    runs[0]?.end({ code: 1, said: 'the chip gave up' });
    await seen();
    expect(runs.map((run) => [run.name, run.encoder])).toEqual([
      ['a', CHIP],
      ['b', SOFTWARE],
      ['a', SOFTWARE],
    ]);
    runs[2]?.end();
    await seen();
    expect([runs[3]?.name, runs[3]?.encoder]).toEqual(['c', CHIP]);
    // Not whole, though FFmpeg said it was well (exit 0): the same.
    runs[3]?.end({ pictures: 3 });
    await seen();
    expect([runs[4]?.name, runs[4]?.encoder]).toEqual(['c', SOFTWARE]);
    runs[1]?.end({ code: 1 });
    await seen();
    expect(live.size).toBe(0);
    const { pieces, failed } = await made;
    expect(pieces).toBeNull();
    expect(failed?.from).toEqual([1]);
    expect(runs[4]?.stopped).toBe(true);
  });

  it('a complaint while the video chip reads: the processor reads it again, and only its complaint is the file’s (alpha.32)', async () => {
    const { runs, live, job } = bench({ encoder: CHIP, threads: 4, encodes: 1 });
    const sound = piece('sound', { from: [2], oneThread: true });
    const made = makePieces([piece('a'), piece('b', { from: [1] }), sound], job);
    const said = 'hardware accelerator failed to decode picture';
    for (let looks = 0; looks < 6; looks++) {
      await seen();
      // The first video is well and the chip stumbles; the second is damaged, whoever reads it; sound has no chip.
      for (const run of [...live]) run.end(run.name === 'a' && run.encoder === SOFTWARE ? {} : { said });
    }
    expect((await made).pieces?.map((one) => one.name)).toEqual(['a', 'b', 'sound']);
    expect([...job.done.damaged].sort()).toEqual([1, 2]);
    expect(runs.filter((run) => run.name === 'sound')).toHaveLength(1);
    expect(runs.filter((run) => run.name !== 'sound').map((run) => [run.name, run.encoder])).toEqual(
      expect.arrayContaining([
        ['a', CHIP],
        ['a', SOFTWARE],
        ['b', CHIP],
        ['b', SOFTWARE],
      ]),
    );
  });

  it('a copied stretch that did not come out whole is made anew in its place', async () => {
    const { now, runs, live, job } = bench();
    const instead = () => [piece('b1', { work: 200 }), piece('b2', { work: 200 })];
    const made = makePieces([piece('a'), piece('b', { instead }), piece('c')], job);
    await seen();
    runs[1]?.end({ pictures: 0 });
    for (let n = 0; n < 4; n++) {
      await seen();
      for (const run of [...live]) run.end();
    }
    expect((await made).pieces?.map((one) => one.name)).toEqual(['a', 'b1', 'b2', 'c']);
    expect(existsSync(join(folder, 'b'))).toBe(false);
    // How much there is to do is told anew with it, so a bar never says more is done than is.
    expect([now.work[0], now.work.at(-1), now.progress.at(-1)]).toEqual([30, 420, 420]);
    expect(now.progress.every((done, n) => done <= (now.work[n] ?? 0))).toBe(true);
  });

  it('the same piece twice is made once; a video FFmpeg went past a damaged part of is told', async () => {
    const { runs, live, job, now } = bench();
    const made = makePieces([piece('a', { from: [0, 2] }), piece('a'), piece('b', { from: [1] })], job);
    await seen();
    expect([...live].map((run) => run.name)).toEqual(['a', 'b']);
    // Of a piece of two videos, the one FFmpeg points at: the second file it opened.
    runs[0]?.end({ said: '[in#1/mov,mp4 @ 0x1] stream 0, offset 0x1eeda: partial file' });
    runs[1]?.end();
    expect((await made).pieces).toHaveLength(3);
    expect(runs).toHaveLength(2);
    expect([...job.done.damaged]).toEqual([2]);
    expect([...job.done.moments.keys()]).toEqual(['a', 'b']);
    // Half of each 10 s told as it begins: half of its work; and as the last one ends, all of it (30).
    expect(now.progress).toContain(10);
    expect(now.progress.at(-1)).toBe(30);
  });
});

describe('piecesRoom', () => {
  const GB = 1024 ** 3;
  it('one at a time on one thread, never the chip, with anything up', () => {
    expect(piecesRoom(CHIP, true, { threads: 16, memory: 64 * GB })).toEqual({
      ...{ encodes: 1, encoder: SOFTWARE, threads: 1 },
    });
  });
  it('by the processor and its memory with nothing up: a small computer makes one', () => {
    const room = (threads: number, memory: number) =>
      piecesRoom(SOFTWARE, false, { threads, memory: memory * GB });
    expect(room(2, 4)).toMatchObject({ threads: 2, encodes: 1 });
    expect(room(4, 8)).toMatchObject({ threads: 4, encodes: 1 });
    expect(room(8, 4)).toMatchObject({ threads: 8, encodes: 2 });
    expect(room(10, 16)).toMatchObject({ threads: 10, encodes: 3 });
    expect(room(64, 128)).toMatchObject({ threads: 64, encodes: 6 });
    // What other programs left free says how many more may begin.
    expect(piecesRoom(SOFTWARE, false, { threads: 10, memory: 16 * GB, free: 5 * GB }).more).toBe(2);
  });
});
