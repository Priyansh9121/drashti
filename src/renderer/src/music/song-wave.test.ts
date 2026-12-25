import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { TimeBar } from '../ui/numbers/TimeBar';
import { WAVE_BARS, waveBars, wavePath } from './song-wave';

const song = (loud: (at: number) => number): [number, number][] =>
  Array.from({ length: 512 }, (_, at) => [-loud(at), loud(at)]);

describe('the song’s own shape on its time line', () => {
  it('is as many bars as are drawn, each as loud as its part beside the loudest', () => {
    const bars = waveBars(song((at) => (at < 256 ? 0.1 : 0.2)));
    expect(bars).toHaveLength(WAVE_BARS);
    expect(bars[0]).toBeCloseTo(0.5, 6);
    expect(bars.at(-1)).toBeCloseTo(1, 6);
  });

  it('shows a quiet recording as large as a loud one, and a silence as a low line', () => {
    const at = (loudness: number) =>
      waveBars(song((part) => loudness * (1 + (part % 2)))).map((bar) => bar.toFixed(6));
    expect(at(0.01)).toEqual(at(0.4));
    const silent = waveBars(song(() => 0));
    expect(new Set(silent)).toEqual(new Set([Math.min(...silent)]));
    expect(silent[0]).toBeGreaterThan(0);
  });

  it('is drawn for a song of a few parts too, and stays inside its box', () => {
    expect(waveBars([[-0.5, 0.5]])).toHaveLength(WAVE_BARS);
    const heights = [...wavePath(song((at) => (at % 7) / 7)).matchAll(/M[\d.]+ ([\d.-]+)V([\d.-]+)/gu)];
    expect(heights).toHaveLength(WAVE_BARS);
    for (const [, top, foot] of heights) {
      expect(Number(top)).toBeGreaterThanOrEqual(1);
      expect(Number(foot)).toBeLessThanOrEqual(23);
    }
  });
});

describe('the time line with a shape', () => {
  const line = (wave: string | null) =>
    renderToStaticMarkup(
      createElement(TimeBar, {
        label: 'Time of the track playing',
        atMs: 15_000,
        durationMs: 60_000,
        wave,
        onMove: () => undefined,
      }),
    );

  it('has the shape twice, all of it and as much as has been played, and stays the same slider', () => {
    const html = line('M5 1V23');
    expect(html.match(/d="M5 1V23"/gu)).toHaveLength(2);
    expect(html).toContain('clip-path:inset(0 75% 0 0)');
    expect(html).toContain('data-wave=""');
    expect(html).toMatch(/role="slider"[^>]*aria-valuenow="15"/u);
  });

  it('is the plain line until the shape is there', () => {
    expect(line(null)).not.toMatch(/data-wave|data-time-wave/u);
  });
});
