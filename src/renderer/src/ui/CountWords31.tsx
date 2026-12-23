import { RollNumber30 } from './RollNumber30';

/** Words with counts in them ("12 templates", "3 of 40"): each count pops in as it changes, the words stay (alpha.31). */
export function CountWords31({ words }: { words: string }) {
  return words.split(/(\d[\d,]*)/u).map((part, i) => {
    const count = Number(part.replaceAll(',', ''));
    // Only a number written as the counts are: a year or a part of a name stays the words it is.
    return i % 2 === 1 && count.toLocaleString('en') === part ? <RollNumber30 key={i} value={count} /> : part;
  });
}
