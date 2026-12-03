import type { StreamProfiles, StreamProfilesResult } from '../../../shared/stream';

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
 * Save key with the typed key. The typed key stays in the field until it is saved: a refusal keeps it there, with
 * the refusal's words, for the operator to save again (Codex upgrade27c's UP-MUST-1; gatekeeper27 P2, the owner's
 * P11 A: a typed secret stays until the form closes).
 */
export async function saveTypedKey(
  typed: string,
  save: (key: string) => Promise<StreamProfilesResult>,
  form: KeyForm,
): Promise<void> {
  const result = await save(typed);
  if (result.ok) {
    form.clear();
    form.say(null);
    form.saved(result.profiles);
  } else form.say(result.message);
}
