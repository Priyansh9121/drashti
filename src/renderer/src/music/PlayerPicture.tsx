import { useId, useLayoutEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { armAt, rollsAt, TAPE, turnRate } from './tape';
import './player-picture.css';

/*
 * The picture on the music's player (alpha.31, the owner's king-like look): a cassette, or a record with its arm, drawn
 * here and nowhere else. Paint alone: the song's name, its time and the keys are the card's own (MusicPlayer.tsx), there
 * before this code is. The colours are the chosen appearance's (player-picture.css). Only the two hubs, or the record's
 * label, ever turn, each a small layer of its own; the tape and the arm move on by one step at a time (tape.ts).
 */

export type Deck = 'cassette' | 'record';

/** Where the two hubs stand in the window's drawing, 176 by 46. */
const HUBS = { left: 36, right: 140, y: 23 } as const;
const TEETH = [0, 60, 120, 180, 240, 300];

export function PlayerPicture({ deck, share }: { deck: Deck; share: number }) {
  return (
    <span className="music-picture" data-testid="music-picture" data-deck={deck} aria-hidden="true">
      {deck === 'cassette' ? <Cassette share={share} /> : <Record share={share} />}
      <Screws />
      {/* The case it rests in while nothing plays. */}
      <span className="music-case" />
    </span>
  );
}

function Cassette({ share }: { share: number }) {
  const clip = useId();
  const { left, right } = rollsAt(share);
  return (
    <>
      <span className="music-stripes" />
      <span className="music-window">
        <svg viewBox="0 0 176 46" focusable="false">
          <clipPath id={clip}>
            <rect x="1.5" y="1.5" width="173" height="43" rx="21.5" />
          </clipPath>
          <rect className="mp-glass" x="0.75" y="0.75" width="174.5" height="44.5" rx="22.25" />
          <g clipPath={`url(#${clip})`}>
            <Roll x={HUBS.left} radius={left} />
            <Roll x={HUBS.right} radius={right} />
            {/* The marks between the two, for how much is left. */}
            <path className="mp-marks" d="M72 36v4M80 34v6M88 36v4M96 34v6M104 36v4" />
            <path className="mp-shine" d="M58 0h34L70 46H36z" />
          </g>
        </svg>
        <Hub side="left" radius={left} />
        <Hub side="right" radius={right} />
      </span>
    </>
  );
}

function Roll({ x, radius }: { x: number; radius: number }) {
  return (
    <>
      <circle className="mp-tape" cx={x} cy={HUBS.y} r={radius} />
      <circle className="mp-wound" cx={x} cy={HUBS.y} r={(radius + TAPE.bare) / 2} />
    </>
  );
}

function Hub({ side, radius }: { side: 'left' | 'right'; radius: number }) {
  return (
    <Turning className="music-hub" side={side} rate={turnRate(radius)}>
      <circle className="mp-hub" cx="13" cy="13" r="10" />
      {TEETH.map((turn) => (
        <path key={turn} className="mp-tooth" d="M13 5.5v4" transform={`rotate(${String(turn)} 13 13)`} />
      ))}
      <circle className="mp-dot" cx="13" cy="3" r="1.4" />
    </Turning>
  );
}

function Record({ share }: { share: number }) {
  return (
    <span className="music-record">
      <svg viewBox="0 0 92 92" focusable="false">
        <circle className="mp-disc" cx="46" cy="46" r="45.5" />
        <circle className="mp-groove" cx="46" cy="46" r="41" />
        <circle className="mp-groove" cx="46" cy="46" r="35" />
        <circle className="mp-groove" cx="46" cy="46" r="29" />
        <circle className="mp-groove" cx="46" cy="46" r="23" />
        {/* The one light on it stands still while it turns. */}
        <path className="mp-shine" d="M46 46 20 8a45.5 45.5 0 0 1 17-7zM46 46l26 38a45.5 45.5 0 0 1-17 7z" />
      </svg>
      <Turning className="music-record-label" rate={1}>
        <circle className="mp-label" cx="13" cy="13" r="12.5" />
        <circle className="mp-label-ring" cx="13" cy="13" r="9.5" />
        <path className="mp-label-words" d="M8.5 7.5h9M10.5 19h5" />
        <circle className="mp-hole" cx="13" cy="13" r="1.8" />
      </Turning>
      <svg
        className="music-arm"
        viewBox="0 0 16 80"
        focusable="false"
        // Its rest is the picture's own while nothing plays (player-picture.css).
        style={{ rotate: `${String(armAt(share))}deg` }}
      >
        <circle className="mp-pivot" cx="8" cy="9" r="7" />
        <path className="mp-rod" d="M8 9v52" />
        <path className="mp-head" d="M5 58h6v11l-3 3-3-3z" />
        <circle className="mp-pin" cx="8" cy="9" r="2.5" />
      </svg>
    </span>
  );
}

/** What turns while the song sounds, at its own speed (player-picture.css says when it may). */
function Turning({
  className,
  side,
  rate,
  children,
}: {
  className: string;
  side?: 'left' | 'right';
  rate: number;
  children: ReactNode;
}) {
  const turns = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    // Taken up where it is: a new length of its turn would make it jump.
    for (const turn of turns.current?.getAnimations() ?? []) turn.updatePlaybackRate(rate);
  }, [rate]);
  return (
    <span ref={turns} className={className} data-side={side} data-turns="">
      <svg viewBox="0 0 26 26" focusable="false">
        {children}
      </svg>
    </span>
  );
}

function Screws() {
  return ['nw', 'ne', 'sw', 'se'].map((corner) => (
    <svg key={corner} className="music-screw" data-corner={corner} viewBox="0 0 8 8" focusable="false">
      <circle className="mp-screw" cx="4" cy="4" r="3.5" />
      <path className="mp-slot" d="M2.2 5.8 5.8 2.2" />
    </svg>
  ));
}
