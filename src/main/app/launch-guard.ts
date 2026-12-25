import { writeSync } from 'node:fs';
import { app, dialog } from 'electron';
import { dropKeyLogFile, enforceLaunchPolicy } from './launch-policy';
import { packaged, sw } from './switches';

/*
 * ELEC-3 (alpha.27): imported first by index.ts (launch-policy.test.ts checks it), so this runs before every
 * other module's own code: before the log, the crash reporter, any session, window or request. A packaged
 * Drashti given a refused Chromium switch (launch-policy.ts) says so and exits here. It imports nothing that
 * starts anything.
 */
// B10(b): first of all, packaged or not, before Chromium reads it: no TLS key log, and nothing started from here
// inherits SSLKEYLOGFILE (launch-policy.ts).
dropKeyLogFile(process.env);
enforceLaunchPolicy({
  has: (name) => app.commandLine.hasSwitch(name),
  packaged: packaged(),
  diagnostics: sw('DRASHTI_DIAGNOSTICS') === '1',
  selfTest: sw('DRASHTI_SELFTEST') !== undefined,
  write: (line) => {
    try {
      // Written at once, as the start ends next (a start from the icon has no stdout: nothing to say it on).
      writeSync(1, line);
    } catch {
      // No stdout.
    }
  },
  showErrorBox: (title, text) => {
    // Safe before ready (Electron's documentation): the start has no window to show it in.
    dialog.showErrorBox(title, text);
  },
  exit: (code) => {
    app.exit(code);
  },
});
