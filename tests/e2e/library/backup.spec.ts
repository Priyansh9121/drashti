import { expect, test } from '@playwright/test';
import Database from 'better-sqlite3';
import { mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { PageGlobals } from '../helpers/helpers';
import {
  chooseMenuItem,
  importAndGetIds,
  launchApp,
  operatorPage,
  operatorReady,
  outputPage,
  relaunchApp,
  setUpScreen,
  outputReady,
} from '../helpers/helpers';
import { makeTestImage } from '../helpers/shows/test-media';
import { apiCall, networkOn, pairToken } from '../helpers/shows/devices';
import { launchMain, launchNode, nodeCode, pairNode } from '../helpers/shows/nodes';

/*
 * File > Back Up Library… and Restore Library…: after a restore the library
 * is as it was at the backup, the one before it is kept under Backups/, and
 * Drashti starts again with nothing live, without asking the usual quit
 * question on the way.
 */

const outputs = { DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_EXTRA_DISPLAYS: '1' };

test('a backup brings the library back as it was, keeping the one before', async () => {
  const first = await launchApp({
    ...outputs,
    // The quit question is on here (it is off in other tests): the restore must not ask it.
    DRASHTI_NO_QUIT_CONFIRM: '0',
    // Just quit after Restore Library…; the test starts Drashti again itself.
    DRASHTI_TEST_NO_RELAUNCH: '1',
  });
  const win = await operatorPage(first.app);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-backup-e2e-'));
  const picture = await makeTestImage(win, join(dir, 'Placeholder backdrop.png'), { width: 160, height: 90 });
  const song = join(dir, 'Placeholder Kept Song.txt');
  writeFileSync(song, 'Placeholder kept line one\n\nPlaceholder kept line two\n');
  const [, songId = ''] = await importAndGetIds(win, [picture, song]);
  const names = () =>
    win.evaluate(async () =>
      (await (globalThis as PageGlobals).drashti.library.listPresentations()).map((p) => p.name).sort(),
    );
  const atBackup = await names();
  expect(atBackup).toContain('Placeholder Kept Song');

  // Something on a screen, so quitting would normally ask first.
  await setUpScreen(win);
  await outputReady(await outputPage(first.app));
  await win.evaluate(
    (id) =>
      (globalThis as PageGlobals).drashti.engine.dispatch({
        type: 'goLive',
        presentationId: id,
        slideIndex: 0,
      }),
    songId,
  );

  // Back up, with the media, into a folder the operator picks.
  const backups = mkdtempSync(join(tmpdir(), 'drashti-backups-e2e-'));
  await first.app.evaluate(({ dialog }, into) => {
    dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [into] });
    dialog.showMessageBox = () => Promise.resolve({ response: 0, checkboxChecked: true });
  }, backups);
  await operatorReady(win);
  await chooseMenuItem(first.app, 'backup-library');
  // The library and its media copied: on a slow CI computer, more than the usual 10 s.
  await expect(win.getByRole('alert').filter({ hasText: 'Library backed up to' })).toBeVisible({
    timeout: 30_000,
  });
  const [backup = ''] = readdirSync(backups);
  expect(backup).toMatch(/^Drashti backup \d{4}-\d{2}-\d{2} \d{2}-\d{2}$/u);
  expect(readdirSync(join(backups, backup)).sort()).toEqual(['Media', 'backup.json', 'drashti.sqlite']);
  expect(readdirSync(join(backups, backup, 'Media'), { recursive: true }).length).toBeGreaterThan(0);

  // Then the library changes: one presentation removed, another added.
  await win.evaluate(async (id) => {
    const lib = (globalThis as PageGlobals).drashti.library;
    const removed = await lib.removePresentations([id]);
    if (!removed.ok) throw new Error(removed.message);
    const added = await lib.newFromWords('Placeholder Added Later', 'Placeholder added line');
    if (!added.ok) throw new Error(added.message);
  }, songId);
  const changed = await names();
  expect(changed).toContain('Placeholder Added Later');
  expect(changed).not.toContain('Placeholder Kept Song');

  // Restore: the folder is checked, the operator is asked once (and told the screens go black),
  // and Drashti quits without the usual question. Either question going wrong keeps it open
  // (Cancel, Keep showing), and waiting for it to close then fails.
  await first.app.evaluate(
    ({ dialog }, from) => {
      dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [from] });
      dialog.showMessageBox = (...args: unknown[]) => {
        const options = args.at(-1) as { detail?: string };
        const told = (options.detail ?? '').includes('the screens go black while it restarts');
        return Promise.resolve({ response: told ? 0 : 1, checkboxChecked: false });
      };
      dialog.showMessageBoxSync = () => 0;
    },
    join(backups, backup),
  );
  const closed = first.app.waitForEvent('close', { timeout: 30_000 });
  await chooseMenuItem(first.app, 'restore-library');
  await closed;

  // The next start: the library as it was at the backup, nothing live, and a word about it.
  const second = await relaunchApp(first.userData, outputs);
  const win2 = await operatorPage(second.app);
  await expect(
    win2.getByRole('alert').filter({ hasText: `Library restored from “${backup}”` }),
  ).toContainText('The library from before is kept in Drashti’s data folder, in Backups/Before restore');
  const restored = await win2.evaluate(async () => {
    const d2 = (globalThis as PageGlobals).drashti;
    const state = (await d2.engine.snapshot()).state;
    return {
      names: (await d2.library.listPresentations()).map((p) => p.name).sort(),
      media: (await d2.library.listMedia()).length,
      slide: state.layers.slide,
      recovery: await d2.app.recovery(),
    };
  });
  expect(restored).toEqual({ names: atBackup, media: 1, slide: null, recovery: null });
  await expect(win2.getByTestId('recovery-notice')).toHaveCount(0);
  const kept = readdirSync(join(first.userData, 'Backups'));
  expect(kept).toHaveLength(1);
  expect(kept[0]).toMatch(/^Before restore \d{4}-\d{2}-\d{2} \d{2}-\d{2}$/u);
  expect(readdirSync(join(first.userData, 'Backups', kept[0] ?? '')).sort()).toEqual(
    expect.arrayContaining(['Media', 'backup.json', 'drashti.sqlite']),
  );
  await second.app.close();
});

test('a restored library that will not open is put back by itself, and the operator is told', async () => {
  const first = await launchApp({ DRASHTI_TEST_NO_RELAUNCH: '1' });
  const win = await operatorPage(first.app);
  const names = (page: typeof win) =>
    page.evaluate(async () =>
      (await (globalThis as PageGlobals).drashti.library.listPresentations()).map((p) => p.name).sort(),
    );
  await win.evaluate(async () => {
    const added = await (globalThis as PageGlobals).drashti.library.newFromWords(
      'Placeholder Before Restore',
      'Placeholder line',
    );
    if (!added.ok) throw new Error(added.message);
  });
  const before = await names(win);

  // A backup of the library only.
  const backups = mkdtempSync(join(tmpdir(), 'drashti-backups-e2e-'));
  await first.app.evaluate(({ dialog }, into) => {
    dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [into] });
    dialog.showMessageBox = () => Promise.resolve({ response: 0, checkboxChecked: false });
  }, backups);
  await operatorReady(win);
  await chooseMenuItem(first.app, 'backup-library');
  await expect(win.getByRole('alert').filter({ hasText: 'Library backed up to' })).toBeVisible();
  const [backup = ''] = readdirSync(backups);

  // Broken in a way the check before a restore cannot see: its schema version reads fine,
  // but a table Drashti needs when it opens the library is gone.
  const broken = new Database(join(backups, backup, 'drashti.sqlite'));
  broken.exec('DROP TABLE app_meta');
  broken.close();

  await first.app.evaluate(
    ({ dialog }, from) => {
      dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [from] });
      dialog.showMessageBox = () => Promise.resolve({ response: 0, checkboxChecked: false });
    },
    join(backups, backup),
  );
  const closed = first.app.waitForEvent('close', { timeout: 30_000 });
  await chooseMenuItem(first.app, 'restore-library');
  await closed;

  // The next start: the restored library fails to open, the one from before is back, and a word about it.
  const second = await relaunchApp(first.userData);
  const win2 = await operatorPage(second.app);
  await expect(
    win2
      .getByRole('alert')
      .filter({ hasText: `The backup “${backup}” could not be opened after the restore` }),
  ).toContainText('Drashti put back the library from before it');
  expect(await names(win2)).toEqual(before);
  const kept = readdirSync(join(first.userData, 'Backups')).sort();
  expect(kept).toHaveLength(2);
  expect(kept[0]).toMatch(/^Before restore /u);
  expect(kept[1]).toMatch(/^Failed restore /u);
  await second.app.close();
});

test('a phone and a node removed after a backup stay refused after the restore, and a phone paired since needs no pairing again', async () => {
  test.setTimeout(240_000);
  // Sessions 31–36, SEC-6. Made-up names only; the tokens are the test's own, never printed.
  const noRelaunch = { DRASHTI_TEST_NO_RELAUNCH: '1' };
  const main = await launchMain(noRelaunch);
  const node = await launchNode();
  let mainAgain: Awaited<ReturnType<typeof launchMain>> | null = null;
  let nodeAgain: Awaited<ReturnType<typeof launchNode>> | null = null;
  try {
    const { port } = await networkOn(main.win);
    const kept = await pairToken(main.win, port, 'remote', 'Placeholder kept phone');
    const removed = await pairToken(main.win, port, 'remote', 'Placeholder removed phone');
    const nodeId = await pairNode(main, node);
    // The node goes home for the day, its token with it.
    await node.app.close();

    // Back up, the library only.
    const backups = mkdtempSync(join(tmpdir(), 'drashti-backups-access-'));
    await main.app.evaluate(({ dialog }, into) => {
      dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [into] });
      dialog.showMessageBox = () => Promise.resolve({ response: 0, checkboxChecked: false });
    }, backups);
    await chooseMenuItem(main.app, 'backup-library');
    await expect(main.win.getByRole('alert').filter({ hasText: 'Library backed up to' })).toBeVisible({
      timeout: 30_000,
    });
    const [backup = ''] = readdirSync(backups);

    // Since the backup: one phone removed, another paired, and the node removed.
    const since = await pairToken(main.win, port, 'remote', 'Placeholder phone paired since');
    await main.win.evaluate(async (nodeId) => {
      const d = (globalThis as PageGlobals).drashti;
      const phone = (await d.network.status()).devices.find((x) => x.name === 'Placeholder removed phone');
      const revoked = await d.network.revokeDevice(phone?.id ?? '');
      if (!revoked.ok) throw new Error(revoked.message);
      const gone = await d.nodes.remove(nodeId);
      if (!gone.ok) throw new Error(gone.message);
    }, nodeId);
    expect((await apiCall(port, '/api/v1/me', { token: removed })).status).toBe(401);

    // Restore the backup.
    await main.app.evaluate(
      ({ dialog }, from) => {
        dialog.showOpenDialog = () => Promise.resolve({ canceled: false, filePaths: [from] });
        dialog.showMessageBox = () => Promise.resolve({ response: 0, checkboxChecked: false });
        dialog.showMessageBoxSync = () => 0;
      },
      join(backups, backup),
    );
    const closed = main.app.waitForEvent('close', { timeout: 30_000 });
    await chooseMenuItem(main.app, 'restore-library');
    await closed;
    mainAgain = await launchMain(noRelaunch, { port: main.port, userData: main.userData });
    await expect(
      mainAgain.win.getByRole('alert').filter({ hasText: `Library restored from “${backup}”` }),
    ).toBeVisible();
    const again = await networkOn(mainAgain.win);

    // The phone removed after the backup is still refused; the one kept and the one paired since need nothing.
    expect((await apiCall(again.port, '/api/v1/me', { token: removed })).status).toBe(401);
    expect((await apiCall(again.port, '/api/v1/me', { token: kept })).status).toBe(200);
    expect((await apiCall(again.port, '/api/v1/me', { token: since })).status).toBe(200);
    // The node removed after the backup comes back to find Main does not know it. With no node paired, Main's
    // link for nodes is closed; an admin pairing another opens it, and the removed node is refused then.
    nodeAgain = await launchNode({}, node.userData);
    await nodeCode(mainAgain.win);
    await expect(nodeAgain.page.getByTestId('node-pair-form')).toBeVisible({ timeout: 30_000 });
    await expect(
      nodeAgain.page.getByText('Main does not know this node any more. Pair it again.'),
    ).toBeVisible();
    expect(
      (await mainAgain.win.evaluate(() => (globalThis as PageGlobals).drashti.nodes.status())).nodes,
    ).toEqual([]);
  } finally {
    await nodeAgain?.app.close().catch(() => undefined);
    await mainAgain?.app.close().catch(() => undefined);
    await node.app.close().catch(() => undefined);
    await main.app.close().catch(() => undefined);
  }
});
