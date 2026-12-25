/**
 * cutText on a phone's or tablet's browser before Unicode 15.1, whose grapheme cutter splits a conjunct after its
 * virama (OldEngineSegmenter): it still never cuts one in two, and cuts exactly where it does on Electron.
 * text.ts makes its segmenter once, so the stand-in gets text.ts imported again (vi.resetModules).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ElectronSegmenter, OldEngineSegmenter, swapSegmenter } from './old-grapheme-engine-fixture';
import { cutText } from './text';

const TEXTS = [
  'અક્ષર અક્ષર',
  'શ્રી ક્ષેત્રપાલ',
  'પ્રિય સત્સંગી દ્રુપદ',
  'अक्षर क्षेत्र स्त्री',
  'Shri શ્રી 2026 ok 👍🏽',
];

/** Where Electron's letters end in `text` (0 and the end included): a cut anywhere else splits a letter. */
const letterEnds = (text: string): Set<number> => {
  const ends = new Set([0]);
  for (const s of new ElectronSegmenter(undefined, { granularity: 'grapheme' }).segment(text))
    ends.add(s.index + s.segment.length);
  return ends;
};

/** text.ts as a phone's old browser runs it. */
async function phoneText() {
  swapSegmenter(OldEngineSegmenter);
  vi.resetModules();
  return import('./text');
}

afterEach(() => {
  swapSegmenter(ElectronSegmenter);
  vi.resetModules();
});

describe('cutText on a browser that splits conjuncts', () => {
  it('the stand-in engine does split ક્ષ, so a plain grapheme cut there would keep half of it', () => {
    swapSegmenter(OldEngineSegmenter);
    const cut = [...new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment('અક્ષર')];
    expect(cut.map((s) => s.segment)).toEqual(['અ', 'ક્', 'ષ', 'ર']);
  });

  it('keeps ક્ષ, क्ष and શ્રી whole there: a conjunct never loses its second letter', async () => {
    const phone = await phoneText();
    expect(phone.cutText('અક્ષર', 3)).toBe('અ');
    expect(phone.cutText('અક્ષર', 4)).toBe('અક્ષ');
    expect(phone.cutText('अक्षर', 3)).toBe('अ');
    expect(phone.cutText('શ્રી ક્ષેત્રપાલ', 7)).toBe('શ્રી ');
    expect(phone.cutText('શ્રી ક્ષેત્રપાલ', 3, '…')).toBe('…');
    expect(phone.cutText('અક્ષર અક્ષર', 5, '…')).toBe('અક્ષ…');
  });

  it('cuts every text at every limit exactly as on Electron, and only where a letter ends', async () => {
    const electron = TEXTS.flatMap((text) =>
      Array.from({ length: text.length + 1 }, (_, max) => [cutText(text, max), cutText(text, max, '…')]),
    );
    const phone = await phoneText();
    const there = TEXTS.flatMap((text) =>
      Array.from({ length: text.length + 1 }, (_, max) => {
        const plain = phone.cutText(text, max);
        expect(letterEnds(text).has(plain.length), `${text} at ${String(max)}: ${plain}`).toBe(true);
        expect(text.startsWith(plain)).toBe(true);
        return [plain, phone.cutText(text, max, '…')];
      }),
    );
    expect(there).toEqual(electron);
  });
});
