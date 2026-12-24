import { expect, it } from 'vitest';
import { videoColour, videoFrameSize, videoTone } from './video-edit-picture';

/* What Edit Video…'s file and the picture beside its controls are both reckoned from (alpha.31). */

it('makes a fixed frame with the video’s long side, and none in its own shape', () => {
  const film = { width: 1920, height: 1080 };
  expect(videoFrameSize('source', film)).toBeNull();
  expect(videoFrameSize(undefined, film)).toBeNull();
  expect(videoFrameSize('16:9', film)).toEqual(film);
  expect(videoFrameSize('9:16', film)).toEqual({ width: 1080, height: 1920 });
  expect(videoFrameSize('4:3', { width: 641, height: 360 })).toEqual({ width: 642, height: 480 });
  expect(videoFrameSize('1:1', { width: 7680, height: 4320 })).toEqual({ width: 4096, height: 4096 });
});

it('leaves a colour alone at no change, and greys it alike in its three parts at none', () => {
  expect(videoTone({ brightness: 0, contrast: 0 })).toEqual({ light: 1, contrast: 1 });
  expect(videoColour(0)).toEqual([
    [1, 0, 0],
    [0, 1, 0],
    [0, 0, 1],
  ]);
  const [red, green, blue] = videoColour(-1);
  expect(red).toEqual([0.2126, 0.7152, 0.0722]);
  expect(green).toEqual(red);
  expect(blue).toEqual(red);
  // However strong the colour, a grey stays the grey it is.
  for (const row of videoColour(0.6)) expect(row.reduce((a, b) => a + b)).toBeCloseTo(1, 10);
});
