import { openingPhotoFrom, openingStartFrom } from '../shared/wallpapers/opening-light';

/*
 * The opening's warm first frame (alpha.28, the owner: "i dont want black at all"; shared/wallpapers/opening.ts, the lamp-light
 * reveal). When Main says the opening plays at this start (its additionalArguments, before the page exists), <html>
 * takes the reveal's warm field the moment the parser makes it, before anything is drawn, and is marked so the body's
 * own colour stays out of the way (opening/opening-start.css) until the opening has covered the window
 * (OpeningAtStart.tsx takes the mark off). So the page's first frame is the window's own first colour, never another.
 * With the photo it plays (the owner, 11 Dec ~23:54: "coulnt see the photo"), <html> paints that too, whole and
 * centred as the opening shows it, from the first frame its file is read for, long before the page's own code runs.
 */

/** <html>, as far as this needs it (the preload has no DOM types). */
export interface OpeningStartRoot {
  dataset: Record<string, string | undefined>;
  style: {
    backgroundColor: string;
    backgroundImage: string;
    backgroundPosition: string;
    backgroundSize: string;
    backgroundRepeat: string;
    backgroundAttachment: string;
  };
}

/** Mark <html> with the reveal's field, when Main said the opening plays (`argv`: the page's process's arguments). */
export function markOpeningStart(root: OpeningStartRoot, argv: readonly string[]): boolean {
  const field = openingStartFrom(argv);
  if (field === null) return false;
  root.dataset['openingStart'] = field;
  root.style.backgroundColor = field;
  const photo = openingPhotoFrom(argv);
  if (photo !== null) {
    root.style.backgroundImage = `url("${photo}")`;
    root.style.backgroundPosition = 'center';
    // A film fills the window, with nobody in it to be cut.
    root.style.backgroundSize = photo.includes('://opening-film/') ? 'cover' : 'contain';
    root.style.backgroundRepeat = 'no-repeat';
    // Placed in the window itself, as the opening's own photo is: <html>'s own box is as tall as its content, nothing
    // yet.
    root.style.backgroundAttachment = 'fixed';
  }
  return true;
}
