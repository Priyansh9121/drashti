import { describe, expect, it } from 'vitest';
import type { SimpleFeature } from '../../shared/controls/simple-features';
import { SIMPLE_FEATURES_FULL } from '../../shared/controls/simple-features';
import { openDatabase } from '../db/base/database';
import { SettingsRepo } from '../db/base/settings';
import { SimpleFeaturesKeeper } from './simple-features';

/*
 * Edit › Simple Mode Features… (alpha.22): which of Pro Mode's tools Simple Mode has, kept with this computer's
 * library as Simple Mode itself is, read back as Drashti starts, and told to the window as it changes.
 */
function keeper(saved: unknown) {
  const kept: (readonly SimpleFeature[])[] = [];
  const told: (readonly SimpleFeature[])[] = [];
  const lines: string[] = [];
  const k = new SimpleFeaturesKeeper({
    saved,
    save: (chosen) => kept.push(chosen),
    changed: (chosen) => told.push(chosen),
    log: (line) => lines.push(line),
  });
  return { k, kept, told, lines };
}

describe('SimpleFeaturesKeeper (alpha.22)', () => {
  it('starts with Picture in Picture (alpha.31); with what was saved, none included, read as the rule reads it', () => {
    expect(keeper(undefined).k.chosen()).toEqual(['picture-in-picture']);
    expect(keeper([]).k.chosen()).toEqual([]);
    expect(keeper(['picture-in-picture', 'messages', 'midi']).k.chosen()).toEqual([
      'messages',
      'picture-in-picture',
    ]);
  });

  it('opens as a new computer does when what the library holds cannot be read: damaged text, the wrong type, an unknown name; all off stays off', () => {
    const db = openDatabase(':memory:');
    const settings = new SettingsRepo(db);
    const write = db.prepare(
      'INSERT INTO app_meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    );
    const opened = (text: string) => {
      write.run('setting.simpleFeatures', text);
      const { k, kept, told } = keeper(settings.get('simpleFeatures'));
      // Opening writes nothing: what is there stays as it is until Pro Mode changes the choice.
      expect(kept, text).toEqual([]);
      expect(told, text).toEqual([]);
      return k.chosen();
    };
    for (const text of [
      '["messages"',
      '',
      'messages',
      'null',
      '"messages"',
      '7',
      '{"0":"messages"}',
      '["midi"]',
    ])
      expect(opened(text), text).toEqual(['picture-in-picture']);
    expect(opened('[]')).toEqual([]);
    expect(opened('["midi","timers"]')).toEqual(['timers']);
    db.close();
  });

  it('keeps each change, tells the window, and logs it; a refused one changes nothing', () => {
    const { k, kept, told, lines } = keeper(['stage', 'messages']);
    expect(k.set('timers', true)).toEqual({ ok: true, chosen: ['stage', 'messages', 'timers'] });
    expect(kept).toEqual([['stage', 'messages', 'timers']]);
    expect(told).toEqual([['stage', 'messages', 'timers']]);
    expect(lines.at(-1)).toBe('Simple Mode Features: Timers on (now Stage screen, Messages, Timers)');
    expect(k.set('lower-thirds', true)).toEqual({ ok: false, message: SIMPLE_FEATURES_FULL });
    expect(k.set('midi', true).ok).toBe(false);
    expect(kept).toHaveLength(1);
    expect(told).toHaveLength(1);
    expect(k.set('messages', false)).toEqual({ ok: true, chosen: ['stage', 'timers'] });
    expect(lines.at(-1)).toBe('Simple Mode Features: Messages off (now Stage screen, Timers)');
    expect(k.chosen()).toEqual(['stage', 'timers']);
  });

  it('nothing kept or told when it is already as asked', () => {
    const { k, kept, told } = keeper(['messages']);
    expect(k.set('messages', true)).toEqual({ ok: true, chosen: ['messages'] });
    expect(k.set('timers', false)).toEqual({ ok: true, chosen: ['messages'] });
    expect(kept).toEqual([]);
    expect(told).toEqual([]);
  });
});
