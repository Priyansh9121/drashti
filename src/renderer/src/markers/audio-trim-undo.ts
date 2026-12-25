import { pushRemoval } from '../library/undo/undo';

/** The accepted Main token owns this row operation; a refusal never falls back to Reset. */
export function rememberAudioTrim(name: string, itemId: string, id: string): void {
  pushRemoval({
    text: `Trimmed audio “${name}”`,
    again: true,
    restore: async () => {
      const back = await window.drashti.media.undoRowTrim(itemId, id);
      return back.ok ? back : { again: back.retryable === true, ...back };
    },
  });
}
