import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  rmdirSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import type * as StateFile from '../../files/state-file';
import { writePrivateState } from '../../files/state-file';
import { OutputsWarmedHere } from './outputs-warm';
import { chipOf, drawingCode, KEEP_AFTER_MS, KIND_WAIT_MS, WarmedBefore } from './warmed-before';

vi.mock('../../files/state-file', async (original) => {
  const real = await original<typeof StateFile>();
  return { ...real, writePrivateState: vi.fn(real.writePrivateState) };
});

/*
 * No GPU warm-up at a start whose drawing an earlier one already made (alpha.31): only with the same Drashti, Chromium,
 * system, graphics chip, driver and displays' colours, and Chromium's shader stores as they were. Anything else warms up
 * as before.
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
  for (const page of pages) {
    warmed.begins(page);
    warmed.drewWhole(page);
  }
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
    first.warmed.begins('hall');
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

  it('a projector plugged in while a warm-up is drawn, or in the moment after it, is not kept with it', async () => {
    for (const plugged of ['as it is drawn', 'after it'] as const) {
      const folder = folderWith('GraphiteDawnCache');
      let displays = 'own';
      const { warmed, wait } = start(folder, () => displays);
      warmed.gpuSaid();
      warmed.begins('hall');
      await wait(0);
      if (plugged === 'as it is drawn') displays = 'own, projector';
      // Its page's facts sent again as the displays change: it began before.
      warmed.begins('hall');
      warmed.drewWhole('hall');
      await Promise.resolve();
      await Promise.resolve();
      displays = 'own, projector';
      await wait(KEEP_AFTER_MS);
      for (const kind of ['own', 'own, projector'])
        expect(start(folder, kind).warmed.mayHave('hall'), plugged).toBe(false);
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

  it('is written without waiting for the disk: Main’s thread is never held for it', async () => {
    vi.mocked(writePrivateState).mockClear();
    const folder = folderWith('GraphiteDawnCache');
    await drewAt(folder, ['hall']);
    start(folder).warmed.forget();
    expect(vi.mocked(writePrivateState).mock.calls.map(([, , how]) => how)).toEqual([
      { flush: false },
      { flush: false },
    ]);
  });

  it('the hall and LIVE are kept apart: one drawn whole says nothing of the other', async () => {
    const folder = folderWith('GrShaderCache');
    await drewAt(folder, ['hall']);
    const next = start(folder);
    next.warmed.gpuSaid();
    expect(await next.warmed.answer('hall')).toBe(true);
    expect(await next.warmed.answer('live')).toBe(false);
  });

  it('Chromium’s shader store gone as Drashti starts: warmed up again, at the next start too, when it is there again and empty', async () => {
    const folder = folderWith('GraphiteDawnCache');
    await drewAt(folder, ['hall', 'live']);
    rmdirSync(join(folder, 'GraphiteDawnCache'));
    const without = start(folder);
    mkdirSync(join(folder, 'GraphiteDawnCache'));
    without.warmed.gpuSaid();
    expect(await without.warmed.answer('hall')).toBe(false);
    const next = start(folder);
    expect(next.warmed.mayHave('hall'), 'nothing kept from before it went').toBe(false);
    next.warmed.gpuSaid();
    expect(await next.warmed.answer('hall')).toBe(false);
    expect(await next.warmed.answer('live')).toBe(false);
  });

  it('a shader store taken away and made again between two starts, or one of two gone: warmed up again', async () => {
    for (const change of ['made again', 'gone'] as const) {
      const folder = folderWith('GraphiteDawnCache', 'GPUCache');
      await drewAt(folder, ['hall']);
      // Kept aside, never emptied in place: the new one is made later than it.
      renameSync(join(folder, 'GPUCache'), join(folder, 'aside'));
      await new Promise((resolve) => setTimeout(resolve, 5));
      if (change === 'made again') mkdirSync(join(folder, 'GPUCache'));
      const next = start(folder);
      next.warmed.gpuSaid();
      expect(await next.warmed.answer('hall'), change).toBe(false);
    }
  });

  it('nothing is kept of a start whose shader store Chromium has not made', async () => {
    const folder = folderWith();
    await drewAt(folder, ['hall', 'live']);
    expect(existsSync(join(folder, 'warmed-before.json'))).toBe(false);
  });

  it('closed before what it made is on the disk: warmed up again', async () => {
    const folder = folderWith('GraphiteDawnCache');
    const { warmed, wait } = start(folder);
    warmed.gpuSaid();
    warmed.begins('hall');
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
    warmed.begins('hall');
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

  it('a file that cannot be written as it is forgotten is taken away, so the next start warms up again', async () => {
    const folder = folderWith('GraphiteDawnCache');
    await drewAt(folder, ['hall', 'live']);
    const { warmed } = start(folder);
    // A folder where the file is first written, beside its place: it cannot be.
    mkdirSync(join(folder, 'warmed-before.json.writing'));
    warmed.gpuGone();
    expect(existsSync(join(folder, 'warmed-before.json'))).toBe(false);
    expect(start(folder).warmed.mayHave('hall')).toBe(false);
  });

  it('nor taken away then, it is forgotten as Drashti quits; and what was drawn whole since is not', async () => {
    const folder = folderWith('GraphiteDawnCache');
    const file = join(folder, 'warmed-before.json');
    await drewAt(folder, ['hall', 'live']);
    const text = readFileSync(file, 'utf8');
    // Something holds it, as a lock on Windows does: here a folder in its place, neither written over nor taken away.
    const held = (doing: () => void) => {
      rmSync(file);
      mkdirSync(file);
      doing();
      rmdirSync(file);
      writeFileSync(file, text);
    };
    const { warmed } = start(folder);
    held(() => {
      warmed.gpuGone();
    });
    expect(start(folder).warmed.mayHave('hall')).toBe(true);
    warmed.quits();
    expect(vi.mocked(writePrivateState).mock.lastCall?.[2], 'waits through a lock').toEqual({ flush: true });
    expect(start(folder).warmed.mayHave('hall')).toBe(false);

    writeFileSync(file, text);
    const next = start(folder);
    held(() => {
      next.warmed.forget();
    });
    next.warmed.gpuSaid();
    next.warmed.begins('live');
    next.warmed.drewWhole('live');
    await next.wait(KEEP_AFTER_MS);
    next.warmed.quits();
    expect(start(folder).warmed.mayHave('live')).toBe(true);
    expect(start(folder).warmed.mayHave('hall')).toBe(false);
  });

  it('a shader store made again while Drashti starts: warmed up again', async () => {
    for (const store of ['GraphiteDawnCache', 'ShaderCache', 'DawnGraphiteCache', 'GPUPersistentCache']) {
      const folder = folderWith('GrShaderCache', store);
      await drewAt(folder, ['hall']);
      const { warmed } = start(folder);
      warmed.gpuSaid();
      expect(await warmed.answer('hall'), store).toBe(true);
      renameSync(join(folder, store), join(folder, 'away'));
      expect(await warmed.answer('hall'), store).toBe(false);
      // Gone as Main started, then there with its old creation time, which Windows gives one made again within 15 s.
      const next = start(folder);
      renameSync(join(folder, 'away'), join(folder, store));
      next.warmed.gpuSaid();
      expect(await next.warmed.answer('hall'), store).toBe(false);
    }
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
      expect(JSON.parse(readFileSync(file, 'utf8')), text).toEqual({
        hall: expect.stringMatching(/^GraphiteDawnCache [\d.]+ chip A$/u) as string,
      });
    }
  });

  it('a folder it cannot write in: said in the log, never thrown', async () => {
    const folder = folderWith('GraphiteDawnCache');
    const { warmed, wait, lines } = start(folder);
    // A folder where the file is first written, beside its place: it cannot be.
    mkdirSync(join(folder, 'warmed-before.json.writing'));
    warmed.gpuSaid();
    warmed.begins('hall');
    warmed.drewWhole('hall');
    await wait(KEEP_AFTER_MS);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatch(/^Warm-up: not kept for the next start, which warms up again \(/u);
  });
});

describe('the chip as Chromium’s details name it', () => {
  it('the drawing’s own code: another build of the same version, with any script or style of its pages changed, is another', async () => {
    const pages = folderWith();
    const build = async (output: string, index: string) => {
      writeFileSync(join(pages, 'output.html'), output);
      writeFileSync(join(pages, 'index.html'), index);
      return drawingCode(pages);
    };
    const was = await build('<script src="./assets/output-A.js">', '<script src="./assets/index-A.js">');
    expect(await build('<script src="./assets/output-A.js">', '<script src="./assets/index-A.js">')).toBe(
      was,
    );
    expect(await build('<script src="./assets/output-B.js">', '<script src="./assets/index-A.js">')).not.toBe(
      was,
    );
    expect(await build('<script src="./assets/output-A.js">', '<script src="./assets/index-B.js">')).not.toBe(
      was,
    );
    await expect(drawingCode(folderWith())).rejects.toThrow();
  });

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
