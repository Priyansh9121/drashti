/*
 * A code that has just been made (alpha.31; the owner's recording of 25 Dec): its figures run through others and stop from
 * left to right. Only what is drawn in the boxes runs (ui/numbers/CodeBoxes.tsx): the code itself, its name for a screen reader and
 * what is copied are the final ones from the first moment.
 */
export const RUN = { all: 300, first: 110, turn: 42 } as const;

/** When the figure at `place` of so many stops, in ms. */
export const stopsAt = (place: number, of: number): number =>
  RUN.first + (of > 1 ? ((RUN.all - RUN.first) * place) / (of - 1) : 0);
/** What stands there meanwhile: never what it will be, and never the same twice in a row. */
export function passing(last: string, place: number, at: number): string {
  const step = 1 + ((Math.floor(at / RUN.turn) + place * 4) % 9);
  return String((Number(last) + step) % 10);
}

/** Runs them; what it returns puts the final ones there at once. */
export function runFigures(row: HTMLElement): () => void {
  const cells = [...row.querySelectorAll<HTMLElement>('[data-code-cell]')];
  const from = performance.now();
  let frame = 0;
  const turn = () => {
    const at = performance.now() - from;
    for (const [i, cell] of cells.entries()) {
      if (at < stopsAt(i, cells.length)) cell.dataset['runs'] = passing(cell.dataset['letter'] ?? '', i, at);
      else delete cell.dataset['runs'];
    }
    frame = at < RUN.all ? requestAnimationFrame(turn) : 0;
  };
  turn();
  return () => {
    cancelAnimationFrame(frame);
    for (const cell of cells) delete cell.dataset['runs'];
  };
}
