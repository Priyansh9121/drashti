import { describe, expect, it } from 'vitest';
import { type AccessReason, type AccessView, LOCK_REASON_TITLE, LOCK_TITLE } from '../../../shared/access';
import { lockMood, lockStep, lockTitle, tokenTaken } from './lock-steps';

/** The view of a computer never let in, and what a test says of it. */
const view = (more: Partial<AccessView> = {}): AccessView => ({
  phase: 'locked',
  gmail: null,
  owner: false,
  reason: null,
  stopsInMs: null,
  request: null,
  busy: null,
  message: null,
  canRetry: false,
  version: '1.0.0',
  endsAt: null,
  endsInMs: null,
  mode: 'pro',
  ...more,
});
const asked = (status: 'requested' | 'approved' | 'rejected', tokenWaiting = false) => ({
  request: { gmail: 'placeholder.user@example.com', status, tokenWaiting },
});
const wrong = (field?: 'gmail' | 'token'): Pick<AccessView, 'message'> => ({
  message: { tone: 'warning', text: 'Not so.', ...(field ? { field } : {}) },
});

describe('what the card of the access page holds', () => {
  it('one path: the Gmail, then waiting, then the token’s boxes as it is approved', () => {
    expect(lockStep(view(), null, false)).toBe('gmail');
    expect(lockStep(view(asked('requested')), null, false)).toBe('waiting');
    expect(lockStep(view(asked('approved', true)), null, false)).toBe('token');
    // Refused, or approved with its token gone: ask again.
    expect(lockStep(view(asked('rejected')), null, false)).toBe('gmail');
    expect(lockStep(view(asked('approved')), null, false)).toBe('gmail');
  });

  it('what the person pressed holds, whatever the list answers meanwhile', () => {
    for (const more of [
      asked('requested'),
      asked('approved', true),
      { reason: 'expired', canRetry: true } as const,
    ]) {
      expect(lockStep(view(more), 'gmail', false)).toBe('gmail');
      expect(lockStep(view(more), 'token', false)).toBe('token');
    }
  });

  it('says why first, with Try Again, only where asking the list again can help', () => {
    const step = (reason: AccessReason, canRetry = true) => lockStep(view({ reason, canRetry }), null, false);
    for (const reason of ['no-answer', 'expired', 'unknown'] as const) {
      expect(step(reason), reason).toBe('told');
      expect(step(reason, false), reason).toBe('gmail');
    }
    for (const reason of ['revoked', 'rejected', 'no-contact', 'copied', 'unreadable'] as const)
      expect(step(reason), reason).toBe('gmail');
    for (const reason of ['no-list', 'no-computer-id', 'self-test'] as const) {
      expect(step(reason), reason).toBe('closed');
      expect(lockStep(view({ reason }), 'token', false), reason).toBe('closed');
    }
    expect(lockStep(view({ phase: 'checking' }), null, false)).toBe('checking');
    expect(lockStep(view({ phase: 'stopped', reason: 'revoked' }), 'gmail', false)).toBe('closed');
  });
});

describe('a token taken', () => {
  const sending = view({ busy: 'redeeming' });
  it('is known by its answer: nothing wrong is said, and the list is asked once more', () => {
    expect(tokenTaken(view(), sending, false)).toBe(false);
    expect(tokenTaken(sending, view(), false)).toBe(true);
    expect(tokenTaken(view(), view({ busy: 'checking' }), true)).toBe(true);
    expect(tokenTaken(view({ busy: 'checking' }), view({ phase: 'in' }), true)).toBe(true);
    expect(lockStep(view({ phase: 'in' }), 'token', true)).toBe('token');
    // Let in by a check of its own, with no token typed.
    expect(tokenTaken(view({ busy: 'checking' }), view({ phase: 'in' }), false)).toBe(false);
    expect(lockStep(view({ phase: 'in' }), null, false)).toBe('opening');
  });

  it('is never said of one refused, nor any longer once the check after it says no', () => {
    expect(tokenTaken(sending, view(wrong('token')), false)).toBe(false);
    expect(tokenTaken(sending, view(wrong()), false)).toBe(false);
    expect(tokenTaken(view({ busy: 'checking' }), view({ reason: 'no-answer' }), true)).toBe(false);
    expect(tokenTaken(view({ busy: 'checking' }), view({ phase: 'stopped', reason: 'revoked' }), true)).toBe(
      false,
    );
  });
});

it('the title: a computer is let in only once the check after its token has said so', () => {
  expect(lockTitle(view({ busy: 'checking' }), 'token', true, true)).toBe('Token accepted');
  expect(lockTitle(view({ phase: 'in' }), 'token', true, true)).toBe('This computer is let in');
  expect(lockTitle(view({ phase: 'in' }), 'opening', false, false)).toBe('This computer is let in');
  expect(lockTitle(view(), 'token', false, true)).toBe('Type your token');
  // Why it does not open, until it was read and the person went on.
  expect(lockTitle(view({ reason: 'no-answer' }), 'told', false, false)).toBe(LOCK_REASON_TITLE['no-answer']);
  expect(lockTitle(view({ reason: 'no-answer' }), 'gmail', false, true)).toBe(LOCK_TITLE);
});

it('the sky’s mood: asking while the list is asked, wrong for a refused field, right only as Drashti opens', () => {
  expect(lockMood(view(), false)).toBe('waiting');
  expect(lockMood(view({ busy: 'asking' }), false)).toBe('asking');
  expect(lockMood(view(wrong('token')), false)).toBe('wrong');
  expect(lockMood(view(wrong()), false)).toBe('waiting');
  expect(lockMood(view({ busy: 'checking' }), false)).toBe('asking');
  expect(lockMood(view({ phase: 'in' }), true)).toBe('right');
  for (const reason of ['expired', 'revoked'] as const)
    expect(lockMood(view({ reason }), false)).toBe('still');
});
