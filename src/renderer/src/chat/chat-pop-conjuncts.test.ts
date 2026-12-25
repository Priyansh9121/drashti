/**
 * popText (a chat pop's two lines, cut with an ellipsis) on a browser before Unicode 15.1, whose grapheme cutter
 * splits a conjunct after its virama (OldEngineSegmenter): it cuts with cutText, so never inside a conjunct, and
 * exactly where it does on Electron. cutText makes its segmenter once, so the stand-in gets the modules imported
 * again (vi.resetModules).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  ElectronSegmenter,
  OldEngineSegmenter,
  swapSegmenter,
} from '../../../shared/words/old-grapheme-engine-fixture';
import { CHAT_POP_CHARS, popText } from './chat-pop';

/** Where Electron's letters end in `text` (0 and the end included). */
const letterEnds = (text: string): Set<number> => {
  const ends = new Set([0]);
  for (const s of new ElectronSegmenter(undefined, { granularity: 'grapheme' }).segment(text))
    ends.add(s.index + s.segment.length);
  return ends;
};

afterEach(() => {
  swapSegmenter(ElectronSegmenter);
  vi.resetModules();
});

describe('a chat pop cut on a browser that splits conjuncts', () => {
  it('leaves ક્ષ out whole where only its first half would fit, as on Electron', async () => {
    const text = `${'a'.repeat(CHAT_POP_CHARS - 3)}ક્ષ more words`;
    expect(popText(text)).toBe(`${'a'.repeat(CHAT_POP_CHARS - 3)}…`);
    swapSegmenter(OldEngineSegmenter);
    vi.resetModules();
    const phone = await import('./chat-pop');
    expect(phone.popText(text)).toBe(`${'a'.repeat(CHAT_POP_CHARS - 3)}…`);
  });

  it('cuts long Gujarati and Hindi words at every offset exactly as on Electron, only where a letter ends', async () => {
    const texts = ['શ્રી ક્ષેત્રપાલ ', 'પ્રિય સત્સંગી ', 'अक्षर क्षेत्र '].flatMap((words) =>
      Array.from({ length: 20 }, (_, pad) => `${'a'.repeat(pad)}${words.repeat(14)}`),
    );
    const electron = texts.map((text) => popText(text));
    swapSegmenter(OldEngineSegmenter);
    vi.resetModules();
    const phone = await import('./chat-pop');
    const there = texts.map((text) => {
      const cut = phone.popText(text);
      expect(cut.endsWith('…')).toBe(true);
      const kept = cut.slice(0, -1);
      expect(text.startsWith(kept)).toBe(true);
      expect(letterEnds(text).has(kept.length), cut).toBe(true);
      return cut;
    });
    expect(there).toEqual(electron);
  });
});
