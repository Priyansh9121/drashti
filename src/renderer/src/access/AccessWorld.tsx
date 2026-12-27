import { useEffect, useRef, useState } from 'react';
import { capabilityNow, performanceMode, readThisComputer } from '../render/warm-up/capability';
import './access-world.css';
import day from './world/pictures/day.mp4';
import still from './world/pictures/still.webp';

/*
 * The living ground behind the access card (the owner, 25 Dec: "a universe/world like animation … on login/access page
 * where the background is … awesome and lively"; 27 Dec: the Blender film of the Earth, "Yes, add it"): one day over
 * India from orbit, 24 seconds round, with no join. The still picture, the film's own first light, is there first and
 * stays where the computer is slow or is asked for no movement; the film fades in over it once a person is waited for.
 * A start whose list only takes long to let this computer in never begins it.
 */

/** What the page is doing: waiting for a person, asking the list, let in, refused (once), or access has ended. */
export type WorldMood = 'waiting' | 'asking' | 'right' | 'wrong' | 'still';

/** The film begins where the still was taken from it: dawn comes over the Bay of Bengal, India's towns still lit. */
const FROM_S = 8;
/** How much quicker the day goes while the list is asked. */
const ASKING = 1.8;
/** The light of the hour, for the card's edge (--world-glow): the towns' at night, the sun's low and high. */
const glowAt = (s: number): string =>
  s < 6.5 || s > 22.5 ? '#f2a15e' : s < 11 || s > 19.5 ? '#ffb866' : '#fff4df';

export function AccessWorld({ mood }: { mood: WorldMood }) {
  const film = useRef<HTMLVideoElement>(null);
  const [lives, setLives] = useState(false);
  // Once waited for, it lives on through all that comes after, the list asked again and the yes too.
  const [begun, setBegun] = useState(false);
  if (!begun && (mood === 'waiting' || mood === 'wrong')) setBegun(true);
  const [moves] = useState(mayMove);

  useEffect(() => {
    const at = film.current;
    if (!at || !begun) return;
    at.playbackRate = mood === 'asking' ? ASKING : 1;
    /** It rests while nobody can see it, and from the yes on: Drashti's own window loads then. */
    const goes = () => {
      if (document.hidden || mood === 'right' || mood === 'still') at.pause();
      // It cannot be played here: the still stays.
      else at.play().catch(() => undefined);
    };
    goes();
    document.addEventListener('visibilitychange', goes);
    return () => {
      document.removeEventListener('visibilitychange', goes);
    };
  }, [begun, mood]);

  return (
    <div
      className="access-world"
      aria-hidden
      data-testid="access-world"
      data-mood={mood}
      data-lives={lives ? '' : undefined}
    >
      <div data-world="sky">
        <img src={still} alt="" draggable={false} />
        {begun && moves && (
          <video
            ref={film}
            src={`${day}#t=${String(FROM_S)}`}
            muted
            loop
            playsInline
            disablePictureInPicture
            tabIndex={-1}
            onPlaying={() => {
              setLives(true);
            }}
            onTimeUpdate={(e) => {
              e.currentTarget
                .closest('main')
                ?.style.setProperty('--world-glow', glowAt(e.currentTarget.currentTime));
            }}
          />
        )}
      </div>
      <div data-world="light" />
    </div>
  );
}

/** Not where motion is off, by the computer's own choice or Drashti's, its high-contrast colours are on, or it is too slow. */
const mayMove = (): boolean =>
  document.documentElement.dataset['interfaceMotion'] !== 'off' &&
  !window.matchMedia('(prefers-reduced-motion: reduce)').matches &&
  !window.matchMedia('(forced-colors: active)').matches &&
  (performanceMode() === null ? readThisComputer() : capabilityNow()).profile !== 'minimal';
