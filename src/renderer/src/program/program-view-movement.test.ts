import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { EngineState } from '../../../shared/engine/state';
import { initialEngineState } from '../../../shared/engine/state';
import type { LiveGroupLook, Movement } from '../../../shared/controls/looks';
import { DEFAULT_LOWER_THIRD_LOOK } from '../../../shared/lower-thirds/lower-thirds';
import { ProgramView } from './ProgramView';

/*
 * The stream's lower third follows the room's Movement (owner, 15 Dec 2026: "screens follow the room's Calm: yes";
 * HANDOVER-FINAL-alpha29 §5.4e). The Slides layout's comes through its Scene (4e2712bd7); the Camera layout draws the
 * Lower Thirds panel's own, and before, gave it no Movement, so it played Bold (LowerThirdView's default) in a Calm room.
 * The views are stand-ins that show what they were given.
 */
vi.mock('../render/lower-third/LowerThirdView', () => ({
  LowerThirdView: (props: { place: string; movement?: Movement }) =>
    createElement('i', {
      'data-stand-in': 'lower-third-view',
      'data-place': props.place,
      'data-movement': props.movement ?? 'none given',
    }),
}));
vi.mock('../render/Scene', () => ({
  Scene: (props: { look: LiveGroupLook; place?: string }) =>
    createElement('i', {
      'data-stand-in': 'scene',
      'data-place': props.place ?? '',
      'data-movement': props.look.movement,
    }),
  MessageBanner: () => null,
}));
vi.mock('../render/lower-third/LowerThird', () => ({ MovingLowerThird: () => null }));
vi.mock('../render/captions-line/CaptionsView', () => ({ CaptionsView: () => null }));

const CANVAS = { width: 1920, height: 1080 };

/** A placeholder lower third from the Lower Thirds panel, up on both. */
function withLowerThird(): EngineState {
  const base = initialEngineState();
  return {
    ...base,
    layers: {
      ...base.layers,
      lowerThird: {
        id: 'placeholder',
        lines: ['Placeholder name', 'Placeholder role'],
        look: DEFAULT_LOWER_THIRD_LOOK,
        where: 'both',
        animation: 'fade-steady',
        shownAt: 0,
      },
    },
  };
}

const draw = (layout: 'camera' | 'slides', movement?: Movement) =>
  renderToStaticMarkup(
    createElement(ProgramView, {
      state: withLowerThird(),
      layout,
      languages: null,
      canvas: CANVAS,
      camera: null,
      ...(movement ? { movement } : {}),
    }),
  );

/** What each stand-in drew was given: its place and its Movement. */
const given = (html: string, standIn: string) =>
  [
    ...html.matchAll(
      new RegExp(`data-stand-in="${standIn}" data-place="([^"]*)" data-movement="([^"]*)"`, 'gu'),
    ),
  ].map((m) => ({ place: m[1], movement: m[2] }));

describe("the stream's lower third follows the room's Movement", () => {
  it.each(['calm', 'bold'] as const)(
    'the Camera layout gives its lower third the stream group’s %s',
    (movement) => {
      expect(given(draw('camera', movement), 'lower-third-view')).toEqual([{ place: 'stream', movement }]);
    },
  );

  it('a stream group with no Movement chosen is Calm, as every room starts: its lower third plays Calm, not Bold', () => {
    expect(given(draw('camera'), 'lower-third-view')).toEqual([{ place: 'stream', movement: 'calm' }]);
  });

  it.each(['calm', 'bold'] as const)('both layouts draw it in the same Movement (%s)', (movement) => {
    const camera = given(draw('camera', movement), 'lower-third-view');
    const slides = given(draw('slides', movement), 'scene');
    expect(slides).toEqual([{ place: 'stream', movement }]);
    expect(camera.map((c) => c.movement)).toEqual(slides.map((s) => s.movement));
  });
});

/** The Camera layout with a picture up full frame, over this camera. */
const fullFrame = (camera: MediaStream | null): string => {
  const base = initialEngineState();
  const html = renderToStaticMarkup(
    createElement(ProgramView, {
      state: {
        ...base,
        layers: {
          ...base.layers,
          background: {
            kind: 'media',
            mediaId: 'placeholder',
            media: 'image',
            fit: 'fill',
            loop: false,
            startedAt: 0,
          },
        },
      },
      layout: 'camera',
      languages: null,
      canvas: CANVAS,
      camera,
    }),
  );
  return /<div style="([^"]*)" data-testid="program-full">/u.exec(html)?.[1] ?? 'no full-frame picture';
};

describe('a picture full frame over the stream’s camera (alpha.31)', () => {
  it('leaves the camera drawn under it, so that it is there the moment the picture goes, never a black frame', () => {
    const opacity = Number(/opacity:([\d.]+)/u.exec(fullFrame({} as MediaStream))?.[1] ?? 1);
    // Not solid, or a black frame comes now and then as it goes; and no colour moved by half a step of 255.
    expect(opacity).toBeLessThan(1);
    expect((1 - opacity) * 255).toBeLessThan(0.5);
  });

  it('is solid with no camera chosen: nothing is under it', () => {
    expect(fullFrame(null)).toContain('background:#000000');
    expect(fullFrame(null)).not.toContain('opacity');
  });
});
