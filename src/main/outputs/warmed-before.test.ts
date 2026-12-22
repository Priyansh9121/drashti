import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { OutputsWarmedHere } from './outputs-warm';
import { chipOf, KEEP_AFTER_MS, KIND_WAIT_MS, WarmedBefore } from './warmed-before';

/*
 * No GPU warm-up at a start whose drawing an earlier one already made (alpha.31): only with the same Drashti, Chromium,
 * system, graphics chip, driver and displays' colours, and Chromium's shader cache still there. Anything else warms up as
 * before.
 */

const folderWith = (...inside: string[]) => {
  const folder = mkdtempSync(join(tmpdir(), 'warmed-before-'));
  for (const name of inside) mkdirSync(join(folder, name));
  return folder;
};

/** One start of Drashti on a data folder; `wait` passes the time its timers were set for. */
function start(folder: string, kind: string | null | Error | (() => string) = 'chip A') {
  const timers: { ms: number; fn: () => void }[] = [];
  const lines: string[] = [];
  const warmed = new WarmedBefore({
    folder,
    kind: () =>
      kind instanceof Error
        ? Promise.reject(kind)
        : Promise.resolve(typeof kind === 'function' ? kind() : kind),
    log: (line) => lines.push(line),
    after: (ms, fn) => timers.push({ ms, fn }),
  });
  const wait = async (ms: number) => {
    for (const timer of timers.splice(0)) if (timer.ms <= ms) timer.fn();
    for (let turn = 0; turn < 5; turn++) await Promise.resolve();
  };
  return { warmed, wait, lines };
}

/** A start that drew these pages' warm-ups whole, and ran on long enough. */
async function drewAt(folder: string, pages: ('hall' | 'live')[], kind = 'chip A') {
  const { warmed, wait } = start(folder, kind);
  warmed.gpuSaid();
  for (const page of pages) warmed.drewWhole(page);
  await wait(KEEP_AFTER_MS);
}

describe('no warm-up at a start whose drawing an earlier one already made (alpha.31)', () => {
  it('a first start keeps nothing, so nothing is waited for; the next one of the same kind needs none', async () => {
    const folder = folderWith('GraphiteDawnCache');
    const first = start(folder);
    expect(first.warmed.mayHave('hall')).toBe(false);
    // Answered with Chromium not yet heard from: a first start waits for nothing.
    expect(await first.warmed.answer('hall')).toBe(false);
    await drewAt(folder, ['hall', 'live']);
    const next = start(folder);
    expect(next.warmed.mayHave('hall')).toBe(true);
    next.warmed.gpuSaid();
    expect(await next.warmed.answer('hall')).toBe(true);
    expect(await next.warmed.answer('live')).toBe(true);
  });

  it('a projector plugged in after the start is kept with it: a start without it, and perhaps another, warms up', async () => {
    const folder = folderWith('GraphiteDawnCache');
    let displays = 'own';
    const first = start(folder, () => displays);
    first.warmed.gpuSaid();
    expect(await first.warmed.answer('hall')).toBe(false);
    displays = 'own, projector';
    first.warmed.drewWhole('hall');
    await first.wait(KEEP_AFTER_MS);
    for (const [kind, needsNone] of [
      ['own', false],
      ['own, another projector', false],
      ['own, projector', true],
    ] as const) {
      const { warmed } = start(folder, kind);
      warmed.gpuSaid();
      expect(await warmed.answer('hall'), kind).toBe(needsNone);
    }
  });

  it('another Drashti, Chromium, system, chip or driver warms up again, and is kept in its place', async () => {
    const folder = folderWith('GraphiteDawnCache');
    await drewAt(folder, ['hall']);
    const changed = start(folder, 'chip A, a new driver');
    changed.warmed.gpuSaid();
    expect(await changed.warmed.answer('hall')).toBe(false);
    await drewAt(folder, ['hall'], 'chip A, a new driver');
    const next = start(folder, 'chip A, a new driver');
    next.warmed.gpuSaid();
    expect(await next.warmed.answer('hall')).toBe(true);
  });

  it('the hall and LIVE are kept apart: one drawn whole says nothing of the other', async () => {
    const folder = folderWith('GrShaderCache');
    await drewAt(folder, ['hall']);
    const next = start(folder);
    next.warmed.gpuSaid();
    expect(await next.warmed.answer('hall')).toBe(true);
    expect(await next.warmed.answer('live')).toBe(false);
  });

  it('Chromium’s shader cache gone from the data folder: warmed up again', async () => {
    const folder = folderWith();
    await drewAt(folder, ['hall', 'live']);
    expect(existsSync(join(folder, 'warmed-before.json'))).toBe(true);
    expect(start(folder).warmed.mayHave('hall')).toBe(false);
  });

  it('closed before what it made is on the disk: warmed up again', async () => {
    const folder = folderWith('GraphiteDawnCache');
    const { warmed, wait } = start(folder);
    warmed.gpuSaid();
    warmed.drewWhole('hall');
    await wait(KEEP_AFTER_MS - 1);
    expect(existsSync(join(folder, 'warmed-before.json'))).toBe(false);
  });

  it('the GPU process stopped: this start keeps nothing more and answers no, and the next warms up again', async () => {
    const folder = folderWith('GraphiteDawnCache');
    await drewAt(folder, ['hall', 'live']);
    const { warmed, wait } = start(folder);
    warmed.gpuSaid();
    warmed.gpuGone();
    expect(await warmed.answer('hall')).toBe(false);
    warmed.drewWhole('hall');
    await wait(KEEP_AFTER_MS);
    expect(start(folder).warmed.mayHave('hall')).toBe(false);
  });

  it('forgotten (a crash or a power cut before this start): this start warms up again, and so does the next until it has', async () => {
    const folder = folderWith('GraphiteDawnCache');
    await drewAt(folder, ['hall', 'live']);
    const { warmed } = start(folder);
    warmed.forget();
    expect(warmed.mayHave('hall')).toBe(false);
    expect(start(folder).warmed.mayHave('live')).toBe(false);
    await drewAt(folder, ['hall']);
    expect(start(folder).warmed.mayHave('hall')).toBe(true);
  });

  it('a chip not told in time, not told at all, or not readable: warmed up as before', async () => {
    const folder = folderWith('GraphiteDawnCache');
    await drewAt(folder, ['hall']);
    const late = start(folder);
    const answer = late.warmed.answer('hall');
    await late.wait(KIND_WAIT_MS);
    expect(await answer).toBe(false);
    for (const kind of [null, new Error('no GPU info')]) {
      const { warmed } = start(folder, kind);
      warmed.gpuSaid();
      expect(await warmed.answer('hall')).toBe(false);
    }
  });

  it('a damaged file, or one of another form, is none kept, and is written over', async () => {
    for (const text of ['{"hall":', '[]', 'null', '{"hall":7,"live":{}}']) {
      const folder = folderWith('GraphiteDawnCache');
      const file = join(folder, 'warmed-before.json');
      writeFileSync(file, text);
      expect(start(folder).warmed.mayHave('hall'), text).toBe(false);
      await drewAt(folder, ['hall']);
      expect(JSON.parse(readFileSync(file, 'utf8')), text).toEqual({ hall: 'chip A' });
    }
  });

  it('a folder it cannot write in: said in the log, never thrown', async () => {
    const { warmed, wait, lines } = start(join(folderWith(), 'gone'));
    warmed.gpuSaid();
    warmed.drewWhole('hall');
    await wait(KEEP_AFTER_MS);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^Warm-up: not kept for the next start, which warms up again \(/u);
  });
});

describe('the chip as Chromium’s details name it', () => {
  it('changes with the chip, its driver and its renderer; none where the chip it draws with names no driver', () => {
    const info = (deviceId: number, driverVersion: string, glRenderer: string) =>
      chipOf({
        gpuDevice: [{ active: true, vendorId: 1, deviceId, driverVersion }],
        auxAttributes: { glRenderer },
      });
    const kinds = [info(1, '1', 'a'), info(2, '1', 'a'), info(1, '2', 'a'), info(1, '1', 'b')];
    expect(new Set(kinds).size).toBe(4);
    expect(info(1, '1', 'a')).toBe(kinds[0]);
    for (const none of [null, 'x', {}, { gpuDevice: [] }, { gpuDevice: [null] }])
      expect(chipOf(none)).toBeNull();
    // As a Mac's basic details are (measured on an M5), and a second chip that names one while the one in use does not.
    expect(info(1, '', 'a')).toBeNull();
    expect(chipOf({ gpuDevice: [{ active: true, deviceId: 0, vendorId: 4203 }] })).toBeNull();
    expect(chipOf({ gpuDevice: [{ active: true }, { active: false, driverVersion: '1' }] })).toBeNull();
  });
});

describe('the outputs, while an earlier start’s warm-up is asked after', () => {
  const page = 'output "Placeholder Hall"';
  const asked = () => {
    const lines: string[] = [];
    const released: number[][] = [];
    const warm = new OutputsWarmedHere((line) => lines.push(line));
    warm.onRelease((ids) => released.push(ids));
    warm.asks();
    return { warm, lines, released };
  };

  it('each waits, then draws at once where it counts, said in the log once', () => {
    const { warm, lines, released } = asked();
    expect(warm.decide(1, page, 'audience')).toBe('waits');
    expect(warm.waits(1)).toBe(true);
    warm.before(true);
    expect(released).toEqual([[1]]);
    expect(warm.decide(1, page, 'audience')).toBe('skips');
    expect(lines).toEqual([
      `Warm-up of ${page}: none of its own, an earlier start drew it whole with this Drashti and graphics chip`,
    ]);
  });

  it('each warms up as before where it does not', () => {
    const { warm, released } = asked();
    expect(warm.decide(1, page, 'audience')).toBe('waits');
    warm.before(false);
    expect(released).toEqual([[1]]);
    expect(warm.decide(1, page, 'audience')).toBe('warms');
  });

  it('the GPU process stopped after: the next page warms up again', () => {
    const { warm } = asked();
    warm.before(true);
    warm.gpuGone();
    expect(warm.decide(1, page, 'audience')).toBe('warms');
  });
});
