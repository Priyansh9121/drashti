import './access-doors.css';
import type { WorldMood } from './AccessWorld';
import diya from '../render/timer-shows/rendered-pictures/gate/diya.webp';
import flame from '../render/timer-shows/rendered-pictures/gate/flame.webp';
import leaf from './world/pictures/door-leaf.webp';
import wall from './world/pictures/door-wall.webp';

/*
 * The other ground behind the access card (alpha.32; the owner, 26 Dec: the mandir's doors "in access sign in" too),
 * chosen in File › Sign-In Page: the closed doors by a diya's light. They stand ajar while the list is asked, close at a no,
 * and open with light at the yes. Four pictures rendered in Blender, which the page's own compositor turns and lights
 * (access-doors.css): nothing is drawn by a script, so an old computer has them too. With no movement they stay closed.
 */
export function AccessDoors({ mood }: { mood: WorldMood }) {
  return (
    <div
      ref={(at) => {
        at?.parentElement?.style.setProperty('--world-glow', '#ffb866');
      }}
      className="access-world access-doors"
      aria-hidden
      data-testid="access-world"
      data-ground="doors"
      data-mood={mood}
    >
      <div data-doors="gate">
        <img src={wall} alt="" draggable={false} />
        <div data-doors="within">
          {['left', 'right'].map((side) => (
            <div key={side} data-doors={side}>
              <img src={leaf} alt="" draggable={false} />
            </div>
          ))}
        </div>
        <div data-doors="glow" />
        <img data-doors="diya" src={diya} alt="" draggable={false} />
        <img data-doors="flame" src={flame} alt="" draggable={false} />
      </div>
      <div data-doors="light" />
    </div>
  );
}
