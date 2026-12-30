import { describe, expect, it } from 'vitest';
import { OutputsWarmedHere } from '../outputs/warm-up/outputs-warm';
import { StreamPageWarmUp } from './stream-warm';

/*
 * The stream's page's own warm-up as it opens (Session 60, X21; the owner's answer A to Q60-1): none once a hall screen
 * on this computer has drawn its warm-up whole at this start and the opening is over; as before until then. A page's
 * answer, once the page can act on it, stays that page's.
 */

const NONE = 'Warm-up: none of its own, the hall’s screens drew theirs at this start, for the stream’s page';
/** The page draws a picture (the preview, or the stream on air or recording): its warm-up would begin. */
const PICTURE = true;
/** The page is open for sound alone (live captions): it draws nothing, so nothing of it warms up yet. */
const SOUND_ALONE = false;

function made() {
  const lines: string[] = [];
  return { warm: new StreamPageWarmUp((line) => lines.push(line)), lines };
}

describe('the stream’s page’s own warm-up as it opens (X21, the owner’s A)', () => {
  it('none once a hall screen here has drawn its warm-up whole at this start and the opening is over; said once a page', () => {
    const { warm, lines } = made();
    warm.openingOver();
    warm.hallEnded({ how: 'drawn' });
    expect(warm.skips(7, PICTURE)).toBe(true);
    expect(warm.skips(7, PICTURE)).toBe(true);
    expect(lines).toEqual([NONE]);
    // The stream's page opened again (another page): said again.
    expect(warm.skips(8, PICTURE)).toBe(true);
    expect(lines).toEqual([NONE, NONE]);
  });

  it('none while a hall screen’s own warm-up goes on beside its show, or waits to: its picture is there at once', () => {
    const lines: string[] = [];
    const outputs = new OutputsWarmedHere(() => undefined);
    const warm = new StreamPageWarmUp(
      (line) => lines.push(line),
      () => outputs.busy(),
    );
    warm.openingOver();
    expect(warm.skips(1, PICTURE), 'no hall screen').toBe(false);
    outputs.decide(11, 'output "Placeholder Hall"', 'audience');
    expect(warm.skips(2, SOUND_ALONE), 'the hall warms up').toBe(true);
    outputs.ended({ how: 'cut' }, 11);
    expect(warm.skips(2, PICTURE), 'the same page keeps its answer').toBe(true);
    expect(warm.skips(3, PICTURE), 'cut short, and none warms up').toBe(false);
    expect(lines).toEqual([
      'Warm-up: none of its own, the hall’s screens draw theirs beside the show, for the stream’s page',
    ]);
  });

  it('none either once the hall’s turn ran out with its warm-up still to come, as under a film that plays all evening', () => {
    let runOut = (): void => undefined;
    const outputs = new OutputsWarmedHere(
      () => undefined,
      (_ms, fn) => {
        runOut = fn;
        return () => undefined;
      },
    );
    const warm = new StreamPageWarmUp(
      () => undefined,
      () => outputs.busy(),
    );
    warm.openingOver();
    outputs.decide(11, 'output "Placeholder Hall"', 'audience');
    runOut();
    expect(warm.skips(1, PICTURE), 'gone live after ten minutes of the film').toBe(true);
    // Given a stage screen's job, it draws no warm-up any more.
    outputs.decide(11, 'output "Placeholder Hall"', 'stage');
    expect(warm.skips(2, PICTURE), 'none left to draw one').toBe(false);
    for (const gone of ['forget', 'crashed', 'loading'] as const) {
      outputs.decide(12, 'output "Placeholder Hall"', 'audience');
      runOut();
      expect(outputs.busy(), gone).toBe(true);
      outputs[gone](12);
      expect(outputs.busy(), gone).toBe(false);
      outputs.forget(12);
    }
  });

  it('as before with no hall screen here, or none whose warm-up drew everything', () => {
    const { warm, lines } = made();
    warm.openingOver();
    expect(warm.skips(1, PICTURE)).toBe(false);
    let page = 2;
    for (const how of ['cap', 'unseen', 'error', 'cut'] as const) {
      warm.hallEnded({ how });
      expect(warm.skips(page++, PICTURE), how).toBe(false);
    }
    expect(lines).toEqual([]);
  });

  it('none once a hall screen here came to its longest with every scene of its warm-up drawn, as a slow computer does at every start', () => {
    for (const end of [
      { how: 'cap', whole: true },
      { how: 'cap', atOnce: true },
    ] as const) {
      const { warm, lines } = made();
      warm.openingOver();
      warm.hallEnded(end);
      expect(warm.skips(7, PICTURE), JSON.stringify(end)).toBe(true);
      expect(lines).toEqual([NONE]);
    }
  });

  it('as before while the opening still plays, or before the start has said whether it plays', () => {
    const { warm } = made();
    warm.hallEnded({ how: 'drawn' });
    expect(warm.skips(1, PICTURE), 'the opening not decided yet').toBe(false);
    warm.openingPlays();
    expect(warm.skips(2, PICTURE), 'the opening playing').toBe(false);
    warm.openingOver();
    expect(warm.skips(3, PICTURE), 'the opening over').toBe(true);
  });

  it('a page keeps the answer it had as its picture was first wanted: one warming itself up is never told later that it needs none', () => {
    const { warm, lines } = made();
    warm.openingOver();
    expect(warm.skips(5, PICTURE), 'opened before any hall screen drew').toBe(false);
    warm.hallEnded({ how: 'drawn' });
    expect(warm.skips(5, PICTURE), 'the same page, asked again').toBe(false);
    expect(lines).toEqual([]);
    expect(warm.skips(6, PICTURE), 'a page opened after').toBe(true);
    expect(lines).toEqual([NONE]);
  });

  it('a page open for sound alone (live captions) is decided once its picture is wanted, and keeps that answer', () => {
    const { warm, lines } = made();
    warm.openingOver();
    expect(warm.skips(5, SOUND_ALONE), 'open for sound alone before any hall screen drew').toBe(false);
    warm.hallEnded({ how: 'drawn' });
    expect(warm.skips(5, PICTURE), 'its picture wanted mid-show').toBe(true);
    expect(warm.skips(5, SOUND_ALONE), 'its picture let go, the page kept for sound').toBe(true);
    expect(lines).toEqual([NONE]);
  });

  it('once the GPU process has stopped: a page keeps its answer, and one opened after warms itself up until a hall screen has drawn its warm-up whole again', () => {
    const { warm, lines } = made();
    warm.openingOver();
    warm.hallEnded({ how: 'drawn' });
    expect(warm.skips(1, PICTURE)).toBe(true);
    warm.gpuGone();
    // It drew the show at once and goes on so (a page warms up at most once as it opens): never told otherwise.
    expect(warm.skips(1, PICTURE), 'the page open before the stop').toBe(true);
    expect(warm.skips(2, PICTURE), 'a page opened after').toBe(false);
    warm.hallEnded({ how: 'cap' });
    expect(warm.skips(3, PICTURE)).toBe(false);
    warm.hallEnded({ how: 'drawn' });
    expect(warm.skips(4, PICTURE)).toBe(true);
    expect(lines).toEqual([NONE, NONE]);
  });

  it('told as Main tells it, by the outputs’ own rule: a hall screen’s warm-up begun before the GPU process stopped never counts, one begun after does', () => {
    const { warm, lines } = made();
    const outputs = new OutputsWarmedHere(() => undefined);
    // As Main hears an output's report (index.ts; outputs-warm-wiring.test.ts holds its two lines).
    const said = (page: number, end: Parameters<OutputsWarmedHere['ended']>[0]) => {
      const counted = outputs.ended(end, page);
      if (counted) warm.hallEnded(end);
    };
    warm.openingOver();
    outputs.decide(1, 'output "Placeholder Hall"', 'audience');
    outputs.gpuGone();
    warm.gpuGone();
    said(1, { how: 'drawn' });
    expect(warm.skips(7, PICTURE), 'what it drew went with the GPU process').toBe(false);
    outputs.decide(2, 'output "Placeholder Hall"', 'audience');
    said(2, { how: 'cap', whole: true });
    expect(warm.skips(8, PICTURE), 'one begun in this GPU process').toBe(true);
    expect(lines).toEqual([NONE]);
  });

  it('one hall screen that drew its warm-up whole is enough, whatever another one did', () => {
    const { warm } = made();
    warm.openingOver();
    warm.hallEnded({ how: 'drawn' });
    warm.hallEnded({ how: 'cap' });
    expect(warm.skips(1, PICTURE)).toBe(true);
  });
});
