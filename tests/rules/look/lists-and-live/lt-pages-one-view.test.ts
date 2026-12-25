import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * The phone's and the remote's pages draw a lower third with the hall's own code (the lead's ruling, 16 Dec: the band
 * floor and the cap on the moving backgrounds over it, render/lower-third/fit/legacy-motion-floor.test.tsx, hold there because they
 * share it): each draws Scene, and Scene draws LowerThirdView.
 */

const renderer = join(__dirname, '..', '..', '..', '..', 'src', 'renderer', 'src');
const source = (path: string) => readFileSync(join(renderer, path), 'utf8');

describe('the phone’s and the remote’s lower third', () => {
  it('is drawn through the same Scene and LowerThirdView as every screen', () => {
    for (const page of ['web/viewer/pages.tsx', 'web/remote/RemoteApp.tsx']) {
      expect(source(page), page).toContain("import { Scene } from '../../render/Scene';");
      expect(source(page), page).toMatch(/<Scene\b/u);
    }
    expect(source('render/Scene.tsx')).toContain(
      "import { LowerThirdView } from './lower-third/LowerThirdView';",
    );
    expect(source('render/Scene.tsx')).toMatch(/<LowerThirdView\b/u);
  });
});
