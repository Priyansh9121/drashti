import type { IpcMainInvokeEvent, MessageBoxOptions } from 'electron';
import { IPC } from '../../shared/bridge/ipc';
import { handle } from '../ipc/handle';
import { accessState, isLetIn } from './gate';
import type { AccessService } from './service';

/*
 * Use Another Gmail… (alpha.31; the owner, 25 Dec 2026: "how do i log out and log in using different gmail?"): under
 * Help, and on About Drashti beside the Gmail this computer is let in for, in either mode. It asks once; on yes, Drashti
 * quits as it always does, forgets this computer's way in when nothing can refuse that quit any more, and starts again
 * at the access page. So it is always one or the other: let in as before, or at the lock. It gives nobody anything: the
 * lock takes only a token from the list, and the list says the mode, the end and the 15 days of the Gmail it is for.
 */

export interface AnotherGmailParts {
  /** About Drashti is the operator window's: a request from anywhere else is no answer. */
  fromOperator: (event: IpcMainInvokeEvent) => boolean;
  service: Pick<AccessService, 'whyNotForget' | 'forget'>;
  /** What goes on now that a restart would cut short, in the person's words; null: nothing. */
  goesOn: () => string | null;
  /** Slides or a lower third not saved: said, and gone to (index.ts, as before every restart that is asked for). */
  unsavedFirst: () => boolean;
  /** The question; which button was pressed. */
  ask: (question: MessageBoxOptions) => Promise<number>;
  say: (text: string) => void;
  /** Said at the next start: a problem noted in the crash journal. */
  nextStart: (problem: string) => void;
  /** Quit and start again; `sure` runs once nothing can refuse the quit. */
  restart: (sure: () => void) => void;
}

export const NOT_SIGNED_OUT =
  'Use Another Gmail… did not work: Drashti could not remove what lets this computer in (another program may have held the file), so it is still let in for the same Gmail as before. Choose it again';

export const anotherGmailQuestion = (gmail: string, owner: boolean): MessageBoxOptions => ({
  type: 'question',
  buttons: ['Cancel', 'Sign out'],
  defaultId: 0,
  cancelId: 0,
  message: 'Use another Gmail on this computer?',
  detail: `This computer is signed out of ${gmail}, and Drashti starts again at the access page. Until the new token comes, Drashti cannot be used on this computer. The library, playlists and settings stay as they are.

To come back in you need the internet, and a token: ask for access there with the other Gmail, and the token comes by email once it is approved. ${
    owner
      ? 'This is the owner’s Gmail: its own way back is Drashti › Let me in (the owner)… in the access list’s Sheet.'
      : `Coming back to ${gmail} later takes a new token too.`
  }`,
});

/** Drashti has stopped (the menu bar stays): the window shows no notice then, so it is said as the question is. */
export const NOTHING_TO_SIGN_OUT: MessageBoxOptions = {
  type: 'info',
  buttons: ['OK'],
  message: 'No Gmail is let in on this computer now',
  detail: 'To use another Gmail, quit Drashti, then start it again: the access page asks for it.',
};

/** Hear About Drashti's key; what this returns is the menu's. */
export function anotherGmail(o: AnotherGmailParts): () => Promise<void> {
  let asking = false;
  const mustWait = (): boolean => {
    const why = o.goesOn() ?? o.service.whyNotForget();
    if (why === null) return o.unsavedFirst();
    o.say(`Use Another Gmail… has to wait: ${why}.`);
    return true;
  };
  const run = async () => {
    if (asking) return;
    asking = true;
    try {
      const { gmail, owner } = accessState();
      if (!isLetIn() || gmail === null) {
        await o.ask(NOTHING_TO_SIGN_OUT);
        return;
      }
      if (mustWait() || (await o.ask(anotherGmailQuestion(gmail, owner))) !== 1) return;
      // The access may have ended meanwhile, or a show begun.
      if (!isLetIn()) {
        await o.ask(NOTHING_TO_SIGN_OUT);
        return;
      }
      if (mustWait()) return;
      o.restart(() => {
        try {
          o.service.forget();
        } catch (error) {
          o.nextStart(NOT_SIGNED_OUT);
          throw error;
        }
      });
    } finally {
      asking = false;
    }
  };
  handle(IPC.app.anotherGmail, (event) => {
    if (o.fromOperator(event)) void run();
    return null;
  });
  return run;
}
