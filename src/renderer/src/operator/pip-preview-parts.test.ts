import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { shallow } from 'zustand/shallow';
import { applyPatch, diffState } from '../../../shared/engine/patch';
import type { EngineState, PipLayer, SlideLayer } from '../../../shared/engine/state';
import { initialEngineState } from '../../../shared/engine/state';
import { DEFAULT_LIVE_GROUP_LOOK } from '../../../shared/looks';
import { PLAIN } from '../../../shared/picture-look';
import { DEFAULT_PIP_PLACE } from '../../../shared/pip';
import type * as EngineStore from '../engine/engine-store';
import { useEngine } from '../engine/engine-store';
import type * as LibraryStore from '../library/library-store';
import { previewBehind, previewParts, previewState } from './pip-preview';
import { PipSectionPreview } from './PipPreview';

/*
 * Picture in Picture, lighter (the owner's review, 8 Dec 2026, item 3). The two PiP previews (the dialog's and the
 * section's under LIVE) read from the engine's state only what they draw: the background, the slide and the box,
 * black-out and the Wallpaper, the chosen wallpaper and the pictures' looks (previewParts). They read it through
 * zustand's useShallow, which keeps its last answer while every part is the same object, so React does not draw a
 * preview again. Before, each took the WHOLE state, so any change the engine made (the live cursor, a message, a timer,
 * the audio) drew it again. The engine's patches keep every object they do not change (shared/engine/patch.ts), which
 * is what this test leans on: each change below goes through diffState and applyPatch as the window gets it, and the
 * comparison is zustand's own `shallow`, the one useShallow makes. Source and unit evidence only: what it saves on a
 * show computer is for CI to measure (S/status/rev8-pip-library.md), never claimed here. Placeholder names only.
 */

vi.mock('../engine/engine-store', async (importOriginal) => {
  const actual = await importOriginal<typeof EngineStore>();
  return {
    ...actual,
    useEngine: Object.assign(
      (selector: (state: ReturnType<typeof actual.useEngine.getState>) => unknown) =>
        selector(actual.useEngine.getState()),
      actual.useEngine,
    ),
  };
});
vi.mock('../library/library-store', async (importOriginal) => {
  const actual = await importOriginal<typeof LibraryStore>();
  return {
    ...actual,
    useMedia: Object.assign(
      (selector: (state: ReturnType<typeof actual.useMedia.getState>) => unknown) =>
        selector(actual.useMedia.getState()),
      actual.useMedia,
    ),
  };
});

const SLIDE: SlideLayer = {
  presentationId: 'p',
  slideIndex: 0,
  shownAt: 1,
  notes: '',
  slide: { id: 's', width: 1920, height: 1080, background: null, elements: [] },
};

const BOX: PipLayer = { source: { kind: 'slides' }, place: DEFAULT_PIP_PLACE, swapped: false, shownAt: 2 };

/** The show now: a picture as the background, a slide over it, and (as given) a box. */
function show(over: Partial<EngineState['layers']> = {}): EngineState {
  const state = initialEngineState();
  return {
    ...state,
    layers: {
      ...state.layers,
      background: {
        kind: 'media',
        mediaId: 'backdrop',
        media: 'image',
        fit: 'fill',
        loop: false,
        startedAt: 1,
      },
      slide: SLIDE,
      ...over,
    },
  };
}

/** The state after the engine's change, as the window gets it: the diff, patched onto what it had. */
const patched = (state: EngineState, change: (s: EngineState) => EngineState): EngineState =>
  applyPatch(state, diffState(state, change(state)));

describe('what the PiP previews read of the engine’s state', () => {
  const unrelated: [string, (s: EngineState) => EngineState][] = [
    ['the live cursor moves to the next slide', (s) => ({ ...s, live: { ...s.live, slideIndex: 3 } })],
    [
      'a message goes up',
      (s) => ({ ...s, layers: { ...s.layers, messages: [{ id: 'm', text: 'Placeholder' }] } }),
    ],
    ['a stage message is sent', (s) => ({ ...s, stageMessage: 'Placeholder note' })],
    ['Put it back is offered', (s) => ({ ...s, canPutBack: !s.canPutBack })],
    ['a slide starts its auto-advance', (s) => ({ ...s, autoAdvance: { startedAt: 5, durationMs: 4000 } })],
  ];
  for (const [what, change] of unrelated)
    it(`stay the same objects when ${what}, so a preview is not drawn again`, () => {
      for (const before of [show(), show({ pip: BOX })]) {
        const after = patched(before, change);
        expect(after).not.toBe(before);
        expect(shallow(previewParts(before), previewParts(after))).toBe(true);
      }
    });

  const drawn: [string, (s: EngineState) => EngineState][] = [
    ['the background changes', (s) => ({ ...s, layers: { ...s.layers, background: null } })],
    ['the slide comes off', (s) => ({ ...s, layers: { ...s.layers, slide: null } })],
    ['the box comes off', (s) => ({ ...s, layers: { ...s.layers, pip: null } })],
    ['the box is swapped', (s) => ({ ...s, layers: { ...s.layers, pip: { ...BOX, swapped: true } } })],
    [
      'the box moves',
      (s) => ({
        ...s,
        layers: { ...s.layers, pip: { ...BOX, place: { ...BOX.place, corner: 'top-left' } } },
      }),
    ],
    ['black-out goes on', (s) => ({ ...s, blackout: true })],
    ['the Wallpaper goes over the screens', (s) => ({ ...s, wallpaper: true })],
    ['a picture’s look changes', (s) => ({ ...s, pictures: { backdrop: { ...PLAIN, zoom: 2 } } })],
  ];
  for (const [what, change] of drawn)
    it(`change when ${what}, so the preview follows it`, () => {
      const before = show({ pip: BOX });
      expect(shallow(previewParts(before), previewParts(patched(before, change)))).toBe(false);
    });

  it('give the preview the same picture as the whole state did', () => {
    for (const state of [show(), show({ pip: BOX }), show({ background: null, slide: null }), null]) {
      const narrow = previewBehind(previewState(previewParts(state)), DEFAULT_LIVE_GROUP_LOOK, false);
      const { state: whole, ...wide } = previewBehind(state, DEFAULT_LIVE_GROUP_LOOK, false);
      const { state: part, ...rest } = narrow;
      expect(rest).toEqual(wide);
      expect(part?.pictures).toBe(whole?.pictures);
      expect(part?.chosenWallpaper ?? null).toBe(whole?.chosenWallpaper ?? null);
    }
  });
});

describe('the section’s preview, read through those parts', () => {
  beforeEach(() => {
    useEngine.setState({ state: null });
  });

  it('draws the box up now over the background', () => {
    useEngine.setState({ state: show({ pip: BOX }) });
    const html = renderToStaticMarkup(createElement(PipSectionPreview));
    expect(html).toContain('data-testid="pip-section-preview"');
    expect(html).toContain('The box now');
    expect(html).toContain('data-preview-behind="media"');
  });

  it('with none up, draws where the next box goes', () => {
    useEngine.setState({ state: show() });
    expect(renderToStaticMarkup(createElement(PipSectionPreview))).toContain('The next box');
  });
});
