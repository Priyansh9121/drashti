import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import type { BackgroundLayer, EngineState } from '../../../../shared/engine/state';
import { initialEngineState } from '../../../../shared/engine/state';
import { Scene } from '../Scene';

// What the background draws, as a marker: only the order the screen draws it and the Wallpaper in is read here.
vi.mock('./BackgroundMedia', async () => {
  const react = await import('react');
  return { BackgroundMedia: () => react.createElement('div', { 'data-background-stand-in': '' }) };
});

/*
 * The Wallpaper under a background still coming (alpha.27, a-noblack): drawn over it, the new video was hidden under
 * the Wallpaper's picture while its first frames came, and CI's Windows showed one black frame as the Wallpaper went
 * (Main's own read of the screen: 31 of 31 tries, and 32 of 32 waiting for a second frame). Picture to video never
 * did, the new one drawn over the old one. So the Wallpaper is drawn under it, in the same place: unseen until
 * drawn, the new picture comes in over the Wallpaper, which then goes from under it. Rendered without a page: the
 * background stands in as a marker. Made-up ids.
 */

const VIDEO: BackgroundLayer = {
  kind: 'media',
  mediaId: 'coming',
  media: 'video',
  fit: 'fill',
  loop: true,
  startedAt: 1,
};

function state(background: BackgroundLayer): EngineState {
  const s = initialEngineState();
  return {
    ...s,
    layers: { ...s.layers, background },
    chosenWallpaper: {
      id: 'w',
      name: 'Placeholder wallpaper',
      pictures: ['paper'],
      secondsEach: 10,
      fadeMs: 1000,
      since: 1,
    },
  };
}

/** Where in the screen's markup the background's place, the Wallpaper's picture and the background begin. */
function order(s: EngineState) {
  const html = renderToStaticMarkup(
    createElement(Scene, { state: s, canvas: { width: 1920, height: 1080 }, scaling: 'fit' }),
  );
  return {
    place: html.indexOf('data-pip-main="background"'),
    wallpaper: html.indexOf('data-testid="wallpaper-picture"'),
    background: html.indexOf('data-background-stand-in'),
  };
}

describe('the Wallpaper under a background still coming (a-noblack, CI’s Windows)', () => {
  it('drawn in the background’s place before it, so the new video comes in over the Wallpaper', () => {
    const at = order(state(VIDEO));
    expect(at.place).toBeGreaterThan(-1);
    expect(at.wallpaper).toBeGreaterThan(at.place);
    expect(at.background).toBeGreaterThan(at.wallpaper);
  });
});
