import { readFileSync } from 'node:fs';
import { join } from 'node:path';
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

/** node-app.ts's text from `from` to the first `to` after it ('' when `from` is not there). */
const part = (source: string, from: string, to: string): string => {
  const at = source.indexOf(from);
  if (at < 0) return '';
  const end = source.indexOf(to, at + from.length);
  return source.slice(at, end < 0 ? undefined : end);
};

/*
 * No unit runs startNode, so node-app.ts's wiring of these words is read from its source (as heartbeat.test.ts reads
 * it): sc-rvmaxk-2's job45 mutant "node-app's landing unwired" survived every unit (N2, alpha.29).
 */
describe('node-app.ts tells Main these words (its wiring, read from its source)', () => {
  const app = readFileSync(join(__dirname, 'node-app.ts'), 'utf8');

  it('the cue’s file landing: loading for its screens, from MediaCache’s landed', () => {
    const landed = part(app, '    landed: (mediaId) => {', '\n    },');
    expect(landed, 'MediaCache’s landed handler').not.toBe('');
    expect(landed).toMatch(
      /for \(const report of cueCopying\.landed\(mediaId, \[\.\.\.outputWindows\.keys\(\)\]\)\)\s+client\?\.send\(\{ type: 'video-cue', report \}\);/u,
    );
  });

  it('Main’s state applied: copying for its screens while the cue’s file is not here', () => {
    const applied = part(app, 'cache.kick();', "} else if (result === 'resync')");
    expect(applied, 'the engine state applied').not.toBe('');
    expect(applied).toMatch(
      /for \(const report of cueCopying\.changed\([\s\S]*?\)\)\s+client\?\.send\(\{ type: 'video-cue', report \}\);/u,
    );
  });

  it('a page subscribing while a cue waits: copying in place of loading while the cue’s file is not here', () => {
    const subscribe = part(app, 'handle(IPC.engine.subscribe,', 'handle(IPC.engine.snapshot,');
    expect(subscribe, 'the subscribe handler').not.toBe('');
    expect(subscribe).toContain('state: subscribedWord(cache.has(cue.background.mediaId))');
  });
});
