import { expect, test } from '@playwright/test';
import Database from 'better-sqlite3';
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { differences, hallReady, keep, NEW, OLD, start, troubles } from './hard-upgrade-run';
import { DECK_STAND_INS, fillLibrary, fillNewThings, readEverything } from './hard-upgrade-data';
import {
  chooseMenuItem,
  killApp,
  outputPage,
  savedLive,
  setUpScreen,
  type PageGlobals,
} from '../../helpers/helpers';
import { engineState, goLive } from '../../helpers/shows/placeholder-slides';

/*
 * Between two releases (alpha.31's hard testing): a backup of one restored in the other; a crash while live in one,
 * the next start in the other; and settings and state files that hold values nobody knows. How it is run:
 * hard-upgrade.strict.ts.
 */

const old = OLD.get('30') ?? '';
/** What a restored library may read otherwise on another computer: when, not what. */
const elsewhere = /At$|\.updatedAt|\.lastUsed|\.modified/u;

for (const [name, from, to] of [
  ['alpha.30’s backup restored in this build', old, NEW],
  ['this build’s backup restored in alpha.30', NEW, old],
] as const)
  test(name, async () => {
    test.setTimeout(420_000);
    test.skip(!old, 'A31_OLD_APPS names no alpha.30');
    const label = from === NEW ? 'backup-31-in-30' : 'backup-30-in-31';
    const first = await start(from, undefined, DECK_STAND_INS);
    const filled = await fillLibrary(first.win);
    if (from === NEW) await fillNewThings(first.win, filled.ids['repeat'] ?? '');
    const before = await readEverything(first.win);
    const backups = mkdtempSync(join(tmpdir(), 'drashti-a31-backups-'));
    await first.app.evaluate(({ dialog }, into) => {
      dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [into] });
      dialog.showMessageBox = () => Promise.resolve({ response: 0, checkboxChecked: true });
    }, backups);
    await chooseMenuItem(first.app, 'backup-library');
    await expect(first.win.getByRole('alert').filter({ hasText: 'Library backed up to' })).toBeVisible({
      timeout: 60_000,
    });
    await first.app.close();
    const [backup = ''] = readdirSync(backups);

    const second = await start(to, undefined, { DRASHTI_TEST_NO_RELAUNCH: '1' });
    const asked: string[] = [];
    await second.app.evaluate(
      ({ dialog }, folder) => {
        const said: string[] = [];
        (globalThis as { x10Said?: string[] }).x10Said = said;
        dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [folder] });
        dialog.showMessageBox = (...args: unknown[]) => {
          const o = args.at(-1) as { message?: string; detail?: string; buttons?: string[] };
          said.push(`${o.message ?? ''} | ${o.detail ?? ''} | ${(o.buttons ?? []).join(' / ')}`);
          return Promise.resolve({ response: 0, checkboxChecked: false });
        };
        dialog.showMessageBoxSync = () => 0;
      },
      join(backups, backup),
    );
    const closed = second.app.waitForEvent('close', { timeout: 60_000 }).then(() => true);
    await chooseMenuItem(second.app, 'restore-library');
    const refused = second.win.getByRole('alert').first();
    const went = await Promise.race([
      closed,
      refused.waitFor({ timeout: 60_000 }).then(
        () => false,
        () => true,
      ),
    ]);
    if (!went) {
      asked.push(await refused.innerText());
      await keep(second.win, `${label}-refused`, asked);
    }
    expect(went, `the restore was refused: ${asked.join()}`).toBe(true);
    await closed;
    const third = await start(to, second.userData);
    const after = await readEverything(third.win);
    const other = differences(before, after).filter((l) => !elsewhere.test(l.split(':')[0] ?? ''));
    await keep(third.win, label, { other, log: troubles(second.userData) });
    await third.app.close();
    for (const list of ['presentations', 'playlists', 'messages', 'lowerThirds', 'media'])
      expect((after[list] as unknown[]).length, `${list} after the restore`).toBe(
        (before[list] as unknown[]).length,
      );
  });

for (const [name, from, to, version] of [
  ['a crash while live in alpha.30, started again as this build', old, NEW, 30],
  ['a crash while live in this build, started again as alpha.30', NEW, old, 31],
] as const)
  test(name, async () => {
    test.setTimeout(240_000);
    test.skip(!old, 'A31_OLD_APPS names no alpha.30');
    const first = await start(from);
    const filled = await fillLibrary(first.win);
    await setUpScreen(first.win, 'Placeholder big screen');
    let hall = await outputPage(first.app);
    await hallReady(hall);
    const welcome = filled.ids['welcomeId'] ?? '';
    expect(await goLive(first.win, welcome, 0)).toMatchObject({ ok: true });
    const words = (await hall.getByTestId('output-root').innerText()).trim();
    await first.win.evaluate(
      (timerId) =>
        (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'showAudienceTimer', timerId }),
      Object.values(
        (await engineState(first.win)).timers as unknown as Record<string, { id: string; name: string }>,
      ).find((t) => t.name === 'Corner timer')?.id ?? '',
    );
    await savedLive(first.userData, (s) => JSON.stringify(s).includes(welcome));
    await killApp(first.app);
    const next = await start(to, first.userData);
    hall = await outputPage(next.app);
    await hallReady(hall);
    const state = await engineState(next.win);
    const recovery = await next.win.evaluate(() => (globalThis as PageGlobals).drashti.app.recovery());
    await keep(hall, `crash-${String(version)}-hall`, {
      words,
      now: (await hall.getByTestId('output-root').innerText()).trim(),
      slide: state.layers.slide,
      recovery,
      log: troubles(first.userData),
    });
    await keep(next.win, `crash-${String(version)}-operator`);
    if (version === 30)
      await expect(hall.getByTestId('output-root')).toContainText(words.split('\n')[0] ?? '');
    // Whatever came back, the volunteer goes on.
    expect(await goLive(next.win, welcome, 0)).toMatchObject({ ok: true });
    await expect(hall.getByTestId('output-root')).toContainText(words.split('\n')[0] ?? '');
    await next.app.close();
  });

/** A seeded chance (mulberry32), so that every find comes again. */
function chance(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

const STRANGE: unknown[] = [
  'placeholder-later',
  '',
  -1,
  1e12,
  0.5,
  null,
  [],
  {},
  { later: true },
  true,
  false,
];

/** As JSON writes it, which is nothing for what is not there. */
const written = (value: unknown): string | undefined => JSON.stringify(value);

/** One value somewhere inside `value`, made one nobody knows; where, for the find. */
function strange(value: unknown, random: () => number, path = ''): [unknown, string] {
  const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)] as T;
  if (value !== null && typeof value === 'object' && Object.keys(value).length > 0 && random() < 0.93) {
    const key = pick(Object.keys(value));
    const [inner, at] = strange((value as Record<string, unknown>)[key], random, `${path}.${key}`);
    if (Array.isArray(value)) return [value.map((v: unknown, i) => (String(i) === key ? inner : v)), at];
    return [{ ...value, [key]: inner }, at];
  }
  const other = pick(STRANGE.filter((v) => JSON.stringify(v) !== JSON.stringify(value)));
  return [other, `${path}: ${String(written(value)?.slice(0, 60))} -> ${JSON.stringify(other)}`];
}

test('settings and state files with values nobody knows: it opens, everything made is there, and the hall works', async () => {
  const seeds = (process.env['A31_SEEDS'] ?? '1,2,3').split(',').map(Number);
  test.setTimeout(120_000 + seeds.length * 60_000);
  const first = await start(NEW, undefined, DECK_STAND_INS);
  const filled = await fillLibrary(first.win);
  await fillNewThings(first.win, filled.ids['repeat'] ?? '');
  await setUpScreen(first.win, 'Placeholder big screen');
  const before = await readEverything(first.win);
  await first.app.close();
  const { userData } = first;
  const file = join(userData, 'drashti.sqlite');
  const library = readFileSync(file);
  // Who may use this computer is not a setting (it is signed, and its own specs change it).
  const states = readdirSync(userData).filter((n) => n.endsWith('.json') && !n.includes('access'));
  const kept = new Map(states.map((n) => [n, readFileSync(join(userData, n), 'utf8')]));
  const faults: string[] = [];
  for (const seed of seeds) {
    const random = chance(seed);
    const changes: string[] = [];
    writeFileSync(file, library);
    const db = new Database(file);
    const rows = db.prepare("SELECT key, value FROM app_meta WHERE key LIKE 'setting.%'").all() as {
      key: string;
      value: string;
    }[];
    for (const { key, value } of rows) {
      const [now, at] = strange(JSON.parse(value), random, key);
      changes.push(at);
      db.prepare('UPDATE app_meta SET value = ? WHERE key = ?').run(JSON.stringify(now), key);
    }
    db.pragma('wal_checkpoint(TRUNCATE)');
    db.close();
    for (const [name, text] of kept) {
      const [now, at] = strange(JSON.parse(text), random, name);
      changes.push(at);
      writeFileSync(join(userData, name), JSON.stringify(now));
    }
    console.log(
      `seed ${String(seed)}: ${String(changes.length)} values changed in ${String(rows.length)} settings and ${String(kept.size)} files`,
    );
    try {
      const { app, win } = await start(NEW, userData);
      const after = await readEverything(win);
      const other = differences(before, after);
      await keep(win, `strange-${String(seed)}`, { changes, other, log: troubles(userData).slice(-40) });
      for (const list of [
        'presentations',
        'playlists',
        'messages',
        'lowerThirds',
        'media',
        'templates',
        'music',
      ])
        if (written(after[list])?.length !== written(before[list])?.length)
          faults.push(`seed ${String(seed)}: ${list} are not as they were`);
      for (const [list, value] of Object.entries(after))
        if (typeof value === 'string' && value.startsWith('FAILED'))
          faults.push(`seed ${String(seed)}: ${list} cannot be read: ${value}`);
      const went = await goLive(win, filled.ids['welcomeId'] ?? '', 0);
      if (!went.ok) faults.push(`seed ${String(seed)}: nothing can go up: ${JSON.stringify(went)}`);
      await app.close();
    } catch (error) {
      faults.push(`seed ${String(seed)}: ${String(error).slice(0, 400)} | ${changes.join(' | ')}`);
    }
  }
  expect(faults).toEqual([]);
});
