import { chmodSync, lstatSync } from 'node:fs';
import { join } from 'node:path';
import { ASKED_FILE } from './access/service';
import { ACCESS_FILE } from './access/store';

/*
 * The secrets Drashti keeps in its data folder (the security audit's SEC-3, X08), each written this user's only
 * (state-file.ts writePrivateState). One written before that, or in a data folder copied without its modes, can
 * still be readable by others, and some are written only once (Main's identity for its nodes). So at each start
 * (index.ts, before Main or a node opens anything) each one others or the group can read is made 0600 again.
 *
 * It never stops the start: a file it cannot see or change is left as it is. The log says which kind was narrowed,
 * never a path or what is in it. A link or a folder in a secret's place is neither followed nor changed. On Windows
 * it does nothing: Node's mode is only the read-only flag there, and the data folder's own permissions decide.
 */

/** Each secret's kind (all the log says of it) and where it is in the data folder. */
export const PRIVATE_FILES: readonly (readonly [kind: string, parts: readonly string[]])[] = [
  ['this computer’s way in', [ACCESS_FILE]],
  ['Main’s identity for its nodes', ['node-link', 'identity.json']],
  ['a node’s pairing with Main', ['node.json']],
  ['a node’s last picture', ['node-show.json']],
  ['the stream keys', ['stream-keys.json']],
  ['events out’s addresses', ['events-out.json']],
  ['YouTube’s sign-in', ['youtube-sign-in.json']],
  ['automatic error reports', ['automatic-error-reports', 'state.json']],
  ['the Gmail asked for from this computer', [ASKED_FILE]],
  ['the day’s messages', ['chat', 'today.json']],
];

/** Make each secret others or the group can read this user's only; how many were. Never throws. */
export function narrowPrivateFiles(
  userData: string,
  log: (line: string) => void,
  platform: NodeJS.Platform = process.platform,
): number {
  if (platform === 'win32') return 0;
  let narrowed = 0;
  for (const [kind, parts] of PRIVATE_FILES) {
    try {
      const file = join(userData, ...parts);
      const info = lstatSync(file);
      if (!info.isFile() || (info.mode & 0o077) === 0) continue;
      chmodSync(file, 0o600);
      narrowed++;
      log(`Private files: ${kind} could be read by others on this computer; it is this user’s only again`);
    } catch {
      // Not there, or not this user's to change: left as it is.
    }
  }
  return narrowed;
}
