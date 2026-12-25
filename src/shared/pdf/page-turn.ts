import type { SlideElement } from '../slides/model';

/** An object turned a quarter to the right with its page, its own local content as it was. */
export function turnedElement<E extends SlideElement>(element: E, pageHeight: number): E {
  const { frame, rotation: before, ...content } = element;
  const cx = frame.x + frame.width / 2;
  const cy = frame.y + frame.height / 2;
  const rotation = ((((before ?? 0) + 90) % 360) + 360) % 360;
  return {
    ...content,
    frame: { ...frame, x: pageHeight - cy - frame.width / 2, y: cx - frame.height / 2 },
    ...(rotation ? { rotation } : {}),
  } as E;
}

interface Page {
  width: number;
  height: number;
  elements: SlideElement[];
}

/** A page and its objects after so many quarter turns to the right. */
export function turnedPage(page: Page, turns: number): Page {
  let turned = page;
  for (let n = 0; n < turns; n++) {
    const { width, height, elements } = turned;
    turned = { width: height, height: width, elements: elements.map((each) => turnedElement(each, height)) };
  }
  return turned;
}
