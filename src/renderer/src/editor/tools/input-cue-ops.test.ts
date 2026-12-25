import { describe, expect, it } from 'vitest';
import type { EditDoc, EditSlide } from '../../../../shared/decks/slide-edit';
import { cueInputName } from '../../../../shared/decks/slide-edit';
import { renderEditedSlide } from '../../../../shared/slides/slide-design';
import { cueSettings, newSlide, setBackdrop, setBackgroundCue } from '../ops';

/*
 * The slide editor's background cue choosing a video input (Session 51): the cue keeps its kind and its id, has no
 * file, and holds only the input's own name in its settings; a picture or video chosen again holds none of it.
 */

describe('a video input as the slide’s background, in the slide editor', () => {
  it('takes the background cue’s place by name, and a picture chosen again takes it back', () => {
    const s: EditSlide = {
      ...newSlide(null),
      id: 's',
      cues: [
        { id: 'bg', kind: 'background', label: '', mediaId: 'pic', props: '{"media":"image","fit":"fit"}' },
        { id: 'k', kind: 'clear', label: 'Clear', mediaId: null, props: '{"action":"2"}' },
      ],
    };
    const withInput = setBackgroundCue(s, { input: 'Input 1' });
    expect(withInput.cues).toEqual([
      { id: 'bg', kind: 'background', label: '', mediaId: null, props: '{"input":"Input 1"}' },
      s.cues[1],
    ]);
    const [cue] = withInput.cues;
    if (!cue) throw new Error('no cue');
    expect(cueInputName(cue)).toBe('Input 1');
    // A picture again: its own settings, nothing of the input's.
    const back = setBackgroundCue(withInput, { id: 'pic', kind: 'image', fit: 'fill', loop: false });
    const [picture] = back.cues;
    if (!picture) throw new Error('no cue');
    expect(picture).toMatchObject({ id: 'bg', kind: 'background', mediaId: 'pic' });
    expect(cueSettings(picture)).toEqual({ media: 'image', fit: 'fill', loop: false });
    expect(cueInputName(picture)).toBeNull();
    // Another input, and none.
    expect(cueInputName(setBackgroundCue(withInput, { input: 'Input 2' }).cues[0] ?? cue)).toBe('Input 2');
    expect(setBackgroundCue(withInput, null).cues).toEqual([s.cues[1]]);
  });
});

it('a video or input chosen behind a slide takes the place of its colour gradient or picture, which would cover it', () => {
  const plain: EditSlide = { ...newSlide(null), id: 's', design: { layout: 'heading-words' } };
  const doc: EditDoc = {
    presentationId: 'p',
    name: 'Placeholder',
    width: 1920,
    height: 1080,
    transition: null,
    loop: false,
    groups: [{ id: 'g', name: '', color: null, slides: [plain] }],
  };
  const gradient = { kind: 'gradient', from: '#112233', to: '#445566', angle: 90 } as const;
  const graded = setBackdrop(doc, plain, gradient).groups[0]?.slides[0];
  if (!graded) throw new Error('no slide');
  expect(renderEditedSlide(doc, graded).backdrop).toEqual(gradient);
  for (const behind of [
    { id: 'film', kind: 'video', fit: 'fill', loop: true } as const,
    { input: 'Input 1' },
  ]) {
    const next = setBackgroundCue(graded, behind);
    expect(next.cues).toHaveLength(1);
    expect(renderEditedSlide(doc, next).backdrop).toBeUndefined();
    expect(next.design).toEqual({ layout: 'heading-words' });
  }
  // Taken off again: the slide's own stays as it is.
  expect(setBackgroundCue(graded, null).design).toEqual(graded.design);
});
