import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { readPptxDeck } from '../pictures/pictures';
import { readZipEntries } from '../files/zip';
import { COMPARISON_RUN7_DECK13, writeComparisonDeck } from './powerpoint-comparison-deck';

/*
 * Run 7 (alpha.28, import28): the comparison deck PowerPoint's own movie of the owner's effects is measured from. It
 * must carry each effect's behaviours as his deck wrote them, on the box, with ids of their own, so the movie shows
 * PowerPoint's own drawing of exactly what Drashti reads.
 */
const roots: string[] = [];
afterEach(() => {
  for (const root of roots.splice(0))
    rmSync(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

describe('run 7: the owner’s own effects on the comparison box', () => {
  it('writes one slide per effect, each long enough for it, markers 4 levels apart', async () => {
    const work = mkdtempSync(join(tmpdir(), 'drashti-run7-'));
    roots.push(work);
    const file = await writeComparisonDeck(work, COMPARISON_RUN7_DECK13);
    const deck = await readPptxDeck(file);
    expect(deck.slides).toHaveLength(7);
    expect(COMPARISON_RUN7_DECK13.slides.map((s) => s.duration)).toEqual([
      350, 700, 600, 8000, 600, 450, 500,
    ]);
    expect(COMPARISON_RUN7_DECK13.slides.map((s) => s.marker)).toEqual([20, 24, 28, 32, 36, 40, 44]);
    const parts = await readZipEntries(file, (name) => /^ppt\/slides\/slide\d+\.xml$/u.test(name));
    for (const [name, part] of parts) {
      const xml = part.toString('utf8');
      const ids = [...xml.matchAll(/<p:cTn id="(\d+)"/gu)].map((m) => m[1]);
      expect(new Set(ids).size, `${name}: every cTn id its own`).toBe(ids.length);
      expect(xml, `${name}: on the box`).not.toMatch(/spid="(?!2"|90")\d+"/u);
    }
    const pulse = parts.get('ppt/slides/slide5.xml')?.toString('utf8') ?? '';
    expect(pulse).toContain('autoRev="1"');
    expect(pulse).toContain('<p:animClr');
    const path = parts.get('ppt/slides/slide3.xml')?.toString('utf8') ?? '';
    expect(path).toContain('<p:animMotion');
  });

  it('is what Drashti reads as the owner’s effects: each slide animated, with its effect on the box', async () => {
    const work = mkdtempSync(join(tmpdir(), 'drashti-run7-'));
    roots.push(work);
    const deck = await readPptxDeck(await writeComparisonDeck(work, COMPARISON_RUN7_DECK13));
    for (const slide of deck.slides) {
      expect(slide.animated).toBe(true);
      expect(slide.deck?.motion?.effects.map((e) => e.shapeId)).toContain('2');
    }
  });
});
