import { useState } from 'react';
import { chunk31 } from '../ui/chunk';
import { Dialog } from '../ui/dialogs/Dialog';
import { Loading } from '../ui/panels/States';
import { closeReport, useReport } from './report-store';

export const reportDialog = chunk31(() => import('./ReportDialog'));
const Meanwhile = () => {
  const open = useReport((state) => state.open);
  return open ? (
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
  ) : null;
};
const Content = reportDialog.part((m) => m.ReportDialog, Meanwhile);

/** First open fetches the dialog. Later closes retain its ordinary mounted lifetime. */
export function ReportDialog() {
  const open = useReport((state) => state.open);
  const [opened, setOpened] = useState(open);
  if (open && !opened) setOpened(true);
  if (!open && !opened) return null;
  return <Content />;
}
