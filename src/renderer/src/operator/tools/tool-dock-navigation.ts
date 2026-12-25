import type { ComponentProps, ReactNode } from 'react';
import type { ToolRail } from './ToolRail';

/** The canonical ToolRail renderer owns these presentations; window placement belongs to the grid. */
export type ToolRailPlacement = 'topbar' | 'rail' | 'grid';

/** The existing dock owns these facts and callbacks even when its navigation is portalled. */
export type ToolDockNavigationProps = Omit<ComponentProps<typeof ToolRail>, 'drawer'>;
export type ToolDockNavigation = (props: ToolDockNavigationProps) => ReactNode;
