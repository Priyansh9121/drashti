import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { initialEngineState } from '../../../shared/engine/state';
import { useEngine } from '../engine/engine-store';
import type * as EngineStoreModule from '../engine/engine-store';
import { PlayingBars } from './PlayingBars';

// Zustand SSR reads its construction snapshot; use the actual store's current test fixture explicitly.
vi.mock('../engine/engine-store', async (original) => {
  const actual = await original<typeof EngineStoreModule>();
  return {
    ...actual,
    useEngine: Object.assign(
      (select: (state: ReturnType<typeof actual.useEngine.getState>) => unknown) =>
        select(actual.useEngine.getState()),
      actual.useEngine,
    ),
  };
});

const previous = useEngine.getState();

afterEach(() => {
  useEngine.setState(previous);
});
function draw(excludeAudio: boolean) {
  const state = initialEngineState();
  state.layers.audio = {
    id: 'placeholder',
    title: 'Placeholder audio',
    mediaId: 'audio',
    volume: 1,
    loop: true,
    startedAt: 0,
    durationMs: 90000,
  };
  state.layers.background = {
    kind: 'media',
    media: 'video',
    mediaId: 'video',
    fit: 'fill',
    loop: true,
    startedAt: 0,
    durationMs: 60000,
  };
  useEngine.setState({ state });
  const props = { excludeAudio };
  return renderToStaticMarkup(
    createElement<NonNullable<Parameters<typeof PlayingBars>[0]>>(PlayingBars, props),
  );
}
describe('the Sound desk owns the arranged audio transport', () => {
  it('excludes only the audio-layer duplicate and retains the background video controls', () => {
    const html = draw(true);
    expect(html).not.toContain('data-playing="audio"');
    expect(html).toContain('data-playing="background"');
    expect(html).toContain('data-testid="time-bar-pause"');
  });
  it('keeps both audio and video in legacy/default composition', () => {
    const html = draw(false);
    expect(html).toContain('data-playing="audio"');
    expect(html).toContain('data-playing="background"');
  });
});
