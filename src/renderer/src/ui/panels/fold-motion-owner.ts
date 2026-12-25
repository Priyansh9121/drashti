export interface FoldMotionLease {
  current(): boolean;
  /** Register one owned resource; natural completion calls the returned unregister function. */
  own(cancel: () => void): () => void;
}

interface OwnedCancellation {
  active: boolean;
  cancel: () => void;
}

/**
 * One stable root owner. A new operation or explicit later navigation invalidates its old leases before cleanup.
 * An ordinary header close does not itself invalidate it: its allowed exit can finish until later navigation.
 * Only the caller supplies resources; this helper has no DOM, animation, scheduling or motion-policy dependency.
 */
export class FoldMotionOwner {
  private generation = 0;
  private disposed = false;
  private owned = new Set<OwnedCancellation>();

  begin(): FoldMotionLease {
    if (this.disposed) return this.lease(this.generation);
    // Capture this operation's generation before cleanup: reentrant work may supersede it during the drain.
    return this.lease(this.advance());
  }

  invalidate(): void {
    if (!this.disposed) this.advance();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.advance();
  }

  private lease(generation: number): FoldMotionLease {
    const current = () => !this.disposed && this.generation === generation;
    return {
      current,
      own: (cancel) => {
        if (!current()) {
          cancel();
          return () => undefined;
        }
        const entry: OwnedCancellation = { active: true, cancel };
        const owned = this.owned;
        owned.add(entry);
        return () => {
          if (!entry.active) return;
          entry.active = false;
          owned.delete(entry);
        };
      },
    };
  }

  private advance(): number {
    const generation = ++this.generation;
    const owned = this.owned;
    // Detach the old resources before invoking user cleanup. Reentrant generations own a different Set.
    this.owned = new Set();
    let failed = false;
    let firstError: unknown;
    for (const entry of owned) {
      owned.delete(entry);
      if (!entry.active) continue;
      entry.active = false;
      try {
        entry.cancel();
      } catch (error) {
        if (!failed) {
          failed = true;
          firstError = error;
        }
      }
    }
    if (failed) throw firstError;
    return generation;
  }
}
