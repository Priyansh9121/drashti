import { describe, expect, it } from 'vitest';
import { parseXml } from '../xml';
import { nativePptxTransition } from './pptx-native-transition';

/*
 * Which of a deck's PowerPoint transitions Drashti draws as PowerPoint does (exact), and which only come close
 * (approximate: a slide using one keeps PowerPoint's own video wherever one can be made). Measured against PowerPoint's
 * own movie of a generated deck, frame by frame (13 Nov 2026): Push, Cover and Uncover within a pixel at 320 x 180 in
 * every direction (render/transition-frame.test.ts holds the movie's frames); Wipe, PowerPoint's soft band one slide
 * long, within two pixels and a frame on 14 Nov 2026 (the comparison's probe, runs 2 and 3), drawn the way each screen
 * holds its frames (Session 58).
 */

const read = (xml: string, durationMs = 700) => nativePptxTransition(parseXml(xml), durationMs);
const DIRECTIONS = [
  ['l', 'left'],
  ['r', 'right'],
  ['u', 'up'],
  ['d', 'down'],
] as const;

describe('a deck’s PowerPoint transition, drawn by Drashti', () => {
  it('Cover and Uncover are drawn as PowerPoint’s movie draws them, in every direction: exact', () => {
    for (const [dir, direction] of DIRECTIONS) {
      expect(read(`<p:cover dir="${dir}"/>`), `cover ${dir}`).toEqual({
        transition: { kind: 'slide', deckEffect: 'cover', durationMs: 700, direction },
        approximate: false,
      });
      expect(read(`<p:pull dir="${dir}"/>`), `uncover ${dir}`).toEqual({
        transition: { kind: 'slide', deckEffect: 'uncover', durationMs: 700, direction },
        approximate: false,
      });
    }
  });

  it('Wipe is drawn as PowerPoint’s soft band, in every direction: exact', () => {
    for (const [dir, direction] of DIRECTIONS)
      expect(read(`<p:wipe dir="${dir}"/>`), `wipe ${dir}`).toEqual({
        transition: { kind: 'wipe', deckEffect: 'wipe', durationMs: 700, direction },
        approximate: false,
      });
    // No direction written: PowerPoint's own, from the left.
    expect(read('<p:wipe/>')).toMatchObject({ transition: { direction: 'left' }, approximate: false });
  });

  it('Push, Fade, Fade Through Black and Zoom are drawn as PowerPoint draws them: exact', () => {
    for (const [dir, direction] of DIRECTIONS)
      expect(read(`<p:push dir="${dir}"/>`), `push ${dir}`).toEqual({
        transition: { kind: 'slide', deckEffect: 'push', durationMs: 700, direction },
        approximate: false,
      });
    expect(read('<p:fade/>')).toEqual({
      transition: { kind: 'dissolve', deckEffect: 'dissolve', durationMs: 700 },
      approximate: false,
    });
    expect(read('<p:fade thruBlk="1"/>')).toEqual({
      transition: { kind: 'fade-black', deckEffect: 'fade-black', durationMs: 700 },
      approximate: false,
    });
    expect(read('<p:zoom/>')).toEqual({
      transition: { kind: 'zoom-dissolve', deckEffect: 'zoom', durationMs: 700 },
      approximate: false,
    });
  });

  it('Split, from the middle out or from the edges in, either way: exact (deck13’s own movie, 11 Dec 2026)', () => {
    // ECMA-376 §19.7.57: orient "horz" and dir "out" when not written; "vert" is a vertical line, its edges moving
    // left and right.
    expect(read('<p:split orient="vert"/>')).toEqual({
      transition: { kind: 'wipe', deckEffect: 'split', durationMs: 700, orient: 'vertical' },
      approximate: false,
    });
    expect(read('<p:split orient="vert" dir="in"/>')).toEqual({
      transition: { kind: 'wipe', deckEffect: 'split', durationMs: 700, orient: 'vertical', inward: true },
      approximate: false,
    });
    expect(read('<p:split/>')).toEqual({
      transition: { kind: 'wipe', deckEffect: 'split', durationMs: 700, orient: 'horizontal' },
      approximate: false,
    });
    expect(read('<p:split orient="horz" dir="in"/>')).toEqual({
      transition: { kind: 'wipe', deckEffect: 'split', durationMs: 700, orient: 'horizontal', inward: true },
      approximate: false,
    });
    expect(read('<p:split orient="diagonal"/>')).toMatchObject({ approximate: true });
  });

  it('anything else, or a direction Drashti cannot draw, is the closest it can: a dissolve; a cut is none', () => {
    const dissolve = {
      transition: { kind: 'dissolve', deckEffect: 'dissolve', durationMs: 700 },
      approximate: true,
    };
    expect(read('<p:checker dir="horz"/>')).toEqual(dissolve);
    expect(read('<p:cover dir="lu"/>')).toEqual(dissolve);
    expect(read('<p:zoom dir="out"/>')).toEqual(dissolve);
    expect(read('<p:cut/>')).toBeUndefined();
    expect(read('<p:wipe dir="u"/>', 0)).toBeUndefined();
  });
});
