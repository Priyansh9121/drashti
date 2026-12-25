import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { initialEngineState } from '../../../../shared/engine/state';
import { ON_AIR_REST_MS, REST_MS } from '../../../../shared/playlists/point-ahead';
import type { StreamStatus } from '../../../../shared/stream/stream';
import { useEngine } from '../../engine/engine-store';
import { useStream } from '../../stream/stream-store';
import { aboutToShow } from './about-to-show';

const said = vi.fn(() => Promise.resolve(null));

const streams = (live: string, recording: string) => {
  useStream.setState({
    status: { live: { state: live }, recording: { state: recording } } as unknown as StreamStatus,
  });
};
const behindTheWords = (media: 'video' | 'image') => {
  const state = initialEngineState();
  const background = {
    kind: 'media',
    mediaId: 'placeholder-film',
    media,
    fit: 'fill',
    loop: true,
    startedAt: 0,
  };
  useEngine.setState({ state: { ...state, layers: { ...state.layers, background } } as typeof state });
};

beforeEach(() => {
  vi.useFakeTimers();
  said.mockClear();
  vi.stubGlobal('drashti', { engine: { pointAt: said } });
});
afterEach(() => {
  useStream.setState({ status: null });
  useEngine.setState({ state: null });
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('says a row once the pointer rests on it, and not one it only passes', () => {
  const [first, second] = [
    aboutToShow({ lowerThirdId: 'placeholder-1' }),
    aboutToShow({ timerId: 'placeholder-2' }),
  ];
  first.onPointerEnter();
  vi.advanceTimersByTime(REST_MS / 2);
  first.onPointerLeave();
  second.onPointerEnter();
  expect(said).not.toHaveBeenCalled();
  vi.advanceTimersByTime(REST_MS);
  second.onPointerLeave();
  vi.advanceTimersByTime(10_000);
  expect(said.mock.calls).toEqual([[{ timerId: 'placeholder-2' }]]);
});

it('says it at once at a press, and once the keyboard rests there', () => {
  const row = aboutToShow({ lowerThirdId: 'placeholder-1' });
  row.onPointerDown();
  expect(said).toHaveBeenCalledTimes(1);
  row.onFocus();
  row.onBlur();
  vi.advanceTimersByTime(10_000);
  expect(said).toHaveBeenCalledTimes(1);
  row.onFocus();
  vi.advanceTimersByTime(REST_MS);
  expect(said).toHaveBeenCalledTimes(2);
});

it.each([
  [
    'the stream runs',
    () => {
      streams('live', 'off');
    },
    ON_AIR_REST_MS,
  ],
  [
    'a recording runs',
    () => {
      streams('off', 'recording');
    },
    ON_AIR_REST_MS,
  ],
  [
    'a film plays on the screens',
    () => {
      behindTheWords('video');
    },
    ON_AIR_REST_MS,
  ],
  [
    'a picture stands there',
    () => {
      behindTheWords('image');
      streams('off', 'off');
    },
    REST_MS,
  ],
])(
  'while %s, pointer and keyboard rest there as long as that asks; a press says it at once',
  (_, now, ms) => {
    now();
    const row = aboutToShow({ lowerThirdId: 'placeholder-1' });
    for (const come of [row.onPointerEnter, row.onFocus]) {
      said.mockClear();
      come();
      vi.advanceTimersByTime(ms - 1);
      expect(said).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(said).toHaveBeenCalledTimes(1);
    }
    row.onPointerDown();
    expect(said).toHaveBeenCalledTimes(2);
  },
);
