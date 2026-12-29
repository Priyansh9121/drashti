import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { keepSignInGround, readSignInGround, SIGN_IN_FILE } from './sign-in-ground';

let dir = '';
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'drashti-sign-in-'));
});
afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
});

describe('what stands behind the sign-in card', () => {
  it('is the Earth until the doors are chosen, and is kept beside the library, not in it', () => {
    expect(readSignInGround(dir)).toBe('earth');
    keepSignInGround(dir, 'doors');
    expect(readSignInGround(dir)).toBe('doors');
    expect(JSON.parse(readFileSync(join(dir, SIGN_IN_FILE), 'utf8'))).toEqual({ ground: 'doors' });
    keepSignInGround(dir, 'earth');
    expect(readSignInGround(dir)).toBe('earth');
  });

  it('is the Earth again for a file it cannot read, which never stops anybody from signing in', () => {
    for (const text of ['', '{', 'null', '[]', '{"ground":"../doors"}', '{"ground":1}']) {
      writeFileSync(join(dir, SIGN_IN_FILE), text);
      expect(readSignInGround(dir), text).toBe('earth');
    }
  });
});
