import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { EngineState, MessageItem, PipLayer, PipPlace } from '../../../../shared/engine/state';
import { initialEngineState } from '../../../../shared/engine/state';
import { DEFAULT_LIVE_GROUP_LOOK, type LiveGroupLook } from '../../../../shared/controls/looks';
import { MESSAGE_BAND } from '../../../../shared/screens/safe-areas';
import { LIFT_GLIDE_MS, liftGlideFor, liftGlideOffset } from '../transition/lift-glide';
import { droppedPlace, type PipBand, pipClearOfBand, pipPose, pipRect, pipRunAt } from './pip';
import { Scene } from '../Scene';

/*
 * alpha.28 (a28-output; ui-output12's "seen, not changed" item 2): a picture-in-picture box in a corner along the
 * standard messages' band (the bottom corners; the top ones where the band runs along the top, over a lower third)
 * was drawn partly under the band. Now it keeps its own margin from the band, as a timer in a corner does
 * (AudienceTimer.tsx timerCorner), moving clear of it as the band comes in and back as it goes, as a lower third does
 * (render/transition/lift-glide.ts). A box dragged anywhere stays where it was put. LIVE's drag handle is where the box is drawn,
 * so a drag starts from the box as seen.
 */

const HD = { width: 1920, height: 1080 };
/** A corner's margin at 1080 lines (render/pip-box/pip.ts PIP_MARGIN), and a medium box's size there. */
const MARGIN = 43;
const MEDIUM = { width: 640, height: 360 };
const BAND = Math.round(HD.height * MESSAGE_BAND);
const BOTTOM: PipBand = { at: 'bottom', height: BAND };
const TOP: PipBand = { at: 'top', height: BAND };

const place = (over: Partial<PipPlace> = {}): PipPlace => ({
  corner: 'bottom-right',
  x: 0,
  y: 0,
  size: 'medium',
  border: true,
  rounded: true,
  motion: 'fade',
  ...over,
});

describe('a box in a corner along the standard messages’ band', () => {
  it('keeps its margin from a band along the bottom: the bottom corners move up by the band, the top ones stay', () => {
    expect(pipRect(place(), HD, BOTTOM)).toEqual({
      x: HD.width - MARGIN - MEDIUM.width,
      y: HD.height - MARGIN - MEDIUM.height - BAND,
      ...MEDIUM,
    });
    expect(pipRect(place({ corner: 'bottom-left' }), HD, BOTTOM)).toMatchObject({
      x: MARGIN,
      y: HD.height - MARGIN - MEDIUM.height - BAND,
    });
    expect(pipRect(place({ corner: 'top-right' }), HD, BOTTOM)).toEqual(
      pipRect(place({ corner: 'top-right' }), HD),
    );
    // No band: where it always was.
    expect(pipRect(place(), HD, { at: 'bottom', height: 0 })).toEqual(pipRect(place(), HD));
  });

  it('keeps its margin from a band along the top (over a lower third): the top corners move down, the bottom ones stay', () => {
    expect(pipRect(place({ corner: 'top-left' }), HD, TOP)).toEqual({
      x: MARGIN,
      y: MARGIN + BAND,
      ...MEDIUM,
    });
    expect(pipRect(place({ corner: 'top-right' }), HD, TOP)).toMatchObject({ y: MARGIN + BAND });
    expect(pipRect(place(), HD, TOP)).toEqual(pipRect(place(), HD));
  });

  it('stays where it was dragged, and wholly on the screen however tall the band', () => {
    const dragged = place({ corner: null, x: 0.4, y: 0.6 });
    expect(pipRect(dragged, HD, BOTTOM)).toEqual(pipRect(dragged, HD));
    expect(pipRect(place({ size: 'large' }), HD, { at: 'bottom', height: 5000 }).y).toBe(0);
    expect(
      pipRect(place({ corner: 'top-left', size: 'large' }), HD, { at: 'top', height: 5000 }),
    ).toMatchObject({
      y: HD.height - pipRect(place({ size: 'large' }), HD).height,
    });
  });

  it('dragged on LIVE while the band is up, starts from where it is drawn and goes into a corner by its drawn place', () => {
    // 600 px left and 10 up from where it is drawn: free, its top left there (not the band's height under it).
    const free = droppedPlace(place(), HD, -600, -10, BOTTOM);
    expect(free.corner).toBeNull();
    expect(pipRect(free, HD, BOTTOM)).toMatchObject({
      x: HD.width - MARGIN - MEDIUM.width - 600,
      y: HD.height - MARGIN - MEDIUM.height - BAND - 10,
    });
    // A little way from its drawn corner: back into it.
    expect(droppedPlace(place(), HD, -20, 15, BOTTOM).corner).toBe('bottom-right');
    // To the bottom left: into that corner, drawn clear of the band there too.
    const left = droppedPlace(place(), HD, -(HD.width - 2 * MARGIN - MEDIUM.width) + 5, 5, BOTTOM);
    expect(left.corner).toBe('bottom-left');
  });

  it('gliding to another corner under the band, starts where it was drawn', () => {
    const before = place({ corner: 'top-right' });
    const glide: PipLayer = {
      source: { kind: 'slides' },
      place: place({ motion: 'slide' }),
      swapped: false,
      shownAt: 10_000,
      changed: { at: 40_000, place: before, swapped: false },
    };
    const start = pipPose(pipRunAt(glide, null, 'calm', 40_000, HD), 40_000, HD, BOTTOM);
    // From the top right (not on the band's edge) to the bottom right, laid out clear of the band.
    expect(start.x).toBeCloseTo(0, 6);
    expect(start.y).toBeCloseTo(MARGIN - (HD.height - MARGIN - MEDIUM.height - BAND), 6);
  });

  it('moves clear as the band comes in and back as it goes, as a lower third does: its edge, its own room and its room clear', () => {
    expect(pipClearOfBand(place(), HD, BOTTOM)).toEqual({ sign: 1, own: MARGIN, clear: MARGIN + BAND });
    expect(pipClearOfBand(place({ corner: 'top-left' }), HD, TOP)).toEqual({
      sign: -1,
      own: MARGIN,
      clear: MARGIN + BAND,
    });
    // Gone, the band leaves its edge: the box's own room either way (it moves back down from where it was drawn).
    expect(pipClearOfBand(place(), HD, { at: 'bottom', height: 0 })).toEqual({
      sign: 1,
      own: MARGIN,
      clear: MARGIN,
    });
    // Not on the band's edge, or dragged: nothing to move.
    expect(pipClearOfBand(place({ corner: 'top-left' }), HD, BOTTOM)).toBeNull();
    expect(pipClearOfBand(place(), HD, TOP)).toBeNull();
    expect(pipClearOfBand(place({ corner: null, x: 0.5, y: 0.8 }), HD, BOTTOM)).toBeNull();
    // Up before the band came: drawn at its own place as the band comes, clear of it a quarter of a second later.
    const edge = pipClearOfBand(place(), HD, BOTTOM);
    if (!edge) throw new Error('on the band’s edge');
    const glide = liftGlideFor({ own: edge.own, bottom: edge.clear, bandSince: 50_000, shownAt: 10_000 });
    expect(edge.sign * liftGlideOffset(glide, 50_000)).toBe(BAND);
    expect(liftGlideOffset(glide, 50_000 + LIFT_GLIDE_MS)).toBe(0);
  });
});

const STANDARD: MessageItem = { id: 'standard', text: 'Placeholder standard message' };

function upWith(messages: MessageItem[], corner: PipPlace['corner']): EngineState {
  const state = initialEngineState();
  const box: PipLayer = {
    source: { kind: 'media', mediaId: 'boxed', media: 'image' },
    place: place({ corner }),
    swapped: false,
    shownAt: 1,
  };
  return { ...state, layers: { ...state.layers, messages, pip: box } };
}

/** Where a screen with this look lays the box out (its data-pip-rect), rendered without a page: one line's band. */
function drawnRect(state: EngineState, look: LiveGroupLook = DEFAULT_LIVE_GROUP_LOOK): string {
  const html = renderToStaticMarkup(createElement(Scene, { state, canvas: HD, scaling: 'fit', look }));
  return /data-testid="pip-box"[^>]*data-pip-rect="([^"]*)"/u.exec(html)?.[1] ?? 'none';
}

describe('the hall’s screens draw the box clear of the band', () => {
  it('a box in a bottom corner above the band along the bottom; at its own place with no standard message', () => {
    const x = HD.width - MARGIN - MEDIUM.width;
    expect(drawnRect(upWith([STANDARD], 'bottom-right'))).toBe(
      `${String(x)},${String(HD.height - MARGIN - MEDIUM.height - BAND)},640,360`,
    );
    expect(drawnRect(upWith([], 'bottom-right'))).toBe(
      `${String(x)},${String(HD.height - MARGIN - MEDIUM.height)},640,360`,
    );
  });

  it('a box in a top corner below the band where it runs along the top (over a lower third)', () => {
    const lowerThird: LiveGroupLook = { ...DEFAULT_LIVE_GROUP_LOOK, slides: 'lowerThird' };
    expect(drawnRect(upWith([STANDARD], 'top-left'), lowerThird)).toBe(
      `${String(MARGIN)},${String(MARGIN + BAND)},640,360`,
    );
    expect(drawnRect(upWith([STANDARD], 'bottom-right'), lowerThird)).toBe(
      `${String(HD.width - MARGIN - MEDIUM.width)},${String(HD.height - MARGIN - MEDIUM.height)},640,360`,
    );
  });
});
