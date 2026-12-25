import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseMarkdown, passagesOf } from '../../../src/shared/words/markdown';

/*
 * QA24-SCREENREC-1 (the owner's report): after an update, macOS can show Drashti turned on in a privacy list and still
 * refuse it. Drashti is signed ad hoc, so macOS ties each permission to the build that was allowed. The admin's guide
 * says what to do then, where it explains the Mac's permissions (section 4), for the two Drashti asks for: the camera
 * and the microphone. One short paragraph. (Screen Recording was a third until Show a Window…, the only thing that
 * asked for it, went after alpha.25: this is the rest of screen-recording-guide.test.ts.)
 */

const app = process.cwd();
const admin = passagesOf(parseMarkdown(readFileSync(join(app, 'docs', 'admin-guide.md'), 'utf8')));
/** Drashti's bundle id on a Mac, as the build gives it (electron-builder.yml), which tccutil names. */
const appId = /^appId: (\S+)$/mu.exec(readFileSync(join(app, 'electron-builder.yml'), 'utf8'))?.[1] ?? '';

describe('the admin’s guide on a Mac’s permissions after an update', () => {
  const said = admin.filter((p) => p.text.startsWith('Already on, but Drashti still asks'));

  it('says once, in section 4, what to do when Drashti shows turned on and is still refused', () => {
    expect(said).toHaveLength(1);
    expect(said[0]?.section).toBe('4. Screens, the stage and sound');
  });

  it('names the camera and the microphone and one Terminal line for them, and no longer Screen Recording', () => {
    const text = said[0]?.text ?? '';
    expect(text).toMatch(/\bMac\b/u);
    for (const name of ['Camera', 'Microphone']) expect(text).toContain(name);
    expect(text).not.toContain('Screen Recording');
    expect(text).not.toContain('ScreenCapture');
    // The Terminal line, by Drashti's own id, and the other permission's name with it.
    expect(appId).toBe('org.drashti.app');
    expect(text).toContain(`tccutil reset Camera ${appId}`);
    expect(text).toContain('(or Microphone in place of Camera)');
    // Short: one paragraph, not a section.
    expect(text.length).toBeLessThanOrEqual(900);
  });
});
