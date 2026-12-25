import { execFile, spawnSync } from 'node:child_process';
import { hostname } from 'node:os';
import { SYSTEM_HELPERS } from '../../system/helper-paths';

/*
 * This computer's name on the local network (Bonjour on a Mac, mDNS on
 * Windows 10 and later): name.local. A phone that knows the computer by name
 * keeps working when the computer's address changes, though not every phone
 * or network resolves .local names, so the numbered address is shown too.
 */

let known: string | null | undefined;

const valid = (name: string) => /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/u.test(name);

const keep = (said: string): string | null => {
  const clean = (said.trim() || hostname().replace(/\.local$/iu, '')).toLowerCase();
  return (known = valid(clean) ? `${clean}.local` : null);
};

/** The Mac's own scutil, never one found by its name in PATH (sec27c SHOULD-3). */
const ASKED = ['--get', 'LocalHostName'];
const LIMITS = { encoding: 'utf8', timeout: 1000 } as const;

/**
 * Asked ahead, in the background (alpha.31): a Mac's name is scutil's to say, and the operator window's first questions
 * came while Main waited for it. Not said in time, or not at all: localName asks, as before.
 */
export function askLocalName(platform: NodeJS.Platform = process.platform): void {
  if (platform !== 'darwin' || known !== undefined) return;
  execFile(SYSTEM_HELPERS.scutil, ASKED, LIMITS, (error, said) => {
    if (!error && known === undefined) keep(said);
  });
}

/** `name.local`, or null when this computer has no usable local name. */
export function localName(platform: NodeJS.Platform = process.platform): string | null {
  if (known !== undefined) return known;
  if (platform !== 'darwin') return keep('');
  const r = spawnSync(SYSTEM_HELPERS.scutil, ASKED, LIMITS);
  return keep(r.status === 0 ? r.stdout : '');
}
