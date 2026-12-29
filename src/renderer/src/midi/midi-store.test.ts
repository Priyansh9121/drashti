import { afterAll, beforeAll, beforeEach, expect, it, vi } from 'vitest';
import type { MidiAction, MidiSettings } from '../../../shared/controls/midi';

/*
 * A foot switch among other MIDI devices (alpha.33's hard tests): what another device sends, and the cable pulled with
 * the switch held down, never cost a press of it.
 */

interface Input {
  id: string;
  name: string;
  state: 'connected' | 'disconnected';
  onmidimessage: ((e: { data: Uint8Array }) => void) | null;
}

const SETTINGS: MidiSettings = {
  deviceName: 'Placeholder pedal',
  mappings: [{ input: { type: 'cc', channel: 0, number: 64 }, action: { kind: 'next' } }],
};
const [DOWN, UP] = [127, 0];

const device = (id: string, name: string): Input => ({ id, name, state: 'connected', onmidimessage: null });
const pedal = device('pedal', 'Placeholder pedal');
const keys = device('keys', 'Placeholder keyboard');
const access = {
  inputs: new Map([pedal, keys].map((d) => [d.id, d])),
  onstatechange: null as (() => void) | null,
};
/** The controller 64, channel 1, of this device: a sustain pedal's, and most foot switches'. */
const sends = (from: Input, value: number) =>
  from.onmidimessage?.({ data: new Uint8Array([0xb0, 64, value]) });

let did: MidiAction['kind'][] = [];

beforeAll(async () => {
  vi.stubGlobal('navigator', { requestMIDIAccess: () => Promise.resolve(access) });
  vi.stubGlobal('window', {
    drashti: {
      midi: {
        get: () => Promise.resolve(SETTINGS),
        report: () => Promise.resolve(),
        onAsk: () => undefined,
        onChanged: () => undefined,
      },
    },
  });
  const store = await import('./midi-store');
  store.setMidiHandler((action) => did.push(action.kind));
  await store.startMidi();
});

afterAll(() => {
  vi.unstubAllGlobals();
});

beforeEach(() => {
  for (const one of [pedal, keys]) sends(one, UP);
  did = [];
});

it('the musician’s keyboard holding its own pedal down never costs the foot switch a Next', () => {
  sends(keys, DOWN);
  sends(pedal, DOWN);
  expect(did, 'the first press').toEqual(['next']);
  sends(pedal, UP);
  sends(keys, DOWN);
  sends(pedal, DOWN);
  expect(did, 'the second press').toEqual(['next', 'next']);
});

it('the keyboard’s pedal let go while the foot switch is held down makes no second Next of one press', () => {
  sends(pedal, 90);
  sends(keys, UP);
  sends(pedal, DOWN);
  expect(did).toEqual(['next']);
});

it('a foot switch pulled out while it was down works at its first press once it is back', () => {
  sends(pedal, DOWN);
  pedal.state = 'disconnected';
  access.onstatechange?.();
  pedal.state = 'connected';
  access.onstatechange?.();
  sends(pedal, DOWN);
  expect(did).toEqual(['next', 'next']);
});
