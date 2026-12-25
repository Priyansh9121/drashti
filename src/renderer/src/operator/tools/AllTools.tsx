import { useLayoutEffect } from 'react';
import { shortcutText } from '../../../../shared/controls/keymap';
import { chunk31 } from '../../ui/chunk';
import { EdgeKey } from '../../ui/buttons/EdgeKey';
import type { ToolDockNavigationProps } from './tool-dock-navigation';
import { foldToolPanel, toggleToolPanel, useToolPanel } from './tool-panel-store';

export const toolPanel = chunk31(() => import('./ToolPanel'));
const ToolPanel = toolPanel.part((m) => m.ToolPanel);

/** The round key on the tools' column, and the panel it opens the column to (alpha.31, the owner's film, 25 Dec). */
export function AllTools({
  platform,
  eligible,
  selected,
  statuses,
  onSelect,
}: Pick<ToolDockNavigationProps, 'eligible' | 'selected' | 'statuses' | 'onSelect'> & { platform: string }) {
  const open = useToolPanel((s) => s.open);
  // Its key may be pressed where there is no column (the practice show): it opens nothing later.
  useLayoutEffect(foldToolPanel, []);
  return (
    <>
      <EdgeKey
        side="right"
        open={open}
        label={open ? 'Fold the tools' : 'All tools'}
        kbd={shortcutText('allTools', platform)}
        controls="all-tools"
        testId="all-tools-key"
        className="all-tools-key"
        onClick={toggleToolPanel}
      />
      {open && <ToolPanel {...{ eligible, selected, statuses, onSelect }} />}
    </>
  );
}
