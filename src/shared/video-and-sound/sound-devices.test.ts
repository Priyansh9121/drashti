import { expect, it } from 'vitest';
import { outputsToChoose } from './sound-devices';

const speakers = { id: 'a1', label: 'Speakers (Placeholder)' };
const mixer = { id: 'b2', label: 'Mixer (Placeholder)' };
const usual = { id: 'default', label: 'Default - Speakers (Placeholder)' };
const calls = { id: 'communications', label: 'Communications - Speakers (Placeholder)' };
const windows = [usual, calls, speakers, mixer];

it('lists each output once, without the system’s own two choices of the same ones', () => {
  expect(outputsToChoose(windows, null)).toEqual([speakers, mixer]);
  expect(outputsToChoose(windows, mixer)).toEqual([speakers, mixer]);
});

it('still shows one of those two that was chosen before', () => {
  expect(outputsToChoose(windows, calls)).toEqual([calls, speakers, mixer]);
  expect(outputsToChoose(windows, usual)).toEqual([usual, speakers, mixer]);
});
