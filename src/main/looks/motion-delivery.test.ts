import { describe, expect, it } from 'vitest';
import type { EngineState } from '../../shared/engine/state';
import { DEFAULT_GROUP_LOOK, NO_LOOK } from '../../shared/controls/looks';
import type { LookRepo } from '../db/show/looks';
import { LookService } from './look-service';

function source() {
  const stored = {
    id: 'placeholder-look',
    name: 'Placeholder',
    groups: {
      hall: { ...DEFAULT_GROUP_LOOK, movement: 'bold' as const, languages: ['gu' as const] },
      stage: { ...DEFAULT_GROUP_LOOK },
    },
  };
  const before = JSON.stringify(stored);
  const current = { look: NO_LOOK } as EngineState;
  let published = 0;
  const repo = {
    firstId: () => stored.id,
    get: () => structuredClone(stored),
    groupRoles: () => [
      { id: 'hall', role: 'audience' },
      { id: 'stage', role: 'stage' },
    ],
  } as unknown as LookRepo;
  const looks = new LookService({
    repo,
    engine: {
      current,
      refreshLook: () => {
        current.look = looks.start();
        published += 1;
      },
    },
    log: () => undefined,
  });
  return { looks, current, stored, before, published: () => published };
}

describe('group Movement remains separate from operator comfort settings', () => {
  it('keeps the optional operator-fed mode and preference producer absent', () => {
    const t = source();
    const look = t.looks.start();
    for (const group of Object.values(look.groups)) {
      expect(Object.hasOwn(group, 'motionMode')).toBe(false);
      expect(group.movement).toBe('calm');
    }
    expect(Reflect.get(t.looks, 'setMotionPreference')).toBeUndefined();
    expect(JSON.stringify(t.stored)).toBe(t.before);
  });

  it('retains the existing Movement override without adding or changing a stored preference', () => {
    const t = source();
    t.looks.moveAll('bold');
    expect(Object.values(t.current.look.groups).map((group) => group.movement)).toEqual(['bold', 'bold']);
    t.looks.moveAll('calm');
    expect(Object.values(t.current.look.groups).map((group) => group.movement)).toEqual(['calm', 'calm']);
    expect(t.current.look.groups['hall']?.languages).toEqual(['gu']);
    expect(t.published()).toBe(2);
    expect(JSON.stringify(t.stored)).toBe(t.before);
  });
});
