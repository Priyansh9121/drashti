import type * as ChildProcess from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, it, vi } from 'vitest';
import type * as HelperPaths from '../system/helper-paths';
import { convertToPdf, OFFICE_CLOSED_MESSAGE } from './deck-converters';
import type * as Leftovers from './deck/leftovers';

/*
 * alpha.28 (10 Dec 2026): macOS 27 keeps other apps out of Office's own folder ("App Data" protection), where Drashti
 * hands PowerPoint for Mac its copy. The owner's import failed there with "EPERM: operation not permitted, mkdir", after
 * PowerPoint had been started, and then went on to Keynote, which asked for a newer version of itself. Now the folder
 * is made first: refused, nothing is started, and the operator reads one plain line.
 */

/** Every system helper asked for, by name: none of them is on any computer here, so none runs. */
const spawned = vi.hoisted(() => [] as string[]);
vi.mock('node:child_process', async (original) => {
  const actual = await original<typeof ChildProcess>();
  return {
    ...actual,
    spawn: (command: string, args: readonly string[], options: ChildProcess.SpawnOptions) => {
      spawned.push(command);
      return actual.spawn(command, args, options);
    },
  };
});
vi.mock('../system/helper-paths', async (original) => ({
  ...(await original<typeof HelperPaths>()),
  SYSTEM_HELPERS: new Proxy({}, { get: (_target, key) => `/drashti-placeholder-nowhere/${String(key)}` }),
}));
vi.mock('./deck/leftovers', async (original) => ({
  ...(await original<typeof Leftovers>()),
  officeCopyFolder: () =>
    Promise.reject(
      Object.assign(new Error('EPERM: operation not permitted, mkdir ‘placeholder Office folder’'), {
        code: 'EPERM',
      }),
    ),
}));

const roots: string[] = [];
afterEach(() => {
  spawned.length = 0;
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true });
});

it('says plainly that macOS keeps Drashti out of PowerPoint’s folder, and starts no app', async () => {
  const root = mkdtempSync(join(tmpdir(), 'drashti-office-closed-'));
  roots.push(root);
  const deck = join(root, 'Placeholder deck.ppt');
  writeFileSync(deck, 'placeholder');
  const result = await convertToPdf('powerpoint', deck, root, { platform: 'darwin' });
  expect(result).toMatchObject({ ok: false, officeClosed: true, message: OFFICE_CLOSED_MESSAGE });
  expect(spawned.filter((command) => /\/(open|osascript)$/u.test(command))).toEqual([]);
});

it('words the line for the operator: what macOS did, that no other app was tried, and what to do', () => {
  expect(OFFICE_CLOSED_MESSAGE).toMatch(/^macOS does not let Drashti hand files to PowerPoint/u);
  expect(OFFICE_CLOSED_MESSAGE).toContain('no other app was tried');
  expect(OFFICE_CLOSED_MESSAGE).toContain('File > Save As, PDF');
  expect(OFFICE_CLOSED_MESSAGE).not.toMatch(/EPERM|Group Containers|mkdir/u);
});
