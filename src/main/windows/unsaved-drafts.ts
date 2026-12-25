import type { BrowserWindow } from 'electron';
import { DRAFT_WINDOWS, type DraftWindow } from '../../shared/bridge/drafts';
import { IPC } from '../../shared/bridge/ipc';
import { QuitQuestion } from './quit-question';
import { pageAlive, sendToPage } from './send';

/*
 * Changes not saved in the operator window's own dialogs (alpha.31): words in New presentation, a stage layout, a
 * Picture in Picture layout, a file's markers, a row's trim. A quit with nothing on the screens threw them away unasked.
 * The operator window is the one gone to, and its page asks, as the slide editor's does
 * (library/slides/slide-editor-window.ts).
 */
export class UnsavedDrafts {
  private win: BrowserWindow | null = null;
  private readonly held = new Set<DraftWindow>();
  private readonly quitQuestion: QuitQuestion;

  /** `quitAgain`: as the slide editor's, once the question is answered and the changes are saved or thrown away. */
  constructor(quitAgain: () => void) {
    this.quitQuestion = new QuitQuestion(quitAgain);
  }

  /** The operator window, or the one made again after a quit that did not go ahead. */
  opened(win: BrowserWindow): void {
    this.win = win;
    this.held.clear();
    this.quitQuestion.opened(win);
    // Gone with its page, stopped or loaded again: nobody is there to ask, so no quit waits for it.
    const gone = () => {
      this.held.clear();
      this.quitQuestion.over();
    };
    win.webContents.on('render-process-gone', gone);
    win.webContents.on('did-navigate', gone);
  }

  /** The page says whether a dialog holds changes; said again when its question is answered with them kept. */
  setDirty(what: DraftWindow, dirty: boolean): void {
    if (dirty) {
      this.held.add(what);
      this.quitQuestion.over();
    } else if (this.held.delete(what)) this.quitQuestion.closed();
  }

  /** Each that holds changes, by its name, and the window it is in. */
  unsaved(): { name: string; win: BrowserWindow }[] {
    const { win } = this;
    return pageAlive(win) ? [...this.held].map((what) => ({ name: DRAFT_WINDOWS[what], win })) : [];
  }

  /** Drashti is asked to quit: whether the page asks about one of them first. */
  asksBeforeQuit(): boolean {
    const [first] = this.held;
    return (
      first !== undefined &&
      this.quitQuestion.asks(this.win, () => {
        sendToPage(this.win, IPC.drafts.askClose, first);
      })
    );
  }
}
