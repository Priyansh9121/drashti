import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * Every session refuses a download nobody asked for (security ELEC-4, windows/electron-hardening.ts).
 * decidesItsOwnDownloads lets one session's own will-download handler decide instead, and only the display copies'
 * handler refuses every download but the one Main asked for (pictures/display-blob-file.ts). So it is named only
 * where it is made and where the display copies use it (D15, gatekeeper27 row :287). A call through a name of
 * another's making (a wrapper, a re-export) is not seen by a scan of names.
 */

const main = join(__dirname, '..', '..', '..', 'src', 'main');

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sources(path);
    return /\.(ts|tsx|mjs|cjs)$/u.test(name) && !/\.test\.tsx?$/u.test(name) ? [path] : [];
  });
}

describe('the download opt-out (D15)', () => {
  it('is named only where it is made and by the display copies, which call it once', () => {
    const named: Record<string, number> = {};
    for (const path of sources(main)) {
      const times = readFileSync(path, 'utf8').match(/\bdecidesItsOwnDownloads\b/gu)?.length ?? 0;
      if (times > 0) named[relative(main, path).split(sep).join('/')] = times;
    }
    // Made (its export), and imported then called once.
    expect(named).toEqual({ 'windows/electron-hardening.ts': 1, 'pictures/display-blob-file.ts': 2 });
  });
});
