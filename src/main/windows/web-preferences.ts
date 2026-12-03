import { join } from 'node:path';
import { packaged } from '../switches';

export const preloadPath = (): string => join(__dirname, '../preload/index.js');

/**
 * webPreferences shared by every window: isolated, sandboxed, no Node; and no Developer Tools in a packaged Drashti
 * (the owner's item 9, ELEC1-A), whatever opens them. A development run keeps them.
 */
export function secureWebPreferences(): Electron.WebPreferences {
  return {
    preload: preloadPath(),
    contextIsolation: true,
    nodeIntegration: false,
    nodeIntegrationInWorker: false,
    nodeIntegrationInSubFrames: false,
    sandbox: true,
    webSecurity: true,
    allowRunningInsecureContent: false,
    webviewTag: false,
    spellcheck: false,
    devTools: !packaged(),
  };
}
