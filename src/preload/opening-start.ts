import { openingStartFrom } from '../shared/opening-light';

/*
 * The opening's warm first frame (alpha.28, the owner: "i dont want black at all"; shared/opening.ts, the lamp-light
 * reveal). When Main says the opening plays at this start (its additionalArguments, before the page exists), <html>
 * takes the reveal's warm field the moment the parser makes it, before anything is drawn, and is marked so the body's
 * own colour stays out of the way (opening/opening-start.css) until the opening has covered the window
 * (OpeningAtStart.tsx takes the mark off). So the page's first frame is the window's own first colour, never another.
 */

/** <html>, as far as this needs it (the preload has no DOM types). */
export interface OpeningStartRoot {
  dataset: Record<string, string | undefined>;
  style: { backgroundColor: string };
}

/** Mark <html> with the reveal's field, when Main said the opening plays (`argv`: the page's process's arguments). */
export function markOpeningStart(root: OpeningStartRoot, argv: readonly string[]): boolean {
  const field = openingStartFrom(argv);
  if (field === null) return false;
  root.dataset['openingStart'] = field;
  root.style.backgroundColor = field;
  return true;
}
