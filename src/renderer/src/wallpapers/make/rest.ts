/*
 * A background is worked out beside the show, so in short turns with a rest between (alpha.31): on an old computer's
 * two cores the hall's video never waits long for one of them. Every long loop of the painting asks here, at each of
 * its rows or marks; how one rests the worker says (paint-worker.ts). A test paints straight through.
 */
let rests = (): void => undefined;

export const restWith = (way: () => void): void => {
  rests = way;
};

export const rest = (): void => {
  rests();
};
