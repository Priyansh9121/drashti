/** The same static gradient is drawn under the warm-up cover and moved on air by the pure-frame painter. */
export function TransitionSweep({ width, warm = false }: { width: number; warm?: boolean }) {
  return (
    <div
      data-transition-sweep=""
      data-warm-transition-sweep={warm ? '' : undefined}
      aria-hidden="true"
      style={{
        position: 'absolute',
        left: 0,
        top: 0,
        bottom: 0,
        width: width * 0.18,
        background: 'linear-gradient(90deg, transparent, var(--color-fg, white), transparent)',
        opacity: warm ? 0.32 : 0,
        transform: warm ? 'skewX(-12deg)' : undefined,
        zIndex: 3,
        pointerEvents: 'none',
      }}
    />
  );
}
