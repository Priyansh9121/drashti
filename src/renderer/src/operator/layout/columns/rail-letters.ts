import { firstLetter } from '../../../../../shared/words/text';

/**
 * What stands for a name where only two letters have room: the first letters of its first two words ("Bal Sabha": BS), or
 * of one word its two ("Arti": Ar). A short number says more than a second letter ("Sabha 12 Dec": S12).
 */
export function railLetters(name: string): string {
  const words = name.split(/[^\p{L}\p{M}\p{N}\u200c\u200d]+/u).filter((word) => word !== '');
  const [first = '', second = ''] = words;
  const letter = firstLetter(first).toLocaleUpperCase();
  const number = words.slice(1).find((word) => /^\p{Nd}{1,2}$/u.test(word));
  return (
    letter + (number ?? (firstLetter(second).toLocaleUpperCase() || firstLetter(first.slice(letter.length))))
  );
}
