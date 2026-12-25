import type { IpcMainInvokeEvent } from 'electron';
import { IPC } from '../../shared/bridge/ipc';
import { idSchema } from '../../shared/slides/model-schema';
import { handle } from '../ipc/handle';

/*
 * Choosing the order a presentation plays in (its arrangement): only the operator window chooses. The slides follow
 * the new order; if it is live, Next follows it from the slide on screen. It is a library change naming the
 * presentation.
 */

export interface ArrangementIpcDeps {
  fromOperator: (event: IpcMainInvokeEvent) => boolean;
  presentations: {
    setSelectedArrangement: (presentationId: string, arrangementId: string | null) => boolean;
  };
  slides: { invalidate: (presentationId: string) => void };
  engine: { reorderLive: (presentationId: string) => unknown; refreshNext: (changed: string) => unknown };
  /** A library change naming these presentations, sent at once (index.ts's libraryChanged). */
  changed: (presentationIds: readonly string[]) => void;
}

export function registerArrangementIpc({
  fromOperator,
  presentations,
  slides,
  engine,
  changed,
}: ArrangementIpcDeps): void {
  handle(IPC.library.setArrangement, (e, presentationId, arrangementId) => {
    const pid = idSchema.safeParse(presentationId);
    const aid = idSchema.nullable().safeParse(arrangementId);
    if (!fromOperator(e) || !pid.success || !aid.success)
      return { ok: false as const, message: 'Only the operator window can choose an arrangement.' };
    if (!presentations.setSelectedArrangement(pid.data, aid.data))
      return { ok: false as const, message: 'That arrangement is not part of this presentation.' };
    slides.invalidate(pid.data);
    // If it is live, Next follows the new order from the slide on screen.
    engine.reorderLive(pid.data);
    engine.refreshNext(pid.data);
    // Its first slide and its order are new: a playlist's card shows the new first slide, and the lists that show it
    // read it again (F5's NIT 1, alpha.27; it used to tell no one).
    changed([pid.data]);
    return { ok: true as const };
  });
}
