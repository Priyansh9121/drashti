import { expect, test } from '@playwright/test';
import { spawn } from 'node:child_process';
import { appendFileSync, mkdtempSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { letInBeforeStart } from '../e2e/helpers/access';

/*
 * The Performance check run here, quietly, one scenario at a time (the alpha.29 scope audit's row 13). pnpm test:perf
 * runs it as CI does, its output full screen, so on a computer someone is using it waits for DRASHTI_E2E_LOUD=1. This
 * runs the same self-test (DRASHTI_SELFTEST=performance on its own throwaway library, let in through the stand-in list
 * on 127.0.0.1) in quiet test mode (main/windows/quiet.ts: every window see-through and never in front, its pages
 * drawing as on a real screen): the scenario DRASHTI_PERF_SCENARIO names, with a CPU throttle where
 * DRASHTI_PERF_CPU_THROTTLE asks for one, every other DRASHTI_PERF_* passed on as given. It prints the check's summary
 * and checks, and appends its result line to PERF_LOCAL_OUT. Opt-in only (tests/settings/perf-local.playwright.config.ts),
 * never part of a CI run; stopped at PERF_LOCAL_STOP_MS (9.5 minutes unless given). Its figures are this computer's,
 * under whatever else runs on it: compare scenarios run side by side here, never with CI's.
 */

const STOP_MS = Number(process.env['PERF_LOCAL_STOP_MS'] ?? '') || 570_000;

test('the Performance check, quiet, one scenario', async () => {
  const scenario = process.env['DRASHTI_PERF_SCENARIO'] ?? '';
  test.skip(scenario === '', 'Name the scenario: DRASHTI_PERF_SCENARIO');
  test.setTimeout(STOP_MS + 60_000);
  const electron = createRequire(__filename)('electron') as string;
  const env: Record<string, string> = {};
  for (const [k, v] of Object.entries(process.env))
    if (v !== undefined && k !== 'ELECTRON_RUN_AS_NODE') env[k] = v;
  const accessHome = mkdtempSync(join(tmpdir(), 'drashti-perf-local-access-'));
  const access = (await letInBeforeStart(accessHome)).env;
  // Never the real list (as the Performance spec): the stand-in on 127.0.0.1.
  expect(access['DRASHTI_TEST_ACCESS_URL']).toMatch(/^http:\/\/127\.0\.0\.1:/u);
  Object.assign(env, {
    DRASHTI_SELFTEST: 'performance',
    DRASHTI_NO_QUIT_CONFIRM: '1',
    DRASHTI_TEST_QUIET: '1',
    ...access,
    DRASHTI_TEST_ACCESS_HOME: accessHome,
  });
  const began = Date.now();
  const { code, log } = await new Promise<{ code: number | null; log: string }>((resolve) => {
    const child = spawn(electron, ['.'], { env, stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    child.stdout.on('data', (d: Buffer) => (out += d.toString()));
    child.stderr.on('data', (d: Buffer) => (out += d.toString()));
    const timer = setTimeout(() => child.kill(), STOP_MS);
    child.on('exit', (exit) => {
      clearTimeout(timer);
      resolve({ code: exit, log: out });
    });
  });
  const line = log.split('\n').find((l) => l.startsWith('DRASHTI_PERFTEST_RESULT '));
  const result = line
    ? (JSON.parse(line.slice('DRASHTI_PERFTEST_RESULT '.length)) as {
        passed: boolean;
        checks: { name: string; ok: boolean; detail: string }[];
        summary: string;
      })
    : null;
  for (const l of log.split('\n')) if (/ Warm-up(?::| of )|Quiet test mode/u.test(l)) console.log(l);
  console.log(result?.summary ?? log.slice(-3000));
  for (const c of result?.checks ?? []) console.log(`${c.ok ? 'PASS' : 'FAIL'}  ${c.name} (${c.detail})`);
  const out = process.env['PERF_LOCAL_OUT'];
  if (out)
    appendFileSync(
      out,
      `${JSON.stringify({
        scenario,
        throttle: process.env['DRASHTI_PERF_CPU_THROTTLE'] ?? null,
        noImport: process.env['DRASHTI_PERF_NO_IMPORT'] === '1',
        exit: code,
        tookMs: Date.now() - began,
        result,
      })}\n`,
    );
  // The figures are the point: a check that failed is in them; only a run that gave none fails here.
  expect(result, log.slice(-3000)).not.toBeNull();
});
