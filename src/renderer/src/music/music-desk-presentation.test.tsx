import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { initialEngineState } from '../../../shared/engine/state';
import { useEngine } from '../engine/engine-store';
import type * as EngineStore from '../engine/engine-store';
import { useMusic } from './music-store';
import type * as MusicStore from './music-store';
import { MusicPanel, type MusicPanelProps } from './MusicPanel';
import { AudioToolLevels } from '../sound/SoundLevels';

vi.mock('../engine/engine-store', async (original) => {
  const actual = await original<typeof EngineStore>();
  return {
    ...actual,
    useEngine: Object.assign(
      (select: (s: ReturnType<typeof actual.useEngine.getState>) => unknown) =>
        select(actual.useEngine.getState()),
      actual.useEngine,
    ),
  };
});
vi.mock('./music-store', async (original) => {
  const actual = await original<typeof MusicStore>();
  return {
    ...actual,
    useMusic: Object.assign(
      (select: (s: ReturnType<typeof actual.useMusic.getState>) => unknown) =>
        select(actual.useMusic.getState()),
      actual.useMusic,
    ),
  };
});

const original = { engine: useEngine.getState(), music: useMusic.getState() };
afterEach(() => {
  useEngine.setState(original.engine, true);
  useMusic.setState(original.music, true);
});

function setup(playing = true) {
  const initial = initialEngineState();
  useEngine.setState({
    state: {
      ...initial,
      layers: {
        ...initial.layers,
        audio: playing
          ? {
              id: 'placeholder-sound',
              title: 'Placeholder current',
              mediaId: 'placeholder-media',
              volume: 1,
              loop: false,
              startedAt: Date.now(),
              durationMs: 60_000,
              music: {
                playlistId: 'placeholder-list',
                name: 'Placeholder list',
                index: 0,
                tracks: [{ mediaId: 'placeholder-media', title: 'Placeholder current' }],
                loop: false,
                shuffle: false,
              },
            }
          : null,
      },
    },
  });
  useMusic.setState({
    view: {
      lastId: 'placeholder-list',
      playlists: [
        {
          id: 'placeholder-list',
          name: 'Placeholder list',
          loop: false,
          shuffle: false,
          tracks: [
            {
              id: 'placeholder-track',
              mediaId: 'placeholder-media',
              name: 'Placeholder current',
              durationMs: 60_000,
              playable: true,
            },
          ],
        },
      ],
    },
    shownId: 'placeholder-list',
  });
}

describe('Audio body when Sounddesk supplies current playback', () => {
  it('does not duplicate the current track, timebar or Play/Pause in the tool', () => {
    setup();
    const html = renderToStaticMarkup(createElement<MusicPanelProps>(MusicPanel, { presentation: 'desk' }));
    expect(html).not.toContain('data-testid="music-now"');
    expect(html).not.toContain('data-testid="music-time-bar"');
    expect(html).not.toContain('data-testid="music-pause"');
    expect(html).not.toContain('data-testid="music-play"');
    for (const label of ['Previous track', 'Next track', 'Move in the track playing'])
      expect(html).toContain(label);
    for (const id of ['music-playlists', 'music-tracks', 'music-add'])
      expect(html).toContain(`data-testid="${id}"`);
  });

  it('keeps a way to start the selected playlist when nothing plays', () => {
    setup(false);
    const html = renderToStaticMarkup(createElement<MusicPanelProps>(MusicPanel, { presentation: 'desk' }));
    expect(html).toContain('data-testid="music-play"');
    expect(html).toContain('Play');
  });

  it('keeps the existing Simple Mode/default body available unchanged', () => {
    setup();
    const html = renderToStaticMarkup(createElement(MusicPanel));
    expect(html).toContain('data-testid="music-now"');
    expect(html).toContain('data-testid="music-pause"');
    expect(html).toContain('Placeholder current');
  });

  it('keeps Video volume and both mute switches in Audio without a duplicate Audio slider', () => {
    setup();
    const html = renderToStaticMarkup(createElement(AudioToolLevels));
    expect(html).toContain('data-testid="sound-level-video-slider"');
    expect(html).toContain('data-testid="sound-mute-video"');
    expect(html).toContain('data-testid="sound-mute-audio"');
    expect(html).not.toContain('data-testid="sound-level-audio-slider"');
  });
});
