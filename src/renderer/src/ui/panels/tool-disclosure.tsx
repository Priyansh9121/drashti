import { createContext, useContext } from 'react';
import { FoldMotionOwner } from './fold-motion-owner';

/** UI-only protocol, with one scheduling-free cancellation owner and no operator, service or persistence import. */
export type ToolDisclosureCause = 'rail' | 'header' | 'external' | 'availability' | 'mode';
export type ToolNavigationBoundary = Exclude<ToolDisclosureCause, 'header'> | 'unmount';

export interface ToolDisclosureIntent {
  readonly modeEpoch: number;
  readonly sequence: number;
  readonly cause: ToolDisclosureCause;
}

export interface ToolBodyPermit {
  readonly modeEpoch: number;
  readonly sequence: number;
}

export interface ToolRootRegistration {
  readonly motion: FoldMotionOwner;
  current(): boolean;
  prepare(intent: ToolDisclosureIntent | null): ToolBodyPermit | null;
  owns(permit: ToolBodyPermit | null): boolean;
  invalidate(): void;
  dispose(): void;
}

/** A prepared body belongs to one root mount, mode epoch and admitted structural intent. */
export function createToolRootRegistration(
  modeEpoch: number,
  mounted: () => boolean,
  read: () => { modeEpoch: number; active: boolean; intent: ToolDisclosureIntent | null },
): ToolRootRegistration {
  const motion = new FoldMotionOwner();
  let alive = true;
  let permit: ToolBodyPermit | null = null;
  const current = () => alive && mounted() && read().modeEpoch === modeEpoch;
  const admitted = () => {
    const now = read();
    return current() && now.active ? now : null;
  };
  return {
    motion,
    current,
    prepare(intent) {
      const now = admitted();
      const sequence = intent?.sequence ?? 0;
      if (!now || (intent?.modeEpoch ?? modeEpoch) !== modeEpoch || (now.intent?.sequence ?? 0) !== sequence)
        return null;
      if (permit?.sequence !== sequence) permit = Object.freeze({ modeEpoch, sequence });
      return permit;
    },
    owns(candidate) {
      const now = admitted();
      return (
        candidate !== null &&
        candidate === permit &&
        now !== null &&
        candidate.sequence === (now.intent?.sequence ?? 0)
      );
    },
    invalidate() {
      if (!alive) return;
      // Body admission changes atomically with the controller's committed intent. If exact cancellation
      // throws, the old selection and its prepared body remain valid while the request stays unconsumed.
      motion.invalidate();
    },
    dispose() {
      if (!alive) return;
      alive = false;
      permit = null;
      motion.dispose();
    },
  };
}

export interface ToolDisclosure {
  readonly remember: string;
  readonly rootKind: 'panel' | 'group';
  readonly modeEpoch: number;
  readonly active: boolean;
  readonly open: boolean;
  readonly intent: ToolDisclosureIntent | null;
  requestOpen: (open: boolean, cause: ToolDisclosureCause | undefined, owner: ToolRootRegistration) => void;
  /** Exactly one matched root, with its real section/header/body IDs, registers per slot. */
  registerRoot: (root: HTMLElement) => ToolRootRegistration;
  /** Actual header ancestry is checked before a root or nested fold borrows the mounted owner's lease. */
  motionOwnerFor: (button: HTMLElement) => FoldMotionOwner | null | undefined;
  createOpenAskSource: (
    atMount: number,
    owner: ToolRootRegistration,
  ) => {
    take(count: number): 'applied' | 'queued' | 'ignored';
    dispose(): void;
  };
}

export const ToolDisclosureContext = createContext<ToolDisclosure | null>(null);

/** Direct root ownership, never a document-wide collection of leaving hosts. */
export function createToolNavigationRegistry() {
  const roots = new Map<
    string,
    Set<{ active: boolean; listener: (reason: ToolNavigationBoundary) => void }>
  >();
  return {
    register(remember: string, listener: (reason: ToolNavigationBoundary) => void) {
      const entry = { active: true, listener };
      const entries = roots.get(remember) ?? new Set();
      entries.add(entry);
      roots.set(remember, entries);
      return () => {
        if (!entry.active) return;
        entry.active = false;
        entries.delete(entry);
        if (entries.size === 0) roots.delete(remember);
        listener('unmount');
      };
    },
    beforeNavigation(remember: string | null, reason: ToolNavigationBoundary) {
      if (remember === null) return;
      for (const entry of [...(roots.get(remember) ?? [])]) if (entry.active) entry.listener(reason);
    },
    dispose() {
      const entries = [...roots.values()].flatMap((group) => [...group]);
      roots.clear();
      for (const entry of entries) {
        if (!entry.active) continue;
        entry.active = false;
        entry.listener('unmount');
      }
    },
  };
}

/** Nested folds and every legacy non-dock caller keep their independent disclosure. */
export function useToolDisclosure(
  remember: string | undefined,
  rootKind: ToolDisclosure['rootKind'],
): ToolDisclosure | null {
  const context = useContext(ToolDisclosureContext);
  return context !== null && context.remember === remember && context.rootKind === rootKind ? context : null;
}

/** Nested folds keep their own disclosure, while work in the outgoing root has that root's lifetime. */
export function useToolFoldOwner(): ToolDisclosure['motionOwnerFor'] | undefined {
  return useContext(ToolDisclosureContext)?.motionOwnerFor;
}
