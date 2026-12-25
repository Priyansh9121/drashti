import { _electron, expect, test } from '@playwright/test';
import { build } from 'esbuild';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { HALL_DEPTHS, HALL_MOVES } from '../../../src/shared/slides/hall-moves';
import type { ProbeResult } from './hall-moves-probe';

/*
 * Every change of "Water, glass and light", and the doors and the passage under Depth, on a real graphics context: the
 * app's own drawing (render/transition/hall-moves.ts) bundled from source and run in a private window (hidden, sandboxed, no Node,
 * no preload, no production Main or IPC, its own data folders) at 1024 × 645 and 1280 × 720. Numbers and hashes only: no
 * picture is kept. Until 25 Dec it asked the same of the two three.js scenes that the doors and the passage were.
 */

test.use({ screenshot: 'off', trace: 'off', video: 'off' });

test('each change of the whole slide draws on a real context, seeks exactly, ends on the slide and says when it is lost', async ({
  browserName: _browserName,
}, info) => {
  const dir = info.outputPath('private-hall-probe');
  mkdirSync(dir, { recursive: true });
  await build({
    entryPoints: [join(process.cwd(), 'tests/e2e/transitions/hall-moves-probe.ts')],
    outfile: join(dir, 'entry.js'),
    bundle: true,
    format: 'iife',
    platform: 'browser',
    sourcemap: false,
    logLevel: 'silent',
  });
  writeFileSync(
    join(dir, 'index.html'),
    '<!doctype html><meta charset="utf-8"><title>Private slide changes probe</title><script src="./entry.js"></script>',
  );
  const main = join(dir, 'main.cjs');
  writeFileSync(
    main,
    `const {app,BrowserWindow}=require('electron');
const fs=require('node:fs'),path=require('node:path');
const dir=${JSON.stringify(dir)};
for(const name of ['private-user-data','private-session-data','private-logs','private-crash-dumps'])fs.mkdirSync(path.join(dir,name),{recursive:true});
app.setPath('userData',path.join(dir,'private-user-data'));
app.setPath('sessionData',path.join(dir,'private-session-data'));
app.setPath('crashDumps',path.join(dir,'private-crash-dumps'));
app.setAppLogsPath(path.join(dir,'private-logs'));
if(process.platform==='darwin')app.setActivationPolicy('accessory');
app.whenReady().then(()=>{
 const w=new BrowserWindow({show:false,width:1280,height:720,webPreferences:{nodeIntegration:false,contextIsolation:true,sandbox:true,backgroundThrottling:false}});
 void w.loadFile(path.join(dir,'index.html'));
});`,
  );
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env))
    if (value !== undefined && key !== 'ELECTRON_RUN_AS_NODE') env[key] = value;
  const app = await _electron.launch({ args: [main], env });
  try {
    const page = await app.firstWindow();
    await page.waitForLoadState('load');
    await expect.poll(() => page.evaluate(() => typeof window.runHallProbe)).toBe('function');
    const result: ProbeResult = await page.evaluate(async () => {
      const run = window.runHallProbe;
      if (!run) throw new Error('The probe did not load');
      return run();
    });
    writeFileSync(join(dir, 'HALL-PROBE-RESULT.json'), `${JSON.stringify(result, null, 2)}\n`);
    // The receipt goes to the run's log: a passing test's own folder is not kept.
    console.log(`Hall probe result: ${JSON.stringify(result)}`);
    expect(result.rows).toHaveLength(2 * (HALL_MOVES.length + HALL_DEPTHS.length));
    expect(result.raf).toBe(0);
    for (const row of result.rows) {
      const label = `${row.kind} ${String(row.size.width)}×${String(row.size.height)}`;
      for (const point of [row.start, row.first, row.other, row.repeated, row.end]) {
        expect(point.ok, label).toBe(true);
        expect(point.error, `${label} GL_NO_ERROR`).toBe(0);
      }
      expect(row.start.fromOld, `${label} the old slide at the press`).toBeLessThanOrEqual(1);
      expect(row.end.fromNext, `${label} the next slide at the end`).toBeLessThanOrEqual(1);
      for (const part of [row.first, row.other]) {
        expect(part.fromOld, `${label} on its way`).toBeGreaterThan(16);
        expect(part.fromNext, `${label} on its way`).toBeGreaterThan(16);
      }
      expect(row.repeated.hash, `${label} repeated seek`).toBe(row.first.hash);
      expect(row.other.hash, `${label} another seek`).not.toBe(row.first.hash);
    }
    expect(result.losses).toEqual([
      { lost: true, refused: true },
      { lost: true, refused: true },
    ]);
  } finally {
    await app.close();
  }
});
