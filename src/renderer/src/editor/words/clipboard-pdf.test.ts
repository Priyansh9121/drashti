import { expect, it } from 'vitest';
import type { TextElement } from '../../../../shared/slides/model';
import type { EditDoc } from '../../../../shared/decks/slide-edit';
import { copyElements, pasteElements } from './clipboard';

const line = (id: string, text: string, y: number, width: number): TextElement => ({
  id,
  kind: 'text',
  text,
  lang: 'en',
  frame: { x: 60, y, width, height: 24 },
  style: {
    fontFamily: 'Noto Sans',
    fontSize: 20,
    fontWeight: 400,
    color: '#000000',
    align: 'left',
    verticalAlign: 'top',
    lineHeight: 1,
    shadow: false,
    noWrap: true,
  },
  ofPage: 'object',
});
const doc: EditDoc = {
  presentationId: 'placeholder',
  name: 'Placeholder',
  width: 600,
  height: 800,
  transition: null,
  loop: false,
  groups: [
    {
      id: 'group',
      name: '',
      color: null,
      slides: [
        {
          id: 'page',
          label: '',
          notes: '',
          background: '#ffffff',
          darken: null,
          enabled: true,
          transition: null,
          autoAdvanceMs: null,
          macroId: null,
          cues: [],
          elements: [
            line('heading', 'Placeholder heading', 40, 200),
            line('one', 'First line of the words', 100, 300),
            line('two', 'second line of the words', 126, 300),
            line('three', 'the end.', 152, 90),
          ],
        },
        {
          id: 'empty',
          label: '',
          notes: '',
          background: '#ffffff',
          darken: null,
          enabled: true,
          transition: null,
          autoAdvanceMs: null,
          macroId: null,
          cues: [],
          elements: [],
        },
      ],
    },
  ],
};
const pasted = (ids: string[]) => {
  expect(copyElements(doc, 'page', ids)).toBe(ids.length);
  return pasteElements(doc, 'empty')?.doc.groups[0]?.slides[1]?.elements;
};

it('copies the lines of a PDF’s paragraph as one paragraph, to be written on', () => {
  const words = pasted(['one', 'two', 'three']);
  expect(words).toMatchObject([
    {
      kind: 'text',
      text: 'First line of the words second line of the words the end.',
      style: { lineHeight: 1.3 },
    },
  ]);
  expect(words?.[0]).not.toHaveProperty('ofPage');
  expect(words?.[0]).not.toHaveProperty('style.noWrap');
});

it('copies one line as one line', () => {
  expect(pasted(['heading'])).toMatchObject([{ text: 'Placeholder heading', style: { noWrap: true } }]);
});
