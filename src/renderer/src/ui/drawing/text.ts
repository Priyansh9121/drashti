import { cutText } from '../../../../shared/words/text';

export { plural } from '../../../../shared/words/text';

/**
 * An empty search's title (alpha.28 UI P2, welcome audit E7): it says what was searched for, so "nothing" is never
 * mistaken for an empty library. The words as typed, trimmed; at most 40 letters with their "…", cut between whole
 * letters (cutText: never inside ક્ષ or क्ष).
 */
export function nothingHas(query: string): string {
  return `Nothing has “${cutText(query.trim(), 40, '…')}”`;
}
