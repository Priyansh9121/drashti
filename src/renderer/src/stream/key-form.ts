import type { StreamProfiles, StreamProfilesResult } from '../../../shared/stream/stream';

/** What Save key does to Stream settings' key field (KeyField), told by the form. */
export interface KeyForm {
  /** Empties the field. */
  clear: () => void;
  /** Shows a message under the field, or none (null). */
  say: (message: string | null) => void;
  /** The key was saved: the form closes, and the windows learn the profiles. */
  saved: (profiles: StreamProfiles) => void;
}

/**
 * Save key that failed in Main (its invoke rejected, such as a database or drive failure while the key moves): the
 * owner's words (O27 A), under the field. The typed key stays in it and the form stays open; the error's own text is
 * never shown, since it can hold a path or Electron's own words.
 */
export const KEY_NOT_SAVED =
  'The key could not be saved. It is still in the field: Save key again to try once more.';

/**
 * Save key with the typed key. The typed key stays in the field until it is saved: a refusal keeps it there, with
 * the refusal's words, for the operator to save again (Codex upgrade27c's UP-MUST-1; gatekeeper27 P2, the owner's
 * P11 A: a typed secret stays until the form closes), and so does a Save key that fails (P3, KEY_NOT_SAVED).
 */
export async function saveTypedKey(
  typed: string,
  save: (key: string) => Promise<StreamProfilesResult>,
  form: KeyForm,
): Promise<void> {
  let result: StreamProfilesResult;
  try {
    result = await save(typed);
  } catch {
    form.say(KEY_NOT_SAVED);
    return;
  }
  if (result.ok) {
    form.clear();
    form.say(null);
    form.saved(result.profiles);
  } else form.say(result.message);
}
