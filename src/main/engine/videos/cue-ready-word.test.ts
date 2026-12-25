import { describe, expect, it } from 'vitest';
import { nodeVideoCueSchema } from '../../../shared/nodes/nodes-schema';
import { cueReadyWord, nodeCueWord, type NodeCueWord } from './cue-ready-word';

/*
 * U4: a page can take back a cue ready it said before it drew the cue ('withdrawn'). Main's own pages send it through
 * engine:video-cue-ready (index.ts); a paired computer's hall pages through that computer, which tells Main over its link
 * (node-app.ts), so an early ready on a node's hall screen can be taken back too (sc-rvmaxk-2's F2 follow-up).
 */

describe('cueReadyWord', () => {
  it('takes true, false and a ready taken back', () => {
    expect(cueReadyWord(true)).toBe(true);
    expect(cueReadyWord(false)).toBe(false);
    expect(cueReadyWord('withdrawn')).toBe('withdrawn');
  });

  it('refuses anything else a renderer could send', () => {
    const refused: unknown[] = ['ready', 'true', 'Withdrawn', 1, 0, null, undefined, {}, ['withdrawn']];
    for (const [n, value] of refused.entries()) expect(cueReadyWord(value), `refused value ${n}`).toBeNull();
  });
});

describe('nodeCueWord', () => {
  const word = (over: Partial<NodeCueWord> = {}): NodeCueWord => ({
    kind: 'picture',
    cueId: 'cue-1',
    ready: true,
    screenId: 's1',
    cue: { id: 'cue-1', mediaId: 'clip' },
    cached: (id) => id === 'clip',
    ...over,
  });

  it('tells Main a hall page’s ready, its failure and a ready it took back, each as Main’s link reads it', () => {
    const told = [
      nodeCueWord(word()),
      nodeCueWord(word({ ready: false })),
      nodeCueWord(word({ ready: 'withdrawn' })),
    ];
    expect(told).toEqual([
      { cueId: 'cue-1', screenId: 's1', state: 'ready' },
      { cueId: 'cue-1', screenId: 's1', state: 'failed' },
      { cueId: 'cue-1', screenId: 's1', state: 'withdrawn' },
    ]);
    for (const report of told) expect(nodeVideoCueSchema.safeParse(report).success).toBe(true);
  });

  it('tells nothing of a word Main would refuse, another page’s, another cue’s or a file not here yet', () => {
    expect(nodeCueWord(word({ ready: 'ready' }))).toBeNull();
    expect(nodeCueWord(word({ ready: 1 }))).toBeNull();
    expect(nodeCueWord(word({ kind: 'sound' }))).toBeNull();
    expect(nodeCueWord(word({ cueId: 7 }))).toBeNull();
    expect(nodeCueWord(word({ screenId: undefined }))).toBeNull();
    expect(nodeCueWord(word({ cueId: 'cue-0' }))).toBeNull();
    expect(nodeCueWord(word({ cue: null }))).toBeNull();
    expect(nodeCueWord(word({ ready: 'withdrawn', cached: () => false }))).toBeNull();
  });

  it('Main’s link refuses a state it does not know', () => {
    expect(nodeVideoCueSchema.safeParse({ cueId: 'cue-1', screenId: 's1', state: 'gone' }).success).toBe(
      false,
    );
  });
});
