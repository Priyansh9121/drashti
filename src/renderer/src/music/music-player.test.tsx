import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { initialEngineState } from '../../../shared/engine/state';
import type { MusicPlaylist } from '../../../shared/video-and-sound/music';
import { useEngine } from '../engine/engine-store';
import type * as EngineStore from '../engine/engine-store';
import { MusicPlayer } from './MusicPlayer';
import { PlayerPicture } from './PlayerPicture';
import { SoundBars } from './SoundBars';

// Read the store's current state in server rendering, where Zustand normally uses its first.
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
const before = useEngine.getState();
afterEach(() => {
  useEngine.setState(before, true);
});

const list = (id: string, name: string, tracks = 2): MusicPlaylist => ({
  id,
  name,
  loop: false,
  shuffle: false,
  tracks: Array.from({ length: tracks }, (_, i) => ({
    id: `${id}-${String(i)}`,
    mediaId: `m${String(i)}`,
    name: `Placeholder song ${String(i + 1)}`,
    durationMs: 60_000,
    playable: true,
  })),
});
const BEFORE = list('before', 'Before the sabha');
const AFTER = list('after', 'After the sabha');

/** The player with `how` playing from Before the sabha, its second song, while `shown` is the list open. */
function drawn(
  how: 'nothing' | 'plays' | 'paused',
  { shown = BEFORE, slide = false }: { shown?: MusicPlaylist | null; slide?: boolean } = {},
): string {
  const initial = initialEngineState();
  const tracks = BEFORE.tracks.map((t) => ({ mediaId: t.mediaId, title: t.name }));
  useEngine.setState({
    state: {
      ...initial,
      layers: {
        ...initial.layers,
        slide: slide ? ({ slide: { elements: [] } } as never) : null,
        audio:
          how === 'nothing'
            ? null
            : {
                id: 'a',
                title: 'Placeholder song 2',
                mediaId: 'm1',
                volume: 1,
                loop: false,
                startedAt: Date.now(),
                durationMs: 60_000,
                ...(how === 'paused' ? { pausedAtMs: 20_000 } : {}),
                music: { playlistId: 'before', name: 'x', index: 1, tracks, loop: false, shuffle: false },
              },
      },
    },
  });
  return renderToStaticMarkup(
    createElement(MusicPlayer, { shown, listName: how === 'nothing' ? null : 'Before the sabha' }),
  );
}

describe('the music’s player', () => {
  it('says what plays, from which list, and which of its songs', () => {
    const html = drawn('plays');
    expect(html).toContain('data-state="playing"');
    expect(html).toContain('Placeholder song 2');
    expect(html).toMatch(/data-testid="music-from">Before the sabha\u00a0· 2\u00a0of\u00a02</u);
    expect(html).toContain('data-testid="music-time-bar"');
    expect(html).toContain('data-testid="music-pause"');
  });

  it('stands still while anything is up beside the music, and turns for the music alone', () => {
    expect(drawn('plays')).not.toContain('data-calm');
    expect(drawn('plays', { slide: true })).toContain('data-calm=""');
    expect(drawn('paused')).toContain('data-state="paused"');
  });

  it('with nothing playing it rests, says how a song comes, and has nothing to fade', () => {
    const html = drawn('nothing');
    expect(html).toContain('data-state="rest"');
    expect(html).toContain('Nothing plays');
    expect(html).toContain('Press Play, or Add sounds… below');
    expect(html).toMatch(/<button[^>]*disabled=""[^>]*data-testid="music-fade-out"/u);
    expect(html).not.toContain('data-testid="music-time-bar"');
  });

  it('says so when Play would start another list than the one that plays', () => {
    const html = drawn('plays', { shown: AFTER });
    expect(html).toContain('Play starts “After the sabha”');
    expect(html).toContain('data-testid="music-play"');
    expect(drawn('plays')).not.toContain('Play starts');
  });

  it('keeps the song, its time and Fade out while no list is there (Oops after its list was removed)', () => {
    const html = drawn('plays', { shown: null });
    for (const id of ['music-now', 'music-time-bar', 'music-fade-out'])
      expect(html).toContain(`data-testid="${id}"`);
    for (const id of ['music-play', 'music-pause', 'music-next'])
      expect(html).not.toContain(`data-testid="${id}"`);
  });
});

describe('its picture', () => {
  const picture = (share: number, deck: 'cassette' | 'record' = 'cassette') =>
    renderToStaticMarkup(createElement(PlayerPicture, { deck, share }));

  it('is hidden from a screen reader, which has the words beside it', () => {
    for (const deck of ['cassette', 'record'] as const)
      expect(picture(0.5, deck)).toMatch(/^<(?:div|span)[^>]*aria-hidden="true"/u);
  });

  it('is another with the song further on, on either deck', () => {
    expect(picture(0.1)).not.toBe(picture(0.9));
    expect(picture(0.1, 'record')).not.toBe(picture(0.9, 'record'));
  });
});

it('the bars beside the playing song are decoration, still unless they may move', () => {
  const html = (moves: boolean) => renderToStaticMarkup(createElement(SoundBars, { moves }));
  expect(html(true)).toContain('aria-hidden="true"');
  expect(html(true)).not.toBe(html(false));
});
