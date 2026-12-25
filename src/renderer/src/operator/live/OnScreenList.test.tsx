import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it, vi } from 'vitest';
import {
  type AudienceTimerLayer,
  type EngineState,
  initialEngineState,
} from '../../../../shared/engine/state';
import { OnScreenList } from './OnScreenList';

const show = vi.hoisted(() => ({ state: null as EngineState | null }));
vi.mock('../../practice/practice-store', () => ({ useShowState: () => show.state }));

const SIX = ['Slide', 'Background', 'Picture in Picture', 'Lower thirds', 'Messages', 'Audio'].map((name) => [
  name,
  'Off',
]);
const rowsWith = (timer: AudienceTimerLayer | null) => {
  const state = initialEngineState();
  show.state = { ...state, layers: { ...state.layers, timer } };
  return [...renderToStaticMarkup(<OnScreenList />).matchAll(/<li\b.*?<\/li>/gu)].map(([row]) =>
    row.split(/<[^>]*>/u).filter(Boolean),
  );
};

// alpha.31: a full-screen timer covers the hall, and the six rows alone all said Off.
it('tells of a timer for the audience after its six rows, and only while one is up', () => {
  expect(rowsWith({ timerId: 't', shownAt: 0 })).toEqual([...SIX, ['Timer', 'Showing']]);
  expect(rowsWith(null)).toEqual(SIX);
});
