import { describe, expect, it, vi } from 'vitest';
import { SoundDeskActions, type SoundDeskSnapshot } from './sound-desk-actions';

function setup() {
  let state: SoundDeskSnapshot = { key: 'placeholder-track', disabled: false };
  const writeLevel = vi.fn<(level: number) => Promise<boolean>>(() => Promise.resolve(true));
  const clearAudio = vi.fn(() => Promise.resolve());
  const actions = new SoundDeskActions({ current: () => state, writeLevel, clearAudio });
  return {
    actions,
    writeLevel,
    clearAudio,
    update: (change: Partial<SoundDeskSnapshot>) => {
      state = { ...state, ...change };
    },
  };
}

describe('relocated alpha.28 manual Volume and immediate Stop', () => {
  it('sends the manual native Volume value through the existing command', () => {
    const s = setup();
    s.actions.volume(0.35);
    expect(s.writeLevel).toHaveBeenCalledExactlyOnceWith(0.35);
    expect(s.clearAudio).not.toHaveBeenCalled();
  });

  it('keeps the existing bounded Volume domain', () => {
    const s = setup();
    s.actions.volume(2);
    s.actions.volume(-1);
    expect(s.writeLevel.mock.calls).toEqual([[1], [0]]);
  });

  it('Stop clears audio at once and never changes or restores its configured Volume', () => {
    const s = setup();
    s.actions.stop();
    expect(s.clearAudio).toHaveBeenCalledTimes(1);
    expect(s.writeLevel).not.toHaveBeenCalled();
  });

  it('sends no commands while disabled or after its adapter unmounts', () => {
    const s = setup();
    s.update({ disabled: true });
    s.actions.volume(0.5);
    s.actions.stop();
    s.update({ disabled: false });
    s.actions.dispose();
    s.actions.volume(0.6);
    s.actions.stop();
    expect(s.writeLevel).not.toHaveBeenCalled();
    expect(s.clearAudio).not.toHaveBeenCalled();
  });

  it('does not clear an empty layer and can resume manual input after remount', () => {
    const s = setup();
    s.update({ key: null });
    s.actions.stop();
    expect(s.clearAudio).not.toHaveBeenCalled();
    s.actions.dispose();
    s.actions.open();
    s.actions.volume(0.7);
    expect(s.writeLevel).toHaveBeenCalledExactlyOnceWith(0.7);
  });
});
