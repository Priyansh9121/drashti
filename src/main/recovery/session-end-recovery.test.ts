import { EventEmitter } from 'node:events';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { EngineState } from '../../shared/engine/state';
import { initialEngineState } from '../../shared/engine/state';
import { RECOVERY_MAX_AGE_MS } from '../../shared/recovery';
import { textSlide } from '../engine/testing';
import { StopList, stopAtSessionEnd } from '../lifecycle';
import type { RecoveryFiles } from './live-state';
import { LiveStateWriter, startupRecovery } from './live-state';

/*
 * bh-review S3 (alpha.29 bug hunt, G9/K21): Windows shut down, restarted or signed out with Drashti open. Electron
 * sends no will-quit then, only the operator window's 'session-end', and Windows ends the process soon after. Before,
 * the clean-quit mark was never written, so a start within RECOVERY_MAX_AGE_MS (two services in a day, the computer
 * shut down between them) read it as a crash and put the last show back on the projectors, its sound in the hall.
 * Here the run is real (LiveStateWriter on a folder of its own, the next start's startupRecovery), and so is the
 * stop list; only the window is a stand-in that emits 'session-end' as Electron's does.
 */

let dir: string;
let files: RecoveryFiles;
let clock = 0;
const now = () => new Date(clock);
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** A show up: a slide on the screens. */
function showUp(): EngineState {
  const s = initialEngineState();
  return {
    ...s,
    live: { presentationId: 'p1', slideIndex: 2, slideCount: 5, arrangementId: null, playlist: null },
    layers: {
      ...s.layers,
      slide: { presentationId: 'p1', slideIndex: 2, slide: textSlide('s', 'x'), shownAt: 5, notes: '' },
    },
  };
}

/** A run of Drashti with the show up and saved, as it is when Windows ends the session. */
async function runWithShowUp() {
  const writer = new LiveStateWriter(files, { throttleMs: 10, now });
  writer.start(initialEngineState());
  writer.update(showUp());
  await pause(30);
  await writer.settle();
  return writer;
}

const evidence = (what: string, detail: unknown) =>
  `P_EVIDENCE_V1 bh-session-end ${what} ${JSON.stringify(detail)}`;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'drashti-session-end-'));
  files = { state: join(dir, 'live-state.json'), cleanMark: join(dir, 'live-state.clean') };
  clock = new Date(2026, 11, 17, 12, 0).getTime();
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('Windows ends the session with Drashti open (bh-review S3)', () => {
  it('without its session-end handled, the next start within the hours puts the show back (the bug’s own scenario)', async () => {
    const writer = await runWithShowUp();
    // Windows ends the process: no will-quit, no more saves.
    writer.stop();
    clock += 2 * 60 * 60 * 1000;
    expect(clock - new Date(2026, 11, 17, 12, 0).getTime()).toBeLessThan(RECOVERY_MAX_AGE_MS);
    expect(startupRecovery(files, { now: now() }).putBack).not.toBeNull();
  });

  it('the operator window’s session-end holds an update, marks the quit clean, then stops all as at a quit, so nothing comes back', async () => {
    const writer = await runWithShowUp();
    const order: string[] = [];
    const said: string[] = [];
    const stops = new StopList((name) => {
      order.push(`failed ${name}`);
    });
    stops.add('a service', () => order.push('service'));
    stops.addLast('clean-quit mark', () => {
      order.push('mark again');
      writer.markClean();
    });
    stops.addLast('updates (an install at quit)', () => order.push('updates'));
    const operatorWindow = new EventEmitter();
    stopAtSessionEnd(
      operatorWindow,
      {
        holdUpdate: () => order.push('hold update'),
        markClean: () => {
          order.push('mark');
          writer.markClean();
        },
      },
      stops,
      (line) => said.push(line),
    );
    expect(operatorWindow.emit('session-end')).toBe(true);
    // Windows ends the process right after.
    writer.stop();
    clock += 2 * 60 * 60 * 1000;
    const found = startupRecovery(files, { now: now() });
    expect(found, evidence('recovered-after-session-end', { found, order, said })).toEqual({
      cleanQuit: true,
      recentStop: false,
      putBack: null,
      tooOld: null,
    });
    expect(order).toEqual(['hold update', 'mark', 'service', 'mark again', 'updates']);
    expect(stops.done).toBe(true);
    expect(said).toEqual([
      'Windows is ending the session (shut down, restart or sign out): Drashti stops as at a quit',
    ]);
    // A will-quit after it (or a second session-end) stops nothing twice.
    expect(stops.run()).toEqual([]);
    operatorWindow.emit('session-end');
    expect(order).toEqual(['hold update', 'mark', 'service', 'mark again', 'updates']);
  });

  it('the mark is on the disk even when a stop after it fails, and the failure is said', async () => {
    const writer = await runWithShowUp();
    const failed: string[] = [];
    const stops = new StopList((name) => failed.push(name));
    stops.add('a stuck service', () => {
      throw new Error('stuck');
    });
    const operatorWindow = new EventEmitter();
    stopAtSessionEnd(
      operatorWindow,
      { holdUpdate: () => undefined, markClean: () => writer.markClean() },
      stops,
      () => undefined,
    );
    operatorWindow.emit('session-end');
    writer.stop();
    expect(failed).toEqual(['a stuck service']);
    expect(JSON.parse(readFileSync(files.cleanMark, 'utf8'))).toHaveProperty('session');
    expect(startupRecovery(files, { now: now() }).cleanQuit).toBe(true);
  });

  it('a first step that throws is said, and the mark and the stops still come', async () => {
    const writer = await runWithShowUp();
    const said: string[] = [];
    const stops = new StopList(() => undefined);
    const operatorWindow = new EventEmitter();
    stopAtSessionEnd(
      operatorWindow,
      {
        holdUpdate: () => {
          throw new Error('no updates here');
        },
        markClean: () => writer.markClean(),
      },
      stops,
      (line) => said.push(line),
    );
    operatorWindow.emit('session-end');
    writer.stop();
    expect(said[1]).toBe(
      'An update could not be held for the next quit as Windows ended the session: Error: no updates here',
    );
    expect(stops.done).toBe(true);
    expect(startupRecovery(files, { now: now() }).cleanQuit).toBe(true);
  });

  it('Main hands every operator window’s session-end to it: the update held, the live writer’s mark, the quit’s stops', () => {
    const main = readFileSync(join(__dirname, '..', 'index.ts'), 'utf8');
    const start = main.indexOf('const watchOperatorWindow = (win: BrowserWindow) => {');
    expect(start, 'watchOperatorWindow not found in src/main/index.ts').toBeGreaterThan(0);
    const body = main.slice(start, main.indexOf('\n  };', start));
    const at = body.indexOf('stopAtSessionEnd(');
    const call = at < 0 ? '' : body.slice(at, body.indexOf('\n    );', at));
    const wired =
      /^stopAtSessionEnd\(\s*win,\s*\{/u.test(call) &&
      /holdUpdate: \(\) => \{\s*updates\.holdForNextQuit\(\);\s*\}/u.test(call) &&
      /markClean: \(\) => \{\s*liveWriter\.markClean\(\);\s*\}/u.test(call) &&
      /\},\s*stops,/u.test(call);
    expect(wired, evidence('not-wired', { mentioned: at >= 0 })).toBe(true);
  });
});
