import {
  ACCESS_ENDS_WARN_MS,
  ACCESS_STOP_AFTER_MS,
  type AccessMode,
  type AccessRequestStatus,
} from './access-protocol';
import { plural } from './text';

/*
 * The lock and the stop as Drashti's windows show them (Session 54, access by Gmail, E2 and E3). The main
 * process decides everything (src/main/access/service.ts, gate.ts); a window only shows this view and asks the
 * main process to act, which checks every request again. The words a person reads are here, in one place.
 */

export type AccessPhase =
  /** At start, before the list has answered: nothing opens yet. */
  | 'checking'
  /** This computer is not let in: the lock screen (Request Access, or I Have a Token). */
  | 'locked'
  /** Let in, and the last check was answered. */
  | 'in'
  /**
   * Let in, and the list has not answered for about 2 minutes, three checks in a row (no internet; Session 55): the line
   * says so. Drashti keeps working, for up to 15 days from the last answer.
   */
  | 'warning'
  /** Stopped: revoked, rejected, unknown, the length ended, or 15 days with no answer. Only Quit works. */
  | 'stopped';

/** Why this computer is not let in, or why Drashti stopped. */
export type AccessReason =
  /** The list's answers: the Gmail was revoked or rejected, or the list does not know this computer. */
  | 'revoked'
  | 'rejected'
  | 'unknown'
  /** The length of access the owner gave has ended, by the list's clock (the owner's decision of 28 Oct 2026). */
  | 'expired'
  /** No answer from the list at start (Try Again; it tries by itself too). */
  | 'no-answer'
  /**
   * No answer from the list for 15 days (the owner's decision of 29 Oct 2026): Drashti stops as a revoke stops it, and
   * the list ends this computer's grant too, so the person asks for access again (Request Access).
   */
  | 'no-contact'
  /** The access kept in the data folder was made on another computer (a copied folder). */
  | 'copied'
  /** The access kept in the data folder could not be read. */
  | 'unreadable'
  /** This computer's own id could not be read. */
  | 'no-computer-id'
  /** This Drashti has no access list to ask (built without its address). */
  | 'no-list'
  /** A self-test (DRASHTI_SELFTEST): it never asks the list, and the controls stay locked. */
  | 'self-test';

/** What the lock screen is waiting for. */
export type AccessBusy = 'checking' | 'requesting' | 'asking' | 'redeeming';

/** What became of the request made from this computer. */
export interface AccessRequestView {
  gmail: string;
  status: AccessRequestStatus;
  /** Approved, and a token sent and not used yet. */
  tokenWaiting: boolean;
}

export interface AccessView {
  phase: AccessPhase;
  /** The Gmail let in (or asking), as it was typed; null before any. */
  gmail: string | null;
  /** This computer's Gmail is the owner's: only then the Access List. */
  owner: boolean;
  reason: AccessReason | null;
  /** While 'warning' (the bar): how long it keeps working until the stop, in ms, as of when this view was made. */
  stopsInMs: number | null;
  /** The request made from this computer, while it waits or was answered. */
  request: AccessRequestView | null;
  busy: AccessBusy | null;
  /** What the last thing tried came to, in words; `field` is the field it is about. */
  message: {
    tone: 'info' | 'success' | 'warning' | 'danger';
    text: string;
    field?: 'gmail' | 'token';
  } | null;
  /** Whether Try Again can ask the list again (access is kept here). */
  canRetry: boolean;
  /** This Drashti's version, for the lock screen's foot. */
  version: string;
  /** When access ends, by the list's clock (ms since 1970, for its date), or null for no end. */
  endsAt: number | null;
  /** How long until then as of when this view was made (counted from the list's own answer, never this computer's clock). */
  endsInMs: number | null;
  /**
   * How this computer's Gmail may use Drashti, as the list last said (Session 55): Simple holds it in Simple Mode, with
   * no way to Pro Mode; Pro before any answer.
   */
  mode: AccessMode;
}

/** How long the screens take to fade to black when Drashti stops (render/StopFade.tsx draws it). */
export const STOP_FADE_MS = 1000;

/** The stop's one plain message (the brief's own words), for revoked, rejected and unknown alike. */
export const ACCESS_REMOVED_TEXT = 'Your access to Drashti has been removed';

/** Why it stopped, under that message. */
export const STOP_REASON_TEXT: Partial<Record<AccessReason, string>> = {
  revoked: 'The person who approves access has removed it.',
  rejected: 'The request for this Gmail was rejected.',
  unknown: 'This computer is no longer on the access list.',
};

/** A day and time as Drashti says them: "4 Nov 2026 at 15:40" (this computer's time zone, only to show it). */
export function whenText(ms: number): string {
  const d = new Date(ms);
  const day = d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  return `${day} at ${d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`;
}

/** The stop once the length of access has ended (the owner's decision of 28 Oct 2026). */
export const ENDED_STOP_TITLE = 'Your access to Drashti has ended';
export const endedStopText = (endsAt: number | null): string =>
  endsAt === null
    ? 'The time the person who approves access gave you is up.'
    : `The time the person who approves access gave you ended on ${whenText(endsAt)}.`;
/** How to come back, on the stop. */
export const ENDED_COME_BACK_TEXT =
  'To use Drashti again, ask the person who approves access for more time, then start Drashti again.';

/** How long is left, in words: "6 days", "5 hours", "12 minutes", "less than a minute". */
export function leftText(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return 'less than a minute';
  if (minutes < 60) return plural(minutes, 'minute');
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return plural(hours, 'hour');
  return plural(Math.floor(hours / 24), 'day');
}

/** Whether the window's bar says when access ends: from 7 days before the end (so at once for 7 days or less). */
export const endsBarShown = (endsInMs: number | null): endsInMs is number =>
  endsInMs !== null && endsInMs <= ACCESS_ENDS_WARN_MS;

/** The bar's words. */
export const endsBarTitle = (endsAt: number): string => `Your access to Drashti ends on ${whenText(endsAt)}`;
export const endsBarText = (leftMs: number): string =>
  `In ${leftText(leftMs)}. Ask the person who approves access for more time: when it is up, everything stops, the screens and the stream included.`;

/** How long Drashti keeps working without the list's answer, in words: "15 days" (the owner's decision of 29 Oct 2026). */
export const OFFLINE_DAYS_TEXT = plural(Math.round(ACCESS_STOP_AFTER_MS / (24 * 60 * 60_000)), 'day');

/**
 * The stop after 15 days with no answer (the owner's decision of 29 Oct 2026): as a revoke stops it, saying to ask for
 * access again, as the list itself ends this computer's grant after 15 days with no check.
 */
export const NO_CONTACT_STOP_TITLE = `Drashti could not check your access for ${OFFLINE_DAYS_TEXT}`;
export const NO_CONTACT_STOP_TEXT = `Without the internet, Drashti keeps working for ${OFFLINE_DAYS_TEXT} from the access list’s last answer. That time is up, so your access on this computer has ended.`;
export const NO_CONTACT_COME_BACK_TEXT =
  'To use Drashti again: connect to the internet, start Drashti again, and ask the person who approves access for access again with Request Access.';

/** What has stopped, said on the stop screen. */
export const STOPPED_WHAT_TEXT =
  'The screens, the stream and recording, the nodes and the phones have all stopped. Only Quit works.';

/**
 * How long Drashti keeps working without the list's answer, in words, shorter as it runs down (Session 55): days and
 * hours while a day or more is left ("14 days 6 hours"), then hours and minutes ("5 hours 20 minutes"), then minutes
 * ("58 minutes"), then "less than a minute". Each part rounded down, and a part of none left out ("2 days", "3 hours").
 */
export function offlineLeftText(ms: number): string {
  const minutes = Math.floor(Math.max(0, ms) / 60_000);
  if (minutes < 1) return 'less than a minute';
  if (minutes < 60) return plural(minutes, 'minute');
  const hours = Math.floor(minutes / 60);
  if (hours < 24) {
    const m = minutes % 60;
    return m === 0 ? plural(hours, 'hour') : `${plural(hours, 'hour')} ${plural(m, 'minute')}`;
  }
  const days = Math.floor(hours / 24);
  const h = hours % 24;
  return h === 0 ? plural(days, 'day') : `${plural(days, 'day')} ${plural(h, 'hour')}`;
}

/**
 * While the list has not answered for about 2 minutes (no internet): how long Drashti keeps working, in the owner's
 * own words (Session 55, 29 Oct 2026: "Drashti keeps working for 14 days 6 hours more"). One line in the status bar, in
 * place of the version (alpha.24; under the top bar before).
 */
export const offlineLine = (ms: number): string =>
  `Can’t reach the access list: Drashti keeps working for ${offlineLeftText(ms)} more.`;

/**
 * The line's words in sight in the status bar (alpha.24, lead 2's decision inside the owner's QA24-ACCESS-STRIP A,
 * 27 Nov 2026): the line takes the version's room there (about 123 px at 1024 wide), which holds only "Can’t reach th…"
 * of the whole line, so the eye gets these few words, whole, with the warning icon. The whole line (offlineLine), the
 * owner's own words with how long is left, is its tooltip and what a screen reader reads.
 */
export const OFFLINE_SHORT_TEXT = 'No access list';

/**
 * The time left in sight after the short words (alpha.25 item 5, in alpha.24: the owner's delegate's words through lead
 * 2, 28 Nov 2026): "No access list · 14 days", then "· 5 hours" in the last day and "· 40 minutes" in the last hour,
 * each rounded down; never under "1 minute" in sight (the whole line, its tooltip and what a screen reader reads, says
 * "less than a minute"). The whole line keeps the owner's own words with how long is left.
 */
export function offlineShortLeft(ms: number): string {
  const minutes = Math.floor(Math.max(0, ms) / 60_000);
  const hours = Math.floor(minutes / 60);
  if (hours >= 24) return plural(Math.floor(hours / 24), 'day');
  if (hours >= 1) return plural(hours, 'hour');
  return plural(Math.max(1, minutes), 'minute');
}

/**
 * The widest of each unit's time left (15 days at most, 23 hours, 59 minutes): the line's room in the status bar holds
 * them all (unseen copies, in tabular digits), so nothing in the bar moves as the count runs down or its unit changes.
 */
export const OFFLINE_SHORT_ROOM = [OFFLINE_DAYS_TEXT, '23 hours', '59 minutes'] as const;

/** What the lock's page says instead, small, as the library is worked on before Drashti opens (alpha.31). */
export type OpeningWork = 'in-order' | 'restore';

/** The lock's title, and a shorter word for the reasons that have one (alpha.31). */
export const LOCK_TITLE = 'Let this computer in';
export const LOCK_REASON_TITLE: Partial<Record<AccessReason, string>> = {
  revoked: 'Your access was removed',
  rejected: 'Not approved',
  expired: 'Your access has ended',
  'no-answer': 'Can’t check your access',
  'no-computer-id': 'Drashti can’t open here',
  'no-list': 'Drashti can’t open here',
  'self-test': 'Drashti is locked',
};

/** What the lock screen says for each reason Drashti is not let in. */
export const LOCK_REASON_TEXT: Record<AccessReason, string> = {
  revoked:
    'Your access to Drashti has been removed. To use it again, ask for access, or ask the person who approves access to give it again.',
  rejected: 'Your request for access was not approved.',
  unknown: 'This computer is not on the access list. Ask for access with your Gmail.',
  expired:
    'Your access to Drashti has ended. Ask the person who approves access for more time: once they give it, Drashti opens here by itself. Or ask for access again.',
  'no-answer': `No internet: Drashti cannot check your access, so it does not open. Without the internet it opens only within ${OFFLINE_DAYS_TEXT} of a check that let it in. Check the connection, then Try Again.`,
  'no-contact': `This computer could not reach the access list for ${OFFLINE_DAYS_TEXT}, so its access here has ended. Connect to the internet, then ask the person who approves access for access again: Request Access.`,
  copied:
    'This data folder was let in on another computer. Each computer needs its own access: ask for access with your Gmail.',
  unreadable:
    'Drashti could not read this computer’s access in its data folder. Let this computer in again with a new token.',
  'no-computer-id':
    'Drashti could not tell which computer this is, so it cannot be let in here. Restart the computer, then start Drashti again.',
  'no-list':
    'This copy of Drashti was made without its access list, so it cannot be let in. Install Drashti from its own download.',
  'self-test': 'Drashti is running a self-test with placeholder content. Its controls stay locked.',
};

/** Refused while Drashti is stopped or not let in: what a window's request, a phone or a node hears. */
export const STOPPED_REFUSAL =
  'Drashti has stopped: its access was removed or could not be checked. Nothing works until it is let in again.';

/** A phone's page while Drashti is stopped. */
export const PHONE_STOPPED_TITLE = 'Drashti has stopped';
export const PHONE_STOPPED_TEXT =
  'Drashti stopped on the computer it runs on: its access was removed, or it could not check it. Nothing here works until Drashti is started again there and let in.';
