import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  dropFiles,
  importAndGetIds,
  killApp,
  launchApp,
  operatorPage,
  operatorReady,
  type PageGlobals,
  relaunchApp,
  savedLive,
  setUpScreen,
} from '../helpers/helpers';
import { logText } from '../helpers/log-lines';
import { engineState } from '../helpers/shows/placeholder-slides';
import { makeTestImage } from '../helpers/shows/test-media';

/*
 * alpha.33 (the owner, 30 Dec 2026: "when opening, why is there a playlist which i deleted last time before closing … i
 * had a rogue playlist"): no playlist comes into being unless a person puts something in it or asks for one, and after
 * every start there is exactly what the person left. By hand, 200 rounds in all by default:
 *   A31_ROUNDS=50 A31_SEED=2 ... playwright test -c tests/settings/strict.playwright.config.ts a33-rogue
 */
const ROUNDS = Number(process.env['A31_ROUNDS'] ?? 200);
const SEED = Number(process.env['A31_SEED'] ?? 1);
const QUICK = { DRASHTI_TEST_SMART_SCAN_MS: '1000', DRASHTI_TEST_SMART_SETTLE_MS: '300' };

let dir = '';
test.beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'drashti-a33-rogue-'));
});
test.afterEach(() => {
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

/** Every playlist and folder the main process has: its id, the folder it is in and its rows. */
const held = (win: Page) =>
  win.evaluate(async () =>
    (await (globalThis as PageGlobals).drashti.playlists.tree()).map(
      (n) => `${n.id} in ${n.parentId ?? 'none'} rows ${String(n.itemCount)}`,
    ),
  );
const lists = (win: Page) =>
  win.evaluate(async () =>
    (await (globalThis as PageGlobals).drashti.playlists.tree()).map((n) => ({
      id: n.id,
      name: n.name,
      folder: n.isFolder,
    })),
  );

async function dialogPicks(app: ElectronApplication, paths: string[]): Promise<void> {
  await app.evaluate(({ dialog }, chosen) => {
    dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: chosen });
  }, paths);
}

async function toMode(win: Page, mode: 'simple' | 'pro'): Promise<void> {
  await win.evaluate((m) => (globalThis as PageGlobals).drashti.app.setMode(m), mode);
  await expect(win.getByTestId('simple-mode')).toHaveCount(mode === 'simple' ? 1 : 0);
}

/** Delete a playlist or a folder on the left as a person does; `sure`: whether to wait until it has gone. */
async function deleteOne(win: Page, id: string, sure = true): Promise<void> {
  const node = win.locator(`[data-testid="playlist-node"][data-node-id="${id}"]`);
  await node.click({ button: 'right' });
  await win.getByRole('menuitem', { name: 'Delete…' }).click();
  await win.getByTestId('remove-confirm').getByRole('button', { name: 'Delete', exact: true }).click();
  if (sure) await expect(node).toHaveCount(0);
}

test('a look at Simple Mode makes nothing, however often, and after a restart there is nothing; the first thing added makes one, whose Undo takes it away too', async () => {
  test.setTimeout(240_000);
  const { app, userData } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  for (let n = 0; n < 10; n++) {
    await toMode(win, 'simple');
    await expect(win.getByTestId('no-playlist-open')).toBeVisible();
    await toMode(win, 'pro');
  }
  expect(await held(win)).toEqual([]);

  await toMode(win, 'simple');
  const [one = '', two = '', three = ''] = [
    await makeTestImage(win, join(dir, 'Placeholder one.png'), { color: '#1e3a8a' }),
    await makeTestImage(win, join(dir, 'Placeholder two.png'), { color: '#7c2d12' }),
    await makeTestImage(win, join(dir, 'Placeholder three.png'), { color: '#365314' }),
  ];
  await dropFiles(win, win.getByTestId('no-playlist-open'), [one], { overlay: false });
  await expect(win.getByTestId('playlist-item')).toHaveCount(1);
  expect((await lists(win)).map((l) => l.name)).toEqual([expect.stringMatching(/^Sabha, /u)]);
  await win.getByTestId('undo-removal').getByRole('button', { name: 'Undo' }).click();
  await expect(win.getByTestId('no-playlist-open')).toBeVisible();
  expect(await held(win)).toEqual([]);

  // Two drops, the second before the first has come in: one playlist, both in it.
  const none = win.getByTestId('no-playlist-open');
  await dropFiles(win, none, [two], { overlay: false });
  await dropFiles(win, win.getByTestId('column-right'), [three], { overlay: false });
  await expect(win.getByTestId('playlist-item')).toHaveCount(2);
  const [day] = await lists(win);
  expect(await lists(win)).toHaveLength(1);
  await deleteOne(win, day?.id ?? '');
  expect(await held(win)).toEqual([]);
  await toMode(win, 'pro');
  await toMode(win, 'simple');
  // Killed in Simple Mode: it comes back in it, with none open and none made.
  await killApp(app);
  const again = await relaunchApp(userData);
  const win2 = await operatorPage(again.app);
  await operatorReady(win2);
  await expect(win2.getByTestId('no-playlist-open')).toBeVisible();
  expect(await held(win2)).toEqual([]);
  // The log: which, by whom, and what was there at the start; no name.
  const text = logText(userData);
  const short = (day?.id ?? '').slice(0, 8);
  expect(text).toContain(`Playlists: made for the first thing the operator added in Simple Mode: ${short}`);
  expect(text).toContain(`Playlists: deleted by the operator: ${short}`);
  expect(text).toContain('Playlists at the start: none');
  expect(text).not.toContain(day?.name ?? 'Sabha, ');
  await again.app.close();
});

test('a playlist deleted while its picture is up is not opened again after a crash, nor on the way back from Simple Mode; the picture stays up', async () => {
  test.setTimeout(240_000);
  const { app, userData } = await launchApp();
  const win = await operatorPage(app);
  await operatorReady(win);
  await setUpScreen(win);
  const picture = await makeTestImage(win, join(dir, 'Placeholder up.png'), { color: '#1e3a8a' });
  const [mediaId = ''] = await importAndGetIds(win, [picture]);
  const id = await win.evaluate(async (media) => {
    const { playlists } = (globalThis as PageGlobals).drashti;
    const made = await playlists.create('Placeholder up', null, false);
    const made1 = made.ok ? (made.ids[0] ?? '') : '';
    await playlists.addItems(made1, null, [{ kind: 'media', mediaId: media }]);
    return made1;
  }, mediaId);
  await win.locator(`[data-testid="playlist-node"][data-node-id="${id}"]`).click();
  await win.getByTestId('open-playlist').getByTestId('playlist-item').click();
  await expect.poll(async () => (await engineState(win)).live.playlist?.playlistId).toBe(id);
  await deleteOne(win, id);
  await expect(win.getByTestId('open-playlist')).toHaveCount(0);
  await toMode(win, 'simple');
  await toMode(win, 'pro');
  await win.waitForTimeout(1500);
  await expect(win.getByTestId('open-playlist')).toHaveCount(0);
  await savedLive(userData, (saved) => JSON.stringify(saved).includes(mediaId));
  await killApp(app);

  const again = await relaunchApp(userData);
  const win2 = await operatorPage(again.app);
  await operatorReady(win2);
  await expect.poll(async () => JSON.stringify((await engineState(win2)).layers)).toContain(mediaId);
  await win2.waitForTimeout(3000);
  await expect(win2.getByTestId('open-playlist')).toHaveCount(0);
  expect(await held(win2)).toEqual([]);
  await again.app.close();
});

test(`${String(ROUNDS)} rounds of makes, deletes, Undos, mode switches, quits and kills at random: after each start exactly what the person left`, async () => {
  test.setTimeout(60_000 + ROUNDS * 25_000);
  let seed = SEED * 7919;
  const pick = (n: number) => {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    return Math.floor((seed / 2147483648) * n);
  };
  let { app, userData } = await launchApp(QUICK);
  let win = await operatorPage(app);
  await operatorReady(win);
  const picture = await makeTestImage(win, join(dir, 'Placeholder round.png'), { color: '#1e3a8a' });
  const followed = join(dir, 'Placeholder followed');
  mkdirSync(followed);
  await makeTestImage(win, join(followed, 'Placeholder in it.png'), { color: '#7c2d12' });
  let left = await held(win);
  const did: string[] = [];
  const count = { made: 0, deleted: 0, undone: 0, quits: 0, kills: 0 };
  for (let round = 0; round < ROUNDS; round++) {
    did.length = 0;
    /** What Undo would put back, in this run of Drashti: what was held before each deletion. */
    const before: string[][] = [];
    for (let step = 0; step < 5; step++) {
      const now = await lists(win);
      const what = pick(8);
      const one = now[pick(now.length)];
      if (what <= 1) {
        did.push('look at the other mode');
        const simple = (await win.getByTestId('simple-mode').count()) > 0;
        await toMode(win, simple ? 'pro' : 'simple');
        expect(await held(win), did.join(', ')).toEqual(left);
        // Undo's key brings back only what was done in the mode it is pressed in.
        before.length = 0;
        continue;
      }
      if (what === 2 && now.length < 12) {
        did.push('make one');
        await win.evaluate(
          ({ parent, folder }) =>
            (globalThis as PageGlobals).drashti.playlists.create('Placeholder made', parent, folder),
          { parent: one?.folder === true ? one.id : null, folder: pick(3) === 0 },
        );
        count.made++;
      } else if (what === 3 && now.length < 12) {
        // The first thing added where none is open, in Simple Mode; into the open one otherwise.
        await toMode(win, 'simple');
        const none = win.getByTestId('no-playlist-open');
        if ((await none.count()) === 0) continue;
        did.push('add in Simple Mode');
        await dialogPicks(app, [picture]);
        await none.getByTestId('empty-add-files').click();
        await expect(win.getByTestId('playlist-item')).toHaveCount(1);
        expect(await held(win), did.join(', ')).toHaveLength(left.length + 1);
        count.made++;
      } else if (what === 4 && now.length < 12) {
        did.push('follow a folder');
        const made = await win.evaluate(
          (path) => (globalThis as PageGlobals).drashti.playlists.createSmartFrom([path]),
          followed,
        );
        expect(made.made).toHaveLength(1);
        const rows = () =>
          win.evaluate(
            async (id) => (await (globalThis as PageGlobals).drashti.playlists.items(id)).length,
            made.made[0] ?? '',
          );
        // Half the time deleted or left while it still brings its file in.
        if (pick(2) === 0) await expect.poll(rows, { timeout: 30_000 }).toBe(1);
        else await expect.poll(rows, { timeout: 30_000 }).toBeLessThanOrEqual(1);
        count.made++;
      } else if (what === 5 && before.length > 0) {
        did.push('undo the deletion');
        await win.evaluate(() => {
          (document.activeElement as HTMLElement | null)?.blur();
        });
        await win.keyboard.press('ControlOrMeta+z');
        const was = before.pop() ?? [];
        const ids = (all: string[]) => all.map((l) => l.split(' ')[0]).sort();
        await expect.poll(async () => ids(await held(win)), { message: did.join(', ') }).toEqual(ids(was));
        count.undone++;
      } else if (one) {
        did.push('delete one');
        const was = await held(win);
        await deleteOne(win, one.id);
        before.push(was);
        const after = await held(win);
        expect(after.length, did.join(', ')).toBeLessThan(was.length);
        expect(after.some((l) => l.includes(one.id))).toBe(false);
        count.deleted++;
        left = after;
        continue;
      }
      // Anything else made ends what Undo's next press would do: only deletions straight after one another are undone here.
      if (what !== 5) before.length = 0;
      left = await held(win);
    }
    // The last thing before the end, sometimes: a deletion, and the quit straight after its press.
    let gone: string | null = null;
    if (pick(2) === 0) {
      const [first] = await lists(win);
      if (first) {
        did.push('delete one and quit at once');
        gone = first.id;
        await deleteOne(win, first.id, false);
        count.deleted++;
      }
    }
    if (gone === null && pick(2) === 0) {
      left = await held(win);
      did.push('kill');
      await killApp(app);
      count.kills++;
    } else {
      if (gone === null) left = await held(win);
      did.push('quit');
      await app.close();
      count.quits++;
    }
    ({ app, userData } = await relaunchApp(userData, QUICK));
    win = await operatorPage(app);
    await operatorReady(win);
    // What a followed folder still had to bring in may come now: who is there, never how many rows.
    const ids = (all: string[]) =>
      all.map((l) => l.split(' rows ')[0] ?? '').filter((l) => gone === null || !l.includes(gone));
    const now = await held(win);
    const say = `round ${String(round)} (seed ${String(SEED)}): ${did.join(', ')}`;
    expect(
      now.some((l) => gone !== null && l.includes(gone)),
      say,
    ).toBe(false);
    expect(ids(now), say).toEqual(ids(left));
    // The window's own list says the same as the library, and nothing deleted is open or offered.
    const shown = await win
      .getByTestId('playlist-node')
      .evaluateAll((all) => all.map((n) => n.getAttribute('data-node-id') ?? ''));
    expect(
      shown.every((id) => now.some((l) => l.startsWith(id))),
      say,
    ).toBe(true);
    const offered = await win.evaluate(async () => {
      const { continueAt, recent } = await (globalThis as PageGlobals).drashti.playlists.today();
      return { continueAt: continueAt?.playlistId ?? null, recent: recent.map((r) => r.id) };
    });
    expect(
      offered.recent.every((id) => now.some((l) => l.startsWith(id))),
      say,
    ).toBe(true);
    left = now;
  }
  console.log(`rogue, seed ${String(SEED)}: ${String(ROUNDS)} rounds, ${JSON.stringify(count)}`);
  await app.close();
});
