import type { ReactNode } from 'react';

/** A person's own words in Drashti's sentence: in “…”, after "Trim: " in a title without such marks, after a Samvat year. */
const NAME = /(?<=“)[^”]+(?=”)|(?<=^[^“”:]+: )[^“”]+$|(?<=^(?:Samvat|સંવત) [\d૦-૯]+, ).+$/gu;

const FROM_THE_RIGHT = /[\p{Script=Hebrew}\p{Script=Arabic}]/u;

/**
 * Drashti's sentence with each name in it written its own way: a Hebrew or Arabic one from the right, with its own
 * punctuation, and the sentence around it as it is. Words with neither, and what is no words, are given back as they came.
 */
export function ownNames(sentence: ReactNode): ReactNode {
  if (typeof sentence !== 'string' || !FROM_THE_RIGHT.test(sentence)) return sentence;
  const parts: ReactNode[] = [];
  let from = 0;
  for (const { 0: name, index } of sentence.matchAll(NAME)) {
    parts.push(sentence.slice(from, index), <bdi key={index}>{name}</bdi>);
    from = index + name.length;
  }
  return from === 0 ? sentence : [...parts, sentence.slice(from)];
}
