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
  meterLevel: 0.65,
  onTogglePlayback: idle,
  onSeek: idle,
  onVolumeChange: idle,
  onFadeOut: idle,
  onStop: idle,
  onOpenAudio: idle,
};

describe('Sounddesk body', () => {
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

  it('keeps the twenty-step meter decorative and its readout quiet', () => {
    const html = renderToStaticMarkup(createElement(SoundDesk, props));
    expect(html.match(/data-meter-step=/gu)).toHaveLength(20);
    expect(html.match(/data-hot="true"/gu)).toHaveLength(2);
    expect(html).toMatch(/aria-hidden="true"[^>]*data-testid="sound-desk-meter"/u);
    expect(html).toMatch(/aria-live="off"[^>]*data-testid="sound-desk-readout"/u);
    expect(html).toContain('Configured audio level 65%');
  });

  it('keeps its actions, Volume and Audio tool access available with nothing playing', () => {
    const html = renderToStaticMarkup(
      createElement(SoundDesk, { ...props, track: null, playlistName: null, meterLevel: null }),
    );
    expect(html).toContain('Nothing playing');
    expect(html).toContain('Fade out');
    expect(html).toContain('Stop');
    expect(html).toContain('Sound effects');
    expect(html).toContain('aria-label="Volume"');
    expect(html).not.toContain('role="status"');
  });

  it('shows mute and fading state without a second live region or moving controls', () => {
    const html = renderToStaticMarkup(
      createElement(SoundDesk, { ...props, muted: true, meterLevel: 0, fading: true }),
    );
    expect(html).toContain('data-fading="true"');
    expect(html).toContain('Audio muted');
    expect(html).toContain('height:116px');
    expect(html).not.toMatch(/aria-live="(?:polite|assertive)"/u);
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

  it('retains the current-track and Paused announcements while its meter stays quiet', () => {
    if (!props.track) throw new Error('The fixture requires a track');
    const html = renderToStaticMarkup(
      createElement(SoundDesk, {
        ...props,
        track: { ...props.track, paused: true },
        meterLevel: 0,
      }),
    );
    expect(html.match(/role="status"/gu)).toHaveLength(1);
    expect(html).toContain('Paused:');
    expect(html).toContain('aria-live="off"');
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
