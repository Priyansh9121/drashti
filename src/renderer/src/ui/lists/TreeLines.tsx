import type { CSSProperties } from 'react';
import './tree-lines.css';

/**
 * The thin lines that join what is in a folder to it, with a small dot on the row's own (alpha.31, the owner's film of a
 * glass side panel). Paint alone, for a row that is `position: relative`.
 */
export function TreeLines({
  lines,
  left,
  step = 0,
  row = 32,
}: {
  /** For each folder it is in, the outermost first: whether more of that folder comes below it. */
  lines: readonly boolean[];
  /** Where the outermost line stands, and how far apart they are, in px. */
  left: number;
  step?: number;
  /** How high the row's own line of words is: its dot is in the middle of that. */
  row?: number;
}) {
  const own = lines.length - 1;
  return lines.map((goesOn, i) =>
    i < own && !goesOn ? null : (
      <span
        key={i}
        aria-hidden="true"
        className="tree-line"
        data-own={i === own ? '' : undefined}
        data-ends={goesOn ? undefined : ''}
        style={{ left: left + i * step, '--tree-row': `${String(row)}px` } as CSSProperties}
      />
    ),
  );
}
