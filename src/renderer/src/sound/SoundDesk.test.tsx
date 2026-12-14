import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SoundDesk, SOUND_DESK_HEIGHT_PX, type SoundDeskProps } from './SoundDesk';

const idle = () => undefined;
const props: SoundDeskProps = {
  playlistName: 'Placeholder playlist',
  track: {
    key: 'placeholder-track',
    title: 'Placeholder track',
    paused: false,
    ended: false,
    atMs: 12_000,
    durationMs: 60_000,
    startMs: 5000,
    endMs: 50_000,
    markers: [],
  },
  volume: 0.65,
  muted: false,
  onTogglePlayback: idle,
  onSeek: idle,
  onVolumeChange: idle,
  onStop: idle,
};

describe('Sounddesk body', () => {
  it('keeps only the alpha.28 controls without a new fade, meter or effects action', () => {
    const html = renderToStaticMarkup(createElement(SoundDesk, props));
    expect(html).not.toContain('sound-desk-fade');
    expect(html).not.toContain('sound-desk-meter');
    expect(html).not.toContain('sound-desk-readout');
    expect(html).not.toContain('sound-desk-effects');
    expect(html).not.toContain('sound-desk__fill');
    expect(html).toContain('sound-desk-stop');
    expect(html).toContain('aria-label="Volume"');
  });

  it('reserves the same 116px in every state and uses desk roles', () => {
    const html = renderToStaticMarkup(createElement(SoundDesk, props));
    expect(SOUND_DESK_HEIGHT_PX).toBe(116);
    expect(html).toContain('data-zone="desk"');
    expect(html).toContain('height:116px');
    expect(html).toContain('Placeholder playlist');
    expect(html).toContain('Placeholder track');
  });

  it('has one native Volume slider and elapsed / total for the existing seekable bar', () => {
    const html = renderToStaticMarkup(createElement(SoundDesk, props));
    expect(html.match(/type="range"/gu)).toHaveLength(1);
    expect(html).toContain('aria-label="Volume"');
    expect(html).toContain('aria-valuetext="65%"');
    expect(html).toContain('0:12 / 1:00');
    expect(html).toContain('data-testid="sound-desk-time"');
    expect(html).toContain('aria-label="Pause"');
  });

  it('keeps Stop and Volume available with nothing playing', () => {
    const html = renderToStaticMarkup(
      createElement(SoundDesk, { ...props, track: null, playlistName: null }),
    );
    expect(html).toContain('Nothing playing');
    expect(html).toContain('Stop');
    expect(html).toContain('aria-label="Volume"');
    expect(html).not.toContain('role="status"');
  });

  it('retains the existing Sound output control when the legacy levels move to the desk', () => {
    const html = renderToStaticMarkup(
      createElement(SoundDesk, {
        ...props,
        soundOutput: createElement(
          'button',
          { type: 'button', 'data-testid': 'placeholder-sound-output' },
          'Sound output',
        ),
      }),
    );
    expect(html).toContain('data-testid="placeholder-sound-output"');
    expect(html).toContain('Sound output');
  });

  it('places the Sound output control after the playlist at the heading right end', () => {
    const html = renderToStaticMarkup(
      createElement(SoundDesk, {
        ...props,
        soundOutput: createElement(
          'button',
          { type: 'button', 'data-testid': 'placeholder-sound-output' },
          'Sound output',
        ),
      }),
    );
    const playlistAt = html.indexOf('class="sound-desk__playlist"');
    const outputAt = html.indexOf('data-testid="placeholder-sound-output"');
    expect(playlistAt).toBeGreaterThan(-1);
    expect(outputAt).toBeGreaterThan(playlistAt);
  });

  it('retains the current-track and Paused announcements', () => {
    if (!props.track) throw new Error('The fixture requires a track');
    const html = renderToStaticMarkup(
      createElement(SoundDesk, {
        ...props,
        track: { ...props.track, paused: true },
      }),
    );
    expect(html.match(/role="status"/gu)).toHaveLength(1);
    expect(html).toContain('Paused:');
  });

  it('keeps the existing A-B status visible when the old audio time row moves', () => {
    if (!props.track) throw new Error('The fixture requires a track');
    const html = renderToStaticMarkup(
      createElement(SoundDesk, {
        ...props,
        track: { ...props.track, repeating: true },
      }),
    );
    expect(html).toContain('data-testid="sound-desk-ab"');
    expect(html).toContain('A-B');
  });
});
