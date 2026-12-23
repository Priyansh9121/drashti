import { useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { followShow31, showAsked31 } from './show-asked31';
import { flourish31 } from './showpiece31';
import './word-reveal31.css';

/*
 * A few words that unfold one after another as their place opens (alpha.31, the owner's twenty, 13): each rises from
 * behind an edge, out of a slight blur. By words and never by letters: a Gujarati cluster is never split. Asked once,
 * as it comes into the page; when the last word stands, or at once as something goes live, the plain text is back in its
 * place.
 */

/** The words of `text`, parted at its spaces only. */
export const words31 = (text: string): string[] => text.split(' ').filter((word) => word !== '');

export function WordReveal31({
  text,
  after = 0,
}: {
  text: string;
  /** How many words come before these (the line above): they wait for them. */
  after?: number;
}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [plays, setPlays] = useState(flourish31);
  useLayoutEffect(() => {
    if (!plays || !ref.current) return;
    let here = true;
    // None at all where movement went off meanwhile (word-reveal31.css): the plain text at once.
    const moves = ref.current.getAnimations({ subtree: true });
    void Promise.allSettled(moves.map((move) => move.finished)).then(() => {
      if (here) setPlays(false);
    });
    const leave = followShow31(() => {
      if (showAsked31()) setPlays(false);
    });
    return () => {
      here = false;
      leave();
    };
  }, [plays]);
  if (!plays) return text;
  return (
    <span ref={ref} data-word-reveal31="">
      {words31(text).map((word, i) => (
        <span key={i}>
          {i > 0 && ' '}
          <span className="word31">
            <span style={{ '--word31': i + after } as CSSProperties}>{word}</span>
          </span>
        </span>
      ))}
    </span>
  );
}
