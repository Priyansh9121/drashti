import { create } from 'zustand';
import type { MidiAction, MidiInput, MidiSettings } from '../../../shared/controls/midi';
import { inputOf, NO_MIDI, sameInput } from '../../../shared/controls/midi';

/*
 * MIDI in the operator window (Web MIDI; only this page is allowed it, and
 * never SysEx). Listens to the chosen device, found by its name whenever it
 * is plugged in; a note going down, or a controller rising past its middle,
 * does what it is mapped to. Learn maps the next note or controller to an
 * action. Nothing asks the system for MIDI until a device is chosen or the
 * MIDI dialog is opened.
 *
 * What a mapped input does is the mounted window's (Pro Mode or Simple
 * Mode) to say: setMidiHandler.
 */

type Access = 'off' | 'asking' | 'on' | 'refused' | 'unsupported';

interface MidiStore {
  settings: MidiSettings;
  access: Access;
  /** Connected input devices, by name. */
  devices: string[];
  /** The chosen device is plugged in. */
  connected: boolean;
  /** Waiting for a note or controller to map to this action. */
  learning: MidiAction | null;
  /** The last note or controller seen (any device's, while the dialog is open). */
  last: MidiInput | null;
  problem: string | null;
}

export const useMidi = create<MidiStore>(() => ({
  settings: NO_MIDI,
  access: 'off',
  devices: [],
  connected: false,
  learning: null,
  last: null,
  problem: null,
}));

let handler: ((action: MidiAction) => void) | null = null;

/** What a mapped input does now (Pro Mode or Simple Mode sets it; null for nothing). */
export function setMidiHandler(h: ((action: MidiAction) => void) | null): void {
  handler = h;
}

let access: MIDIAccess | null = null;
/** Each device's controllers' last values, so one only acts as it rises past its middle. */
const controllers = new Map<string, Map<number, number>>();

function attach(): void {
  if (!access) return;
  const { settings } = useMidi.getState();
  const inputs = [...access.inputs.values()];
  for (const input of inputs) {
    const hear = input.name === settings.deviceName ? onMessage : seen;
    input.onmidimessage = (e) => {
      hear(input.id, e);
    };
    // Pulled out while held down, it is never heard let go.
    if (input.state !== 'connected') controllers.delete(input.id);
  }
  useMidi.setState({
    devices: [...new Set(inputs.filter((i) => i.state === 'connected').map((i) => i.name ?? ''))].filter(
      Boolean,
    ),
    connected: inputs.some((i) => i.name === settings.deviceName && i.state === 'connected'),
  });
}

/** A controller value: true only as it rises past its middle. */
function rising(deviceId: string, data: Uint8Array): boolean {
  const status = data[0] ?? 0;
  if ((status & 0xf0) !== 0xb0) return true;
  const key = ((status & 0x0f) << 8) | (data[1] ?? 0);
  const its = controllers.get(deviceId) ?? new Map<number, number>();
  controllers.set(deviceId, its);
  const before = its.get(key) ?? 0;
  const now = data[2] ?? 0;
  its.set(key, now);
  return before < 64 && now >= 64;
}

/** Any device's message: seen (so Learn can say what came), acted on only by onMessage. */
function seen(deviceId: string, e: MIDIMessageEvent): MidiInput | null {
  const data = e.data;
  if (!data) return null;
  // Every controller value is kept (a low one too), so the next rise past the middle counts.
  const up = rising(deviceId, data);
  const input = inputOf(data);
  if (!input || !up) return null;
  useMidi.setState({ last: input });
  return input;
}

/** The chosen device's. */
function onMessage(deviceId: string, e: MIDIMessageEvent): void {
  const input = seen(deviceId, e);
  if (!input) return;
  const s = useMidi.getState();
  if (s.learning) {
    const action = s.learning;
    // One input does one thing: the new mapping replaces any for this action or this input.
    const mappings = [
      ...s.settings.mappings.filter(
        (m) => !sameInput(m.input, input) && JSON.stringify(m.action) !== JSON.stringify(action),
      ),
      { input, action },
    ];
    useMidi.setState({ learning: null });
    void saveMidi({ ...s.settings, mappings });
    return;
  }
  const mapped = s.settings.mappings.find((m) => sameInput(m.input, input));
  if (mapped) handler?.(mapped.action);
}

/** Ask for MIDI (the operator window only; never SysEx) and listen. */
async function open(): Promise<void> {
  if (access || useMidi.getState().access === 'asking') return;
  if (typeof navigator.requestMIDIAccess !== 'function') {
    useMidi.setState({ access: 'unsupported' });
    return;
  }
  useMidi.setState({ access: 'asking' });
  try {
    access = await navigator.requestMIDIAccess({ sysex: false });
    access.onstatechange = attach;
    useMidi.setState({ access: 'on' });
    attach();
  } catch {
    useMidi.setState({ access: 'refused' });
  }
}

let reporting = false;

/**
 * The phone as a full Drashti (Session 54): this window tells Drashti which MIDI devices it sees (a phone chooses
 * among this computer's own), listens or learns when a phone asks, and takes the settings a phone changed.
 */
function serveRemote(): void {
  if (reporting) return;
  reporting = true;
  // Never the moment of asking: only what came of it.
  const report = (s: MidiStore) => {
    if (s.access !== 'asking')
      void window.drashti.midi.report({ access: s.access, devices: s.devices, connected: s.connected });
  };
  report(useMidi.getState());
  useMidi.subscribe((s, before) => {
    if (s.access !== before.access || s.devices !== before.devices || s.connected !== before.connected)
      report(s);
  });
  window.drashti.midi.onAsk((ask) => {
    // Listen: only until asked once (a refusal stands until MIDI… is opened here). Learn: asked once more.
    if (!('learn' in ask)) {
      if (useMidi.getState().access === 'off') void open();
      return;
    }
    void open().then(() => {
      learn(ask.learn === null ? null : { kind: ask.learn });
    });
  });
  window.drashti.midi.onChanged((settings) => {
    useMidi.setState({ settings, learning: null });
    attach();
  });
}

/** At start: the saved settings, and listening if a device was chosen. */
export async function startMidi(): Promise<void> {
  const settings = await window.drashti.midi.get();
  useMidi.setState({ settings });
  serveRemote();
  if (settings.deviceName !== null) await open();
}

/** The MIDI dialog is open: listen, so devices can be chosen and learned from. */
export function openMidi(): Promise<void> {
  return open();
}

export async function saveMidi(settings: MidiSettings): Promise<boolean> {
  const result = await window.drashti.midi.set(settings);
  if (!result.ok) {
    useMidi.setState({ problem: result.message });
    return false;
  }
  useMidi.setState({ settings: result.settings, problem: null });
  attach();
  return true;
}

export function learn(action: MidiAction | null): void {
  useMidi.setState({ learning: action });
}
