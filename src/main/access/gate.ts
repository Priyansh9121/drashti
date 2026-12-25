import type { AccessPhase, AccessReason } from '../../shared/access/access';
import type { AccessMode } from '../../shared/access/access-protocol';

/*
 * Whether this computer is let in (Session 54, access by Gmail): the one answer every part of the main process asks
 * before it acts (the IPC handlers, the engine's commands, the outputs, the stream and recording, the phones' API and
 * the nodes), so a window, its devtools or a changed clock can never open Drashti. Only the access service changes
 * it, from the list's signed answers. While it is neither 'in' nor 'warning' (let in, with no answer for a while and
 * the countdown to the stop running), everything stops and only Quit works.
 */

/** Checking at start, locked (the lock screen), in, warning (the countdown) or stopped: shared/access/access.ts says each. */
export type { AccessPhase };

export interface AccessState {
  phase: AccessPhase;
  /** The Gmail let in, or asking, as it was typed; null before any. */
  gmail: string | null;
  /** This computer's Gmail is the owner's (the approver's): only then the Access List. */
  owner: boolean;
  /** Why it is locked or stopped, as a code the window puts into words (shared/access/access.ts); null otherwise. */
  reason: AccessReason | null;
  /** While 'warning': when the stop comes, in ms on the main process's monotonic clock (never the computer's). */
  stopsAt: number | null;
  /**
   * How this computer's Gmail may use Drashti, as the list last said (Session 55, the owner's decision of 29 Oct 2026):
   * Simple holds it in Simple Mode, with no way to Pro Mode (src/main/modes/mode-keeper.ts). Pro before any answer.
   */
  mode: AccessMode;
}

let state: AccessState = {
  phase: 'checking',
  gmail: null,
  owner: false,
  reason: null,
  stopsAt: null,
  mode: 'pro',
};
const listeners = new Set<(state: AccessState) => void>();

export function accessState(): AccessState {
  return state;
}

/** Let in: the controls, the outputs, the stream, the phones and the nodes may run. */
export function isLetIn(): boolean {
  return state.phase === 'in' || state.phase === 'warning';
}

/** The owner's computer, let in: the only one that sees the Access List. */
export function isOwner(): boolean {
  return isLetIn() && state.owner;
}

/** This computer may use Simple Mode only (Session 55): the list's last answer said Simple. */
export function simpleAccess(): boolean {
  return state.mode === 'simple';
}

/** Hear of every change; returns a way to stop hearing. */
export function onAccessChange(listener: (state: AccessState) => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The access service's alone: everything listening hears the new state at once. */
export function setAccessState(next: AccessState): void {
  state = next;
  for (const listener of listeners) listener(state);
}
