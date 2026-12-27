import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { basename, dirname, join, normalize } from 'node:path';
import { describe, expect, it } from 'vitest';
import { TIMER_SHOWS } from '../../../../src/shared/messages-and-timers/timer-look';

/*
 * No animated timer ships with another's picture (alpha.31): while the children's were being drawn, another show stood
 * for each of them, and the gallery, the hall and every other test took it for the real one. And each rendered picture a
 * show asks for is there, whole, its own, and used.
 */

const HERE = join(
  import.meta.dirname,
  '..',
  '..',
  '..',
  '..',
  'src',
  'renderer',
  'src',
  'render',
  'timer-shows',
);
const PICTURES = join(HERE, 'rendered-pictures');

/** The files of a show: its own and those it is made of, with the pictures they ask for. */
function made(show: string): { code: Set<string>; pictures: Set<string>; text: string } {
  const code = new Set<string>();
  const pictures = new Set<string>();
  let text = '';
  const read = (file: string): void => {
    if (code.has(file)) return;
    code.add(file);
    const own = readFileSync(file, 'utf8');
    text += own;
    for (const [, to = ''] of own.matchAll(/^(?:import|export|\}) ?.*?from '(\.[^']+)';$/gmu)) {
      const path = normalize(join(dirname(file), to));
      if (path.endsWith('.webp')) pictures.add(path);
      else if (path.startsWith(HERE)) read(`${path}.ts`);
    }
  };
  read(
    join(
      HERE,
      readdirSync(HERE, { recursive: true, encoding: 'utf8' }).find(
        (file) => basename(file) === `${show}.ts`,
      ) ?? show,
    ),
  );
  return { code, pictures, text };
}

/** A WebP file's size in pixels; null for one that is cut short or none. */
function webp(file: string): { width: number; height: number } | null {
  const b = readFileSync(file);
  if (b.length < 30 || b.toString('latin1', 0, 4) !== 'RIFF' || b.toString('latin1', 8, 12) !== 'WEBP')
    return null;
  if (b.readUInt32LE(4) + 8 !== b.length) return null;
  const kind = b.toString('latin1', 12, 16);
  if (kind === 'VP8X') return { width: b.readUIntLE(24, 3) + 1, height: b.readUIntLE(27, 3) + 1 };
  if (kind === 'VP8L')
    return { width: (b.readUInt32LE(21) & 0x3fff) + 1, height: ((b.readUInt32LE(21) >> 14) & 0x3fff) + 1 };
  return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
}

describe('the pictures of the animated timers', () => {
  it('has one small still picture of each in the gallery of a timer’s Style window, and of no other', () => {
    const stills = join(HERE, '..', '..', 'operator', 'timers', 'gallery-stills');
    const files = readdirSync(stills).filter((file) => !file.startsWith('.'));
    expect(files.sort()).toEqual(TIMER_SHOWS.map((show) => `${show}.webp`).sort());
    for (const file of files) {
      expect(webp(join(stills, file)), file).toEqual({ width: 480, height: 270 });
      expect(readFileSync(join(stills, file)).length, file).toBeLessThan(50_000);
    }
  });

  it.each(TIMER_SHOWS)('%s is made of its own files, never of another show’s', (show) => {
    const code = [...made(show).code].map((file) => basename(file, '.ts'));
    const others = code.filter((name) => name !== show && (TIMER_SHOWS as readonly string[]).includes(name));
    expect(others, `${show}.ts draws with another show`).toEqual([]);
  });

  it.each(TIMER_SHOWS)('%s has all its rendered pictures, whole, and only its own', (show) => {
    const { pictures, text } = made(show);
    for (const file of pictures) {
      expect(existsSync(file), `${show} asks for ${file}, which is not there`).toBe(true);
      expect(dirname(file), `${show} asks for the picture of another`).toBe(join(PICTURES, show));
      const size = webp(file);
      expect(size, `${file} is no whole WebP picture`).not.toBeNull();
      // Larger than this a graphics chip may not take it as one picture.
      expect(Math.max(size?.width ?? 0, size?.height ?? 0), file).toBeLessThanOrEqual(8192);
      expect(Math.min(size?.width ?? 0, size?.height ?? 0), file).toBeGreaterThan(1);
    }
    // Loaded under its own name, or the hall would wait for nothing and draw nothing (art.ts).
    const asked = Array.from(text.matchAll(/\bart\(\s*'([^']+)'/gu), ([, name]) => name);
    expect(asked, `${show}: art() is called once, with its own name`).toEqual(
      pictures.size > 0 ? [show] : [],
    );
  });

  it('no picture lies there that no show asks for', () => {
    const used = new Set(TIMER_SHOWS.flatMap((show) => [...made(show).pictures]));
    const there = readdirSync(PICTURES, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile() && !entry.name.startsWith('.'))
      .map((entry) => join(entry.parentPath, entry.name));
    expect(there.length).toBeGreaterThan(0);
    expect(there.filter((file) => !used.has(file))).toEqual([]);
  });
});
