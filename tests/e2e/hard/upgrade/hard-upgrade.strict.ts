import { expect, test } from '@playwright/test';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { fillLibrary, folderFiles, libraryRows, readEverything, rowsChanged } from './hard-upgrade-data';
import { apiCall, NETWORK_ENV, networkOn, pairToken } from '../../helpers/shows/devices';
import { differences, keep, NEW, OLD, start, troubles } from './hard-upgrade-run';

/*
 * The night before the festival somebody presses Update (alpha.31's hard testing): a data folder an earlier Drashti
 * itself made, opened by this build, by the earlier one again, and by this one again. By hand:
 *   DRASHTI_E2E_APP_DIR=<this build>  A31_OLD_APPS="25=<alpha.25's built folder>,30=<alpha.30's built folder>"
 *   A31_SHOTS=<folder for pictures and what was read>
 *   node_modules/.bin/playwright test -c tests/settings/strict.playwright.config.ts a31-hard-upgrade
 */

for (const [version, dir] of OLD)
  test(`alpha.${version}'s data folder, opened by this build: everything is there, twice`, async () => {
    test.setTimeout(300_000);
    const old = await start(dir, undefined, NETWORK_ENV);
    const { userData } = old;
    const file = join(userData, 'drashti.sqlite');
    const filled = await fillLibrary(old.win);
    console.log(
      `alpha.${version}: made ${String(filled.done.length)}; left out: ${filled.left.join(' | ') || 'none'}`,
    );
    // A phone paired there, and its token.
    const { port } = await networkOn(old.win);
    const token = await pairToken(old.win, port, 'remote', 'Placeholder phone');
    const before = await readEverything(old.win);
    await keep(old.win, `a${version}-1-old`, before);
    await old.app.close();
    const rows = libraryRows(file);
    const files = folderFiles(userData);

    for (const time of ['first', 'second']) {
      const now = await start(NEW, userData, NETWORK_ENV);
      const after = await readEverything(now.win);
      await keep(now.win, `a${version}-2-new-${time}`, after);
      const page = differences(before, after);
      await expect
        .poll(async () => (await apiCall(port, '/api/v1/state', { token }).catch(() => null))?.status, {
          message: 'the phone paired before the update is still let in',
        })
        .toBe(200);
      await now.app.close();
      const gone = [...files.keys()].filter(
        (f) =>
          !existsSync(join(userData, f)) &&
          !/Cache|Storage|Dictionaries|Network|\.log$|blob_storage|Session|-wal$|-shm$/u.test(f),
      );
      const changed = rowsChanged(rows, libraryRows(file));
      await keep(null, `a${version}-3-differences-${time}`, { page, changed, gone, log: troubles(userData) });
      expect(gone, 'files of the data folder that went').toEqual([]);
      expect(
        changed.filter((l) => l.includes(' lost ') && !/^(app_meta|network_devices|announcements)/u.test(l)),
        'rows the update lost',
      ).toEqual([]);
    }
  });
