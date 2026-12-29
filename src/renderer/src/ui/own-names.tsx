import type { ReactNode } from 'react';

/** A person's own words in Drashti's sentence: these ways of saying them are all there are. */
const NAME = new RegExp(
  [
    '(?<=“)[^”]+(?=”)',
    // The titles of a file's own dialogs.
    '(?<=^(?:Adjust the picture|Edit video|Media information|Picture|Sound and picture|Start, end and markers|Trim): ).+$',
    '(?<=^Chat from ).+(?=:$)',
    // A calendar's month and tithi.
    '(?<=^(?:Samvat|સંવત) [\\d૦-૯]+, ).+$',
    // Each folder on the way to a file, and the file.
    '(?<=^(?:/|[A-Z]:\\\\)(?:.*[/\\\\])?)[^/\\\\]+',
  ].join('|'),
  'gu',
);

/** Words in a script written from the right. */
export const fromTheRight = (words: string): boolean => /[\p{Script=Hebrew}\p{Script=Arabic}]/u.test(words);

/**
 * Drashti's sentence with each name in it written its own way: a Hebrew or Arabic one from the right, with its own
 * punctuation, and the sentence around it as it is (alpha.32). What is no words is given back as it came.
 */
export function ownNames(sentence: ReactNode): ReactNode {
  if (typeof sentence !== 'string') return sentence;
  const parts: ReactNode[] = [];
  let from = 0;
  for (const { 0: name, index } of sentence.matchAll(NAME)) {
    parts.push(sentence.slice(from, index), <bdi key={index}>{name}</bdi>);
    from = index + name.length;
  }
  return from === 0 ? sentence : [...parts, sentence.slice(from)];
}
