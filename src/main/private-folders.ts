import { closeSync, constants, fchmodSync, fstatSync, openSync } from 'node:fs';

/*
 * The folders in the data folder that hold only secrets (privfiles27 F8 B; D1 x08-modes residual c): Main's identity
 * for its nodes (node-link/), the day's chat (chat/), the automatic error reports' state. Each file in them is this
 * user's only (state-file.ts writePrivateState; private-files.ts narrows one written before), but a folder others can
 * open still lets them list what is in it, and see when each changed. So each is made this user's only (0700) where
 * Drashti makes it, and at each start one made before that, or copied without its modes, is narrowed again
 * (private-files.ts narrowPrivateFiles; nothing on Windows, where the data folder's own permissions decide).
 */

/**
 * Make one folder this user's only, when it is a real folder (never a link, never a file) others or the group can
 * open. It is opened as it is, a link not followed, and changed through that open, so what is checked is what is
 * changed. Never throws: one that is not there, not a folder or not this user's to change is left as it is.
 */
export function narrowFolder(folder: string): 'narrowed' | 'refused' | 'left' {
  let fd: number;
  try {
    fd = openSync(folder, constants.O_RDONLY | constants.O_DIRECTORY | constants.O_NOFOLLOW);
  } catch {
    // Not there, a link or not a folder: left as it is.
    return 'left';
  }
  try {
    if ((fstatSync(fd).mode & 0o077) === 0) return 'left';
    fchmodSync(fd, 0o700);
    return 'narrowed';
  } catch {
    // Not this user's to change: it stays.
    return 'refused';
  } finally {
    try {
      closeSync(fd);
    } catch {
      // Nothing more to do.
    }
  }
}
