import { beforeEach, describe, expect, it, vi } from 'vitest';
import { IPC } from '../../shared/bridge/ipc';
import { registerArrangementIpc } from './arrangement-ipc';

/*
 * F5's NIT 1 (alpha.27, ui3-help-rail's review): choosing an arrangement gives a presentation a new order and maybe a
 * new first slide, but it told no one. A playlist's card kept the old order's first slide until a change named it, or
 * named none. Now the choice is a library change naming its presentation, sent once its slides are let go. Placeholder
 * ids.
 */

const handlers = vi.hoisted(() => new Map<string, (...args: unknown[]) => unknown>());
vi.mock('../ipc/handle', () => ({
  handle: (channel: string, run: (...args: unknown[]) => unknown) => handlers.set(channel, run),
}));

let done: string[] = [];
let operator = true;
const ARRANGEMENT = 'placeholder-arrangement';
const choose = (presentationId: unknown, arrangementId: unknown) =>
  handlers.get(IPC.library.setArrangement)?.({}, presentationId, arrangementId);

beforeEach(() => {
  handlers.clear();
  done = [];
  operator = true;
  registerArrangementIpc({
    fromOperator: () => operator,
    presentations: {
      setSelectedArrangement: (presentationId, arrangementId) => {
        done.push(`chose ${presentationId} ${String(arrangementId)}`);
        return arrangementId === null || arrangementId === ARRANGEMENT;
      },
    },
    slides: { invalidate: (presentationId) => done.push(`let go ${presentationId}`) },
    engine: {
      reorderLive: (presentationId) => done.push(`live reordered ${presentationId}`),
      refreshNext: (changed) => done.push(`next, ${changed} read again`),
    },
    changed: (presentationIds) => done.push(`changed ${presentationIds.join(' ')}`),
  });
});

describe('choosing an arrangement (F5’s NIT 1)', () => {
  it('is a library change naming its presentation, sent once its slides are let go', () => {
    expect(choose('placeholder-p', ARRANGEMENT)).toEqual({ ok: true });
    expect(done).toEqual([
      `chose placeholder-p ${ARRANGEMENT}`,
      'let go placeholder-p',
      'live reordered placeholder-p',
      'next, placeholder-p read again',
      'changed placeholder-p',
    ]);
    done = [];
    // Back to the presentation's own order.
    expect(choose('placeholder-p', null)).toEqual({ ok: true });
    expect(done.filter((d) => d.startsWith('changed'))).toEqual(['changed placeholder-p']);
  });

  it('changes nothing, and tells no one, when it is refused', () => {
    operator = false;
    expect(choose('placeholder-p', null)).toMatchObject({ ok: false });
    operator = true;
    expect(choose('', null)).toMatchObject({ ok: false });
    expect(choose('placeholder-p', 7)).toMatchObject({ ok: false });
    expect(done).toEqual([]);
    expect(choose('placeholder-p', 'placeholder-not-its-own')).toMatchObject({ ok: false });
    expect(done).toEqual(['chose placeholder-p placeholder-not-its-own']);
  });
});
