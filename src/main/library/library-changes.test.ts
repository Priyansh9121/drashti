import { describe, expect, it } from 'vitest';
import { CHANGED_NAMED_MAX, ChangedPresentations, finishNames, wroteNames } from './library-changes';

/*
 * The presentations a library change names, gathered until Drashti tells the phones (QA24-PHONE-C,
 * a23-review-phonelows LOW-C): a phone then reads again only those of its playlist's rows, never every deck row for a
 * kirtan's words edited. A change that names none (an import, media, a book) means any may have changed. Made-up ids.
 */

describe('the presentations a library change names (QA24-PHONE-C)', () => {
  it('names those of every change gathered, each once', () => {
    const changed = new ChangedPresentations();
    changed.add(['p-one']);
    changed.add(['p-two', 'p-one']);
    expect(changed.take()).toEqual(['p-one', 'p-two']);
  });

  it('names none (any may have changed) when one change gathered could not name its presentations', () => {
    const changed = new ChangedPresentations();
    changed.add(['p-one']);
    changed.add();
    changed.add(['p-two']);
    expect(changed.take()).toBeUndefined();
  });

  it('gathers afresh after each telling', () => {
    const changed = new ChangedPresentations();
    changed.add();
    expect(changed.take()).toBeUndefined();
    changed.add(['p-three']);
    expect(changed.take()).toEqual(['p-three']);
    changed.add([]);
    expect(changed.take()).toEqual([]);
  });

  it('names none past CHANGED_NAMED_MAX (a theme applied to many: the phones read them all again)', () => {
    const changed = new ChangedPresentations();
    changed.add(Array.from({ length: CHANGED_NAMED_MAX }, (_, i) => `p-${String(i)}`));
    expect(changed.take()).toHaveLength(CHANGED_NAMED_MAX);
    changed.add(Array.from({ length: CHANGED_NAMED_MAX + 1 }, (_, i) => `p-${String(i)}`));
    expect(changed.take()).toBeUndefined();
  });
});

describe('what an import’s write names (F1, alpha.27)', () => {
  it('names the presentation it wrote', () => {
    expect(wroteNames({ presentationId: 'p-one', replaced: false })).toEqual(['p-one']);
    expect(wroteNames({ presentationId: 'p-two', replaced: true })).toEqual(['p-two']);
  });

  it('names none (any may have changed) when it changed media other presentations show', () => {
    expect(wroteNames({ presentationId: 'p-one', replaced: false, mediaChanged: true })).toBeUndefined();
  });
});

describe('what an import’s end names (F6, alpha.27)', () => {
  it('names none of the presentations when each one it wrote was named as it came', () => {
    expect(finishNames({ job: 'import', finished: true, shownChanged: false })).toEqual([]);
  });

  it('names none (any may have changed) when media other presentations show changed after its last write', () => {
    expect(finishNames({ job: 'import', finished: true, shownChanged: true })).toBeUndefined();
  });

  it('names none when the run did not finish, when the worker did not say, or for Find missing media…', () => {
    expect(finishNames({ job: 'import', finished: false, shownChanged: false })).toBeUndefined();
    expect(finishNames({ job: 'import', finished: true, shownChanged: undefined })).toBeUndefined();
    expect(finishNames({ job: 'relink', finished: true, shownChanged: false })).toBeUndefined();
  });
});
