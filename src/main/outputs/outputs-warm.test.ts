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

  it('one at its cap with every pass of it drawn counts too, so a second hall screen draws at once (alpha.31)', () => {
    const { warm } = made();
    expect(warm.skips(1, NAME, 'audience')).toBe(false);
    warm.ended({ how: 'cap', whole: true }, 1);
    expect(warm.skips(2, NAME, 'audience')).toBe(true);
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

/*
 * K15 (sc-warm-2, the lead's ruling of 17 Dec): the stream's page's warm-up counts too, X21 the other way round. A hall
 * screen opened while the stream is live drew its own warm-up, and that drawing held the stream's recorded picture 3 s
 * on this Mac while its sound ran on (ui29-stream-sound-under-load.spec.ts :336); with no warm-up of the hall's own,
 * none. The two pages warm the same scenes up. So once the stream's page says, in its one word, that it drew its warm-up
 * whole, an output decided from then draws at once; anything else it says changes nothing.
 */
const BY_STREAM = outputNoWarmUpLine(NAME, 'stream');

describe('an output’s own warm-up once the stream’s page has drawn its warm-up whole (K15)', () => {
  it('an output decided after the stream’s page said "whole" draws at once, said once a page; one decided before keeps its own', () => {
    const { warm, lines } = made();
    expect(warm.skips(1, NAME, 'audience')).toBe(false);
    warm.streamSaid('whole');
    expect(warm.skips(1, NAME, 'audience')).toBe(false);
    expect(warm.skips(2, NAME, 'audience')).toBe(true);
    expect(warm.skips(2, NAME, 'audience')).toBe(true);
    expect(lines).toEqual([BY_STREAM]);
    expect(BY_STREAM).toBe(
      'Warm-up of output "Placeholder Hall": none of its own, the stream’s page drew its warm-up whole at this start',
    );
  });

  it('fails safe: any other word, or none, from the stream’s page changes nothing', () => {
    const words = [
      'drawn',
      'cap',
      'Whole',
      'whole ',
      '',
      undefined,
      null,
      1,
      true,
      { how: 'drawn' },
      ['whole'],
    ];
    for (const [i, word] of words.entries()) {
      const { warm, lines } = made();
      warm.streamSaid(word);
      expect(warm.skips(1, NAME, 'audience'), `word ${String(i)}`).toBe(false);
      expect(lines).toEqual([]);
    }
  });

  it('reset when the GPU process stops: an output decided after warms up again', () => {
    const { warm } = made();
    warm.streamSaid('whole');
    warm.gpuGone();
    expect(warm.skips(1, NAME, 'audience')).toBe(false);
  });

  it('a hall screen’s own whole warm-up is the one the line names, whichever came first', () => {
    const first = made();
    first.warm.streamSaid('whole');
    first.warm.ended({ how: 'drawn' });
    expect(first.warm.skips(1, NAME, 'audience')).toBe(true);
    expect(first.lines).toEqual([NONE]);
    const after = made();
    after.warm.ended({ how: 'drawn' });
    after.warm.streamSaid('whole');
    expect(after.warm.skips(1, NAME, 'audience')).toBe(true);
    expect(after.lines).toEqual([NONE]);
  });

  it('a stage screen is still decided only once it is given a job that warms up', () => {
    const { warm, lines } = made();
    warm.streamSaid('whole');
    expect(warm.skips(5, NAME, 'stage')).toBe(false);
    expect(lines).toEqual([]);
    expect(warm.skips(5, NAME, 'audience')).toBe(true);
    expect(lines).toEqual([BY_STREAM]);
  });
});

describe('the LIVE picture’s warm-up begins once no output page here warms up or waits to (alpha.31)', () => {
  const asked = (warm: OutputsWarmedHere) => {
    const seen = { quiet: false };
    void warm.settled().then(() => (seen.quiet = true));
    return seen;
  };
  const turn = () => new Promise((resolve) => setImmediate(resolve));

  it('at once with none warming; else as the last one ends, however it ends', async () => {
    const { warm } = made();
    warm.onRelease((ids) => {
      for (const id of ids) warm.decide(id, NAME, 'audience');
    });
    const before = asked(warm);
    await turn();
    expect(before.quiet).toBe(true);
    warm.decide(1, NAME, 'audience');
    warm.decide(2, NAME, 'audience');
    const held = asked(warm);
    // The first cut short: the second warms up next, and is waited for too.
    warm.ended({ how: 'cut' }, 1);
    await turn();
    expect(held.quiet).toBe(false);
    warm.forget(2);
    await turn();
    expect(held.quiet).toBe(true);
  });

  it('as the one warming draws whole, the ones waiting drawn at once', async () => {
    const { warm } = made();
    warm.onRelease((ids) => {
      for (const id of ids) warm.decide(id, NAME, 'audience');
    });
    warm.decide(1, NAME, 'audience');
    warm.decide(2, NAME, 'audience');
    const held = asked(warm);
    warm.ended({ how: 'drawn' }, 1);
    await turn();
    expect(held.quiet).toBe(true);
  });
});
