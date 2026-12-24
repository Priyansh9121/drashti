/** A lower third's lines for a screen reader and for what looks them up: there, and never seen. */
export function ReadingPlane({ lines }: { lines: readonly string[] }) {
  return (
    <div
      data-lt-reading-plane
      role="group"
      aria-label="Lower third"
      style={{
        position: 'absolute',
        width: 1,
        height: 1,
        overflow: 'hidden',
        clipPath: 'inset(50%)',
        whiteSpace: 'nowrap',
      }}
    >
      {lines
        .filter((line) => line.trim())
        .map((line, index) => (
          <div data-lt-line="" key={index}>
            {line}
          </div>
        ))}
    </div>
  );
}
