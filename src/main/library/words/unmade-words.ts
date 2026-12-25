import type { BrowserWindow } from 'electron';
import { IPC } from '../../../shared/bridge/ipc';
import { pageAlive, sendToPage } from '../../windows/send';
import { QuitQuestion } from '../../windows/quit-question';

/*
 * The words in New presentation, not made into slides yet (alpha.31): a quit with nothing on the screens threw them
 * away unasked. It is a dialog of the operator window, so that is the window gone to, and its page asks, as the slide
 * editor's does (slides/slide-editor-window.ts).
 */
export class UnmadeWords {
  private win: BrowserWindow | null = null;
  private dirty = false;
  private readonly quitQuestion: QuitQuestion;

  /** `quitAgain`: as the slide editor's, once the question is answered and the words are made or thrown away. */
  constructor(quitAgain: () => void) {
    this.quitQuestion = new QuitQuestion(quitAgain);
  }

  /** The operator window, or the one made again after a quit that did not go ahead. */
  opened(win: BrowserWindow): void {
    this.win = win;
    this.dirty = false;
    this.quitQuestion.opened(win);
    // Gone with its page.
    win.webContents.on('render-process-gone', () => {
      this.dirty = false;
    });
  }

  /** The page says whether it holds words; said again when its question is answered with them kept. */
  setDirty(dirty: boolean): void {
    this.dirty = dirty;
    if (dirty) this.quitQuestion.over();
    else this.quitQuestion.closed();
  }

  /** The window, when it holds words. */
  unsaved(): BrowserWindow | null {
    return this.dirty && pageAlive(this.win) ? this.win : null;
  }

  /** Drashti is asked to quit: whether the page asks about the words first. */
  asksBeforeQuit(): boolean {
    return (
      this.dirty &&
      this.quitQuestion.asks(this.win, () => {
        sendToPage(this.win, IPC.words.askClose, null);
      })
    );
  }
}
