import type { CSSProperties } from 'react';
import type { CombinationToolId } from '../../../../shared/appearance/combinations/combination-contract';
import type { Icon } from './icons';
import { playlistIdentityColour, toolIdentityStyle, type PlaylistIdentity } from './identity-colours';
import './identity-colours.css';

/** Shared by top bars, rails and grids. Its parent retains the tool's name and interaction. */
export function ToolIdentityIcon({
  id,
  icon: Shape,
  size = 18,
  shape = 'round',
}: {
  id: CombinationToolId;
  icon: Icon;
  /** The arrangement owns geometry; the identity remains the same in a top bar, rail or grid. */
  size?: number;
  shape?: 'round' | 'square';
}) {
  return (
    <span
      aria-hidden="true"
      data-tool-icon={id}
      data-console-icon30=""
      data-console-motion-paint30=""
      style={{
        ...toolIdentityStyle(id),
        width: size,
        height: `var(--room-tool-icon-box, ${size}px)`,
        borderRadius: shape === 'square' ? 'var(--radius-md)' : '50%',
      }}
    >
      <Shape size={(size * 2) / 3} />
    </span>
  );
}

/** Beside the existing name and kind, never replacing either. */
export function PlaylistIdentityDot({ id }: { id: PlaylistIdentity }) {
  return (
    <span
      aria-hidden="true"
      data-playlist-identity={id}
      style={{ '--identity-list-dot': playlistIdentityColour(id) } as CSSProperties}
    />
  );
}
