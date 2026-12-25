import { useState } from 'react';
import { chunk31 } from '../ui/chunk';
import { Dialog } from '../ui/dialogs/Dialog';
import { Loading } from '../ui/panels/States';
import { closeStageLayouts, useStageLayouts } from './stage-layouts-store';

export const stageLayoutEditor = chunk31(() => import('./StageLayoutEditor'));
const Meanwhile = () => {
  const open = useStageLayouts((state) => state.open);
  return open ? (
    <Dialog title="Stage layouts" size="full" onClose={closeStageLayouts} closeLabel="Close stage layouts">
      <Loading immediate label="Loading stage layouts…" />
    </Dialog>
  ) : null;
};
const Content = stageLayoutEditor.part((m) => m.StageLayoutEditor, Meanwhile);

/** Preserve the editor's state after first use, without loading its canvas while the window opens. */
export function StageLayoutEditor({ platform = '' }: { platform?: string }) {
  const open = useStageLayouts((state) => state.open);
  const [opened, setOpened] = useState(open);
  if (open && !opened) setOpened(true);
  if (!open && !opened) return null;
  return <Content platform={platform} />;
}
