import type { ReactNode } from 'react';
import type { ToolDockNavigationProps } from './tool-dock-navigation';

/** Parts from the one canonical dock, placed by the arrangement without cloning a body or trigger. */
export interface ToolDockLayoutParts {
  readonly navigation: ToolDockNavigationProps;
  readonly body: ReactNode;
  readonly notices: ReactNode;
}
export type ToolDockLayout = (parts: ToolDockLayoutParts) => ReactNode;
