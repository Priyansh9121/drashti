import { describe, expect, it } from 'vitest';
import {
  chooseSimpleFeature,
  isSimpleFeature,
  readSimpleFeatures,
  SIMPLE_FEATURES,
  SIMPLE_FEATURES_FULL,
  SIMPLE_FEATURES_MAX,
} from './simple-features';

/*
 * Edit › Simple Mode Features… (alpha.22; the owner, 24 Nov 2026: "the features can be brought to simple mode, only
 * 1-2 and max 3. so that the meaning of simple mode doesnt go away"): up to three of Pro Mode's tools under LIVE,
 * each an on/off switch, Picture in Picture alone to begin with (alpha.31; none until then).
 */
describe('Simple Mode Features (alpha.22)', () => {
  it('offers the tools under Pro Mode’s LIVE that run the show and Simple Mode lacks, in the column’s order, each with its section’s name', () => {
    expect(SIMPLE_FEATURES.map((f) => f.id)).toEqual([
      'stage',
      'messages',
      'chat',
      'timers',
      'lower-thirds',
      'video-inputs',
      'picture-in-picture',
      // alpha.23 (QA23-FLOW-1): the Sabha flow, at the top of the left column rather than under LIVE.
      'sabha-flow',
    ]);
    expect(SIMPLE_FEATURES.map((f) => f.name)).toEqual([
      'Stage screen',
      'Messages',
      'Chat',
      'Timers',
      'Lower Thirds',
      'Video inputs',
      'Picture in Picture',
      'Sabha flow',
    ]);
    // Each says in a line what Simple Mode can do with it; setting up stays Pro Mode's.
    for (const f of SIMPLE_FEATURES) expect(f.line.length, f.id).toBeGreaterThan(20);
    // Not setup or admin tools, and not what Simple Mode has already.
    for (const id of ['midi', 'osc', 'qr-code', 'audio', 'stream', 'screens'])
      expect(isSimpleFeature(id), id).toBe(false);
  });

  it('Picture in Picture alone to begin with (alpha.31); what was saved is read back in the column’s order, anything unknown or doubled left out, never more than three', () => {
    expect(SIMPLE_FEATURES_MAX).toBe(3);
    expect(readSimpleFeatures(undefined)).toEqual(['picture-in-picture']);
    // Every one turned off is a choice, and stays.
    expect(readSimpleFeatures([])).toEqual([]);
    expect(readSimpleFeatures(['picture-in-picture', 'messages'])).toEqual([
      'messages',
      'picture-in-picture',
    ]);
    expect(readSimpleFeatures(['messages', 'messages', 'midi', 7, null])).toEqual(['messages']);
    // A file changed by hand with four: the first three in the column's order.
    expect(readSimpleFeatures(['timers', 'stage', 'messages', 'lower-thirds'])).toEqual([
      'stage',
      'messages',
      'timers',
    ]);
  });

  it('what cannot be read opens as a new computer does, Picture in Picture on: the wrong type, or no name known here', () => {
    for (const wrong of [null, 'messages', '', 7, true, { 0: 'messages' }, { chosen: ['messages'] }])
      expect(readSimpleFeatures(wrong), JSON.stringify(wrong)).toEqual(['picture-in-picture']);
    for (const unknown of [['midi'], ['show-a-window'], ['Messages'], [7, null], [['messages']]])
      expect(readSimpleFeatures(unknown), JSON.stringify(unknown)).toEqual(['picture-in-picture']);
    // One name known among them is a choice: that one alone, never Picture in Picture added to it.
    expect(readSimpleFeatures(['midi', 'timers'])).toEqual(['timers']);
  });

  it('reads alpha.25’s saved choice with Show a Stream Link… or Show a Window… in it: a gone tool is left out and frees its place', () => {
    expect(readSimpleFeatures(['show-a-stream-link', 'messages'])).toEqual(['messages']);
    expect(readSimpleFeatures(['show-a-stream-link', 'timers', 'stage', 'messages'])).toEqual([
      'stage',
      'messages',
      'timers',
    ]);
    expect(readSimpleFeatures(['show-a-window', 'picture-in-picture'])).toEqual(['picture-in-picture']);
    expect(readSimpleFeatures(['show-a-window', 'show-a-stream-link', 'video-inputs', 'timers'])).toEqual([
      'timers',
      'video-inputs',
    ]);
    for (const gone of ['show-a-stream-link', 'show-a-window']) {
      expect(SIMPLE_FEATURES.map((f) => f.id as string)).not.toContain(gone);
      expect(isSimpleFeature(gone), gone).toBe(false);
    }
  });

  it('turns one on or off; a fourth is refused, saying why, until one is turned off', () => {
    const one = chooseSimpleFeature([], 'messages', true);
    expect(one).toEqual({ ok: true, chosen: ['messages'] });
    const two = chooseSimpleFeature(['messages'], 'stage', true);
    expect(two).toEqual({ ok: true, chosen: ['stage', 'messages'] });
    const three = chooseSimpleFeature(['stage', 'messages'], 'picture-in-picture', true);
    expect(three).toEqual({ ok: true, chosen: ['stage', 'messages', 'picture-in-picture'] });
    expect(chooseSimpleFeature(['stage', 'messages', 'picture-in-picture'], 'timers', true)).toEqual({
      ok: false,
      message: SIMPLE_FEATURES_FULL,
    });
    expect(SIMPLE_FEATURES_FULL).toBe('Up to 3: turn one off first.');
    // One already on stays on (nothing counted twice), with three too.
    expect(chooseSimpleFeature(['stage', 'messages', 'picture-in-picture'], 'messages', true)).toEqual({
      ok: true,
      chosen: ['stage', 'messages', 'picture-in-picture'],
    });
    // Off: gone, and then another can come on.
    const off = chooseSimpleFeature(['stage', 'messages', 'picture-in-picture'], 'messages', false);
    expect(off).toEqual({ ok: true, chosen: ['stage', 'picture-in-picture'] });
    expect(chooseSimpleFeature(['stage', 'picture-in-picture'], 'timers', true)).toEqual({
      ok: true,
      chosen: ['stage', 'timers', 'picture-in-picture'],
    });
    expect(chooseSimpleFeature([], 'messages', false)).toEqual({ ok: true, chosen: [] });
  });

  it('refuses what is not one of them, or not on or off', () => {
    for (const [feature, on] of [
      ['midi', true],
      ['', true],
      [null, true],
      ['messages', 'yes'],
      ['messages', undefined],
    ] as const) {
      const result = chooseSimpleFeature([], feature, on);
      expect(result.ok, String(feature)).toBe(false);
    }
  });
});
