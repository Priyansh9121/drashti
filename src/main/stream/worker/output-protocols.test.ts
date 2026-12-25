import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ffmpegHere, testFfmpeg } from '../../testing/processes/ffmpeg-here';
import { connectionArgs } from './pipeline';

/*
 * Where a stream connection's FFmpeg may send (security PROC-1): only RTMP and RTMPS (and the TCP and TLS they
 * ride on). The address comes from the library, which a restored backup made elsewhere can set to a file: going
 * live must never write the stream to a file on this computer. Made-up keys, this computer only.
 */

const ffmpeg = testFfmpeg();

describe('a stream connection’s output (security PROC-1)', () => {
  it('may open only RTMP, RTMPS, TCP and TLS', () => {
    const args = connectionArgs('rtmps://a.rtmps.youtube.com/live2', 'k', null);
    const at = args.indexOf('-protocol_whitelist');
    // An output option: after the encoder's input, before the address.
    expect(at).toBeGreaterThan(args.indexOf('pipe:0'));
    expect(args[at + 1]).toBe('rtmp,rtmps,tcp,tls');
  });

  describe.skipIf(!ffmpegHere(ffmpeg))('with Drashti’s FFmpeg', () => {
    let dir = '';
    /** A second of Matroska, as the encoder hands each connection. */
    let mkv = Buffer.alloc(0);
    beforeAll(() => {
      dir = mkdtempSync(join(tmpdir(), 'drashti-output-protocols-'));
      const made = spawnSync(
        ffmpeg,
        [
          ...[
            '-hide_banner',
            '-loglevel',
            'error',
            '-f',
            'lavfi',
            '-i',
            'testsrc=size=64x36:rate=10',
            '-t',
            '1',
          ],
          ...['-c:v', 'libx264', '-g', '10', '-f', 'matroska', 'pipe:1'],
        ],
        { maxBuffer: 8 * 1024 * 1024 },
      );
      expect(made.status).toBe(0);
      mkv = made.stdout;
    });
    afterAll(() => {
      rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    });

    /** Run a connection's FFmpeg on the Matroska; its exit code and what it said. */
    const connect = (url: string) =>
      new Promise<{ code: number | null; said: string }>((resolve) => {
        const child = spawn(ffmpeg, connectionArgs(url, 'placeholder-key-0000', null), { windowsHide: true });
        let said = '';
        child.stderr.on('data', (chunk: Buffer) => {
          said += chunk.toString();
        });
        child.stdin.on('error', () => undefined);
        child.stdin.end(mkv);
        child.on('close', (code) => {
          resolve({ code, said });
        });
      });

    it('never writes the stream to a file, whatever address the library gives', async () => {
      const out = join(dir, 'written.flv');
      const r = await connect(pathToFileURL(out).href);
      expect(existsSync(out)).toBe(false);
      expect(r.code).not.toBe(0);
      expect(r.said).toMatch(/not on whitelist/u);
    }, 30_000);

    it('still dials an rtmp:// address (refused here: nothing listens)', async () => {
      const r = await connect('rtmp://127.0.0.1:1/live2');
      expect(r.code).not.toBe(0);
      expect(r.said).not.toMatch(/whitelist/u);
      expect(r.said).toMatch(/refused|Cannot open connection|Connection to tcp/iu);
    }, 30_000);
  });
});
