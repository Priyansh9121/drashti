import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import type { EditDoc, EditSlide } from '../../../../shared/decks/slide-edit';
import { DeckTransitions } from '../tools/DeckTransitions';
import { useEditor } from '../editor-store';
import { newSlide, setBackgroundCue, setSoundCue } from '../ops';
import { MotionGroup } from '../tools/Ribbon';
import { SlidePanel } from './SlidePanel';

const docOf = (slide: EditSlide): EditDoc => ({
  presentationId: 'presentation',
  name: 'Placeholder settings',
  width: 1920,
  height: 1080,
  transition: null,
  loop: false,
  groups: [{ id: 'group', name: 'Placeholder group', color: null, slides: [slide] }],
});
const settingsFor = (slide: EditSlide): string =>
  renderToStaticMarkup(createElement(SlidePanel, { doc: docOf(slide), slide }));

it('names the actions to choose, change and remove a slide’s background or sound', () => {
  const slide = newSlide(null);
  const empty = settingsFor(slide);
  expect(empty).toContain('>Choose background…</button>');
  expect(empty).toContain('>Choose sound…</button>');

  const filled = settingsFor(
    setSoundCue(setBackgroundCue(slide, { input: 'Placeholder input' }), {
      id: 'placeholder-sound',
      volume: 1,
      loop: false,
    }),
  );
  expect(filled).toContain('>Change background…</button>');
  expect(filled).toContain('>Remove background</button>');
  expect(filled).toContain('>Change sound…</button>');
  expect(filled).toContain('>Remove sound</button>');
});

/** What the field of this name says it takes at the least, and now (s). */
function taking(html: string, testId: string) {
  const field = new RegExp(`<input\\b[^>]*data-testid="${testId}"[^>]*>`, 'u').exec(html)?.[0] ?? '';
  return [/\bmin="([^"]*)"/u, /\bvalue="([^"]*)"/u].map((part) => part.exec(field)?.[1]);
}

it.each([
  ['universes', ['1.2', '1.2']],
  ['whirlwind', ['0.1', '0.3']],
] as const)(
  'says what %s takes at the least wherever its time is typed, for one saved shorter too',
  (kind, says) => {
    const transition = { kind, durationMs: 300 };
    const slide = { ...newSlide(null), transition };
    expect(taking(settingsFor(slide), 'slide-transition-seconds'), 'the slide’s settings').toEqual(says);

    const own = { transition, mode: 'instead' as const };
    const motion = { effects: [], stepsMs: [0, 0], approximate: false };
    const deck = { steps: [], media: [], motion, drashti: own, stepTransitions: { 1: own } };
    const inDeck = renderToStaticMarkup(createElement(DeckTransitions, { deck, onChange: () => undefined }));
    expect(taking(inDeck, 'deck-transition-seconds'), 'a deck’s slide').toEqual(says);
    expect(taking(inDeck, 'deck-step-transition-1-seconds'), 'a deck’s click').toEqual(says);

    // Drawn to a string, a store gives what it began with.
    const began = useEditor.getInitialState();
    const was = { doc: began.doc, slideId: began.slideId };
    Object.assign(began, { doc: docOf(slide), slideId: slide.id });
    const ribbon = renderToStaticMarkup(createElement(MotionGroup));
    Object.assign(began, was);
    expect(taking(ribbon, 'motion-transition-seconds'), 'Motion').toEqual(says);
  },
);

it('names a section’s colour in words and describes what picking it changes', () => {
  const html = settingsFor(newSlide(null));
  expect(html).toMatch(
    /<button\b(?=[^>]*\baria-label="Orange")(?=[^>]*\btitle="Set the section’s colour to orange")[^>]*>/u,
  );
});

it('says what Loop back to the first slide does, in the owner’s words (alpha.27 loop, O28 W1 and W2)', () => {
  const html = settingsFor(newSlide(null));
  expect(html).toContain('Loop back to the first slide');
  expect(html).toContain(
    '>After the last slide, the first comes again: by Next and when slides move on by themselves, until something else goes up or this is turned off.</p>',
  );
});
