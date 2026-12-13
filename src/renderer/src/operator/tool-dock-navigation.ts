import type { ComponentProps, ReactNode } from 'react';
import type { ToolRail } from './ToolRail';

/** The existing dock owns these facts and callbacks even when its navigation is portalled. */
export type ToolDockNavigationProps = Omit<ComponentProps<typeof ToolRail>, 'drawer'>;
export type ToolDockNavigation = (props: ToolDockNavigationProps) => ReactNode;
