import { useEffect, useRef, useState } from 'react';
import './access-world.css';
import still from './world/pictures/still.webp';
import type { World } from './world/world-play';

/*
 * The living ground behind the access card (alpha.31; the owner, 25 Dec: "a universe/world like animation … on
 * login/access page where the background is … awesome and lively", "should be moving"): the Earth from a low orbit, one
 * day of the sun in a minute. The still picture is there first and stays where the computer is slow, has no graphics
 * chip or is asked for no movement; the moving world (a chunk of its own, world/world-play.ts) fades in over it once a
 * person is waited for. A start whose list only takes long to let this computer in never begins it: its pictures and
 * shader would be made in the graphics chip just as Drashti's own window needs it.
 */

/** What the page is doing: waiting for a person, asking the list, let in, refused (once), or access has ended. */
export type WorldMood = 'waiting' | 'asking' | 'right' | 'wrong' | 'still';

/** The light of the hour, for the card's edge (--world-glow): the towns' at night, the sun's low and high. */
const GLOW = { night: '#f2a15e', low: '#ffb866', day: '#fff4df' } as const;

/**
 * At 'right' the sun's light fills the window (0.6 s) and stays until it goes; a slow computer's Earth only stands still
 * then, and where nothing moves the still stays.
 */
export function AccessWorld({ mood }: { mood: WorldMood }) {
  const box = useRef<HTMLDivElement>(null);
  const world = useRef<World | null>(null);
  const now = useRef(mood);
  const [lives, setLives] = useState(false);
  // Once waited for, it lives on through all that comes after, the list asked again and the yes too.
  const [waited, setWaited] = useState(false);
  if (!waited && mood !== 'asking' && mood !== 'right') setWaited(true);

  useEffect(() => {
    const at = box.current;
    if (!at || !waited || standsStill()) return;
    let gone = false;
    const page = at.parentElement?.style;
    void import('./world/world-play')
      .then(({ beginWorld }) =>
        beginWorld(at, now.current, {
          gone: () => gone,
          light: (day, angle) => {
            page?.setProperty(
              '--world-glow',
              day < 0.15 ? GLOW.night : Math.abs(angle) < 80 ? GLOW.day : GLOW.low,
            );
          },
        }),
      )
      .then((begun) => {
        if (gone) begun?.end();
        else if (begun) {
          world.current = begun;
          begun.mood(now.current);
          setLives(true);
        }
      })
      // It cannot be drawn here: the still stays.
      .catch(() => undefined);
    return () => {
      gone = true;
      world.current?.end();
      world.current = null;
    };
  }, [waited]);
  useEffect(() => {
    now.current = mood;
    world.current?.mood(mood);
  }, [mood]);

  return (
    <div
      ref={box}
      className="access-world"
      aria-hidden
      data-testid="access-world"
      data-mood={mood}
      data-lives={lives ? '' : undefined}
    >
      <img src={still} alt="" draggable={false} />
    </div>
  );
}

/** Motion is off, by the computer's own choice or Drashti's, or its high-contrast colours are on: the still alone. */
const standsStill = (): boolean =>
  document.documentElement.dataset['interfaceMotion'] === 'off' ||
  window.matchMedia('(prefers-reduced-motion: reduce)').matches ||
  window.matchMedia('(forced-colors: active)').matches;
