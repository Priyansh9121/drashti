import { mkdtempSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { keptBackupSchedule } from '../../shared/library/backups';
import { deckFromJson } from '../../shared/decks/deck-schema';
import { midiSettingsNow, NO_MIDI } from '../../shared/controls/midi';
import { DEFAULT_REPEAT, repeatSettingsOf } from '../../shared/playlists/repeat';
import { DEFAULT_TIMER_LOOK } from '../../shared/messages-and-timers/timer-look';
import { APPEARANCE_FILE, readAppearance } from '../appearance/appearance-file';
import { openDatabase } from '../db/base/database';
import { SettingsRepo } from '../db/base/settings';
import { TimerRepo } from '../db/show/timers';

/*
 * Going back to an older Drashti (alpha.31's hard testing): a value only a later one knows is this one's default, and
 * nothing kept beside it goes with it. Placeholder words only.
 */
describe('a value only a later Drashti knows takes nothing else with it', () => {
  it('Repeat Slides goes round in the seconds chosen, with a Fade', () => {
    const later = { secondsEach: 40, transition: { kind: 'placeholder-storm', durationMs: 2000 } };
    expect(repeatSettingsOf(JSON.stringify(later))).toEqual({
      secondsEach: 40,
      transition: DEFAULT_REPEAT.transition,
    });
    // Shortest of all: a second's Fade is still within half of it.
    expect(repeatSettingsOf(JSON.stringify({ ...later, secondsEach: 3 })).secondsEach).toBe(3);
    for (const damaged of ['null', '3', '[]', '{"secondsEach":40', '{"secondsEach":"40"}'])
      expect(repeatSettingsOf(damaged)).toEqual(DEFAULT_REPEAT);
  });

  it('a deck’s slide keeps its builds, and its sound and videos', () => {
    const deck = {
      steps: [{ clipId: 'clip-0', clipMs: 1000, lastId: 'last-0' }],
      media: [],
      transition: { name: 'Fade', durationMs: 700, soundId: 'sound-0' },
    };
    const later = { transition: { kind: 'placeholder-storm', durationMs: 900 }, mode: 'over' };
    expect(deckFromJson(JSON.stringify({ ...deck, drashti: later }))).toEqual(deck);
    // Beside it, a click's change this one knows stays.
    const known = { transition: { kind: 'dissolve', durationMs: 900 }, mode: 'over' };
    expect(deckFromJson(JSON.stringify({ ...deck, stepTransitions: { '0': later, '1': known } }))).toEqual({
      ...deck,
      stepTransitions: { '1': known },
    });
    for (const native of [
      { kind: 'placeholder-storm', durationMs: 700, deckEffect: 'push' },
      { kind: 'slide', durationMs: 700, deckEffect: 'placeholder-storm' },
    ]) {
      const transition = { ...deck.transition, nativeTransition: native };
      expect(deckFromJson(JSON.stringify({ ...deck, transition }))).toEqual(deck);
    }
    for (const damaged of [
      'null',
      '3',
      '[]',
      '{}',
      JSON.stringify({ ...deck, steps: 'none', drashti: later }),
      JSON.stringify({ ...deck, drashti: { ...known, transition: { kind: 'dissolve', durationMs: -1 } } }),
    ])
      expect(deckFromJson(damaged)).toBeNull();
  });

  it('scheduled backups go on, and no older one is deleted for a number not understood', () => {
    const kept = {
      enabled: true,
      folder: '/Placeholder drive',
      days: [0, 3],
      time: '22:15',
      keep: 30,
      media: true,
    };
    expect(keptBackupSchedule(kept)).toEqual(kept);
    expect(keptBackupSchedule({ ...kept, later: { times: 2 } })).toEqual(kept);
    expect(keptBackupSchedule({ ...kept, days: 'placeholder-weekly', keep: 'all' })).toEqual({
      ...kept,
      days: [0, 1, 2, 3, 4, 5, 6],
      keep: 60,
    });
    for (const none of [undefined, null, 3, [], {}, { ...kept, folder: null }, { ...kept, enabled: 'often' }])
      expect(keptBackupSchedule(none).enabled).toBe(false);
  });

  it('the other pads of a MIDI controller still work', () => {
    const pad = (number: number, kind: string) => ({
      input: { type: 'note', channel: 0, number },
      action: { kind },
    });
    const kept = {
      deviceName: 'Placeholder pads',
      mappings: [pad(36, 'next'), pad(37, 'placeholder-later')],
    };
    expect(midiSettingsNow(kept)).toEqual({ ...kept, mappings: [pad(36, 'next')] });
    for (const none of [undefined, null, 3, [], {}, { deviceName: 4, mappings: 'none' }])
      expect(midiSettingsNow(none)).toEqual(NO_MIDI);
  });

  it('a timer saved here leaves the looks of the others as the later Drashti kept them', () => {
    const db = openDatabase(':memory:');
    const settings = new SettingsRepo(db);
    const timers = new TimerRepo(db);
    const fields = {
      name: 'Placeholder activity',
      kind: 'countdown' as const,
      durationMs: 60_000,
      targetTime: null,
      allowsOverrun: false,
    };
    const [a, b, c] = [1, 2, 3].map(() => timers.create({ ...fields, look: DEFAULT_TIMER_LOOK }));
    if (!a || !b || !c) throw new Error('no timers');
    const later = { ...DEFAULT_TIMER_LOOK, label: 'Placeholder ends in', place: 'placeholder-ceiling' };
    settings.set('timer-looks', { [a]: DEFAULT_TIMER_LOOK, [b]: later, [c]: later });
    settings.set('timer-digits', { [b]: 'placeholder-comet', [c]: 'placeholder-comet' });
    timers.update(a, { ...fields, look: { ...DEFAULT_TIMER_LOOK, digits: 'dots' } });
    expect(settings.get('timer-looks')).toEqual({ [a]: DEFAULT_TIMER_LOOK, [b]: later, [c]: later });
    expect(settings.get('timer-digits')).toEqual({
      [a]: 'dots',
      [b]: 'placeholder-comet',
      [c]: 'placeholder-comet',
    });
    // Deleted, or given a look here, its own goes; the third's stays.
    timers.remove(b);
    timers.update(a, { ...fields, look: DEFAULT_TIMER_LOOK });
    expect(settings.get('timer-looks')).toEqual({ [a]: DEFAULT_TIMER_LOOK, [c]: later });
    expect(settings.get('timer-digits')).toEqual({ [c]: 'placeholder-comet' });
  });

  it('one’s own colours, stars and Motion stay, whatever else in their file does not read', () => {
    const own = { id: 'own-abc123', name: 'Placeholder saffron', base: 'dark', accent: '#e8a13a' };
    const file = {
      version: 1,
      choice: own.id,
      motion: 'lively',
      own: [own],
      seconds: { [own.id]: '#c94f2a' },
      moving: false,
      favourites: ['black', own.id],
    };
    const kept = {
      choice: own.id,
      motion: 'lively',
      own: [{ ...own, second: '#c94f2a' }],
      moving: false,
      favourites: ['black', own.id],
    };
    const read = (changes: object) => {
      const dir = mkdtempSync(join(tmpdir(), 'drashti-later-'));
      writeFileSync(join(dir, APPEARANCE_FILE), JSON.stringify({ ...file, ...changes }));
      const said: string[] = [];
      const settings = readAppearance(dir, (line) => said.push(line));
      expect(said, 'the file set aside').toEqual([]);
      expect(readdirSync(dir)).toEqual([APPEARANCE_FILE]);
      return settings;
    };
    expect(read({})).toMatchObject(kept);
    expect(read({ motion: 'placeholder-wild' })).toMatchObject({ ...kept, motion: 'calm' });
    expect(read({ moving: 'placeholder-slowly' })).toMatchObject({ ...kept, moving: true });
    expect(
      read({
        own: [{ ...own, id: 'own-zzz999', base: 'placeholder-dusk' }, own, { ...own, glow: '#ffffff' }],
      }),
    ).toMatchObject(kept);
    expect(read({ favourites: ['black', 'Placeholder: one', 7, own.id] })).toMatchObject(kept);
    expect(read({ seconds: { [own.id]: '#c94f2a', 'own-zzz999': { from: '#ffffff' } } })).toMatchObject(kept);
    expect(read({ favourites: { all: true }, seconds: 7 })).toMatchObject({
      ...kept,
      own: [own],
      favourites: [],
    });
  });
});
