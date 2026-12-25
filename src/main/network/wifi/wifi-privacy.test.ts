import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LATEST_VERSION, openDatabase } from '../../db/base/database';
import { PresentationRepo } from '../../db/library/presentations';
import { exportKirtanBundle, withKirtanBundle } from '../../import/kirtans/kirtan-bundle';
import { backupLibrary, LIBRARY_FILE } from '../../library/backup/backup';
import { makeReportFiles, type ReportDiagnosticsInput } from '../../report/report-files';
import { WifiCredentialStore, WIFI_PRIVATE_DIR } from './wifi-credential-store';
import { standInSecureStorage } from './wifi-secure-storage.test-helper';

const details = {
  ssid: 'Placeholder private wireless',
  password: 'placeholder-private-wireless-password',
  authentication: 'WPA' as const,
  hidden: true,
};
/** Every write is given its refusal check (D6): here nothing refuses. */
const noRefusal = (): null => null;

/** Actual collectors are given a data folder containing remembered details, rather than a mocked empty store. */
describe('Wi-Fi details stay outside the library, exports, backups and diagnostic/report collections', () => {
  it('exports, backs up and collects diagnostics without the credential file, name, password or payload', async () => {
    const root = mkdtempSync(join(tmpdir(), 'drashti-wifi-privacy-'));
    const dbFile = join(root, LIBRARY_FILE);
    const db = openDatabase(dbFile);
    try {
      expect(
        await new WifiCredentialStore(root, standInSecureStorage().storage).save(details, noRefusal),
      ).toMatchObject({ ok: true });
      const repo = new PresentationRepo(db);
      const id = repo.insert({
        libraryId: repo.ensureLibrary('Placeholder library'),
        name: 'Placeholder export',
        groups: [{ name: 'Placeholder group', slides: [{ elements: [] }] }],
        kirtan: {
          category: 'Kirtan',
          kavi: 'Placeholder poet',
          raag: 'Placeholder raag',
          occasions: [],
          audioMediaId: null,
        },
      });
      const output = join(root, 'Placeholder.drashti-kirtans');
      await exportKirtanBundle({
        db,
        mediaDir: join(root, 'Media'),
        presentationIds: [id],
        output,
        includeMedia: true,
      });
      const exported = await withKirtanBundle(output, { tempDir: root }, (bundle) => JSON.stringify(bundle));
      for (const secret of [details.ssid, details.password, 'WIFI:T:', WIFI_PRIVATE_DIR])
        expect(exported).not.toContain(secret);
      const backup = await backupLibrary(db, join(root, 'Backups'), {
        mediaDir: null,
        app: 'placeholder',
        schema: LATEST_VERSION,
        now: new Date('2026-11-01T00:00:00Z'),
      });
      const input: ReportDiagnosticsInput = {
        app: {
          version: 'placeholder',
          electron: 'placeholder',
          chrome: 'placeholder',
          node: 'placeholder',
          platform: process.platform,
          arch: process.arch,
        },
        displays: [],
        screens: { displays: [], groups: [], status: [], nodes: [], uses: [] },
        sound: { chosen: null, devices: [], state: 'default', checked: true },
        watchdog: [],
        crashJournal: [],
        crashFiles: { files: [], included: false },
        logFiles: [],
        now: new Date('2026-11-01T00:00:00Z'),
        who: {
          computer: 'Placeholder computer',
          computerId: '0'.repeat(64),
          installId: 'AAAA-BBBB-CCCC',
          grantId: '0'.repeat(32),
          role: { mode: 'pro', owner: false },
          made: 'pro',
          period: 'Today',
        },
      };
      const report = join(root, 'reports', 'placeholder-report');
      expect(
        await makeReportFiles(
          { dir: report, stamp: 'placeholder', diagnostics: { input, dbFile }, picture: null, crash: [] },
          { openDb: (file) => openDatabase(file) },
        ),
      ).toMatchObject({ ok: true });
      const visit = (dir: string): void => {
        for (const item of readdirSync(dir, { withFileTypes: true })) {
          expect(item.name).not.toBe(WIFI_PRIVATE_DIR);
          const file = join(dir, item.name);
          if (item.isDirectory()) visit(file);
          else {
            const bytes = readFileSync(file).toString('utf8');
            for (const secret of [details.ssid, details.password, 'WIFI:T:'])
              expect(bytes).not.toContain(secret);
          }
        }
      };
      visit(backup.folder);
      visit(report);
      const library = readFileSync(dbFile).toString('utf8');
      expect(library).not.toContain(details.ssid);
      expect(library).not.toContain(details.password);
    } finally {
      db.close();
      rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    }
  });
});
