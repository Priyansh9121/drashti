import type { IpcMainInvokeEvent } from 'electron';
import { IPC } from '../../shared/ipc';
import { handle } from '../ipc/handle';
import type { CaptionCleanService } from './caption-clean-service';

interface Deps {
  fromOperator: (event: IpcMainInvokeEvent) => boolean;
  service: Pick<CaptionCleanService, 'view' | 'set' | 'importFile' | 'exportFile'>;
}
const emptyView = () => ({ words: [], own: { gu: 0, hi: 0, sa: 0, en: 0 }, leftOut: 0 });
const refused = () => ({
  ok: false as const,
  view: emptyView(),
  message: 'Only the operator window in Pro Mode can change caption file filters.',
});

/** File paths come only from the service's native CSV dialogs; private words never go to other pages. */
export function registerCaptionCleanIpc({ fromOperator, service }: Deps): void {
  handle(IPC.captionClean.view, (e) => (fromOperator(e) ? service.view() : emptyView()));
  handle(IPC.captionClean.set, (e, words) => (fromOperator(e) ? service.set(words) : refused()));
  handle(IPC.captionClean.import, (e) => (fromOperator(e) ? service.importFile() : refused()));
  handle(IPC.captionClean.export, (e) => (fromOperator(e) ? service.exportFile() : refused()));
}
