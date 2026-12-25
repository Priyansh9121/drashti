import type { CSSProperties } from 'react';
import type { ReviewedLottie } from '../../../../../shared/lower-thirds/lower-third';
import { vectorOrnament29 } from '../../../../../shared/lower-thirds/templates/lower-third-vector-ornaments';

/** Paint-only sibling of the native words. All time is supplied by the existing lower-third clock. */
export function NativeVectorOrnament29({
  kind,
  reduced = false,
}: {
  kind: ReviewedLottie;
  reduced?: boolean;
}) {
  const vector = vectorOrnament29(kind, 0, reduced);
  if (!vector) return null;
  const box = Object.fromEntries(
    Object.entries(vector.box).map(([key, value]) => [
      key,
      typeof value === 'number' && value !== 0
        ? `calc(var(--lt29-pixel, 1px) * ${String(value)})`
        : typeof value === 'string'
          ? value
              .split(' ')
              .map((part) =>
                /^-?\d+px$/u.test(part) ? `calc(var(--lt29-pixel, 1px) * ${part.replace(/px$/u, '')})` : part,
              )
              .join(' ')
          : value,
    ]),
  );
  const style: CSSProperties = { position: 'absolute', ...box, zIndex: 0, pointerEvents: 'none' };
  return (
    <div data-lt-native-vector={kind} aria-hidden="true" style={style}>
      <svg
        viewBox={vector.viewBox}
        preserveAspectRatio={vector.aspect}
        focusable="false"
        style={{ width: '100%', height: '100%', display: 'block', overflow: 'visible' }}
      >
        {vector.paths.map((path, index) => (
          <path
            key={index}
            data-lt-vector-path={index}
            d={path.d}
            fill="none"
            stroke="rgb(76.1% 63.5% 42.4%)"
            strokeWidth={path.width}
            strokeLinecap="round"
            strokeLinejoin="round"
            pathLength={1}
            strokeDasharray="1 1"
            strokeDashoffset={1 - path.progress}
            opacity={path.opacity ?? 1}
          />
        ))}
      </svg>
    </div>
  );
}
