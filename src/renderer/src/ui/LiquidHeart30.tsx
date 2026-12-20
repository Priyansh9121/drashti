import { useId } from 'react';
import './liquid-heart30.css';
const outline = 'M12 20.5S3.5 15.4 3.5 9.3A4.6 4.6 0 0112 6.8a4.6 4.6 0 018.5 2.5C20.5 15.4 12 20.5 12 20.5z';
/** One stable native glyph: the actual saved favourite changes its water level in either direction. */
export function LiquidHeart30({ checked, size = 18 }: { checked: boolean; size?: number }) {
  const clip = `heart30-${useId().replace(/:/gu, '')}`;
  return (
    <svg
      data-liquid-heart30=""
      data-filled={String(checked)}
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      className="shrink-0"
    >
      <defs>
        <clipPath id={clip}>
          <path d={outline} />
        </clipPath>
      </defs>
      <g clipPath={`url(#${clip})`}>
        <path data-heart-wave30="" d="M0 3q6-4 12 0t12 0t12 0t12 0V30H0z" />
      </g>
      <path data-heart-line30="" d={outline} />
    </svg>
  );
}
