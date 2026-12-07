import { pushRemoval } from '../library/undo';
import { useNotice } from '../operator/actions';

/** The accepted Main token owns this row operation; a refusal never falls back to Reset. */
export function rememberAudioTrim(name: string, itemId: string, id: string): void {
  pushRemoval({
    text: `Trimmed audio “${name}”`,
    again: true,
    restore: async () => {
      const restored = await window.drashti.media.undoRowTrim(itemId, id);
      if (!restored.ok) {
        useNotice.setState({ text: restored.message });
        if (restored.retryable) throw new Error(restored.message);
        return false;
      }
      return true;
    },
  });
}
