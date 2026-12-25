import { describe, expect, it } from 'vitest';
import { pagesBack } from '../../e2e/video-cue/cue-pages-back';

describe('a cue’s pages back as at cue time, before its hall page is looked at (O73: GA29m’s Mac, a25-ui3-followups :1133)', () => {
  const atCue = { id: 'cue-1', required: ['picture:5', 'picture:7'], ready: ['picture:5', 'picture:7'] };

  it('is back when every page listed at cue time is listed and ready again', () => {
    expect(pagesBack(atCue, atCue)).toBe(true);
    // Another page may come (K1/F1): only those at cue time are waited for.
    expect(
      pagesBack(atCue, {
        id: 'cue-1',
        required: ['picture:5', 'picture:7', 'picture:9'],
        ready: ['picture:5', 'picture:7'],
      }),
    ).toBe(true);
  });

  it('is not back while the hall page the watchdog gave up on is left out, or listed but not yet ready', () => {
    // GA29m: "required -[picture:5]; ready -[picture:5]", the hall's page loading again and answering nothing.
    expect(pagesBack(atCue, { id: 'cue-1', required: ['picture:7'], ready: ['picture:7'] })).toBe(false);
    expect(
      pagesBack(atCue, { id: 'cue-1', required: ['picture:5', 'picture:7'], ready: ['picture:7'] }),
    ).toBe(false);
  });

  it('is not back with another cue, or none', () => {
    expect(pagesBack(atCue, { ...atCue, id: 'cue-2' })).toBe(false);
    expect(pagesBack(atCue, null)).toBe(false);
    expect(pagesBack(atCue, undefined)).toBe(false);
  });
});
