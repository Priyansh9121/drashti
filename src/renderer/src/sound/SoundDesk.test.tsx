import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SoundDesk, type SoundDeskProps } from './SoundDesk';

const css = readFileSync(new URL('./sound-desk.css', import.meta.url), 'utf8');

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

  it('fills its slot, 250 px wide at the least, and preserves the supplied canonical row as its own child', () => {
    const html = renderToStaticMarkup(createElement(SoundDesk, props));
    const desk = /\.sound-desk \{([^}]*)\}/u.exec(css)?.[1] ?? '';
    expect(desk).toContain('height: 100%;');
    // What plays: its line and its time bar, 28 px each, 4 px over each, and 4 px under them where there is the height.
    expect(desk).toContain('--sound-desk-playing: 64px;');
    expect(desk).toContain('grid-template-rows: var(--sound-desk-playing) minmax(0, 1fr);');
    expect(css).toMatch(/@media \(height >= 860px\) \{\s*--sound-desk-playing: 68px;/u);
    expect(desk).toContain('min-width: 250px;');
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

  it('gives each level a row, in the order it is read: Mute, its name, −, its rail, + and how loud it is', () => {
    const html = renderToStaticMarkup(createElement(SoundDesk, props));
    for (const [kind, name] of [
      ['audio', 'Audio'],
      ['video', 'Video'],
    ] as const) {
      const row = html.slice(html.indexOf(`data-testid="sound-level-${kind}"`));
      const at = [
        `data-testid="sound-mute-${kind}"`,
        `>${name}</span>`,
        `data-testid="sound-less-${kind}"`,
        `data-testid="sound-level-${kind}-slider"`,
        `data-testid="sound-more-${kind}"`,
        '>100%</output>',
      ].map((part) => row.indexOf(part));
      expect(at[0], kind).toBeGreaterThan(-1);
      expect(at, kind).toEqual([...at].sort((a, b) => a - b));
      expect(html).toContain(`aria-label="${name} quieter"`);
      expect(html).toContain(`aria-label="${name} louder"`);
    }
  });

  it('keeps the original level controls when no audio is playing, with no new empty-state words', () => {
    const html = renderToStaticMarkup(createElement(SoundDesk, { ...props, playback: null }));
    expect(html).toContain('sound-level-audio-slider');
    expect(html).toContain('sound-level-video-slider');
    expect(html).not.toContain('Placeholder original row');
    expect(html).not.toContain('Nothing playing');
  });
});
