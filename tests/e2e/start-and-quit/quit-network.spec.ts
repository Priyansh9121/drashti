import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { type ElectronApplication, expect, test } from '@playwright/test';
import { networkOn, NETWORK_ENV } from '../helpers/shows/devices';
import { launchApp, operatorPage, operatorReady } from '../helpers/helpers';
import { instanceLines } from '../helpers/log-lines';

/*
 * The owner, 11 Dec 2026 23:53: his third alpha.28 app opened with "While Drashti last ran, a problem was noted …: the
 * utility process 'Drashti network' was stopped by the system (code 2)". His second app had been stopped from the
 * terminal that started it: a Ctrl-C, signal 2 (SIGINT) to every process of its group at once. The network worker, a
 * Node utility process, died of it at once; Chromium's own helpers let it pass; Main turned it into a quit 16 ms later.
 * So Main heard of the worker's end before its quit began, said "starting it again" and journalled it as a problem.
 * Now the worker lets a Ctrl-C pass too, and the quit stops it (src/main/network/worker/worker.ts, network-service.ts).
 */

/** What the crash journal (src/main/logs/crash-journal.ts) holds about the network worker: none when it has no file. */
function networkInJournal(userData: string): string[] {
  const file = join(userData, 'crash-journal.json');
  if (!existsSync(file)) return [];
  const journal = JSON.parse(readFileSync(file, 'utf8')) as { entries: { what: string }[] };
  return journal.entries.map((e) => e.what).filter((what) => what.includes('Drashti network'));
}

/** This start's lines saying the network worker stopped by itself (network-service.ts). */
const workerStopLines = (userData: string): string[] =>
  instanceLines(userData).filter((line) => line.includes('Network: the worker stopped'));

/** Drashti with Phones on and listening. */
async function listening(): Promise<{ app: ElectronApplication; userData: string }> {
  const { app, userData } = await launchApp(NETWORK_ENV);
  const win = await operatorPage(app);
  await operatorReady(win);
  await networkOn(win);
  return { app, userData };
}

/** The quit ran its own way: Main said it was quitting, and how long its stops took. */
function quitItsOwnWay(userData: string): void {
  const lines = instanceLines(userData);
  expect(lines.some((line) => line.endsWith('[info] Quitting'))).toBe(true);
  expect(lines.some((line) => line.includes('Quit: how long each stop took'))).toBe(true);
}

test('a Ctrl-C in the terminal that started Drashti (signal 2 to its whole process group) quits it cleanly: the network worker is stopped by the quit, never noted as a problem', async () => {
  test.skip(
    process.platform === 'win32',
    'A Ctrl-C on Windows is a console event, not a signal to a process group',
  );
  test.setTimeout(90_000);
  const { app, userData } = await listening();
  const pid = app.process().pid;
  if (pid === undefined) throw new Error('Drashti has no process number');
  const closed = app.waitForEvent('close', { timeout: 30_000 });
  // Playwright starts Drashti as the leader of a process group of its own, as a terminal does: its Ctrl-C.
  process.kill(-pid, 'SIGINT');
  await closed;
  quitItsOwnWay(userData);
  expect({ said: workerStopLines(userData), journal: networkInJournal(userData) }).toEqual({
    said: [],
    journal: [],
  });
});

test('Quit (the way Cmd-Q goes: app.quit) with Phones on: the network stops once the quit has begun, never noted as a problem', async () => {
  test.setTimeout(90_000);
  const { app, userData } = await listening();
  const closed = app.waitForEvent('close', { timeout: 30_000 });
  await app.evaluate(({ app: electronApp }) => {
    setImmediate(() => {
      electronApp.quit();
    });
  });
  await closed;
  quitItsOwnWay(userData);
  expect({ said: workerStopLines(userData), journal: networkInJournal(userData) }).toEqual({
    said: [],
    journal: [],
  });
});
