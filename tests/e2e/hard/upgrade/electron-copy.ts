import { createRequire } from 'node:module';
import { join } from 'node:path';

/**
 * The Electron the next start runs (a31's probes): a copy never used has nothing in macOS's own store of compiled
 * shaders. Playwright asks the electron package where it is once a run and keeps the answer, so that is forgotten here:
 * without it every start of a run used the first copy (23 Dec 2026).
 */
export function nextElectron(dist: string): void {
  process.env['ELECTRON_OVERRIDE_DIST_PATH'] = dist;
  const { cache } = createRequire(join(process.cwd(), 'package.json'));
  for (const file of Object.keys(cache))
    if (file.endsWith('/electron/index.js')) Reflect.deleteProperty(cache, file);
}
