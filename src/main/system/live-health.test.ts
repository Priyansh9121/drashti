import { describe, expect, it } from 'vitest';
import { LiveHealth } from './live-health';

describe('live health numeric diagnostics', () => {
  it('logs threshold crossings, suppresses repeats and includes recovery', () => {
    const lines: string[] = [];
    const health = new LiveHealth((line) => lines.push(line));
    health.sample('main', 'loop-lag-ms', 120, 100, 0);
    health.sample('main', 'loop-lag-ms', 180, 100, 1000);
    health.sample('main', 'loop-lag-ms', 0, 100, 10000);
    expect(lines).toHaveLength(2);
    expect(lines[0]).toContain('Health:');
    expect(lines[1]).toContain('recovered');
  });
  it('rejects nonfinite data and reports a numeric summary only while live', () => {
    const lines: string[] = [];
    const health = new LiveHealth((line) => lines.push(line));
    health.sample('main', 'loop-lag-ms', NaN, 100, 0);
    health.summary(60000, false);
    expect(lines).toEqual([]);
    health.sample('main', 'loop-lag-ms', 2, 100, 60000);
    health.summary(60000, true);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain('summary');
  });
});

it('reclaims a closed renderer before accepting another source at capacity', () => {
  const lines: string[] = [];
  const health = new LiveHealth((line) => lines.push(line));
  for (let id = 0; id < 256; id++) health.sample(`renderer:${id}`, 'video-stalls', 1, 0, 0);
  health.forget('renderer:0');
  health.sample('renderer:999', 'video-stalls', 1, 0, 0);
  expect(lines.at(-1)).toContain('renderer:999');
});
