import { lazy, Suspense, useState } from 'react';
import { Dialog } from '../ui/Dialog';
import { Loading } from '../ui/States';
import { closeStageLayouts, useStageLayouts } from './stage-layouts-store';

const Content = lazy(() =>
  import('./StageLayoutEditor').then((module) => ({ default: module.StageLayoutEditor })),
);

/** Preserve the editor's state after first use, without loading its canvas while the window opens. */
export function StageLayoutEditor({ platform = '' }: { platform?: string }) {
  const open = useStageLayouts((state) => state.open);
  const [opened, setOpened] = useState(open);
  if (open && !opened) setOpened(true);
  if (!open && !opened) return null;
  return (
    <Suspense
      fallback={
        open ? (
          <Dialog
            title="Stage layouts"
            size="full"
            onClose={closeStageLayouts}
            closeLabel="Close stage layouts"
          >
            <Loading immediate label="Loading stage layouts…" />
          </Dialog>
        ) : null
      }
    >
      <Content platform={platform} />
    </Suspense>
  );
}
