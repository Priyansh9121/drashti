import { onShowChanged } from '../../engine/show-changed';
import { lastPress31 } from './press';
import { stage31, STAGE31 } from '../cards/stage';

/*
 * What is round a menu or a dragged card steps back while that has the hand (alpha.31, the sixth of the owner's nine
 * rules, 23 Dec; motion/cards/stage.ts draws it). For the mouse, and with nothing live. A menu in a dialog stands on what
 * the dialog's own dim has already set back.
 */
const MENU = "[role='menu'][data-console-choice-menu]";
const DRAGGED = '[data-console-native-drag30]';
/** Where a dragged card can be let go, and where it came from: both are read while it is in the hand. */
const LISTS =
  "[role='list'], [role='listbox'], [data-testid='playlist-items'], [data-testid='playlists'], [data-testid='presentation-list']";
const PLACES = "[data-testid='playlist-items'], [data-testid='playlists']";

export function installFocus31(doc: Document): () => void {
  const win = doc.defaultView ?? window;
  let of: Element | null = null;
  let lift: (() => void) | null = null;
  let unhear: (() => void) | null = null;
  const end = () => {
    unhear?.();
    lift?.();
    of = lift = unhear = null;
  };
  const begin = (over: Element, dark: number, round: readonly (Element | null)[]) => {
    end();
    if (doc.querySelector("[aria-modal='true']")) return;
    const light = round.filter((node) => node !== null);
    lift = stage31(over, dark, light);
    if (!lift) return;
    of = over;
    unhear = onShowChanged(end);
  };
  const menus = new win.MutationObserver((records) => {
    for (const { addedNodes } of records)
      for (const node of addedNodes)
        if (node instanceof win.HTMLElement && node.matches(MENU)) {
          // Opened by a key, nothing round it changes. The menu itself stands above the dim on a ground of its own: a
          // place kept clear for it would be seen round it as it grows and folds, and at its corners after.
          const press = lastPress31();
          if (press) begin(node, STAGE31.menu, [press.control]);
        }
    if (of && !of.isConnected) end();
  });
  menus.observe(doc.body, { childList: true });
  const dragged = () => {
    // The card is in the hand once the browser has taken its picture.
    win.requestAnimationFrame(() => {
      const card = doc.querySelector(DRAGGED);
      if (card) begin(card, STAGE31.drag, [card, card.closest(LISTS), ...doc.querySelectorAll(PLACES)]);
    });
  };
  win.addEventListener('dragstart', dragged, true);
  win.addEventListener('dragend', end, true);
  win.addEventListener('drop', end, true);
  return () => {
    end();
    menus.disconnect();
    win.removeEventListener('dragstart', dragged, true);
    win.removeEventListener('dragend', end, true);
    win.removeEventListener('drop', end, true);
  };
}
