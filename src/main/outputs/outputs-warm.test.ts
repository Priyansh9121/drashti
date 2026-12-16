import { describe, expect, it } from 'vitest';
import { OutputsWarmedHere, outputNoWarmUpLine } from './outputs-warm';

/*
 * An output's own warm-up once this GPU process has warmed one up (bh-outputs, the lead's ruling of 16 Dec: X21
 * extended to the outputs): none once a hall screen here has drawn its warm-up whole since the GPU process last started;
 * as before until then, and again after it stops. A page's answer, once decided, stays that page's.
 */

const NAME = 'output "Placeholder Hall"';
const NONE = outputNoWarmUpLine(NAME);

function made() {
  const lines: string[] = [];
  return { warm: new OutputsWarmedHere((line) => lines.push(line)), lines };
}

describe('an output’s own warm-up once this GPU process has warmed one up (X21 for the outputs)', () => {
  it('the first output warms up as before; one decided after a hall screen drew its warm-up whole draws at once, said once a page', () => {
    const { warm, lines } = made();
    expect(warm.skips(1, NAME, 'audience')).toBe(false);
    warm.ended({ how: 'drawn' });
    // The first page's answer stays its own: it warmed itself up.
    expect(warm.skips(1, NAME, 'audience')).toBe(false);
    expect(warm.skips(2, NAME, 'audience')).toBe(true);
    expect(warm.skips(2, NAME, 'audience')).toBe(true);
    expect(warm.skips(3, NAME, 'keyfill')).toBe(true);
    expect(lines).toEqual([NONE, NONE]);
    expect(NONE).toBe(
      'Warm-up of output "Placeholder Hall": none of its own, a hall screen here drew its warm-up whole at this start',
    );
  });

  it('a warm-up at its cap counts only with the rest of it drawn at once; one unseen, failed or cut short never does', () => {
    for (const end of [
      { how: 'cap' as const },
      { how: 'unseen' as const },
      { how: 'error' as const },
      { how: 'cut' as const },
    ]) {
      const { warm } = made();
      warm.ended(end);
      expect(warm.skips(1, NAME, 'audience'), end.how).toBe(false);
    }
    const { warm } = made();
    warm.ended({ how: 'cap', atOnce: true });
    expect(warm.skips(1, NAME, 'audience')).toBe(true);
  });

  it('reset when the GPU process stops: a page decided after warms up again, one decided before keeps its answer', () => {
    const { warm, lines } = made();
    warm.ended({ how: 'drawn' });
    expect(warm.skips(1, NAME, 'audience')).toBe(true);
    warm.gpuGone();
    expect(warm.skips(2, NAME, 'audience')).toBe(false);
    expect(warm.skips(1, NAME, 'audience')).toBe(true);
    // Warmed again whole by the new GPU process: from then, none again.
    warm.ended({ how: 'drawn' });
    expect(warm.skips(3, NAME, 'audience')).toBe(true);
    expect(lines).toEqual([NONE, NONE]);
  });

  it('a stage screen’s page is decided only once it is given a job that warms up: Stage, then Audience', () => {
    const { warm, lines } = made();
    // Opened as a stage screen before any warm-up: not decided (a stage screen draws none).
    expect(warm.skips(5, NAME, 'stage')).toBe(false);
    warm.ended({ how: 'drawn' });
    expect(warm.skips(5, NAME, 'stage')).toBe(false);
    expect(lines).toEqual([]);
    // Turned to the audience mid-show: drawn at once, said once.
    expect(warm.skips(5, NAME, 'audience')).toBe(true);
    expect(warm.skips(5, NAME, 'stage')).toBe(true);
    expect(lines).toEqual([NONE]);
  });

  it('a stage screen turned to the audience before any hall screen drew its warm-up whole warms up as before, for good', () => {
    const { warm } = made();
    expect(warm.skips(5, NAME, 'stage')).toBe(false);
    expect(warm.skips(5, NAME, 'audience')).toBe(false);
    warm.ended({ how: 'drawn' });
    expect(warm.skips(5, NAME, 'audience')).toBe(false);
  });

  it('a closed page is forgotten', () => {
    const { warm } = made();
    expect(warm.skips(1, NAME, 'audience')).toBe(false);
    warm.forget(1);
    warm.ended({ how: 'drawn' });
    expect(warm.skips(1, NAME, 'audience')).toBe(true);
  });
});
