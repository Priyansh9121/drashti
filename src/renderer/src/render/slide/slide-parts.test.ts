import { describe, expect, it } from 'vitest';
import type { RenderSlide, TextElement } from '../../../../shared/slides/model';

const text: TextElement = {
  id: 'placeholder-words',
  kind: 'text',
  text: 'Placeholder verse\nShared refrain',
  lang: 'en',
  frame: { x: 100, y: 200, width: 1000, height: 200 },
  style: {
    fontFamily: null,
    fontSize: 40,
    fontWeight: 400,
    color: '#ffffff',
    align: 'center',
    verticalAlign: 'middle',
    lineHeight: 1.2,
    shadow: false,
  },
};
const slide: RenderSlide = {
  id: 'placeholder-slide',
  width: 1920,
  height: 1080,
  background: '#123456',
  backdrop: { kind: 'picture', mediaId: 'placeholder-backdrop', fit: 'fill' },
  kirtan: true,
  elements: [
    {
      id: 'placeholder-picture',
      kind: 'image',
      mediaId: 'placeholder-image',
      fit: 'fit',
      frame: { x: 20, y: 20, width: 300, height: 200 },
    },
    {
      id: 'placeholder-ground',
      kind: 'shape',
      fill: '#223344',
      cornerRadius: 0,
      opacity: 1,
      frame: { x: 0, y: 0, width: 1920, height: 1080 },
    },
    {
      id: 'placeholder-rule',
      kind: 'shape',
      shape: 'line',
      fill: null,
      cornerRadius: 0,
      opacity: 1,
      frame: { x: 100, y: 60, width: 1200, height: 2 },
    },
    text,
  ],
};

async function parts() {
  const load = import.meta.glob('./slide-parts.ts')['./slide-parts.ts'];
  expect(load, 'catalogue parts keep all pictures/backgrounds stationary').toBeDefined();
  if (!load) throw new Error('the slide part splitter is absent');
  return (await load()) as {
    slidePart: (slide: RenderSlide, part: 'pictures' | 'ornaments') => RenderSlide;
    sharedRefrainLines: (from: RenderSlide | null, to: RenderSlide | null) => readonly string[];
  };
}

describe('catalogue slide part selection', () => {
  it('moves decorative shapes apart while keeping pictures, full backgrounds and hidden word anchors in place', async () => {
    const { slidePart } = await parts();
    const before = structuredClone(slide);
    const pictures = slidePart(slide, 'pictures');
    const ornaments = slidePart(slide, 'ornaments');
    expect(pictures.elements.map((element) => element.id)).toEqual([
      'placeholder-picture',
      'placeholder-ground',
      'placeholder-words',
    ]);
    expect(pictures.background).toBe(slide.background);
    expect(pictures.backdrop).toEqual(slide.backdrop);
    expect(ornaments.elements.map((element) => element.id)).toEqual(['placeholder-rule']);
    expect(ornaments.background).toBeNull();
    expect(ornaments.backdrop).toBeUndefined();
    expect(slide).toEqual(before);
  });

  it('matches whole nonempty kirtan refrain lines and refuses a non-kirtan or unrelated pair', async () => {
    const { sharedRefrainLines } = await parts();
    const next = {
      ...slide,
      id: 'placeholder-next',
      elements: [{ ...text, text: 'Another verse\nShared refrain' }],
    };
    expect(sharedRefrainLines(slide, next)).toEqual(['Shared refrain']);
    expect(sharedRefrainLines({ ...slide, kirtan: false }, next)).toEqual([]);
    expect(sharedRefrainLines(slide, { ...next, elements: [{ ...text, text: 'Unrelated words' }] })).toEqual(
      [],
    );
    expect(sharedRefrainLines(null, next)).toEqual([]);
  });
});
