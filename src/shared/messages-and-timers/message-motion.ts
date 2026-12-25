import { animationById, isAnimation } from '../lower-thirds/designs/lower-third-animations';
import { DEFAULT_MESSAGE_LOOK, type MessageLook } from './message-look';

/*
 * How a hall message comes and goes: the Lower Thirds' animations. A page that shows messages has it once it has drawn
 * (render/slide/message-motion-load.ts).
 */

export {
  animationFrame,
  animationLength,
  cutIntoUnits,
  REST,
} from '../lower-thirds/designs/lower-third-animations';

/** A message's animation, the default for one this Drashti does not know (the library's own fallback otherwise). */
export const messageAnimation = (look: Pick<MessageLook, 'animation'> | undefined) =>
  animationById(look && isAnimation(look.animation) ? look.animation : DEFAULT_MESSAGE_LOOK.animation);
