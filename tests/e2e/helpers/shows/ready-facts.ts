import type { ElectronApplication } from '@playwright/test';
import { type ReadyFacts, readyLines } from '../../../../src/shared/help/ready';

/** What Ready? finds where nothing needs a look; a test's computer has no projector. */
const good: ReadyFacts = {
  platform: 'darwin',
  screens: {
    others: 1,
    mirrored: false,
    switches: { audience: true, stage: true },
    outputs: [{ name: 'Main Hall', role: 'audience', state: 'showing', node: false }],
  },
  sound: { state: 'chosen', checked: true, chosen: 'Placeholder mixer', playerRunning: true },
  videoInput: { chosen: null, access: 'granted', seen: null },
  access: { phase: 'in', stopsInMs: null, endsInMs: null },
  playlist: { name: 'Placeholder sabha', problems: [] },
  power: { onBattery: false, keptAwake: true },
  focus: { quiet: true },
};

/** From now on Ready? finds that. */
export const allReady = (app: ElectronApplication): Promise<void> =>
  app.evaluate(({ ipcMain }, lines) => {
    ipcMain.removeHandler('ready:check');
    ipcMain.handle('ready:check', () => ({ at: Date.now(), lines, missingMediaIds: [] }));
  }, readyLines(good));
