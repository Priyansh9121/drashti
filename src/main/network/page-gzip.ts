import { createReadStream } from 'node:fs';
import { promisify } from 'node:util';
import { constants, gzip } from 'node:zlib';
import type { WebFile } from './web-files';

/*
 * The pages' text gzipped for a phone's first visit (alpha.28, perf28 item 3: Remote's start from about 900 KB to about
 * 250 KB over the mandir's Wi-Fi). Only the pages' own built files, listed at start and the same for everyone: no
 * secret and nothing a request sends is ever in them, so a compressed length tells nobody anything (no BREACH). API
 * answers, which hold tokens, are never compressed, and nothing compressed is taken from a phone. Each file is made
 * once, by Node's zlib off the main thread, and kept for as long as the server runs, within the limits below.
 */

const gzipped = promisify(gzip);

/** At most this much of one file is read to compress it, and this much kept in all (the build's text: about 2 MB). */
export const PAGE_GZIP_LIMITS = { file: 4 * 1024 ** 2, total: 8 * 1024 ** 2 } as const;

/** Text compresses; fonts (woff2 is Brotli inside, woff zlib) and PNGs are compressed already. */
export function compressible(type: string): boolean {
  return type.startsWith('text/') || type.startsWith('application/json') || type.startsWith('image/svg+xml');
}

/** RFC 9110 12.4.2: a weight is 0 to 1 with at most three decimals. Any other takes nothing. */
const WEIGHT = /^(?:0(?:\.\d{0,3})?|1(?:\.0{0,3})?)$/u;

/**
 * Whether a request's Accept-Encoding takes gzip (RFC 9110 12.5.3): gzip or its alias x-gzip named with a weight above
 * 0, or not named and * above 0. No header, or one that cannot be read, takes only the file as it is.
 */
export function acceptsGzip(header: string | string[] | undefined): boolean {
  // Node reads at most 16 KiB of headers (maxHeaderSize), so the whole value is short.
  const text = Array.isArray(header) ? header.join(',') : (header ?? '');
  let named: number | undefined, any: number | undefined;
  for (const part of text.split(',')) {
    const [name = '', ...params] = part.split(';');
    const coding = name.trim().toLowerCase();
    let weight = 1;
    for (const param of params) {
      const [key = '', value = ''] = param.split('=');
      if (key.trim().toLowerCase() === 'q') weight = WEIGHT.test(value.trim()) ? Number(value.trim()) : 0;
    }
    if (coding === 'gzip' || coding === 'x-gzip') named = Math.max(named ?? 0, weight);
    else if (coding === '*') any = Math.max(any ?? 0, weight);
  }
  return (named ?? any ?? 0) > 0;
}

/** The pages' files gzipped, each made once; null for one sent as it is. */
export class GzipPages {
  private readonly made = new Map<string, Promise<Buffer | null>>();
  private held = 0;

  constructor(private readonly limits: { file: number; total: number } = PAGE_GZIP_LIMITS) {}

  /** The file's gzipped bytes; null when it is too large, would not be smaller, or is not the file listed. */
  get(file: WebFile): Promise<Buffer | null> {
    let made = this.made.get(file.file);
    if (!made) {
      made = this.make(file);
      this.made.set(file.file, made);
    }
    return made;
  }

  /** Every file begun has been read, closed and compressed: the server's stop waits for this. */
  async settled(): Promise<void> {
    await Promise.allSettled([...this.made.values()]);
  }

  private async make(file: WebFile): Promise<Buffer | null> {
    // Its whole size is held from the start, so files compressed at once can never pass the limit together.
    if (file.bytes > this.limits.file || this.held + file.bytes > this.limits.total) return null;
    this.held += file.bytes;
    let kept = 0;
    try {
      const bytes = await readListed(file);
      if (!bytes) return null;
      const body = await gzipped(bytes, { level: constants.Z_BEST_COMPRESSION });
      if (body.length >= bytes.length) return null;
      kept = body.length;
      return body;
    } catch {
      return null;
    } finally {
      this.held -= file.bytes - kept;
    }
  }
}

/**
 * The file as listed at start, or null: never more than its listed size is read (the plain answer's Content-Length is
 * that size). Resolved only once the file is closed, so a stop that waits for it leaves no handle open.
 */
function readListed(file: WebFile): Promise<Buffer | null> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let size = 0;
    const stream = createReadStream(file.file);
    // No encoding was given, so each chunk is a Buffer.
    stream.on('data', (chunk: string | Buffer) => {
      const piece = typeof chunk === 'string' ? Buffer.from(chunk) : chunk;
      size += piece.length;
      if (size > file.bytes) stream.destroy();
      else chunks.push(piece);
    });
    stream.once('error', () => {
      size = -1;
    });
    stream.once('close', () => {
      resolve(size === file.bytes ? Buffer.concat(chunks, size) : null);
    });
  });
}
