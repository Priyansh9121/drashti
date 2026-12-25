import { chmodSync, lstatSync, readdirSync } from 'node:fs';
import { basename, dirname, extname, join } from 'node:path';
import { ASKED_FILE } from '../access/service';
import { ACCESS_FILE } from '../access/store';
import { narrowFolder } from './private-folders';

/*
 * The secrets Drashti keeps in its data folder (the security audit's SEC-3, X08), each written this user's only
 * (state-file.ts writePrivateState). One written before that, or in a data folder copied without its modes, can
 * still be readable by others, and some are written only once (Main's identity for its nodes). So at each start
 * (index.ts, before Main or a node opens anything) each one others or the group can read is made 0600 again.
 *
 * It never stops the start: a file it cannot see or change is left as it is. The log says which kind was narrowed,
 * never a path or what is in it. A link or a folder in a secret's place is neither followed nor changed. On Windows
 * it does nothing: Node's mode is only the read-only flag there, and the data folder's own permissions decide.
 *
 * The same secret can sit beside its file (motion's review, NIT-1): a write's own file a crash left there
 * (`.writing`, `.tmp`, `.quitting`: state-file.ts and the stores), or a copy set aside as unreadable
 * (state-file.ts setAside: `<name>.unreadable-<date>.json`). Each is narrowed as well; nothing else in the folder
 * is. One that cannot be narrowed (another user's, after a copy as root) stays, and the log says so by kind (NIT-2).
 *
 * The library's copy from before an upgrade (db/base/database.ts openDatabase: `drashti.sqlite.v<N>.bak`, beside the
 * library) holds the library as it was then, a stream key its address ended with included (the oldbak memo). Each one
 * in the data folder is narrowed as well, and so is a fresh one a start left half done (`<copy>.new`, oldbak-fresh).
 * openDatabase makes that one this user's only before it writes, so this is the second guard, as for the copy itself.
 * Copies the operator kept in Backups/ are theirs, and are left as they are.
 */

/** The names a write gives the file it makes beside a secret before moving it into place. */
const BESIDE = ['.writing', '.tmp', '.quitting'];

/** Each secret's kind (all the log says of it) and where it is in the data folder. */
export const PRIVATE_FILES: readonly (readonly [kind: string, parts: readonly string[]])[] = [
  ['this computer’s way in', [ACCESS_FILE]],
  ['Main’s identity for its nodes', ['node-link', 'identity.json']],
  ['a node’s pairing with Main', ['node.json']],
  ['a node’s last picture', ['node-show.json']],
  ['the stream keys', ['stream-keys.json']],
  ['the wireless camera certificate', ['camera-tls.json']],
  // The secure address for Remote and Stage phones (alpha.28, network/phones/phone-tls.ts): its server certificate's key, and
  // its authority's key (sealed by the system's secure storage, as stream keys are).
  ['the secure phone address’s certificate', ['phone-tls', 'certificate.json']],
  ['the secure phone address’s authority', ['phone-tls', 'authority-key.json']],
  ['events out’s addresses', ['events-out.json']],
  ['YouTube’s sign-in', ['youtube-sign-in.json']],
  ['automatic error reports', ['automatic-error-reports', 'state.json']],
  ['the Gmail asked for from this computer', [ASKED_FILE]],
  // Its folder (chat) holds the chat logs too (alpha.27, chat/chat-logs.ts: chat/logs, a file a day, each written this
  // user's only): narrowed with it, so others cannot open them.
  ['the day’s messages', ['chat', 'today.json']],
];

/**
 * The folders that hold only those secrets (node-link, chat, automatic-error-reports: F8 B, private-folders.ts), each
 * with its secret's kind: [kind, folder].
 */
const PRIVATE_FOLDERS = PRIVATE_FILES.flatMap(([kind, parts]) =>
  parts.length > 1 ? [[kind, join(...parts.slice(0, -1))] as const] : [],
);

/**
 * The names openDatabase gives the library's copy from before an upgrade (as library/backup/backup.ts upgradeCopies), and the
 * fresh one it makes beside it before putting it in place.
 */
const UPGRADE_COPY = /^drashti\.sqlite\.v\d+\.bak(?:\.new)?$/u;

/** Make each secret others or the group can read this user's only; how many were. Never throws. */
export function narrowPrivateFiles(
  userData: string,
  log: (line: string) => void,
  platform: NodeJS.Platform = process.platform,
): number {
  if (platform === 'win32') return 0;
  // Their folders too (F8 B): others could list what is in one, and when it changed. The log says which secret's folder
  // was narrowed, by its kind (the lead's words, 19:00 3 Dec); one it cannot change stays, and is not said.
  for (const [kind, folder] of PRIVATE_FOLDERS)
    if (narrowFolder(join(userData, folder)) === 'narrowed')
      log(
        `Private files: the folder of ${kind} could be opened by others on this computer; it is this user’s only again`,
      );
  let narrowed = 0;
  const folders = new Map<string, readonly string[]>();
  const one = (file: string, what: string) => {
    const done = narrow(file);
    if (done === 'narrowed') {
      narrowed++;
      log(`Private files: ${what} could be read by others on this computer; it is this user’s only again`);
    } else if (done === 'refused')
      log(
        `Private files: ${what} can be read by others on this computer, and could not be made this user’s only`,
      );
  };
  for (const [kind, parts] of PRIVATE_FILES) {
    for (const [file, copy] of withCopies(join(userData, ...parts), folders))
      one(file, copy ? `a copy of ${kind} left beside it` : kind);
  }
  for (const name of namesIn(userData, folders))
    if (UPGRADE_COPY.test(name)) one(join(userData, name), 'the library’s copy from before an upgrade');
  return narrowed;
}

/** What a folder holds, read once per start; nothing when it cannot be read (never written). */
function namesIn(folder: string, folders: Map<string, readonly string[]>): readonly string[] {
  let names = folders.get(folder);
  if (!names) {
    try {
      names = readdirSync(folder);
    } catch {
      // No such folder (never written): nothing in it either.
      names = [];
    }
    folders.set(folder, names);
  }
  return names;
}

/** A secret's file, then each file beside it that may hold the same secret: [where, whether a copy]. */
function withCopies(file: string, folders: Map<string, readonly string[]>): [string, boolean][] {
  const folder = dirname(file);
  const ext = extname(file);
  const setAside = `${basename(file, ext)}.unreadable-`;
  const names = namesIn(folder, folders);
  return [
    [file, false],
    ...BESIDE.map((end): [string, boolean] => [`${file}${end}`, true]),
    ...names
      .filter((name) => name.startsWith(setAside) && name.endsWith(ext))
      .map((name): [string, boolean] => [join(folder, name), true]),
  ];
}

/** Make one file this user's only, when it is a plain file others or the group can read. Never throws. */
function narrow(file: string): 'narrowed' | 'refused' | 'left' {
  try {
    const info = lstatSync(file);
    if (!info.isFile() || (info.mode & 0o077) === 0) return 'left';
  } catch {
    // Not there: left as it is.
    return 'left';
  }
  try {
    chmodSync(file, 0o600);
    return 'narrowed';
  } catch (error) {
    // Gone since it was looked at (F15): nothing is left for others to read. Otherwise not this user's to change: it
    // stays, and the log says so.
    return (error as NodeJS.ErrnoException).code === 'ENOENT' ? 'left' : 'refused';
  }
}
