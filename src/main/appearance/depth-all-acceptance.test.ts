import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { AppearanceService } from './appearance-service';

it('alpha.25 item2/49: named Black uses Depth while retaining its own palette', () => {
  const service = new AppearanceService({
    userData: mkdtempSync(join(tmpdir(), 'drashti-depth-all-red-')),
    say: () => undefined,
    startIn: 'black',
  });
  const now = service.now();
  expect(now.vars['--color-ink']).toBe(service.shown().colours.ink);
  expect(now).toMatchObject({ id: 'black', base: 'dark', depth: true });
});
