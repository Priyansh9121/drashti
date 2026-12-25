import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { launchApp, operatorPage, operatorReady, type PageGlobals } from '../helpers/helpers';
import { allowTestTime, STRICT, vmCapTimed, waitsFor } from '../helpers/ci-virtual-mac';
import { freePort, setUpStream } from '../helpers/shows/stream-helpers';

const ENCODER_VM_CAP = 'ENCODER-VM-CAP';
const timed = vmCapTimed(ENCODER_VM_CAP);

// Real worker and FFmpeg recovery, generated inputs, recording only. Observe every status forwarded
// to Main so a quick recovery cannot hide whether the initial fault was ever delivered.
for (const fault of ['exit', 'spawn-error']) {
  test(`an encoder ${fault} reports failure before recording resumes in a new part`, async () => {
    const dir = mkdtempSync(join(tmpdir(), 'drashti-x87-encoder-'));
    const wrapper = join(dir, 'encoder-worker.cjs');
    writeFileSync(
      wrapper,
      `
const cp = require('node:child_process');
const spawn = cp.spawn;
let failed = false;
cp.spawn = function(file, args, options) {
  if (!failed && args.includes('pipe:1') && args.includes('-cluster_time_limit')) {
    failed = true;
    if (${JSON.stringify(fault)} === 'spawn-error') return spawn(${JSON.stringify(join(dir, 'missing-generated-encoder'))}, args, options);
    const child = spawn(file, args, options);
    child.once('spawn', () => child.kill('SIGKILL'));
    return child;
  }
  return spawn(file, args, options);
};
require('node:module').syncBuiltinESMExports();
require(process.argv.at(-1));
`,
    );
    const { app } = await launchApp({ DRASHTI_TEST_FAKE_DEVICES: '1' });
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      // CI's virtual Mac alone (O81, in O40/O41's shape): there, its processor starved (GA29p, in the minutes three other
      // tests failed on two VMs), the stream's worker, its encoder and its first frame took the first wait below past its
      // 20 s. Its allowance there, the test's timeout widened by as much, said in an ENCODER-VM-CAP line; strict elsewhere.
      const waits = await waitsFor(win);
      allowTestTime(ENCODER_VM_CAP, waits, 2);
      await app.evaluate(({ utilityProcess }, path) => {
        const fork = utilityProcess.fork.bind(utilityProcess);
        const reports: { encoding: boolean; error: string | null }[] = [];
        (globalThis as { x87EncoderReports?: typeof reports }).x87EncoderReports = reports;
        utilityProcess.fork = (modulePath, args, options) => {
          if (!modulePath.endsWith('stream-worker.js')) return fork(modulePath, args, options);
          const child = fork(path, [...(args ?? []), modulePath], options);
          child.on('message', (message: unknown) => {
            const m = message as { type?: string; status?: { encoding: boolean; error: string | null } };
            if (m.type === 'status' && m.status) reports.push(m.status);
          });
          return child;
        };
      }, wrapper);
      await setUpStream(app, win, await freePort(), dir, false);
      expect((await win.evaluate(() => (globalThis as PageGlobals).drashti.stream.startRecording())).ok).toBe(
        true,
      );
      await timed(waits, 'encoder fault reported', STRICT.drawMs, () =>
        expect
          .poll(
            () =>
              app.evaluate(
                () =>
                  (
                    globalThis as { x87EncoderReports?: { encoding: boolean; error: string | null }[] }
                  ).x87EncoderReports?.some((s) => !s.encoding && s.error?.includes('encoder')) ?? false,
              ),
            { timeout: waits.drawMs },
          )
          .toBe(true),
      );
      const status = () => win.evaluate(() => (globalThis as PageGlobals).drashti.stream.status());
      await expect.poll(async () => (await status()).recording.file).toContain(' part 2.mkv');
      await expect.poll(async () => (await status()).recording.bytes).toBeGreaterThan(10000);
      expect((await status()).recording.message).toBeNull();
    } finally {
      await app.close();
    }
  });
}
