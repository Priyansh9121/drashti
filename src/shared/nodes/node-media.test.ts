import { expect, it } from 'vitest';
import { initialEngineState } from '../engine/state';
import { mediaInState, mediaUpNow } from './node-media';

it('copies and protects the stage’s own background while Stage is on, without adding an audience background', () => {
  const state = initialEngineState();
  state.stage = {
    layout: {
      id: 'placeholder-stage',
      name: 'Placeholder stage',
      background: '#123456',
      backgroundMedia: { mediaId: 'placeholder-picture', kind: 'image', fit: 'fit' },
      boxes: [],
    },
  };
  expect(state.layers.background).toBeNull();
  expect(mediaInState(state)).toEqual({ now: ['placeholder-picture'], next: [] });
  expect(mediaUpNow(state)).toEqual(new Set(['placeholder-picture']));
  state.stage.off = true;
  expect(mediaInState(state)).toEqual({ now: [], next: [] });
  expect(mediaUpNow(state).size).toBe(0);
  expect(state.layers.background).toBeNull();
});
