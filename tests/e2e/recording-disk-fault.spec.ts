import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { notices } from './hall-looks';
import { launchApp, operatorPage, operatorReady, type PageGlobals } from './helpers';
import { logLines } from './log-lines';
import { freePort, setUpStream, streamPage } from './stream-helpers';

// Native worker + Main + real operator notice. Only the test-owned worker's filesystem calls fail;
// no disk is filled and no internet stream is opened. Unit tests separately cover encoder recovery.
for (const fault of ['sync-ENOSPC', 'sync-EIO', 'open-ENOSPC', 'write-ENOSPC', 'part-ENOSPC']) {
  test(`recording reports ${fault} to the operator and keeps earlier bytes`, async () => {
    const dir = mkdtempSync(join(tmpdir(), 'drashti-x87-disk-'));
    const arm = join(dir, 'fault-armed');
    const hit = join(dir, 'fault-hit');
    const wrapper = join(dir, 'disk-worker.cjs');
    writeFileSync(
      wrapper,
      `
const fs = require('node:fs');
const fault = ${JSON.stringify(fault)};
const armed = () => fs.existsSync(${JSON.stringify(arm)});
const failure = () => { fs.writeFileSync(${JSON.stringify(hit)}, fault); return Object.assign(new Error('Generated disk fault'), { code: fault.endsWith('EIO') ? 'EIO' : 'ENOSPC' }); };
const sync = fs.fdatasync;
fs.fdatasync = function(fd, done) { if (armed() && fault.startsWith('sync-')) return done(failure()); return sync(fd, done); };
// The recording's streams are opened on a descriptor (pipeline.ts), so their path is undefined: they are known by it.
const recordings = new Set();
const open = fs.openSync;
fs.openSync = function(file, flags, ...rest) {
  if (armed() && String(file).endsWith('.mkv') && flags === 'wx' && (fault === 'open-ENOSPC' || (fault === 'part-ENOSPC' && String(file).includes(' part ')))) throw failure();
  const fd = open(file, flags, ...rest);
  if (String(file).endsWith('.mkv')) recordings.add(fd);
  return fd;
};
const write = fs.WriteStream.prototype._write;
fs.WriteStream.prototype._write = function(chunk, encoding, done) {
  if (armed() && fault === 'write-ENOSPC' && recordings.has(this.fd)) return done(failure());
  return write.call(this, chunk, encoding, done);
};
const writev = fs.WriteStream.prototype._writev;
fs.WriteStream.prototype._writev = function(chunks, done) {
  if (armed() && fault === 'write-ENOSPC' && recordings.has(this.fd)) return done(failure());
  return writev.call(this, chunks, done);
};
require('node:module').syncBuiltinESMExports();
require(process.argv.at(-1));
`,
    );
    const { app, userData } = await launchApp({
      DRASHTI_TEST_FAKE_DEVICES: '1',
      // A still Program encodes at about 5 KB/s on CI's Mac (VideoToolbox): small parts, so the next one comes soon.
      DRASHTI_TEST_RECORD_PART_BYTES: fault === 'part-ENOSPC' ? '20000' : '100000',
    });
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      await app.evaluate(({ utilityProcess }, path) => {
        const fork = utilityProcess.fork.bind(utilityProcess);
        utilityProcess.fork = (modulePath, args, options) =>
          modulePath.endsWith('stream-worker.js')
            ? fork(path, [...(args ?? []), modulePath], options)
            : fork(modulePath, args, options);
      }, wrapper);
      await setUpStream(app, win, await freePort(), dir, false);
      // The stream's page's warm-up over first, untimed (GA29f's Mac, 17 Dec; stream-live.spec.ts:639's O42): its page
      // gives the encoder no frame until its show is on screen (capture.ts), and on CI's virtual Mac its warm-up, begun
      // as setUpStream opened it, ran into the 20 s for the first bytes. What this test measures is the recording alone.
      await expect((await streamPage(app)).getByTestId('program-root')).toHaveAttribute(
        'data-warm-up',
        /^(done|not-needed|skipped)$/u,
        { timeout: 60_000 },
      );
      const status = () => win.evaluate(() => (globalThis as PageGlobals).drashti.stream.status());
      if (fault === 'open-ENOSPC') writeFileSync(arm, 'generated fault');
      expect((await win.evaluate(() => (globalThis as PageGlobals).drashti.stream.startRecording())).ok).toBe(
        true,
      );
      let earlier: { file: string; bytes: Buffer } | undefined;
      if (fault !== 'open-ENOSPC') {
        try {
          await expect.poll(async () => (await status()).recording.bytes).toBeGreaterThan(10000);
        } catch (error) {
          // Why no bytes came, from Drashti's log (already without the key).
          const said = logLines(userData).filter((l) => /stream|encoder|Program|[Rr]ecording/u.test(l));
          console.log(`The recording wrote nothing. Its log:\n${said.slice(-60).join('\n')}`);
          throw error;
        }
        if (fault === 'part-ENOSPC') {
          // The first part is read once a later part than its next has begun: by then it was ended and written out.
          await expect
            .poll(() => readdirSync(dir).filter((file) => file.endsWith('.mkv')).length)
            .toBeGreaterThanOrEqual(3);
          const file = readdirSync(dir).find((file) => file.endsWith('.mkv') && !file.includes(' part '));
          if (!file) throw new Error('No earlier recording part');
          earlier = { file: join(dir, file), bytes: readFileSync(join(dir, file)) };
        }
        writeFileSync(arm, 'generated fault');
      }
      await expect
        .poll(() => {
          try {
            return readFileSync(hit, 'utf8');
          } catch {
            return '';
          }
        })
        .toBe(fault);
      await expect.poll(async () => (await status()).recording.state).toBe('off');
      const cause = fault === 'sync-EIO' ? 'disk could not keep what was written' : 'disk is full';
      expect((await status()).recording.message).toContain(cause);
      await expect.poll(async () => (await notices(win)).join(' ')).toContain(cause);
      if (earlier) expect(readFileSync(earlier.file)).toEqual(earlier.bytes);
    } finally {
      await app.close();
    }
  });
}
