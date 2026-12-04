import type { RevisionResult } from '../../../shared/library';
import { useNotice } from '../operator/actions';

/**
 * Main's answer to an Undo of a kept change (main/library/words-ipc.ts restoreRevision): true when it was put back;
 * otherwise main's own sentence is shown ("There is nothing to undo there any more.", or the presentation is gone) and
 * false, so the step says nothing as undone and goes (gatekeeper27 P8). A refusal to try again (the library refused
 * the write now, its copies kept: gatekeeper27 P5) shows main's words and refuses the restore, so the step goes back
 * where it was for Undo again (undo.ts, a step marked `again`).
 */
export function revisionBack(answer: RevisionResult): boolean {
  if (answer.ok) return true;
  useNotice.setState({ text: answer.message });
  if (answer.again === true) throw new Error(answer.message);
  return false;
}
