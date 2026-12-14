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
import { AudioGroup } from './AudioGroup';
import { AudioTimeOptions } from '../markers/AudioTimeOptions';
import { useMode } from '../operator/mode-store';
import type * as ModeStore from '../operator/mode-store';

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
vi.mock('../operator/mode-store', async (original) => {
  const actual = await original<typeof ModeStore>();
  return {
    ...actual,
    useMode: Object.assign(
      (select: (s: ReturnType<typeof actual.useMode.getState>) => unknown) =>
        select(actual.useMode.getState()),
      actual.useMode,
    ),
  };
});

const original = { engine: useEngine.getState(), music: useMusic.getState(), mode: useMode.getState() };
afterEach(() => {
  useEngine.setState(original.engine, true);
  useMusic.setState(original.music, true);
  useMode.setState(original.mode, true);
});

function setup(playing = true) {
  useMode.setState({ mode: 'pro' });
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

  it('mounts the original audio More actions in the desk secondary slot without another transport', () => {
    setup();
    const state = useEngine.getState().state;
    if (!state?.layers.audio) throw new Error('The fixture requires a track');
    useEngine.setState({
      state: {
        ...state,
        layers: {
          ...state.layers,
          audio: { ...state.layers.audio, ab: { loop: true, clip: { startMs: 1000, endMs: 3000 } } },
        },
      },
    });
    const html = renderToStaticMarkup(
      createElement<Parameters<typeof AudioGroup>[0]>(AudioGroup, {
        platform: 'darwin',
        presentation: 'desk',
      }),
    );
    expect(html).toContain('data-testid="audio-time-options"');
    expect(html).toContain('data-testid="time-bar-more"');
    expect(html).toContain('data-testid="time-bar-ab"');
    expect(html).not.toContain('data-testid="music-now"');
    expect(html).not.toContain('data-testid="music-time-bar"');
    expect(html).not.toContain('data-testid="time-bar-play"');
    expect(html).not.toContain('data-testid="time-bar-pause"');
  });

  it('mounts one canonical menu when the parent supplies that same secondary explicitly', () => {
    setup();
    const html = renderToStaticMarkup(
      createElement<Parameters<typeof AudioGroup>[0]>(AudioGroup, {
        platform: 'darwin',
        presentation: 'desk',
        secondary: createElement(AudioTimeOptions),
      }),
    );
    expect(html.match(/data-testid="audio-time-options"/g)).toHaveLength(1);
    expect(html.match(/data-testid="time-bar-more"/g)).toHaveLength(1);
  });

  it('retains the legacy body and original Simple eligibility', () => {
    setup();
    const legacy = renderToStaticMarkup(
      createElement<Parameters<typeof AudioGroup>[0]>(AudioGroup, { platform: 'darwin' }),
    );
    expect(legacy).toContain('data-testid="music-now"');
    expect(legacy).not.toContain('data-testid="audio-time-options"');
    useMode.setState({ mode: 'simple' });
    const simple = renderToStaticMarkup(
      createElement<Parameters<typeof AudioGroup>[0]>(AudioGroup, {
        platform: 'darwin',
        presentation: 'desk',
      }),
    );
    expect(simple).not.toContain('data-testid="audio-time-options"');
  });
});
