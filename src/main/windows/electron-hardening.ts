import type { App, Session } from 'electron';
import { applySessionSecurity } from './security';

/** The sessions whose downloads their own handler decides: the display copies' alone (pictures/display-blob-file.ts). */
const decidingOwnDownloads = new WeakSet<Session>();

/**
 * Let this session's own will-download handler decide its downloads instead of the refusal every session starts with
 * (security ELEC-4). Only for a handler that itself refuses every download but the one Main asked for.
 */
export function decidesItsOwnDownloads(session: Session): void {
  decidingOwnDownloads.add(session);
}

/** Install fail-closed defaults before any page or session is created. */
export function installElectronHardening(app: Pick<App, 'on'>): void {
  app.on('session-created', (session) => {
    applySessionSecurity(session);
    session.setDevicePermissionHandler(() => false);
    session.setDisplayMediaRequestHandler((_request, callback) => {
      callback({});
    });
    // A download nobody asked for is refused, never left to Electron's Save dialog (security ELEC-4).
    session.on('will-download', (event) => {
      if (!decidingOwnDownloads.has(session)) event.preventDefault();
    });
  });
}
