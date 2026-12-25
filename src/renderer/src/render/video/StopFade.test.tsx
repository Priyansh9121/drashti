import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, expect, it } from 'vitest';
import { STOP_FADE_MS } from '../../../../shared/access/access';
import { holdClock } from '../timer/clock';
import { useStopFade } from './StopFade';

const NOW = Date.UTC(2026, 11, 24, 10, 0);

function Screen({ at }: { at: number | null }) {
  const { black, cover } = useStopFade(at === null ? null : { at });
  return (
    <div>
      {black ? null : 'the show'}
      {cover}
    </div>
  );
}
const drawn = (at: number | null) => renderToStaticMarkup(<Screen at={at} />);

afterEach(() => {
  holdClock(null);
});

it('a stopped screen stays black when its clock is set back to before the stop (alpha.31)', () => {
  holdClock(NOW);
  expect(drawn(null)).toBe('<div>the show</div>');
  expect(drawn(NOW - STOP_FADE_MS / 2)).toMatch(/the show.*data-stopped="fading"/u);
  // A little ahead is two computers' clocks not quite the same: it is about to fade.
  expect(drawn(NOW + 200)).toMatch(/the show.*data-stopped="fading"/u);
  for (const at of [NOW - STOP_FADE_MS, NOW - 3_600_000, NOW + 3_600_000, NOW + 3653 * 86_400_000]) {
    expect(drawn(at), `stopped at ${String(at - NOW)} ms from now`).toContain('data-stopped="black"');
    expect(drawn(at)).not.toContain('the show');
  }
});
