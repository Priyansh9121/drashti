import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { feedsOf, ReadySlip, SLIP } from './ReadySlip';

const slip = (good: number) =>
  renderToStaticMarkup(
    <ReadySlip at={new Date(2026, 0, 4, 9, 42).getTime()} good={good} all={3}>
      <ul>
        <li data-slip-line="">Placeholder line</li>
      </ul>
    </ReadySlip>,
  );

describe('the slip that Ready? prints', () => {
  it('holds every line from the first moment, says how many are ready and when it was checked', () => {
    const html = slip(2);
    expect(html).toContain('Placeholder line');
    expect(html).toContain('2 of 3 ready');
    expect(html).toMatch(/Checked at 0?9:42/u);
  });

  it('has its stamp only when nothing needs a look, and a reader hears it in words, not from the stamp', () => {
    expect(slip(2)).not.toContain('ready-stamp');
    expect(slip(3)).toContain('ready-stamp');
    expect(slip(3)).toMatch(/<p [^>]*aria-hidden="true"[^>]*><span [^>]*data-slip-stamp/u);
    expect(slip(3)).toContain('3 of 3 ready');
  });

  it('comes out of its slot line after line, its end first, and rests between two', () => {
    // Three lines of 40 px and a foot of 12.
    const feeds = feedsOf([40, 80, 120], 132);
    expect(feeds[0]).toEqual({ offset: 0, inside: 132 });
    expect(feeds.at(-1)?.inside).toBe(0);
    expect(feeds.filter((_, i) => i % 2 === 1).map(({ inside }) => inside)).toEqual([120, 80, 40, 0]);
    for (const [i, feed] of feeds.entries()) {
      expect(feed.offset).toBeGreaterThanOrEqual(feeds[i - 1]?.offset ?? 0);
      expect(feed.offset).toBeLessThan(1);
      // A rest starts where the feed before it ended.
      if (i % 2 === 0 && i > 0) expect(feed.inside).toBe(feeds[i - 1]?.inside);
    }
  });

  it('is there, stamp and all, in under a second', () => {
    expect(SLIP.most + 60 + SLIP.stamp).toBeLessThan(1000);
  });
});
