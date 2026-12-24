/*
 * The three small bars on the row of the song that plays (alpha.31): each picture of them beside the last on one strip,
 * and the strip steps along behind a window one picture wide (music-panel.css), so one small thing moves and not three.
 */
const PICTURES = 16;
const WIDE = 14;
/** How high each bar stands in each picture, 3 to 11 px, so the last goes on into the first. */
const strip = Array.from({ length: PICTURES }, (_, at) =>
  [1, 2, 3]
    .map((bar) => {
      const way = (at / PICTURES) * 2 * Math.PI;
      const high = 7 + 2.6 * Math.sin(way * bar + bar) + 1.4 * Math.sin(way * (4 - bar) + 2 * bar);
      return `M${String(at * WIDE + bar * 4 - 1)} 12V${(12 - high).toFixed(1)}`;
    })
    .join(''),
).join('');

/** `moves` while the song sounds and nothing is up beside it; else they stand. */
export function SoundBars({ moves }: { moves: boolean }) {
  return (
    <span className="sound-bars" data-moves={moves ? '' : undefined} aria-hidden="true">
      <svg
        viewBox={`0 0 ${String(PICTURES * WIDE)} 12`}
        width={PICTURES * WIDE}
        height="12"
        focusable="false"
      >
        <path d={strip} stroke="currentColor" strokeWidth="2" strokeLinecap="round" fill="none" />
      </svg>
    </span>
  );
}
