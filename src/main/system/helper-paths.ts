import { sep } from 'node:path';

/*
 * The system's own helpers, started by their full path: never a file of that name found through PATH or in the folder
 * Drashti was started from (sec27c SHOULD-3, lead review SHOULD-A1 and NIT-A1). One table, so every start names the
 * system's own file.
 */

/** macOS's helpers (and ps, Linux's too), where the system keeps them. */
export const SYSTEM_HELPERS = {
  codesign: '/usr/bin/codesign',
  lsappinfo: '/usr/bin/lsappinfo',
  nice: '/usr/bin/nice',
  open: '/usr/bin/open',
  osascript: '/usr/bin/osascript',
  pgrep: '/usr/bin/pgrep',
  ps: '/bin/ps',
  qlmanage: '/usr/bin/qlmanage',
  scutil: '/usr/sbin/scutil',
} as const;

/**
 * Windows' own folder: SystemRoot when it is a full path on a drive, else C:\Windows. An empty or relative SystemRoot
 * would name a file in the folder Drashti was started from, and a share's (\\host\share) is another computer's. On a
 * computer whose own paths use / (a Mac, Linux), only the tests start Windows' helpers, from a stand-in Windows
 * folder of that computer's (wifi-windows-acl.test.ts): a full path of its own is taken there too.
 */
export function windowsRoot(
  root: string | undefined = process.env['SystemRoot'],
  separator: string = sep,
): string {
  if (root !== undefined && separator === '/' && root.startsWith('/')) return root;
  return root !== undefined && /^[a-z]:[\\/]/iu.test(root) ? root : 'C:\\Windows';
}
