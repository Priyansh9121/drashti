import { expect, test } from '@playwright/test';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:https';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeAuthority } from '../../../src/main/stream/testing/made-up-ca';
import { launchApp } from '../helpers/helpers';

/*
 * B10(b) (alpha.27, owner item 15; lead 16:08 and 16:3x): SSLKEYLOGFILE in Drashti's environment would have
 * Chromium write every TLS session's keys to that file, so whoever holds the file can read what went over TLS
 * (a stream key sent over RTMPS, a sign-in), and a helper started from here (yt-dlp) would inherit it. Here:
 * Drashti started with it set, an HTTPS request from main through a session of its own (so through Chromium's
 * network service), the app closed, then no key-log file at that path and main's environment without it. The
 * server is on 127.0.0.1 with a certificate made as the test runs, trusted by that one session alone: nothing
 * reaches the internet, and nothing on disk looks like a key.
 */

test('writes no TLS key log when started with SSLKEYLOGFILE, nor passes it on (B10(b))', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'drashti-key-log-'));
  const keyLog = join(folder, 'tls-keys.log');
  const { certPem, keyPem } = makeAuthority();
  const server = createServer({ cert: certPem, key: keyPem }, (_request, response) => {
    response.end('key-log measurement');
  });
  await new Promise<void>((resolve) => {
    server.listen(0, '127.0.0.1', resolve);
  });
  const url = `https://127.0.0.1:${String((server.address() as AddressInfo).port)}/`;
  try {
    const { app } = await launchApp({ SSLKEYLOGFILE: keyLog });
    const kept = await app.evaluate(() => 'SSLKEYLOGFILE' in process.env);
    const answer = await app.evaluate(
      async ({ app: electronApp, session }, { address, pem }) => {
        await electronApp.whenReady();
        const own = session.fromPartition('key-log-measurement');
        const bare = (text: string) => text.replace(/\s/gu, '');
        // This certificate alone, for this session alone; anything else as Chromium itself decides.
        own.setCertificateVerifyProc((request, callback) => {
          callback(bare(request.certificate.data) === bare(pem) ? 0 : -3);
        });
        const response = await own.fetch(address);
        return { status: response.status, text: await response.text() };
      },
      { address: url, pem: certPem },
    );
    expect(answer).toEqual({ status: 200, text: 'key-log measurement' });
    await app.close();

    // Chromium opens the file when it reads the variable, and writes a line for each secret of each
    // handshake. Only the lines' labels are said, never a secret.
    const lines = existsSync(keyLog) ? readFileSync(keyLog, 'utf8').split('\n').filter(Boolean) : null;
    const labels = [...new Set((lines ?? []).map((line) => line.split(' ', 1)[0] ?? ''))].join(', ');
    // What a failure prints is this summary, never the lines themselves.
    const written = lines === null ? null : `${String(lines.length)} lines (${labels})`;
    expect(written, 'a key log was written').toBeNull();
    expect(kept, 'main kept SSLKEYLOGFILE in its environment, for what it starts').toBe(false);
  } finally {
    server.close();
    try {
      rmSync(folder, { recursive: true, force: true, maxRetries: 3 });
    } catch {
      // A temporary folder Windows still holds (the network service closing the file): the system's to clear.
    }
  }
});
