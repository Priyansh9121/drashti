import { expect, test } from '@playwright/test';
import {
  DECODE_HARDWARE_SCRIPT,
  DECODE_PROFILE_NAMES,
  DECODE_PROFILES,
  decodeSizeOf,
} from '../../../src/main/convert/lighter-copies/decode-hardware';
import { launchApp, operatorPage, operatorReady } from '../helpers/helpers';
import { instanceLines, logText } from '../helpers/log-lines';

/*
 * The HEVC question's own page (hevc-page.ts) answers however the main process tidies its memory (alpha.21's first
 * item: on the owner's Mac, 2 of alpha.20's 5 starts never heard Chromium's answer at all, and CI's start-marks.spec:48
 * waited 60 s for it late in a run). The page lives in a view no window holds: once nothing in Drashti holds it either,
 * a garbage collection may take it, and its question with it. No content: a blank page.
 */

/** The HEVC question's answer, as the log says it. */
const HEVC_ANSWERED = /This computer (plays|cannot play) HEVC video/u;

test('the HEVC question’s page answers even when the main process collects its garbage while it waits (Chromium’s answer 15 s late)', async () => {
  test.setTimeout(120_000);
  const { app, userData } = await launchApp({ DRASHTI_TEST_HEVC_ANSWER_MS: '15000' });
  try {
    const log = () => logText(userData);
    await operatorReady(await operatorPage(app));
    // The question is on its way, in its blank page.
    await expect
      .poll(() =>
        app.evaluate(
          ({ webContents }) =>
            webContents.getAllWebContents().filter((c) => c.getURL() === 'about:blank').length,
        ),
      )
      .toBe(1);
    expect(log()).not.toMatch(HEVC_ANSWERED);
    // The main process tidies its memory, as it may at any moment, several times over.
    await app.evaluate(() => {
      const v8 = process.getBuiltinModule('node:v8');
      const vm = process.getBuiltinModule('node:vm');
      v8.setFlagsFromString('--expose_gc');
      const collect = vm.runInNewContext('gc') as () => void;
      for (let i = 0; i < 5; i++) collect();
    });
    // The answer still comes, and the page goes after it.
    await expect.poll(log, { timeout: 60_000 }).toMatch(HEVC_ANSWERED);
    await app.close();
  } finally {
    await app.close().catch(() => undefined);
  }
});

/** The run's codec answer, as the log says it (decode-hardware.ts decodeHardwareLine): each profile and its word. */
const CODECS_SAID =
  /Video codecs this computer decodes at 2160p60, and at 4320p60 \(-8k\), as Chromium said \(power-efficient = hardware\): (.+?)\r?$/u;
const CODECS_NOT_TOLD = 'Which video codecs this computer decodes in hardware could not be told';

/** This start's codec line, and what it says of each profile ('hardware', 'software', 'not said'); null before it. */
function codecsLogged(userData: string): { line: string; said: Record<string, string> | null } | null {
  const line = instanceLines(userData).find((l) => CODECS_SAID.test(l) || l.includes(CODECS_NOT_TOLD));
  if (line === undefined) return null;
  const listed = CODECS_SAID.exec(line)?.[1];
  if (listed === undefined) return { line, said: null };
  return {
    line,
    said: Object.fromEntries(
      listed.split(', ').map((item) => [item.slice(0, item.indexOf(' ')), item.slice(item.indexOf(' ') + 1)]),
    ),
  };
}

test('the run’s codec answer in the log is what Chromium tells the operator page of the same questions, at 2160p60 and 4320p60 (N34)', async () => {
  // N34 (alpha.27): the lighter copies read which codecs this computer decodes in hardware from the answer the HEVC
  // question's page gets (hevc-page.ts), logged once a run. The operator page, asked the very same question the same
  // way (DECODE_HARDWARE_SCRIPT by executeJavaScript), must be told the same, profile by profile, on every runner.
  test.setTimeout(120_000);
  const { app, userData } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    await expect.poll(() => codecsLogged(userData)?.line ?? null, { timeout: 60_000 }).not.toBeNull();
    const logged = codecsLogged(userData);
    const answers: unknown = await app.evaluate(
      ({ webContents }, { url, script }) => {
        const operator = webContents.getAllWebContents().find((c) => c.getURL() === url);
        if (!operator) throw new Error('The operator page’s contents were not found.');
        return operator.executeJavaScript(script) as Promise<unknown>;
      },
      { url: win.url(), script: DECODE_HARDWARE_SCRIPT },
    );
    // Beside them in the job log: what the operator page is told of each (HEVC's support among them).
    const page = await win.evaluate(
      async (asked) =>
        Promise.all(
          asked.map(async ([profile, contentType, width, height, bitrate]) => {
            try {
              const said = await navigator.mediaCapabilities.decodingInfo({
                type: 'file',
                video: { contentType, width, height, bitrate, framerate: 60 },
              });
              return {
                profile,
                can: document.createElement('video').canPlayType(contentType),
                supported: said.supported,
                smooth: said.smooth,
                powerEfficient: said.powerEfficient,
              };
            } catch (error) {
              return { profile, error: String(error) };
            }
          }),
        ),
      DECODE_PROFILE_NAMES.map((name) => {
        const { width, height, bitrate } = decodeSizeOf(name);
        return [name, DECODE_PROFILES[name], width, height, bitrate] as const;
      }),
    );
    console.log(
      `DECODE-HARDWARE ${JSON.stringify({ log: logged?.line ?? null, operatorPage: answers, page })}`,
    );
    if (!Array.isArray(answers) || answers.length !== DECODE_PROFILE_NAMES.length)
      throw new Error(`The operator page gave no answer to the question: ${JSON.stringify(answers)}`);
    const told = Object.fromEntries(
      DECODE_PROFILE_NAMES.map((name, index) => {
        const one: unknown = answers[index];
        return [name, one === true ? 'hardware' : one === false ? 'software' : 'not said'];
      }),
    );
    expect(
      logged?.said,
      'the log’s codec line, profile by profile, against the operator page’s answers',
    ).toEqual(told);
  } finally {
    await app.close();
  }
});
