import { describe, expect, it, vi } from 'vitest';
import { SoundDeskActions, type SoundDeskSnapshot } from './sound-desk-actions';

function setup() {
  let state: SoundDeskSnapshot = { disabled: false };
  const writeLevel = vi.fn<(level: number) => Promise<boolean>>(() => Promise.resolve(true));
  const actions = new SoundDeskActions({ current: () => state, writeLevel });
  return {
    actions,
    writeLevel,
    update: (change: Partial<SoundDeskSnapshot>) => {
      state = { ...state, ...change };
    },
  };
}

describe('existing manual Volume command compatibility', () => {
  it('sends the original manual value through the existing command', () => {
    const s = setup();
    s.actions.volume(0.35);
    expect(s.writeLevel).toHaveBeenCalledExactlyOnceWith(0.35);
  });
  it('keeps the existing bounded level domain', () => {
    const s = setup();
    s.actions.volume(2);
    s.actions.volume(-1);
    expect(s.writeLevel.mock.calls).toEqual([[1], [0]]);
  });
  it('sends no level while disabled or disposed and can resume after remount', () => {
    const s = setup();
    s.update({ disabled: true });
    s.actions.volume(0.5);
    s.update({ disabled: false });
    s.actions.dispose();
    s.actions.volume(0.6);
    expect(s.writeLevel).not.toHaveBeenCalled();
    s.actions.open();
    s.actions.volume(0.7);
    expect(s.writeLevel).toHaveBeenCalledExactlyOnceWith(0.7);
  });
});
