import { _electron, expect, test } from '@playwright/test';
import { build } from 'esbuild';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { PbrResult } from './transition-pbr-probe';

/*
 * trans-b's four-row real-3D PBR transition probe (SC-SCOPE row 12; REWORKS-R2-ALLOCATION.md), as designed there:
 * the app's own rework surface and Three.js scene bundled from source, run in a private window (hidden, sandboxed, no
 * Node, no preload, no production Main or IPC, its own data folders), for Depth shutters (barn-doors-v) and Nested frame
 * passage (zoom-through) at 1024 × 645 and 1280 × 720. JSON and hashes only: no picture is kept.
 */

test.use({ screenshot: 'off', trace: 'off', video: 'off' });

test('the two real-3D reworks draw real PBR volumes, seek exactly and survive a context loss', async ({
  browserName: _browserName,
}, info) => {
  const dir = info.outputPath('private-pbr-probe');
  mkdirSync(dir, { recursive: true });
  await build({
    entryPoints: [join(process.cwd(), 'tests/e2e/transition-pbr-probe.ts')],
    outfile: join(dir, 'entry.js'),
    bundle: true,
    format: 'iife',
    platform: 'browser',
    sourcemap: false,
    logLevel: 'silent',
  });
  writeFileSync(
    join(dir, 'index.html'),
    '<!doctype html><meta charset="utf-8"><title>Private transition volumes probe</title><script src="./entry.js"></script>',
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
    await expect.poll(() => page.evaluate(() => typeof window.runPbrProbe)).toBe('function');
    const result: PbrResult = await page.evaluate(async () => {
      const run = window.runPbrProbe;
      if (!run) throw new Error('The probe did not load');
      return run();
    });
    writeFileSync(join(dir, 'PBR-PROBE-RESULT.json'), `${JSON.stringify(result, null, 2)}\n`);
    // The receipt goes to the run's log: a passing test's own folder is not kept.
    console.log(`PBR probe result: ${JSON.stringify(result)}`);
    expect(result.rows).toHaveLength(4);
    expect(result.raf).toBe(0);
    for (const row of result.rows) {
      const label = `${row.kind} ${String(row.size.width)}×${String(row.size.height)}`;
      for (const point of [row.first, row.other, row.repeated, row.endpoint]) {
        expect(point.ok, label).toBe(true);
        expect(point.error, `${label} GL_NO_ERROR`).toBe(0);
      }
      expect(row.first.drawn, `${label} non-empty volume`).toBeGreaterThan(0);
      expect(row.other.drawn, `${label} non-empty volume`).toBeGreaterThan(0);
      expect(row.endpoint.drawn, `${label} transparent endpoint`).toBe(0);
      expect(row.repeated.hash, `${label} repeated seek`).toBe(row.first.hash);
      expect(row.other.hash, `${label} another seek`).not.toBe(row.first.hash);
      expect(row.failures, `${label} one failure on loss`).toBe(1);
      expect(row.lost, label).toBe(true);
      expect(row.fallback, `${label} paints nothing after loss`).toBe(false);
      expect(row.hiddenAfterLoss, `${label} canvas hidden after loss`).toBe(true);
      expect(row.ownedNodesAfterDispose, `${label} disposal`).toBe(0);
    }
  } finally {
    await app.close();
  }
});
