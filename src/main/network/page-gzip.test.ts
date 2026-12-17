import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { afterEach, describe, expect, it } from 'vitest';
import { acceptsGzip, compressible, GzipPages, PAGE_GZIP_LIMITS } from './page-gzip';
import type { WebFile } from './web-files';

/* The pages' text gzipped (alpha.28, perf28 item 3): what compresses, what a header takes, and the memory it holds. */

let dir = '';
afterEach(() => {
  if (dir) rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  dir = '';
});

/** A listed file: its size as the server's start listed it. */
function listed(name: string, bytes: Buffer | string, listedBytes?: number): WebFile {
  dir ||= mkdtempSync(join(tmpdir(), 'drashti-page-gzip-'));
  const file = join(dir, name);
  writeFileSync(file, bytes);
  return {
    file,
    type: 'text/javascript; charset=utf-8',
    bytes: listedBytes ?? Buffer.byteLength(bytes),
    immutable: true,
  };
}
const text = (n: number) => 'console.log("Drashti");\n'.repeat(Math.ceil(n / 24)).slice(0, n);

describe('the pages’ text gzipped', () => {
  it('compresses only text: never a font or picture, which are compressed already', () => {
    for (const type of [
      'text/html; charset=utf-8',
      'text/javascript; charset=utf-8',
      'text/css; charset=utf-8',
      'application/json; charset=utf-8',
      'image/svg+xml',
    ])
      expect(compressible(type), type).toBe(true);
    for (const type of [
      'font/woff2',
      'font/woff',
      'image/png',
      'image/jpeg',
      'video/mp4',
      'application/octet-stream',
    ])
      expect(compressible(type), type).toBe(false);
  });

  it('reads a header as RFC 9110 does, and anything it cannot read as taking nothing', () => {
    const takes = [
      'gzip',
      'x-gzip',
      'GZip',
      'gzip;q=1',
      'gzip;q=1.000',
      'gzip;Q=0.5',
      '*',
      'br, *;q=0.1',
      '*;q=0, gzip',
    ];
    for (const header of takes) expect(acceptsGzip(header), header).toBe(true);
    expect(acceptsGzip(['br', 'gzip'])).toBe(true);
    const refuses = [
      undefined,
      '',
      ',,,',
      'identity',
      'br, deflate',
      'gzip;q=0',
      'gzip;q=0.0000',
      'gzip;q=1.5',
      'gzip;q=-1',
      'gzip;q=',
      'gzip;q=0x1',
      '*;q=0',
      'gzip;q=0, *',
      'gzip-like',
    ];
    for (const header of refuses) expect(acceptsGzip(header), String(header)).toBe(false);
  });

  it('makes each file once, and its bytes unzip to the file', async () => {
    const pages = new GzipPages();
    const file = listed('remote-abc.js', text(20_000));
    const [first, second] = await Promise.all([pages.get(file), pages.get(file)]);
    assert.ok(first, 'made');
    expect(second).toBe(first);
    expect(await pages.get(file)).toBe(first);
    expect(gunzipSync(first).toString('utf8')).toBe(text(20_000));
  });

  it('sends as it is a file gzip would not make smaller, and one that is not the file listed at start', async () => {
    const pages = new GzipPages();
    expect(await pages.get(listed('noise-abc.js', randomBytes(4096)))).toBeNull();
    // Grown or shrunk since the start listed it: never more than its listed size is read.
    expect(await pages.get(listed('grown-abc.js', text(9000), 8000))).toBeNull();
    expect(await pages.get(listed('shrunk-abc.js', text(7000), 8000))).toBeNull();
    expect(await pages.get({ ...listed('here-abc.js', 'x'), file: join(dir, 'gone-abc.js') })).toBeNull();
  });

  it('holds no more than its limits: one file, and in all, counting each file whole while it is compressed', async () => {
    expect(PAGE_GZIP_LIMITS).toEqual({ file: 4 * 1024 ** 2, total: 8 * 1024 ** 2 });
    const pages = new GzipPages({ file: 12_000, total: 12_000 });
    expect(await pages.get(listed('large-abc.js', text(12_001)))).toBeNull();
    // Two at once: the first holds its 8,000 bytes while it is compressed, so the second does not fit beside it.
    const [a, b] = await Promise.all([
      pages.get(listed('a-abc.js', text(8000))),
      pages.get(listed('b-abc.js', text(8000))),
    ]);
    assert.ok(a, 'the first made');
    expect(b).toBeNull();
    // Once made, a file holds only its gzipped bytes; one that could not be made holds nothing.
    expect(await pages.get(listed('noise-abc.js', randomBytes(3000)))).toBeNull();
    const free = 12_000 - a.length;
    expect(await pages.get(listed('over-abc.js', text(free + 1)))).toBeNull();
    expect(await pages.get(listed('fits-abc.js', text(free)))).not.toBeNull();
  });

  it('is settled once every file begun is read, closed and compressed', async () => {
    const pages = new GzipPages();
    let made = false;
    void pages.get(listed('remote-abc.js', text(50_000))).then(() => {
      made = true;
    });
    await pages.settled();
    expect(made).toBe(true);
  });
});
