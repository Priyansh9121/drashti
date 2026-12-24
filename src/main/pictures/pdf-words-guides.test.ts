import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, it } from 'vitest';

it('explains that a PDF is changed line by line, bundled script fonts and ready-page Find in both guides', () => {
  for (const file of ['operator-guide.md', 'admin-guide.md']) {
    const words = readFileSync(join(process.cwd(), 'docs', file), 'utf8');
    expect(words).toContain('Each printed line is a line of its own');
    expect(words).toContain('Write it anew');
    expect(words).toContain('Noto Sans Gujarati');
    expect(words).toContain('Noto Sans Devanagari');
    expect(words).toContain('ready PDF pages');
    expect(words).toContain('Replace all');
    expect(words).toContain('one Undo step');
  }
});
