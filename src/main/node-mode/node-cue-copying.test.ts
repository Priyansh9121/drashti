import { describe, expect, it } from 'vitest';
import { NodeCueCopying, subscribedWord } from './node-cue-copying';

/* bh-cuemain N2 (alpha.29): a paired computer tells Main of a cue whose file it does not have yet. */

const held =
  (...ids: string[]) =>
  (id: string) =>
    ids.includes(id);

describe('NodeCueCopying', () => {
  it('says copying once a cue, for each of its screens, while the cue’s file is not here', () => {
    const words = new NodeCueCopying();
    expect(words.changed({ id: 'c1', mediaId: 'large' }, held(), ['s1', 's2'])).toEqual([
      { cueId: 'c1', screenId: 's1', state: 'copying' },
      { cueId: 'c1', screenId: 's2', state: 'copying' },
    ]);
    expect(words.changed({ id: 'c1', mediaId: 'large' }, held(), ['s1', 's2']), 'said once').toEqual([]);
  });

  it('says nothing for a cue whose file is here: its screens say their first frame as before', () => {
    const words = new NodeCueCopying();
    expect(words.changed({ id: 'c1', mediaId: 'large' }, held('large'), ['s1'])).toEqual([]);
    // Copied since: nothing more to say (its page's first frame says it).
    expect(words.changed({ id: 'c1', mediaId: 'large' }, held(), ['s1'])).toEqual([]);
  });

  it('a new cue, or the same one after no cue or a whole state from Main, is worked out again', () => {
    const words = new NodeCueCopying();
    words.changed({ id: 'c1', mediaId: 'large' }, held(), ['s1']);
    expect(words.changed({ id: 'c2', mediaId: 'other' }, held(), ['s1'])).toEqual([
      { cueId: 'c2', screenId: 's1', state: 'copying' },
    ]);
    expect(words.changed(null, held(), ['s1'])).toEqual([]);
    expect(words.changed({ id: 'c2', mediaId: 'other' }, held(), ['s1'])).toHaveLength(1);
    expect(
      words.changed({ id: 'c2', mediaId: 'other' }, held(), ['s1'], true),
      'Main started again',
    ).toHaveLength(1);
  });

  it('once the cue’s file lands: loading for each screen, once, so Main waits for their first frame as before', () => {
    const words = new NodeCueCopying();
    words.changed({ id: 'c1', mediaId: 'large' }, held(), ['s1', 's2']);
    expect(words.landed('other', ['s1', 's2']), 'another file').toEqual([]);
    expect(words.landed('large', ['s1', 's2'])).toEqual([
      { cueId: 'c1', screenId: 's1', state: 'loading' },
      { cueId: 'c1', screenId: 's2', state: 'loading' },
    ]);
    expect(words.landed('large', ['s1', 's2']), 'said once').toEqual([]);
  });

  it('nothing on landing for a cue whose file was here, or once the cue has gone', () => {
    const here = new NodeCueCopying();
    here.changed({ id: 'c1', mediaId: 'large' }, held('large'), ['s1']);
    expect(here.landed('large', ['s1'])).toEqual([]);
    const gone = new NodeCueCopying();
    gone.changed({ id: 'c1', mediaId: 'large' }, held(), ['s1']);
    gone.changed(null, held(), ['s1']);
    expect(gone.landed('large', ['s1'])).toEqual([]);
  });

  it('a page subscribing while a cue waits: loading with the file here, copying without it', () => {
    expect(subscribedWord(true)).toBe('loading');
    expect(subscribedWord(false)).toBe('copying');
  });
});
