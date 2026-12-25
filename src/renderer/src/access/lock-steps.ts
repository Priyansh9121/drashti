import type { AccessView } from '../../../shared/access/access';
import type { WorldMood } from './AccessWorld';
import { LOCK_REASON_TITLE, LOCK_TITLE } from './lock-titles';

/*
 * What the access page's one card shows (alpha.31): worked out from the main process's view and from what the person
 * pressed, never the other way round. Nothing here decides who is let in.
 */

/** What the card holds: one thing at a time. */
export type LockStep =
  /** The list is asked before anything can be said. */
  | 'checking'
  /** Why it does not open, and Try Again. */
  | 'told'
  /** The Gmail, and the two ways on. */
  | 'gmail'
  /** Asked: what happens next. */
  | 'waiting'
  /** The token's boxes; and, once it was taken, their tick. */
  | 'token'
  /** Let in without a token typed now: Drashti opens. */
  | 'opening'
  /** Nothing can be done here but Quit. */
  | 'closed';

/** What the person pressed: another Gmail, or I Have a Token. */
export type LockWay = 'gmail' | 'token';

/** Where nothing typed here could help. */
const CLOSED: readonly AccessView['reason'][] = ['self-test', 'no-list', 'no-computer-id'];
/** Where asking the list again could. */
const AGAIN: readonly AccessView['reason'][] = ['no-answer', 'expired', 'unknown'];

export const letIn = (view: AccessView): boolean => view.phase === 'in' || view.phase === 'warning';

export function lockStep(view: AccessView, way: LockWay | null, taken: boolean): LockStep {
  if (taken) return 'token';
  if (letIn(view)) return 'opening';
  if (view.phase === 'checking') return 'checking';
  if (view.phase === 'stopped' || CLOSED.includes(view.reason)) return 'closed';
  if (way !== null) return way;
  if (view.request?.status === 'approved' && view.request.tokenWaiting) return 'token';
  if (view.request?.status === 'requested') return 'waiting';
  return view.canRetry && AGAIN.includes(view.reason) ? 'told' : 'gmail';
}

/**
 * Whether the token just typed was taken: its answer came and nothing was wrong with it. The list is asked once more
 * before Drashti opens, so it holds until that answer is something else.
 */
export function tokenTaken(was: AccessView | null, now: AccessView, taken: boolean): boolean {
  if (letIn(now)) return taken || was?.busy === 'redeeming';
  if (now.phase !== 'locked' || now.busy === 'redeeming' || now.message || now.reason) return false;
  return taken || was?.busy === 'redeeming';
}

/** How the sky behind the card stands to all this: let in, its light comes up, and Drashti's window waits for it. */
export function lockMood(view: AccessView): WorldMood {
  if (letIn(view)) return 'right';
  if (view.busy !== null) return 'asking';
  if (view.message?.field) return 'wrong';
  return view.reason === 'expired' || view.reason === 'revoked' ? 'still' : 'waiting';
}

const TITLES: Partial<Record<LockStep, string>> = {
  checking: 'One moment',
  waiting: 'Waiting for approval',
  token: 'Type your token',
  opening: 'This computer is let in',
};
/**
 * The card's title. A token taken is not yet a computer let in: the list is asked once more first. `read`: why it does not
 * open was read already, and the person went on.
 */
export function lockTitle(view: AccessView, step: LockStep, taken: boolean, read: boolean): string {
  if (taken && !letIn(view)) return 'Token accepted';
  const { reason } = view;
  return (
    TITLES[taken ? 'opening' : step] ??
    (reason && !read ? LOCK_REASON_TITLE[reason] : undefined) ??
    LOCK_TITLE
  );
}
