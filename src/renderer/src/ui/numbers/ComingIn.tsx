import { SuccessTick31 } from '../movement/Answers31';
import './coming-in.css';

/**
 * One file coming in: an arrow, round which a ring closes as it comes (`share`, 0 to 1; null while that is not known or
 * has not begun), and once it is there (`done`) the ring is the tick's own. Only seen: the words beside it say as much.
 */
export function ComingIn({
  share = null,
  done = false,
  size = 18,
}: {
  share?: number | null;
  done?: boolean;
  size?: number;
}) {
  if (done) return <SuccessTick31 size={size} />;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" data-coming-in="">
      <circle cx="12" cy="12" r="10" />
      <circle
        cx="12"
        cy="12"
        r="10"
        pathLength={1}
        style={{ strokeDashoffset: 1 - Math.min(1, Math.max(0, share ?? 0)) }}
      />
      <path d="M12 7.5v9M8.5 13l3.5 3.5 3.5-3.5" />
    </svg>
  );
}
