import type { EngineState } from './state';

/**
 * Replace the value at `path` with `value`. Paths address plain objects only
 * (for example ['layers', 'slide']); arrays are always replaced whole.
 */
export interface PatchOp {
  path: string[];
  value: unknown;
}

export interface EngineSnapshotMessage {
  kind: 'snapshot';
  /** State version on the wire; receivers refuse versions they do not know. */
  version: number;
  rev: number;
  state: EngineState;
  /** Wall-clock milliseconds when main sent it (for latency measurements). */
  sentAt: number;
  /**
   * This run of the engine (Session 13): revisions start again from 0 when
   * Drashti restarts, so a copy that followed the last run (a phone, a node)
   * takes a snapshot from a new run whatever its revision.
   */
  session?: string;
  /** See EnginePatchMessage. */
  clockSet?: number;
}

export interface EnginePatchMessage {
  kind: 'patch';
  version: number;
  /** The revision this patch applies on top of. */
  baseRev: number;
  rev: number;
  ops: PatchOp[];
  sentAt: number;
  /**
   * How far (ms) this computer's clock has been set in all since this run of the engine began (alpha.31), every moment
   * in the state moved with it: said with every message once it has. A page takes it off again (moments.ts, PageTime);
   * one that does not know it draws the moved moments, as before.
   */
  clockSet?: number;
}

export type EngineMessage = EngineSnapshotMessage | EnginePatchMessage;

/**
 * The engine's word of the time and nothing else (ShowEngine.sayClock): a patch of nothing, at the revision there
 * already is, so that no press made meanwhile is late by it. One that does not know it takes it for old news.
 */
export const isClockWord = (message: EngineMessage): boolean =>
  message.kind === 'patch' && message.rev === message.baseRev;
