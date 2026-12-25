import { expect, test } from '@playwright/test';
import { spawn } from 'node:child_process';
import type * as Fs from 'node:fs';
import { writeFileSync } from 'node:fs';
import type Electron from 'electron';
import { launchApp, operatorPage, operatorReady } from './helpers';
import { logText } from './log-lines';

/**
 * Drashti as launchApp starts it, but by a program that has gone, so nobody reads what it says, and with no test program
 * attached: under one, Node waits at a process's very end for a debugger to let go. Its number, once its operator window
 * is drawn. `first` is run in its main process before Drashti's own code, with `words` alone: nothing else of the test is
 * there. Whoever asks for it ends it.
 */
export async function startAlone(
  first?: (electron: typeof Electron, fs: typeof Fs, words: string[]) => void,
  words: string[] = [],
): Promise<{ pid: number; userData: string }> {
  const { app, userData } = await launchApp();
  await operatorReady(await operatorPage(app));
  const { env, program } = await app.evaluate(() => ({
    env: { ...process.env },
    program: process.execPath,
  }));
  await app.close();
  const drawn = () => logText(userData).split('Start: operator window drawn').length;
  const before = drawn();
  const args = [process.env['DRASHTI_E2E_APP_DIR'] ?? '.'];
  if (first) {
    const file = test.info().outputPath('first.cjs');
    writeFileSync(
      file,
      `(${String(first)})(require('electron'), require('node:fs'), ${JSON.stringify(words)});\n`,
    );
    args.unshift('-r', file);
  }
  const child = spawn(program, args, { env, stdio: ['ignore', 'pipe', 'pipe'] });
  child.stdout.destroy();
  child.stderr.destroy();
  try {
    await expect.poll(drawn, { timeout: 60_000, message: 'it did not start' }).toBeGreaterThan(before);
  } catch (error) {
    child.kill('SIGKILL');
    throw error;
  }
  return { pid: child.pid ?? 0, userData };
}
