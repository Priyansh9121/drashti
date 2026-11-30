import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LATEST_VERSION, openDatabase } from '../db/database';
import { backupLibrary, LIBRARY_FILE } from '../library/backup';
import { makeReportFiles, type ReportDiagnosticsInput } from '../report/report-files';
import { WifiCredentialStore, WIFI_PRIVATE_DIR } from './wifi-credential-store';

const details = {
  ssid: 'Placeholder private wireless',
  password: 'placeholder-private-wireless-password',
  authentication: 'WPA' as const,
  hidden: true,
};

/** Actual collectors are given a data folder containing remembered details, rather than a mocked empty store. */
describe('Wi-Fi details stay outside the library, backups and diagnostic/report collections', () => {
  it('backs up and collects diagnostics without the credential file, name, password or payload', async () => {
    const root = mkdtempSync(join(tmpdir(), 'drashti-wifi-privacy-'));
    const dbFile = join(root, LIBRARY_FILE);
    const db = openDatabase(dbFile);
    try {
      expect(await new WifiCredentialStore(root).save(details)).toMatchObject({ ok: true });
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
      rmSync(root, { recursive: true, force: true });
    }
  });
});
