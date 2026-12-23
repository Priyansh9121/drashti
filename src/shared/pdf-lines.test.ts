import { expect, it } from 'vitest';
import type { TextElement } from './model';
import { pdfLines } from './pdf-lines';
import { pdfWordBaseline } from './pdf-word-font';

const piece = (
  text: string,
  x: number,
  width: number,
  more: Partial<TextElement['style']> = {},
): TextElement => {
  const fontFamily = more.fontFamily ?? 'Noto Sans';
  return {
    id: text,
    kind: 'text',
    text,
    lang: 'en',
    frame: { x, y: 100 - pdfWordBaseline(fontFamily) * 10, width, height: 12 },
    style: {
      fontFamily,
      fontSize: 10,
      fontWeight: 400,
      color: '#000000',
      align: 'left',
      verticalAlign: 'top',
      lineHeight: 1,
      shadow: false,
      noWrap: true,
      ...more,
    },
  };
};

it('makes one line of its pieces, with a space where the PDF only left a gap', () => {
  expect(
    pdfLines([
      piece('Placeh', 0, 30),
      piece('older ', 30, 30),
      piece('words', 60, 25),
      piece('here', 88, 20),
    ]),
  ).toMatchObject([{ id: 'Placeh', text: 'Placeholder words here', frame: { x: 0, width: 108 } }]);
});

it('keeps columns and other lines apart', () => {
  const below = piece('below', 0, 30);
  below.frame.y += 14;
  const three = [piece('left', 0, 30), piece('right', 60, 30), below];
  expect(pdfLines(three)).toEqual(three);
});

it('keeps a bold or coloured word in its line as it looks', () => {
  const [line] = pdfLines([
    piece('Come ', 0, 25),
    piece('today', 25, 25, { fontWeight: 700, color: '#aa0000' }),
    piece('please', 53, 25),
  ]);
  expect(line).toMatchObject({
    text: 'Come today please',
    runs: [{ text: 'Come ' }, { text: 'today ', weight: 700, color: '#aa0000' }, { text: 'please' }],
  });
});

it('stands a line of two scripts on one baseline, in the letters of the one there is more of', () => {
  const [line] = pdfLines([
    piece('12 ', 0, 15),
    piece('પ્લેસહોલ્ડર શબ્દો', 15, 80, { fontFamily: 'Noto Sans Gujarati' }),
  ]);
  expect(line).toMatchObject({ lang: 'gu', style: { fontFamily: 'Noto Sans Gujarati' } });
  expect(line?.frame.y).toBeCloseTo(100 - 7.44, 6);
});
