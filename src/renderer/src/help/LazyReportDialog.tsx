import { lazy, Suspense, useState } from 'react';
import { Dialog } from '../ui/Dialog';
import { Loading } from '../ui/States';
import { closeReport, useReport } from './report-store';

const Content = lazy(() => import('./ReportDialog').then((module) => ({ default: module.ReportDialog })));

/** First open fetches the dialog. Later closes retain its ordinary mounted lifetime. */
export function ReportDialog() {
  const open = useReport((state) => state.open);
  const [opened, setOpened] = useState(open);
  if (open && !opened) setOpened(true);
  if (!open && !opened) return null;
  return (
    <Suspense
      fallback={
        open ? (
          <Dialog
            title="Report a Problem"
            subtitle="Tell the admin where the problem is and what it is."
            size="lg"
            className="h-[min(46rem,100%)]"
            onClose={closeReport}
            closeLabel="Close Report a Problem"
          >
            <Loading immediate label="Loading Report a Problem…" />
          </Dialog>
        ) : null
      }
    >
      <Content />
    </Suspense>
  );
}
