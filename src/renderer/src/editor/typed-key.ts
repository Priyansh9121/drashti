/**
 * Whether a key writes something in the box of words chosen on the slide. One key of a Gujarati or Hindi layout can
 * write several letters at once (ક્ષ, ત્ર), Option and AltGr write some, and an accent or an input method's first press
 * says only "Dead" or "Process": what follows it has to find the box open.
 */
export function writes(
  e: Pick<KeyboardEvent, 'key' | 'altKey' | 'ctrlKey' | 'metaKey' | 'getModifierState'>,
  mac: boolean,
): boolean {
  if (e.key === 'Dead' || e.key === 'Process') return true;
  // Every other key with a name (F1, ArrowUp, Enter) is a word in Latin letters.
  if (e.key.length > 1 && /^[A-Za-z0-9]+$/u.test(e.key)) return false;
  if (mac) return !e.metaKey && !e.ctrlKey;
  return e.getModifierState('AltGraph') || (!e.metaKey && !e.ctrlKey && !e.altKey);
}
