export { plural } from '../../../shared/text';

/**
 * An empty search's title (alpha.28 UI P2, welcome audit E7): it says what was searched for, so "nothing" is never
 * mistaken for an empty library. The words as typed, trimmed; cut with "…" past 40 letters.
 */
export function nothingHas(query: string): string {
  const words = query.trim();
  return `Nothing has “${words.length > 40 ? `${words.slice(0, 40)}…` : words}”`;
}
