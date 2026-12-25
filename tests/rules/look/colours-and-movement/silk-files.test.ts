import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { APPROVED_COLOURS_30 } from '../../../../src/shared/appearance/colours/approved-look';
import { GLASS_COUNT } from '../../../../src/shared/appearance/colours/colour-count.fixture';
import { contrastRatio } from '../../../../src/shared/words/contrast';

/* The silk behind the colours of glass (styles/glass-material.css, 25 Dec 2026): one small still picture each. */
const FOLDER = join(__dirname, '..', '..', '..', '..', 'src', 'renderer', 'src', 'assets', 'silk');
const SHEET = readFileSync(join(FOLDER, '..', '..', 'styles', 'glass-material.css'), 'utf8');
const NAMED = new Map(
  [...SHEET.matchAll(/(--silk-[a-z-]+): url\('\.\.\/assets\/silk\/([a-z-]+\.webp)'\);/gu)].map(
    ([, name = '', file = '']) => [name, file],
  ),
);
const GLASS = APPROVED_COLOURS_30.filter(({ t }) => 'mat' in t);

/** A lossy WebP's width and height, from its first frame's head. */
const sizeOf = (file: string): [number, number] => {
  const head = readFileSync(join(FOLDER, file)).subarray(0, 30);
  expect(head.toString('latin1', 8, 16), file).toBe('WEBPVP8 ');
  return [head.readUInt16LE(26) & 0x3fff, head.readUInt16LE(28) & 0x3fff];
};

describe('the silk of the colours of glass', () => {
  it('is there for every one of them, and no colour of metal has any', () => {
    expect(GLASS).toHaveLength(GLASS_COUNT);
    for (const { id, t } of APPROVED_COLOURS_30) {
      const asked = [...JSON.stringify(t).matchAll(/var\((--silk-[a-z-]+)/gu)].map(([, name = '']) => name);
      if ('mat' in t) expect(asked, id).toHaveLength(asked.includes('--silk-amber-bar') ? 2 : 1);
      else expect(asked, id).toEqual([]);
      for (const name of asked) expect(NAMED.has(name), `${id}: ${name}`).toBe(true);
    }
  });

  it('is one sheet to a colour, its own', () => {
    const sheets = GLASS.map(({ t }) => ('rib' in t ? t.rib : ''));
    expect(new Set(sheets).size).toBe(GLASS.length);
  });

  it('has a quiet shade of its own, for the plate under words that stand on it, and every word reads 7:1 there', () => {
    for (const { id, t } of GLASS) {
      const { ribq: plate = '' } = 'ribq' in t ? t : {};
      expect(plate, id).toMatch(/^#[0-9a-f]{6}$/u);
      for (const ink of [t.tx, t.mu]) expect(contrastRatio(ink, plate), id).toBeGreaterThanOrEqual(7);
    }
  });

  it('holds those files and no others, each under 40 KB and none larger than a window needs', () => {
    expect(readdirSync(FOLDER).sort()).toEqual([...NAMED.values()].sort());
    for (const file of NAMED.values()) {
      expect(statSync(join(FOLDER, file)).size, file).toBeLessThan(40 * 1024);
      const [width, height] = sizeOf(file);
      expect(width * height, file).toBeLessThanOrEqual(1440 * 900);
    }
  });

  it('never moves', () => {
    const plain = SHEET.replace(/\/\*[\s\S]*?\*\//gu, '');
    expect(plain).not.toMatch(/@keyframes|animation|transition|background-attachment|backdrop-filter/u);
  });
});
