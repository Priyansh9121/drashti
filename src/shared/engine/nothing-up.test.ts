import { describe, expect, it } from 'vitest';
import { emptyLayers, nothingUp, nothingUpButMusic } from './state';

/*
 * Nothing up at all (Session 56): every layer empty and no timer for the audience. Only then does an import draw a
 * PDF's pages several at once (main/pictures/pdf-pictures.ts).
 */

describe('nothing up', () => {
  it('is so with every layer empty, and not with anything on a layer or a timer for the audience', () => {
    const empty = emptyLayers();
    expect(nothingUp(empty)).toBe(true);
    expect(nothingUp({ ...empty, messages: [{ id: 'm', text: 'Placeholder' }] })).toBe(false);
    expect(nothingUp({ ...empty, slide: {} as never })).toBe(false);
    expect(nothingUp({ ...empty, audio: {} as never })).toBe(false);
    expect(nothingUp({ ...empty, timer: {} as never })).toBe(false);
    expect(nothingUp({ ...empty, timer: null })).toBe(true);
  });

  it('is so but for music with an audio playlist’s alone, never with another sound or a slide', () => {
    const music = { ...emptyLayers(), audio: { music: {} } as never };
    expect(nothingUpButMusic(emptyLayers())).toBe(true);
    expect(nothingUp(music)).toBe(false);
    expect(nothingUpButMusic(music)).toBe(true);
    expect(nothingUpButMusic({ ...music, slide: {} as never })).toBe(false);
    expect(nothingUpButMusic({ ...music, timer: {} as never })).toBe(false);
    // A sound by itself, and a slide's own sound over the music.
    expect(nothingUpButMusic({ ...emptyLayers(), audio: {} as never })).toBe(false);
    expect(nothingUpButMusic({ ...emptyLayers(), audio: { music: {}, over: {} } as never })).toBe(false);
  });
});
