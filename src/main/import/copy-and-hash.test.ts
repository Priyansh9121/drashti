import { createHash } from 'node:crypto';
import type * as FsModule from 'node:fs';
import { createReadStream, existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { copyAndHash } from './copy-and-hash';

vi.mock('node:fs', async (importOriginal) => {
  const fs = await importOriginal<typeof FsModule>();
  return { ...fs, createReadStream: vi.fn(fs.createReadStream) };
});

const folders: string[] = [];
function fixture(content = Buffer.from('Placeholder original file bytes')) {
  const dir = mkdtempSync(join(tmpdir(), 'drashti-copy-hash-'));
  folders.push(dir);
  const source = join(dir, 'source');
  const partial = join(dir, 'partial');
  writeFileSync(source, content);
  return { source, partial, content };
}
afterEach(() => {
  for (const dir of folders.splice(0))
    rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

describe('copying and hashing an unpublished import file', () => {
  it('keeps every byte and its full SHA across more than one read buffer', async () => {
    const content = Buffer.alloc(3 * 1024 * 1024 + 117);
    for (let i = 0; i < content.length; i++) content[i] = (i * 37 + (i >>> 8)) % 251;
    const f = fixture(content);
    expect(await copyAndHash(f.source, f.partial, { maxBytes: content.length })).toEqual({
      bytes: content.length,
      sha256: createHash('sha256').update(content).digest('hex'),
    });
    expect(readFileSync(f.partial).equals(content)).toBe(true);
    expect(readFileSync(f.source).equals(content)).toBe(true);
  });

  it('never overwrites or removes a destination that another caller already owns', async () => {
    const f = fixture();
    const earlier = 'Placeholder earlier owned bytes';
    writeFileSync(f.partial, earlier);
    await expect(copyAndHash(f.source, f.partial, { maxBytes: f.content.length })).rejects.toMatchObject({
      code: 'EEXIST',
    });
    expect(readFileSync(f.partial, 'utf8')).toBe(earlier);
  });

  it('removes its own part-file if the source cannot be read', async () => {
    const f = fixture();
    rmSync(f.source);
    await expect(copyAndHash(f.source, f.partial, { maxBytes: f.content.length })).rejects.toMatchObject({
      code: 'ENOENT',
    });
    expect(existsSync(f.partial)).toBe(false);
  });

  it('bounds a growing source to the reserved byte budget and removes the incomplete copy', async () => {
    const f = fixture();
    await expect(copyAndHash(f.source, f.partial, { maxBytes: f.content.length - 1 })).rejects.toThrow(
      'The file changed while it was being copied',
    );
    expect(existsSync(f.partial)).toBe(false);
    expect(readFileSync(f.source)).toEqual(f.content);
  });

  it('an already cancelled import neither opens nor removes a part-file', async () => {
    const f = fixture();
    writeFileSync(f.partial, 'Placeholder earlier copy');
    const controller = new AbortController();
    controller.abort();
    await expect(
      copyAndHash(f.source, f.partial, { signal: controller.signal, maxBytes: f.content.length }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(readFileSync(f.partial, 'utf8')).toBe('Placeholder earlier copy');
  });

  it('cancelling after the first actual read closes and removes this call’s partial copy', async () => {
    const f = fixture(Buffer.alloc(3 * 1024 * 1024 + 17, 37));
    const fs = await vi.importActual<typeof FsModule>('node:fs');
    const controller = new AbortController();
    vi.mocked(createReadStream).mockImplementationOnce((file, options) => {
      const input = fs.createReadStream(file, options);
      input.once('data', () => controller.abort());
      return input;
    });
    await expect(
      copyAndHash(f.source, f.partial, { signal: controller.signal, maxBytes: f.content.length }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(existsSync(f.partial)).toBe(false);
    expect(readFileSync(f.source).equals(f.content)).toBe(true);
  });
});
