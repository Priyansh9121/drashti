import { expect, it } from 'vitest';
import type { TextElement } from '../../../../shared/slides/model';
import type { EditDoc, EditSlide } from '../../../../shared/decks/slide-edit';
import { copyElements, pasteElements } from './clipboard';
import { findSlide, newSlide } from '../ops';
import { renderEditedSlide } from '../../../../shared/slides/slide-design';
import { checkedTranslationView } from '../../../../shared/library/prepared-translation-view';
import { checkTranslation, draftTranslation } from '../../../../shared/library/prepared-translations';
const text = (id: string, frame: TextElement['frame'], extra: Partial<TextElement> = {}): TextElement => ({
  id,
  kind: 'text',
  frame,
  text: 'Placeholder words',
  lang: 'gu',
  style: {
    fontFamily: null,
    fontSize: 60,
    fontWeight: 700,
    color: '#ffcc00',
    align: 'center',
    verticalAlign: 'middle',
    lineHeight: 1.2,
    shadow: { color: '#000000', blur: 10, x: 4, y: 4 },
    outline: { color: '#000000', width: 2 },
  },
  runs: [
    { text: 'નમૂનો\n', lang: 'gu', size: 60 },
    { text: 'Namuno', lang: 'translit', size: 40, italic: true },
  ],
  ...extra,
});
const slide = (id: string, elements: EditSlide['elements'] = []): EditSlide => ({
  ...newSlide(null),
  id,
  elements,
});
const doc = (size = { width: 1920, height: 1080 }, slides = [slide('a'), slide('b')]): EditDoc => ({
  presentationId: 'p',
  name: 'Placeholder',
  ...size,
  transition: null,
  loop: false,
  groups: [{ id: 'g', name: 'Verse', color: null, slides }],
});

it('keeps checked translated words in their reserved area when pasted into a smaller slide', () => {
  const base = text(
    't',
    { x: 100, y: 100, width: 1500, height: 100 },
    {
      text: 'Box Q.',
      lang: 'en',
      runs: undefined,
    },
  );
  const words: TextElement = {
    ...base,
    translations: [
      checkTranslation(draftTranslation('Box Q.', 'en', 'gu', 'Placeholder Q'), 'Box Q.', 'Reader Q'),
    ],
    translationDisplay: {
      choice: 'gu',
      groups: {},
      outputs: {},
      area: { x: 100, y: 220, width: 1500, height: 150 },
      fontSize: 48,
    },
  };
  const originalPage = slide('source', [words]);
  const source = doc({ width: 1920, height: 1080 }, [originalPage]);
  const before = structuredClone(source);
  expect(
    checkedTranslationView(renderEditedSlide(source, originalPage), {}).elements.filter(
      (el) => el.kind === 'text' && el.preparedTranslation,
    ),
  ).toHaveLength(1);
  expect(copyElements(source, 'source', ['t'])).toBe(1);
  const target = doc({ width: 960, height: 540 }, [slide('target')]);
  const result = pasteElements(target, 'target', { inPlace: true });
  expect(result).not.toBeNull();
  if (!result) return;
  const page = findSlide(result.doc, 'target');
  expect(page).toBeDefined();
  if (!page) return;
  const pasted = page.elements[0];
  expect(pasted?.kind).toBe('text');
  if (pasted?.kind !== 'text') return;
  expect(pasted.frame).toEqual({ x: 50, y: 50, width: 750, height: 50 });
  expect(pasted.style.fontSize).toBe(30);
  expect(source).toEqual(before);
  expect(pasted.translations).toEqual(words.translations);
  expect(pasted.translationDisplay).toEqual({
    choice: 'gu',
    groups: {},
    outputs: {},
    area: { x: 50, y: 110, width: 750, height: 75 },
    fontSize: 24,
  });
  const shown = checkedTranslationView(renderEditedSlide(result.doc, page), {});
  expect(shown.elements.filter((el) => el.kind === 'text' && el.preparedTranslation)).toMatchObject([
    {
      text: 'Placeholder Q',
      frame: { x: 50, y: 110, width: 750, height: 75 },
      style: { fontSize: 24 },
    },
  ]);
});
