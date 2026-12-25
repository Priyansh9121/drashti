import { Tooltip } from '../panels/Tooltip';
import { TurningChevron } from '../panels/TurningChevron';
import './edge-key.css';

/**
 * The small round key that stands half on a side panel's edge and folds it (alpha.31, the owner's film of a glass side
 * panel, 25 Dec). Its arrow points where the panel will go, and turns with it. Its place on the edge is its panel's to
 * give: it is positioned by the class it is given.
 */
export function EdgeKey({
  label,
  open,
  side,
  kbd,
  onClick,
  controls,
  testId,
  className = '',
}: {
  label: string;
  /** The panel stands open. */
  open: boolean;
  /** Which side of the window its panel is on. */
  side: 'left' | 'right';
  kbd?: string | undefined;
  onClick: () => void;
  /** The id of what it folds. */
  controls?: string;
  testId: string;
  className?: string;
}) {
  return (
    <span className={`edge-key ${className}`} data-side={side}>
      {/* On the right LIVE begins under it: there its words stand over the bar's edge. */}
      <Tooltip content={label} kbd={kbd} side={side === 'right' ? 'top' : 'bottom'} describes={false}>
        <button
          type="button"
          className="edge-key-face"
          aria-label={label}
          aria-expanded={open}
          aria-controls={controls}
          data-testid={testId}
          onClick={onClick}
        >
          <TurningChevron from="aside" size={14} open={open === (side === 'left')} />
        </button>
      </Tooltip>
    </span>
  );
}
