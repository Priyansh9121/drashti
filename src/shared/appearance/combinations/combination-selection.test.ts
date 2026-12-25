import { describe, expect, it } from 'vitest';
import { ARRANGEMENT_IDS, type ArrangementId } from '../arrangements/arrangements';
import {
  arrangementChoiceCommand,
  colourChoiceSchema,
  migrateLegacyColourChoice,
  parseArrangementChoiceCommand,
} from './combination-selection';

describe('colour choice and existing choose-string arrangement commands', () => {
  it('migrates only old Black/White explicitly and every other old choice to system mode', () => {
    expect(migrateLegacyColourChoice('black')).toEqual({ mode: 'chosen', id: 'black' });
    expect(migrateLegacyColourChoice('white')).toEqual({ mode: 'chosen', id: 'white' });
    for (const value of [
      'follow',
      'diwali',
      'saffron',
      'sandalwood',
      'own-deadbeef',
      'saral',
      'ek',
      'rekha',
      'unknown',
      null,
      {},
    ])
      expect(migrateLegacyColourChoice(value)).toEqual({ mode: 'system' });
  });
  it('strictly reads choices and rejects malformed/overlong colour IDs', () => {
    expect(colourChoiceSchema.parse({ mode: 'chosen', id: 'teal' })).toEqual({ mode: 'chosen', id: 'teal' });
    for (const input of [
      { mode: 'chosen', id: 'x'.repeat(81) },
      { mode: 'chosen', id: '../black' },
      { mode: 'system', id: 'black' },
      { mode: 'other' },
      null,
    ])
      expect(() => colourChoiceSchema.parse(input)).toThrow();
  });
  it('round-trips all twenty strict arrangement IDs through the existing string route', () => {
    for (const id of ARRANGEMENT_IDS) {
      const command = arrangementChoiceCommand(id);
      expect(command.length).toBeLessThanOrEqual(80);
      expect(parseArrangementChoiceCommand(command)).toBe(id);
    }
    for (const bad of [
      'arrangement:saral',
      'arrangement:night-studio',
      'arrangement:console ',
      'arrangement:../console',
      'black',
      {},
      null,
    ])
      expect(parseArrangementChoiceCommand(bad)).toBeNull();
    expect(() => arrangementChoiceCommand('unknown' as ArrangementId)).toThrow();
  });
});
