import { describe, expect, it, vi } from 'vitest';
import { saidIn } from './pdf-said';
import { likeAWord, pdfLinesOf } from './pdf-words';

vi.mock('./pdf-krishna', () => {
  const shapes = new Map([...Object.entries({ '8': 'ક્ત', '.': 'ર્', '6': 'જ્ઞ', ',': ',' })]);
  return { krishnaReader: () => (letter: string) => shapes.get(letter) };
});

const NAMES = [
  'beginText',
  'setFont',
  'setTextMatrix',
  'moveText',
  'setWordSpacing',
  'showText',
  'beginMarkedContentProps',
  'endMarkedContent',
  'constructPath',
  'endPath',
  'fill',
];
const ops = Object.fromEntries(NAMES.map((name, n) => [name, n + 1]));
type Order = [string, ...unknown[]];
/** Letters half as wide as high; those of `none` are given their place in the font, as PDF.js does. */
const letters = (text: string | string[], none = ''): Order => [
  'showText',
  Array.from(text, (letter) => ({
    unicode: letter,
    fontChar: letter,
    width: 500,
    isSpace: letter === ' ',
    originalCharCode: none.includes(letter) ? letter.charCodeAt(0) : -letter.charCodeAt(0),
  })),
];
const at = (x: number, y: number): Order => ['setTextMatrix', [1, 0, 0, 1, x, y]];
const page = (...orders: Order[]) => ({
  fnArray: orders.map(([name]) => ops[name] ?? 0),
  argsArray: orders.map(([, ...args]) => args),
  ops,
  font: () => ({ fontMatrix: [0.001, 0, 0, 0.001, 0, 0] }),
  page: [1, 0, 0, -1, 0, 200],
  said: [] as (string | undefined)[],
});
const inFont = (name: string): Order => ['setFont', name, 10];
const read = (...orders: Order[]) => pdfLinesOf(page(...orders)).map(({ text, sure }) => [text, sure]);

describe('the lines of a page', () => {
  it('are made of letters painted one by one, with a space where the PDF only left a gap', () => {
    const [line, ...others] = pdfLinesOf(
      page(
        inFont('a'),
        at(20, 100),
        letters('Pl'),
        ['moveText', 10, 0],
        letters('ace'),
        ['moveText', 18, 0],
        letters('here'),
      ),
    );
    expect(others).toEqual([]);
    expect(line).toMatchObject({
      text: 'Place here',
      start: 20,
      end: 68,
      baseline: 100,
      size: 10,
      sure: true,
    });
    expect(line?.shows).toHaveLength(3);
  });

  it('end at a column, at another height, and where something else is painted over them', () => {
    const shape: Order = ['constructPath', ops['fill'], []];
    expect(
      read(
        inFont('a'),
        at(20, 100),
        letters('left'),
        at(60, 100),
        letters('right'),
        at(20, 86),
        letters('un'),
        shape,
        at(30, 86),
        letters('der'),
      ),
    ).toEqual([
      ['left', true],
      ['right', true],
      ['un', true],
      ['der', true],
    ]);
  });

  it('have a short i after the letters it is painted before, joined ones too', () => {
    expect(read(inFont('a'), at(0, 100), letters('િવચાર િસ્થિત કિવતા'))[0]).toEqual([
      'વિચાર સ્થિતિ કવિતા',
      true,
    ]);
    expect(read(inFont('a'), at(0, 100), letters('िवचार और किवता'))[0]).toEqual(['विचार और कविता', true]);
  });

  it('take what the PDF itself says for its letters, once, as it says it', () => {
    const part = (text: string): Order[] => [
      ['beginMarkedContentProps', 'Span', null],
      letters(text),
      ['endMarkedContent'],
    ];
    const said = page(
      inFont('a'),
      at(0, 100),
      letters('ન'),
      ...part('"x'),
      letters('ના '),
      ...part('શ'),
      ...part('%'),
    );
    expect(pdfLinesOf({ ...said, said: ['મૂ', undefined, 'બ્દ'] })).toMatchObject([
      { text: 'નમૂના શબ્દ', sure: true },
    ]);
    // The file could not be taken apart as PDF.js did: what it says is not known to be of these letters.
    expect(pdfLinesOf({ ...said, said: ['મૂ'] })).toMatchObject([{ sure: false }]);
  });

  it('are not to be changed where a letter is not known, and the lines beside them are', () => {
    expect(
      read(
        inFont('a'),
        at(0, 100),
        letters('નમૂના 4', '4'),
        at(0, 80),
        letters('બીજી લીટી ૪'),
        at(0, 60),
        // The r over ય is painted after it, and is one letter of the font: which ones it is over is not said.
        letters(['કા', 'ય', 'ર્', 'ક્ર', 'મ']),
      ),
    ).toEqual([
      ['નમૂના 4', false],
      ['બીજી લીટી ૪', true],
      ['કાર્ય ક્રમ', false],
    ]);
  });

  it('are not to be changed where two shapes are said to be one letter, as a joined one named by its first is', () => {
    const [name, glyphs] = letters('ક માં કમા') as [string, { originalCharCode: number }[]];
    const last = glyphs.at(-3);
    if (last) last.originalCharCode = 7;
    expect(read(inFont('a'), at(0, 100), [name, glyphs], at(0, 80), letters('બીજી લીટી'))).toEqual([
      ['ક માં કમા', false],
      ['બીજી લીટી', true],
    ]);
  });

  it('keep a sign that stands higher and further back, and are not to be changed where one stands by itself', () => {
    const over = (y: number): Order[] => [
      at(0, 100),
      letters('પર મા'),
      at(20, y),
      letters('ં'),
      at(25, 100),
      letters(' છે'),
    ];
    expect(read(inFont('a'), ...over(104))).toEqual([['પર માં છે', true]]);
    expect(read(inFont('a'), ...over(140)).filter(([text]) => text === 'પર મા')).toEqual([['પર મા', false]]);
  });

  it('are not to be changed where Indian letters stand over one another, as a program sets them that cannot join them', () => {
    // The last letter is painted back over the one before it: a word broken in its middle.
    expect(read(inFont('a'), at(20, 100), letters('નમન'), at(31, 100), letters('મન'))).toEqual([
      ['નમન', false],
      ['મન', false],
    ]);
    // Beside one another as two columns are, both are whole.
    expect(read(inFont('a'), at(20, 100), letters('નમન'), at(60, 100), letters('મન'))).toEqual([
      ['નમન', true],
      ['મન', true],
    ]);
  });

  it('have joined Latin letters as the letters they are', () => {
    expect(read(inFont('a'), at(0, 100), letters('o\uFB03ce'))).toEqual([['office', true]]);
  });

  it('may have a name with capitals or a sign inside it, in a font whose other words are plain', () => {
    const plain = 'a line of words '.repeat(5);
    const name = 'PlaceHOLDER and A|b';
    expect(read(inFont('a'), at(20, 100), letters(plain), at(20, 80), letters(name))).toEqual([
      [plain, true],
      [name, true],
    ]);
    // Few words tell nothing of a font; and a letter that is none stays none.
    expect(read(inFont('a'), at(20, 100), letters(name))).toEqual([[name, false]]);
    expect(
      read(inFont('a'), at(20, 100), letters(plain), at(20, 80), letters('Place\uE001older')).map(
        ([, sure]) => sure,
      ),
    ).toEqual([true, false]);
  });

  it('are not to be changed in an old font that has its letters on Latin ones, even a line that looks like words', () => {
    expect(
      read(
        inFont('old'),
        at(0, 100),
        letters('kæZt fkf°r iz«k r[k tkrs'),
        at(0, 80),
        letters('iafDr esa'),
        inFont('a'),
        at(0, 60),
        letters('Hall 2, 10:30 am'),
      ),
    ).toEqual([
      ['kæZt fkf°r iz«k r[k tkrs', false],
      ['iafDr esa', false],
      ['Hall 2, 10:30 am', true],
    ]);
    // Without a sign or a capital in its words they are told by the vowels they do not have.
    expect(
      read(inFont('old'), at(0, 100), letters('ge lc dks jkst'), at(0, 80), letters('lqcg dh lHkk')).every(
        ([, sure]) => !sure,
      ),
    ).toBe(true);
  });

  it('are read by the shapes of KrishnaUni, whatever the PDF calls them, and stay as printed with one that is not known', () => {
    const krishna = (...orders: Order[]) =>
      pdfLinesOf({
        ...page(...orders),
        font: () => ({
          name: 'AAAAAB+KrishnaUni',
          data: new Uint8Array(),
          fontMatrix: [0.001, 0, 0, 0.001, 0, 0],
        }),
      }).map(({ text, sure }) => [text, sure]);
    // The r over ય comes after it, and 6 and 8 are only the sixth and the eighth shape of this part of the font.
    expect(krishna(inFont('a'), at(0, 100), letters('ક8ય. 6ાન,', '8., 6'))).toEqual([
      ['કક્તર્ય જ્ઞાન,', true],
    ]);
    // Nothing tells what 7 is there, nor what Æ is; in a part where a Latin letter is itself, all of them are.
    expect(krishna(inFont('a'), at(0, 100), letters('6ાન 7', '67'))).toEqual([['જ્ઞાન 7', false]]);
    expect(krishna(inFont('a'), at(0, 100), letters('નમન Æ'))).toEqual([['નમન Æ', false]]);
    expect(krishna(inFont('b'), at(0, 100), letters('નમન, 7', ',7'))).toEqual([['નમન, 7', true]]);
  });
});

it('knows what can be a word, in three scripts', () => {
  for (const word of [
    'Placeholder',
    'e.g.',
    '(9:30–10:15)',
    'he/she',
    'AT&T',
    '50%',
    'name@example.org',
    'McDonald',
    'don’t',
    'વિદ્યાર્થી,',
    'શ્રેષ્ઠ.',
    '૧૨-૩૪',
    'છે',
    'श्रेष्ठ।',
    'पंक्ति',
    'र्‍या',
    'डॉ.',
    '–',
  ])
    expect(likeAWord(word), word).toBe(true);
  for (const word of [
    'ન"ના',
    '4ધી',
    'िHાથી',
    'શ%દો',
    'ાન',
    'नम#ना',
    'iz«k',
    'r[k',
    'gSaA',
    'cPpsAa',
    '\u0002',
    '\uE012',
  ])
    expect(likeAWord(word), word).toBe(false);
  // However long a word is that is not written right, it is told at once.
  const began = performance.now();
  for (const long of ['ક્'.repeat(26) + 'ક#ક', '૧'.repeat(28) + '#ક', 'क्'.repeat(26) + 'क#क'])
    expect(likeAWord(long)).toBe(false);
  expect(performance.now() - began).toBeLessThan(500);
});

it('finds what a page says of its letters, and is not led astray by strings and pictures in it', () => {
  const orders = `/P <</MCID 0 /Lang (gu)>> BDC (BMC \\) BDC) Tj
/Span<</ActualText <FEFF0A95>/E [1 2]>> BDC <0041> Tj EMC EMC % /X BMC
BI /W 1 ID \x01 /Q BMC \x02 EI /Artifact BMC EMC
/Span <</ActualText (\\376\\377\\012\\225)>>BDC EMC /Span /MC0 BDC EMC`;
  expect(saidIn(orders, (name) => `named ${name}`)).toEqual([undefined, 'ક', undefined, 'ક', 'named MC0']);
});
