/*
 * A typed draft sent to be kept (pairsafe27 SHOULD-3: an address in Events out, a caption word, a word left out of
 * captions): its field is emptied only once the answer says it was kept, and only while it still holds what was
 * sent (anything typed meanwhile stays). Refused, or failed on the way, the draft stays as it was typed, for another
 * try. Settles once the answer is in, whatever it is.
 */
export function emptyOnceKept<R>(
  pending: Promise<R>,
  sent: string,
  kept: (result: R) => boolean,
  setDraft: (next: (now: string) => string) => void,
): Promise<void> {
  return pending.then(
    (result) => {
      if (kept(result)) setDraft((now) => (now === sent ? '' : now));
    },
    () => undefined,
  );
}
