/**
 * The other views that cut words into letters, on a phone's or tablet's browser before Unicode 15.1, whose grapheme
 * cutter splits a conjunct after its virama (OldEngineSegmenter). HallMessages and LowerThirdView cut their letters
 * with cutIntoUnits, which joins them again (joinConjuncts); WarmUp times its lower thirds with it too. The web viewer
 * and the remote draw a Scene (messages and lower thirds) on phones and tablets.
 *
 * cutIntoUnits keeps its segmenters once made, so each engine gets these modules imported again (vi.resetModules).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_LOWER_THIRD_LOOK } from '../../../../shared/lower-thirds/lower-thirds';
import { DEFAULT_MESSAGE_LOOK } from '../../../../shared/messages-and-timers/message-look';
import {
  ElectronSegmenter,
  OldEngineSegmenter,
  swapSegmenter,
} from '../../../../shared/words/old-grapheme-engine-fixture';

const NAME = 'શ્રી ક્ષેત્રપાલ';
const ROLE = 'પ્રિય સત્સંગી';
const NAME_LETTERS = ['શ્રી', 'ક્ષે', 'ત્ર', 'પા', 'લ'];
const CANVAS = { width: 1920, height: 1080 };

/** Each moving unit's number and words, in order, from markup that marks them with `attribute`. */
const faces = (html: string, attribute: string): [number, string][] =>
  [...html.matchAll(new RegExp(`${attribute}="([0-9]+)"[^>]*>([^<]*)</span>`, 'gu'))].map((m) => [
    Number(m[1]),
    m[2] ?? '',
  ]);

/** These views and the letter cutter, imported again under the engine in place now. */
async function freshViews() {
  vi.resetModules();
  const { createElement } = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const animations = await import('../../../../shared/lower-thirds/designs/lower-third-animations');
  const { HallMessages } = await import('../slide/HallMessages');
  const { LowerThirdView } = await import('../lower-third/LowerThirdView');
  const letter = animations.LOWER_THIRD_ANIMATIONS.find((a) => a.unit === 'letter');
  if (!letter) throw new Error('no letter animation');
  return { createElement, renderToStaticMarkup, animations, HallMessages, LowerThirdView, letter };
}

afterEach(() => {
  swapSegmenter(ElectronSegmenter);
  vi.resetModules();
});

describe('letters cut with cutIntoUnits, on a browser that splits conjuncts', () => {
  it("HallMessages: a message's letters are the same whole conjuncts there", async () => {
    const draw = async () => {
      const v = await freshViews();
      const message = {
        id: 'placeholder-message',
        text: `${NAME} ${ROLE}`,
        look: { ...DEFAULT_MESSAGE_LOOK, animation: v.letter.id },
      };
      return faces(
        v.renderToStaticMarkup(
          v.createElement(v.HallMessages, {
            messages: [message],
            leaving: undefined,
            timers: [],
            canvas: CANVAS,
          }),
        ),
        'data-message-unit',
      );
    };
    const electron = await draw();
    expect(electron.slice(0, NAME_LETTERS.length)).toEqual(NAME_LETTERS.map((l, i) => [i, l]));
    swapSegmenter(OldEngineSegmenter);
    expect(await draw()).toEqual(electron);
  });

  it('LowerThirdView (the screens and WarmUp draw lower thirds with it): the same letters there', async () => {
    const draw = async () => {
      const v = await freshViews();
      return v.renderToStaticMarkup(
        v.createElement(v.LowerThirdView, {
          layer: {
            id: 'placeholder-lower-third',
            animation: v.letter.id,
            lines: [NAME, ROLE],
            shownAt: 1000,
            look: DEFAULT_LOWER_THIRD_LOOK,
            where: 'both',
          },
          off: null,
          canvas: CANVAS,
          place: 'hall',
          frozenAt: 1100,
        }),
      );
    };
    const electron = await draw();
    expect(faces(electron, 'data-lt-unit').slice(0, NAME_LETTERS.length)).toEqual(
      NAME_LETTERS.map((l, i) => [i, l]),
    );
    swapSegmenter(OldEngineSegmenter);
    expect(await draw()).toBe(electron);
  });

  it('WarmUp: its lower thirds, letter moves among them, are timed the same there', async () => {
    const warm = async () => {
      const v = await freshViews();
      const { warmScenes } = await import('../warm-up/WarmUp');
      const scenes = warmScenes().filter((s) => s.key.startsWith('lower-third-panel/'));
      const ids = scenes.map((s) => s.key.replace('lower-third-panel/', ''));
      expect(ids.some((id) => v.animations.animationById(id).unit === 'letter')).toBe(true);
      return scenes.map((s) => s.state(true, 60_000).layers.lowerThird);
    };
    const electron = await warm();
    swapSegmenter(OldEngineSegmenter);
    expect(await warm()).toEqual(electron);
  });
});
