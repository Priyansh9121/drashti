import type { AccessReason } from '../../../shared/access/access';

/** The lock's title, and a shorter word for the reasons that have one (alpha.31): here, so no other page loads them. */
export const LOCK_TITLE = 'Let this computer in';
export const LOCK_REASON_TITLE: Partial<Record<AccessReason, string>> = {
  again: 'Sign in again',
  revoked: 'Your access was removed',
  rejected: 'Not approved',
  expired: 'Your access has ended',
  'no-answer': 'Can’t check your access',
  'no-computer-id': 'Drashti can’t open here',
  'no-list': 'Drashti can’t open here',
  'self-test': 'Drashti is locked',
};
