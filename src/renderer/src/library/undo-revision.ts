import type { RevisionResult } from '../../../shared/library';
import { useNotice } from '../operator/actions';

/**
 * Main's answer to an Undo of a kept change (main/library/words-ipc.ts restoreRevision): true when it was put back;
 * otherwise main's own sentence is shown ("There is nothing to undo there any more.", or the presentation is gone) and
 * false, so the step says nothing as undone and goes (gatekeeper27 P8).
 */
export function revisionBack(answer: RevisionResult): boolean {
  if (answer.ok) return true;
  useNotice.setState({ text: answer.message });
  return false;
}
