import { describe, expect, it } from 'vitest';
import { captionWordsCsv, checkCaptionWord, readCaptionWordsCsv, type CaptionWord } from './caption-words';

/*
 * Caption words (alpha.22): the admin's list of names and terms, spelt as the captions should show them, per
 * language. Invented placeholder words only ("Zentrova", "Velmorin", and the same made-up sounds in Gujarati and
 * Devanagari letters): never a real name, kirtan or scripture.
 */

const GU = 'ઝેન્ટ્રોવા';
const HI = 'वेल्मोरिन';

describe('a caption word as the admin types it', () => {
  it('keeps letters as typed (NFC), one space between parts, and nothing around them', () => {
    expect(checkCaptionWord('  Person   Q7 ')).toEqual({ ok: true, word: 'Person Q7' });
    expect(checkCaptionWord(GU)).toEqual({ ok: true, word: GU });
    // Decomposed letters are kept composed.
    expect(checkCaptionWord('Cafe\u0301 Zeta')).toEqual({ ok: true, word: 'Café Zeta' });
    // Gujarati's and Hindi's joiners stay as typed.
    expect(checkCaptionWord('क्\u200dष')).toEqual({ ok: true, word: 'क्\u200dष' });
  });

  it('refuses what the captions or the list’s file cannot hold, saying why', () => {
    expect(checkCaptionWord('   ')).toEqual({ ok: false, message: 'Type a word or a name.' });
    expect(checkCaptionWord('Zentrova, Velmorin').ok).toBe(false);
    expect(checkCaptionWord('Title "Zeta"').ok).toBe(false);
    expect(checkCaptionWord('Alpha Beta Gamma Delta')).toEqual({
      ok: false,
      message: 'At most three words in one entry.',
    });
    expect(checkCaptionWord('Z'.repeat(41))).toEqual({ ok: false, message: 'At most 40 letters.' });
    expect(checkCaptionWord('-Zentrova').ok).toBe(false);
    expect(checkCaptionWord('Zentrova.').ok).toBe(false);
    // A Gujarati word may end with its vowel sign.
    expect(checkCaptionWord('ઝેન્ટ્રોવા').ok).toBe(true);
    expect(checkCaptionWord('Title Zeta-42').ok).toBe(true);
  });
});

describe('the list’s file (CSV)', () => {
  it('takes a column for each language too, as a list of terms in several spellings is made, one term a row', () => {
    const read = readCaptionWordsCsv(
      [
        'Gujarati,Hindi,English',
        `${GU},${HI},Zentrova`,
        `,${HI}2,`,
        'ઝેન્ટ્રોવા3,,Person Q7',
        'Velmorin, Velmoran ,Zeta,Beta',
        ',,Alpha Beta Gamma Delta',
      ].join('\r\n'),
    );
    expect(read.words).toEqual([
      { language: 'gu', word: GU },
      { language: 'hi', word: HI },
      { language: 'en', word: 'Zentrova' },
      { language: 'hi', word: `${HI}2` },
      { language: 'gu', word: 'ઝેન્ટ્રોવા3' },
      { language: 'en', word: 'Person Q7' },
    ]);
    expect(read.problems).toEqual([
      { line: 5, message: 'More words than the first line has languages.' },
      { line: 6, message: 'At most three words in one entry.' },
    ]);
    // One column: a plain list under its language's name.
    expect(readCaptionWordsCsv(`Hindi\n${HI}\nवेल्मोरान\n`).words).toEqual([
      { language: 'hi', word: HI },
      { language: 'hi', word: 'वेल्मोरान' },
    ]);
  });

  it('is UTF-8 with a mark Excel reads, a heading, and each language named', () => {
    const csv = captionWordsCsv([
      { language: 'gu', word: GU },
      { language: 'en', word: 'Person Q7' },
    ]);
    expect(csv).toBe(`\uFEFFLanguage,Word\r\nGujarati,${GU}\r\nEnglish,Person Q7\r\n`);
  });

  it('reads back what it wrote', () => {
    const words: CaptionWord[] = [
      { language: 'gu', word: GU },
      { language: 'hi', word: HI },
      { language: 'sa', word: 'વેલ્મોરિન' },
      { language: 'en', word: 'Title Zeta-42' },
    ];
    expect(readCaptionWordsCsv(captionWordsCsv(words))).toEqual({ words, problems: [] });
  });

  it('takes codes or names, quotes a spreadsheet added, blank lines and notes; names each line it could not read', () => {
    const read = readCaptionWordsCsv(
      [
        'language , word',
        '',
        '# placeholder words',
        'gu,' + GU,
        '"Hindi","' + HI + '"',
        'ENGLISH, Zentrova ',
        'French,Zentrova',
        'English',
        'English,Zentrova,Velmorin',
        'English,Alpha Beta Gamma Delta',
      ].join('\n'),
    );
    expect(read.words).toEqual([
      { language: 'gu', word: GU },
      { language: 'hi', word: HI },
      { language: 'en', word: 'Zentrova' },
    ]);
    expect(read.problems).toEqual([
      { line: 7, message: 'The language is not Gujarati, Hindi, Sanskrit or English.' },
      { line: 8, message: 'A language, a comma, then the word.' },
      { line: 9, message: 'A language, a comma, then the word.' },
      { line: 10, message: 'At most three words in one entry.' },
    ]);
  });
});
