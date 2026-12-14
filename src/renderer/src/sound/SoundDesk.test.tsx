import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SoundDesk, SOUND_DESK_HEIGHT_PX, type SoundDeskProps } from './SoundDesk';

const props: SoundDeskProps = {
  playback: createElement(
    'div',
    { 'data-testid': 'placeholder-original-audio-row' },
    'Placeholder original row',
  ),
  onOpenSound: () => undefined,
};

describe('Sound desk is a layout for the original alpha.28 controls', () => {
  it('has no invented Stop, Fade, effects, meter or replacement Volume control', () => {
    const html = renderToStaticMarkup(createElement(SoundDesk, props));
    for (const id of [
      'sound-desk-stop',
      'sound-desk-fade',
      'sound-desk-effects',
      'sound-desk-meter',
      'sound-desk-readout',
      'sound-desk-volume',
      'sound-desk-play',
    ])
      expect(html).not.toContain(id);
    expect(html).not.toContain('Nothing playing');
    expect(html).not.toContain('sound-desk__actions');
  });

  it('reserves116px/min250 and preserves the supplied canonical row as its own child', () => {
    const html = renderToStaticMarkup(createElement(SoundDesk, props));
    expect(SOUND_DESK_HEIGHT_PX).toBe(116);
    expect(html).toContain('height:116px');
    expect(html).toContain('min-width:250px');
    expect(html).toContain('data-zone="desk"');
    expect(html.match(/data-testid="placeholder-original-audio-row"/gu)).toHaveLength(1);
    expect(html).toContain('Placeholder original row');
  });

  it('mounts both original native level sliders and both Sound on/Muted switches once', () => {
    const html = renderToStaticMarkup(createElement(SoundDesk, props));
    for (const id of [
      'sound-level-audio-slider',
      'sound-level-video-slider',
      'sound-mute-audio',
      'sound-mute-video',
    ])
      expect(html.match(new RegExp(`data-testid="${id}"`, 'gu'))).toHaveLength(1);
    expect(html.match(/type="range"/gu)).toHaveLength(2);
    expect(html.match(/role="switch"/gu)).toHaveLength(2);
    expect(html).toContain('Audio');
    expect(html).toContain('Video');
    expect(html).toContain('Sound on');
  });

  it('keeps the original level controls when no audio is playing, with no new empty-state words', () => {
    const html = renderToStaticMarkup(createElement(SoundDesk, { ...props, playback: null }));
    expect(html).toContain('sound-level-audio-slider');
    expect(html).toContain('sound-level-video-slider');
    expect(html).not.toContain('Placeholder original row');
    expect(html).not.toContain('Nothing playing');
  });
});
