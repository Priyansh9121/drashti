import { describe, expect, it, vi } from 'vitest';
import type { StreamProfiles, StreamProfilesResult } from '../../../shared/stream/stream';
import { saveTypedKey } from './key-form';

/*
 * Stream settings' key field keeps the typed key until it is saved (gatekeeper27 P2, reviewer27's keymove NIT-1; the
 * owner's P11 A: a typed secret stays until the form closes). A refusal keeps it in the field with the refusal's words;
 * an ok Save empties it and closes the form. Placeholder words and values only.
 */

const TYPED = 'placeholder-typed-key';
const PROFILES: StreamProfiles = {
  profiles: [],
  activeId: null,
  keyStorage: { available: true, message: null },
};

/** The form's field, its message and whether it closed, as Save key leaves them. */
function form() {
  const state = { field: TYPED, message: 'an earlier message' as string | null, closedWith: null as unknown };
  return {
    state,
    clear: vi.fn(() => {
      state.field = '';
    }),
    say: vi.fn((message: string | null) => {
      state.message = message;
    }),
    saved: vi.fn((profiles: StreamProfiles) => {
      state.closedWith = profiles;
    }),
  };
}

describe('Save key keeps the typed key until it is saved (P2)', () => {
  it('a refused Save key: the typed key stays in the field, with the refusal’s words, and the form stays open', async () => {
    const f = form();
    const refusal = 'Paste the stream key: letters, digits and dashes.';
    const save = vi.fn((_key: string) =>
      Promise.resolve<StreamProfilesResult>({ ok: false, message: refusal }),
    );
    await saveTypedKey(TYPED, save, f);
    expect(save).toHaveBeenCalledWith(TYPED);
    expect(f.state).toEqual({ field: TYPED, message: refusal, closedWith: null });
    expect(f.clear).not.toHaveBeenCalled();
  });

  it('the field is not emptied while Save key waits for its answer', async () => {
    const f = form();
    let answer: (result: StreamProfilesResult) => void = () => undefined;
    const done = saveTypedKey(
      TYPED,
      () =>
        new Promise((resolve) => {
          answer = resolve;
        }),
      f,
    );
    await Promise.resolve();
    expect(f.state.field).toBe(TYPED);
    answer({ ok: true, profiles: PROFILES });
    await done;
    expect(f.state.field).toBe('');
  });

  it('control: an ok Save key empties the field, clears the message and closes the form', async () => {
    const f = form();
    await saveTypedKey(TYPED, () => Promise.resolve({ ok: true, profiles: PROFILES }), f);
    expect(f.state).toEqual({ field: '', message: null, closedWith: PROFILES });
  });
});

/*
 * Save key that fails in Main (P3: its invoke rejects, such as a database or drive failure while the key moves) says
 * so under the field, in the owner's words (O27 A), never the error's own text: the typed key stays in the field and
 * the form stays open, for Save key again.
 */
describe('Save key that fails says so (P3, the owner’s O27 A)', () => {
  it('a Save key that fails in Main: the owner’s words, the typed key still in the field, the form open, never the error’s own text', async () => {
    const f = form();
    const save = vi.fn((_key: string) => Promise.reject(new Error('placeholder failure text')));
    const outcome = await saveTypedKey(TYPED, save, f).then(
      () => 'answered',
      () => 'still rejected',
    );
    expect(outcome, 'the window is answered').toBe('answered');
    expect(f.state).toEqual({
      field: TYPED,
      message: 'The key could not be saved. It is still in the field: Save key again to try once more.',
      closedWith: null,
    });
    expect(f.clear).not.toHaveBeenCalled();
    expect(f.say.mock.calls.flat().join('\n')).not.toContain('placeholder failure text');
  });
});

describe('Stream settings’ key field saves through saveTypedKey (P2)', () => {
  it('its submit empties the field only in the seam’s clear', () => {
    const [streamSettings = ''] = Object.values(
      import.meta.glob<string>('./StreamSettings.tsx', { query: '?raw', import: 'default', eager: true }),
    );
    const at = streamSettings.indexOf('function KeyField(');
    const submit = streamSettings.slice(
      streamSettings.indexOf('onSubmit={', at),
      streamSettings.indexOf('<Field', at),
    );
    expect(submit).toContain('void saveTypedKey(key, (typed) => window.drashti.stream.setKey(');
    const empties = [...submit.matchAll(/setKey\(''\)/gu)].map((m) => m.index);
    expect(empties).toHaveLength(1);
    expect(empties[0]).toBeGreaterThan(submit.indexOf('clear: () => {'));
    expect(empties[0]).toBeLessThan(submit.indexOf('say: setMessage'));
  });
});
