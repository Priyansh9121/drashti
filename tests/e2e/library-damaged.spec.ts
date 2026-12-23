import { expect, test } from '@playwright/test';
import Database from 'better-sqlite3';
import { copyFileSync, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { launchApp, operatorPage, operatorReady, relaunchApp } from './helpers';

/*
 * A library a failing disk has damaged (alpha.31, sudden death): Drashti says so in plain words and goes. Never a
 * Drashti that runs with no window and no word, which nobody can see and which holds the place of the next start; so
 * with the library put back, the next start opens. Placeholder words only.
 */
/** An error box is no window a test can find: what it says goes into a file instead. */
function boxesInto(file: string): string[] {
  const hook = join(mkdtempSync(join(tmpdir(), 'drashti-boxes-')), 'boxes.cjs');
  writeFileSync(
    hook,
    `const { dialog } = require('electron');
     const said = (title, text) => require('node:fs').appendFileSync(${JSON.stringify(file)}, title + '\\n' + text + '\\n');
     Object.defineProperty(dialog, 'showErrorBox', { get: () => said, set: () => undefined });`,
  );
  return ['-r', hook];
}

const SPOILED: [string, (library: string) => void][] = [
  ['no library at all any more', (library) => writeFileSync(library, 'Placeholder rubbish '.repeat(500))],
  [
    'one page of it, which opens and fails at a later read',
    (library) => {
      const db = new Database(library, { readonly: true });
      const page = db
        .prepare("SELECT rootpage FROM sqlite_master WHERE name = 'timers'")
        .pluck()
        .get() as number;
      const size = db.pragma('page_size', { simple: true }) as number;
      db.close();
      const bytes = readFileSync(library);
      bytes.fill(0, (page - 1) * size, page * size);
      writeFileSync(library, bytes);
    },
  ],
];

for (const [what, spoil] of SPOILED)
  test(`a damaged library (${what}): Drashti says so and goes, and opens again once it is put back`, async () => {
    test.setTimeout(180_000);
    const first = await launchApp();
    await operatorReady(await operatorPage(first.app));
    await first.app.close();
    const library = join(first.userData, 'drashti.sqlite');
    const good = join(mkdtempSync(join(tmpdir(), 'drashti-good-library-')), 'drashti.sqlite');
    copyFileSync(library, good);
    spoil(library);

    const said = `${good}.said`;
    const { app } = await relaunchApp(first.userData, {}, {}, boxesInto(said));
    const child = app.process();
    await expect
      .poll(() => child.exitCode !== null || child.signalCode !== null, {
        timeout: 30_000,
        message: 'Drashti runs on with a library it cannot read',
      })
      .toBe(true);
    const words = existsSync(said) ? readFileSync(said, 'utf8') : '';
    expect(words, 'what it said before it went').toContain('Drashti cannot open its library');
    expect(words).toContain('The library file is damaged');
    expect(words).not.toMatch(/SQLITE|malformed/u);

    for (const journal of ['-wal', '-shm']) rmSync(`${library}${journal}`, { force: true });
    copyFileSync(good, library);
    const again = await relaunchApp(first.userData);
    await operatorReady(await operatorPage(again.app));
    await again.app.close();
  });
