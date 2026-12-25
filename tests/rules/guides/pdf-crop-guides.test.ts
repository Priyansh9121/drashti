import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, it } from 'vitest';
for (const name of ['operator-guide', 'admin-guide'])
  it(`${name} explains page cropping and original content`, () => {
    const guide = readFileSync(resolve('docs', `${name}.md`), 'utf8');
    expect(guide).toContain('**Cut edges…**');
    for (const choice of ['This page', 'Every page', 'Pages 1, 3, 5 …', 'Pages 2, 4, 6 …'])
      expect(guide).toContain(`**${choice}**`);
    expect(guide).toContain('CropBox');
  });
