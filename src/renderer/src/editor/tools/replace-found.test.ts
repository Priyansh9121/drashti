import { beforeEach, expect, it, vi } from 'vitest';
import type { TextElement } from '../../../../shared/slides/model';
import type { EditDoc, EditSlide } from '../../../../shared/decks/slide-edit';
import { slidesOf } from '../../../../shared/decks/slide-edit';
import { mapElements } from '../ops';
import { replaceFound } from './find-replace';

/*
 * Replace in the Find panel, pressed as a person presses it: on the open presentation, with words perhaps still being
 * typed. Ending the typing puts them in the document, here as in a text box.
 */

const typing = vi.hoisted((): { finish: () => void } => ({ finish: () => undefined }));
vi.mock('../words/TextBoxEditor', () => ({ finishTextEditing: () => typing.finish() }));
const { commit, useEditor } = await import('../editor-store');

const box = (id: string, text: string): TextElement => ({
  id,
  kind: 'text',
  frame: { x: 0, y: 0, width: 1600, height: 300 },
  text,
  lang: 'en',
  style: {
    fontFamily: null,
    fontSize: 80,
    fontWeight: 500,
    color: '#ffffff',
    align: 'center',
    verticalAlign: 'middle',
    lineHeight: 1.35,
    shadow: true,
  },
});
const slide = (id: string, text: string): EditSlide => ({
  id,
  label: '',
  notes: '',
  background: null,
  darken: null,
  enabled: true,
  transition: null,
  autoAdvanceMs: null,
  macroId: null,
  elements: [box(`${id}-words`, text)],
  cues: [],
});
const open = (...texts: string[]) => {
  const doc: EditDoc = {
    presentationId: 'p',
    name: 'Placeholder',
    width: 1920,
    height: 1080,
    transition: null,
    loop: false,
    groups: [{ id: 'g', name: '', color: null, slides: texts.map((t, i) => slide(`s${String(i)}`, t)) }],
  };
  useEditor.setState({ doc, past: [], future: [], slideId: 's0', preparingSource: new Set() });
};
const words = () => {
  const { doc } = useEditor.getState();
  return doc ? slidesOf(doc).map((s) => (s.elements[0]?.kind === 'text' ? s.elements[0].text : '')) : [];
};
const plain = { matchCase: false, wholeWords: false };
/** Replace pressed again and again, each time where the last one left off. */
const press = (times: number, replacement: string, from = 0) => {
  let at = from;
  const said: (number | null)[] = [];
  for (let i = 0; i < times; i++) {
    const done = replaceFound('red', plain, at, replacement);
    said.push(done?.replaced ?? null);
    at = done?.at ?? at;
  }
  return { at, said };
};

beforeEach(() => {
  typing.finish = () => undefined;
});

it('keeps the words just typed in a box, and replaces among them', () => {
  open('Red one', 'Red two');
  typing.finish = () => {
    const { doc } = useEditor.getState();
    if (doc)
      commit(
        mapElements(doc, 's0', ['s0-words'], (el) =>
          el.kind === 'text' ? { ...el, text: 'Red one, and red words just typed' } : el,
        ),
      );
    typing.finish = () => undefined;
  };
  expect(replaceFound('red', plain, null, 'blue')?.replaced).toBe(3);
  expect(words()).toEqual(['blue one, and blue words just typed', 'blue two']);
});

it('goes on past the new words when they hold the ones looked for', () => {
  open('Red and red', 'Red');
  // After the last one nothing is chosen: a fourth press replaces nothing.
  expect(press(4, 'Reddish')).toEqual({ said: [1, 1, 1, null], at: -1 });
  expect(words()).toEqual(['Reddish and Reddish', 'Reddish']);
});

it('after the last one starts again at the first, while the new words are others', () => {
  open('Red', 'Red', 'Red');
  expect(press(3, 'blue', 1).said).toEqual([1, 1, 1]);
  expect(words()).toEqual(['blue', 'blue', 'blue']);
});

it('says nothing was replaced when the presentation did not change', () => {
  open('Red');
  useEditor.setState({ preparingSource: new Set(['s0']) });
  expect(replaceFound('red', plain, null, 'blue')).toBeNull();
  // As while a page is being read, or a question stands first: the change is refused.
  open('Red');
  useEditor.setState({ outsideBusy: true });
  expect(press(1, 'blue').said).toEqual([null]);
  useEditor.setState({ outsideBusy: false });
  expect(words()).toEqual(['Red']);
});
