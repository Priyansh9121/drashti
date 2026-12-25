import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { nativeSourceReader } from '../testing/native-source-reader';

// What Chromium prints, as web pages and Drashti's own PDFs are: joined letters are named apart from their shapes.
it('offers every line of a printed page as its words are printed, in three scripts, each column by itself', async () => {
  const outDir = mkdtempSync(join(tmpdir(), 'drashti-printed-words-'));
  try {
    const read = await nativeSourceReader({
      ext: 'pdf',
      file: join(process.cwd(), 'tests/fixtures/pdf/printed-words.pdf'),
      outDir,
      sourcePages: [0],
      signal: new AbortController().signal,
      checkpoint: () => Promise.resolve(true),
    });
    if (!read.ok) throw new Error(read.message);
    const elements = read.pages[0]?.elements ?? [];
    const lines = elements.flatMap((element) => (element.kind === 'text' ? [element] : []));
    expect(lines).toHaveLength(elements.length);
    expect(lines.map((line) => line.text)).toEqual([
      'A line of placeholder words that is long enough to break',
      'once or twice across the page, with a bold part in it.',
      'નમૂના શબ્દો આ પાના પર છે, જેથી લીટી ક્યાં તૂટે છે તે દેખાય. કાર્યક્રમ સ્થળ વિદ્યાર્થી',
      'શ્રેષ્ઠ, page 12.',
      'नमूना शब्द इस पन्ने पर हैं, जिससे दिखे कि पंक्ति कहाँ टूटती है. कार्यक्रम विद्यार्थी श्रेष्ठ.',
      '9:00 am',
      'આરંભ નમૂનો',
      'Placeholder hall',
      'Two narrow columns stand close',
      'beside each other here, so that a left',
      'line never runs on into the right',
      'one.',
    ]);
    const said = (start: string) => lines.find((line) => line.text.startsWith(start));
    expect(said('once')?.runs).toEqual([
      { text: 'once or twice across the page, with a ' },
      { text: 'bold part ', weight: 700 },
      { text: 'in it.' },
    ]);
    expect(said('Placeholder hall')?.style.color).toBe('#b02020');
    expect(said('નમૂના')).toMatchObject({ lang: 'gu', style: { fontFamily: 'Noto Sans Gujarati' } });
    expect(said('नमूना')).toMatchObject({ lang: 'hi', style: { fontFamily: 'Noto Sans Devanagari' } });
  } finally {
    rmSync(outDir, { recursive: true, force: true });
  }
});
