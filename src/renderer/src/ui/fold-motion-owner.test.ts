import { describe, expect, it } from 'vitest';
import type { FoldMotionLease } from './fold-motion-owner';
import { FoldMotionOwner } from './fold-motion-owner';

/*
 * Deterministic ownership regressions, not native motion proof. The initial committed RED scaffold exposed this
 * callable surface but never invalidated or cancelled; these retain its observed behavior assertions.
 */
describe('a stable fold owner and its generation leases', () => {
  it('supersedes the previous lease before cancelling exactly its owned resources', () => {
    const owner = new FoldMotionOwner();
    const first = owner.begin();
    const seen: boolean[] = [];
    first.own(() => seen.push(first.current()));
    const second = owner.begin();
    expect(seen).toEqual([false]);
    expect(first.current()).toBe(false);
    expect(second.current()).toBe(true);
  });

  it('invalidates before every cancellation and permits a later generation after a closed selection', () => {
    const owner = new FoldMotionOwner();
    const first = owner.begin();
    const seen: boolean[] = [];
    first.own(() => seen.push(first.current()));
    first.own(() => seen.push(first.current()));
    // Later rail navigation after a header close invalidates this stable owner; header close itself does not.
    owner.invalidate();
    expect(seen).toEqual([false, false]);
    expect(first.current()).toBe(false);
    const reopened = owner.begin();
    expect(reopened.current()).toBe(true);
    owner.invalidate();
    expect(reopened.current()).toBe(false);
    expect(seen).toEqual([false, false]);
  });

  it('lets natural completion unregister without cancellation, even when completion is reported twice', () => {
    const owner = new FoldMotionOwner();
    const lease = owner.begin();
    const calls: string[] = [];
    const completed = lease.own(() => calls.push('completed'));
    lease.own(() => calls.push('still owned'));
    completed();
    completed();
    expect(calls).toEqual([]);
    owner.invalidate();
    expect(calls).toEqual(['still owned']);
    completed();
    owner.invalidate();
    expect(calls).toEqual(['still owned']);
  });

  it('owns registrations independently when two resources have the same cancellation function', () => {
    const owner = new FoldMotionOwner();
    const lease = owner.begin();
    let calls = 0;
    const cancel = () => {
      calls += 1;
    };
    const firstCompleted = lease.own(cancel);
    lease.own(cancel);
    firstCompleted();
    owner.invalidate();
    expect(calls).toBe(1);
  });

  it('cancels late ownership immediately without attaching it to a newer generation', () => {
    const owner = new FoldMotionOwner();
    const stale = owner.begin();
    const current = owner.begin();
    const calls: string[] = [];
    const unregister = stale.own(() => calls.push('late'));
    expect(calls).toEqual(['late']);
    expect(stale.current()).toBe(false);
    expect(current.current()).toBe(true);
    unregister();
    owner.invalidate();
    expect(calls).toEqual(['late']);
  });

  it('makes disposal permanent and idempotent, including leases requested after disposal', () => {
    const owner = new FoldMotionOwner();
    const lease = owner.begin();
    const calls: string[] = [];
    lease.own(() => calls.push('owned'));
    owner.dispose();
    owner.dispose();
    expect(calls).toEqual(['owned']);
    expect(lease.current()).toBe(false);
    const after = owner.begin();
    expect(after.current()).toBe(false);
    const unregister = after.own(() => calls.push('after disposal'));
    expect(calls).toEqual(['owned', 'after disposal']);
    unregister();
    owner.invalidate();
    owner.dispose();
    expect(calls).toEqual(['owned', 'after disposal']);
    expect(after.current()).toBe(false);
  });

  it('drains every owned cancellation before propagating the first cleanup error', () => {
    const owner = new FoldMotionOwner();
    const lease = owner.begin();
    const first = new Error('Placeholder first cleanup failure');
    const second = new Error('Placeholder second cleanup failure');
    const calls: string[] = [];
    lease.own(() => {
      calls.push('first');
      throw first;
    });
    lease.own(() => {
      calls.push('second');
      throw second;
    });
    lease.own(() => calls.push('third'));
    let thrown: unknown;
    try {
      owner.invalidate();
    } catch (error) {
      thrown = error;
    }
    expect(calls).toEqual(['first', 'second', 'third']);
    expect(thrown).toBe(first);
    expect(lease.current()).toBe(false);
    expect(() => owner.invalidate()).not.toThrow();
    expect(calls).toEqual(['first', 'second', 'third']);
    expect(owner.begin().current()).toBe(true);
  });

  it('stays disposed even if a cancellation throws during disposal', () => {
    const owner = new FoldMotionOwner();
    const lease = owner.begin();
    const error = new Error('Placeholder disposal cleanup failure');
    const calls: string[] = [];
    lease.own(() => {
      calls.push('failed');
      throw error;
    });
    lease.own(() => calls.push('drained'));
    let thrown: unknown;
    try {
      owner.dispose();
    } catch (caught) {
      thrown = caught;
    }
    expect(calls).toEqual(['failed', 'drained']);
    expect(thrown).toBe(error);
    expect(lease.current()).toBe(false);
    expect(owner.begin().current()).toBe(false);
    expect(() => owner.dispose()).not.toThrow();
    expect(calls).toEqual(['failed', 'drained']);
  });

  it('propagates a late cancellation error without poisoning the current generation', () => {
    const owner = new FoldMotionOwner();
    const stale = owner.begin();
    const current = owner.begin();
    const error = new Error('Placeholder late cleanup failure');
    expect(() =>
      stale.own(() => {
        throw error;
      }),
    ).toThrow(error);
    expect(current.current()).toBe(true);
    let cancelled = false;
    current.own(() => {
      cancelled = true;
    });
    owner.invalidate();
    expect(cancelled).toBe(true);
  });

  it('does not let an outer begin reactivate after cancellation starts a newer generation', () => {
    const owner = new FoldMotionOwner();
    const first = owner.begin();
    const nested: { lease: FoldMotionLease | undefined } = { lease: undefined };
    const calls: string[] = [];
    first.own(() => {
      expect(first.current()).toBe(false);
      nested.lease = owner.begin();
      nested.lease.own(() => calls.push('nested'));
    });
    const superseded = owner.begin();
    expect(first.current()).toBe(false);
    expect(superseded.current()).toBe(false);
    expect(nested.lease?.current()).toBe(true);
    expect(calls).toEqual([]);
    superseded.own(() => calls.push('late outer'));
    expect(calls).toEqual(['late outer']);
    owner.invalidate();
    expect(calls).toEqual(['late outer', 'nested']);
  });

  it('does not reactivate an outer begin when cleanup invalidates or disposes the owner', () => {
    for (const how of ['invalidate', 'dispose'] as const) {
      const owner = new FoldMotionOwner();
      const first = owner.begin();
      first.own(() => owner[how]());
      const superseded = owner.begin();
      expect(first.current()).toBe(false);
      expect(superseded.current()).toBe(false);
      expect(owner.begin().current()).toBe(how === 'invalidate');
    }
  });

  it('immediately cancels ownership added through the stale lease during its own cleanup', () => {
    const owner = new FoldMotionOwner();
    const lease = owner.begin();
    const calls: string[] = [];
    lease.own(() => {
      calls.push('first');
      const unregister = lease.own(() => calls.push('late'));
      unregister();
    });
    owner.invalidate();
    expect(calls).toEqual(['first', 'late']);
    owner.invalidate();
    expect(calls).toEqual(['first', 'late']);
  });

  it('honors another resource naturally completing during the cancellation drain', () => {
    const owner = new FoldMotionOwner();
    const lease = owner.begin();
    const calls: string[] = [];
    let completeSecond: () => void = () => undefined;
    lease.own(() => {
      calls.push('first');
      completeSecond();
    });
    completeSecond = lease.own(() => calls.push('second'));
    owner.invalidate();
    expect(calls).toEqual(['first']);
  });
});
