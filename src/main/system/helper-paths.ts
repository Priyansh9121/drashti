/*
 * The system's own helpers, started by their full path: never a file of that name found through PATH or in the folder
 * Drashti was started from (sec27c SHOULD-3, lead review SHOULD-A1 and NIT-A1). One table, so every start names the
 * system's own file.
 */

/** macOS's helpers (and ps, Linux's too), where the system keeps them. */
export const SYSTEM_HELPERS = {
  codesign: '/usr/bin/codesign',
  lsappinfo: '/usr/bin/lsappinfo',
  open: '/usr/bin/open',
  osascript: '/usr/bin/osascript',
  pgrep: '/usr/bin/pgrep',
  ps: '/bin/ps',
  scutil: '/usr/sbin/scutil',
} as const;

/**
 * Windows' own folder: SystemRoot when it is a full path on a drive, else C:\Windows. An empty or relative SystemRoot
 * would name a file in the folder Drashti was started from, and a share's (\\host\share) is another computer's.
 */
export function windowsRoot(root: string | undefined = process.env['SystemRoot']): string {
  return root !== undefined && /^[a-z]:[\\/]/iu.test(root) ? root : 'C:\\Windows';
}
