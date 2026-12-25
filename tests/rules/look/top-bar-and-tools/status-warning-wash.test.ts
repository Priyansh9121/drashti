import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { combinationAppearance } from '../../../../src/shared/appearance/combinations/combination-appearance.fixture';
import { parseDraftCatalogue } from '../../../../src/shared/appearance/combinations/draft-combination-schema';
import { contrastRatio } from '../../../../src/shared/words/contrast';

/*
 * A warning's words in the status cards stand on the warning's own wash (operator/notices/StatusBar.tsx). Those words
 * (warning-fg) are made for that wash: in a colour set they are the window's words, and the wash is the window's
 * surface. The cards stand in LIVE's column since alpha.29. A failed import's line drew them straight on its surface:
 * under 4.5:1 in 974 of the 2,000 sets (White, 1.16:1: operator-ui.spec.ts:175 on Windows), and a failed save's
 * line did the same. tests/e2e/keys-and-words/status-warning-words.spec.ts measures the import's line as the window draws it.
 */
const statusBar = () =>
  readFileSync(
    join(__dirname, '..', '..', '..', '..', 'src', 'renderer', 'src', 'operator', 'notices', 'StatusBar.tsx'),
    'utf8',
  );

describe("the status cards' warnings", () => {
  it('draw their words on the warning wash: a failed import, a failed save and every other card', () => {
    const source = statusBar();
    const bare = source
      .split('\n')
      .map((line, index) => ({ line, at: index + 1 }))
      .filter(({ line }) => line.includes('text-warning-fg') && !line.includes('bg-warning-bg'))
      // The calendar's mark on a festival day: a mark in the top bar or the library, not a status card's words.
      .filter(({ line }) => !line.includes("festivals ? 'text-warning-fg'"));
    expect(bare.map(({ line, at }) => `StatusBar.tsx:${String(at)}: ${line.trim()}`)).toEqual([]);
    expect(source).toMatch(
      /function WarningWords[\s\S]*?className="flex min-w-0 items-center gap-1\.5 rounded-sm bg-warning-bg px-1\.5 py-0\.5 text-warning-fg"/u,
    );
    expect(source).toMatch(
      /<WarningWords label="Problems">\s*<Truncate text=\{describeRun\(finished\)\} \/>/u,
    );
    expect(source).toMatch(
      /last\.state === 'failed' \? <WarningWords label="Problem">\{words\}<\/WarningWords> : words/u,
    );
  });

  it('read at 4.5:1 or more on that wash in every set of all twenty catalogues', () => {
    const dir = join(__dirname, '..', '..', '..', '..', 'src', 'shared', 'appearance', 'catalogues');
    const under: string[] = [];
    let sets = 0;
    for (const name of readdirSync(dir).filter((file) => file.endsWith('.json')))
      for (const entry of parseDraftCatalogue(JSON.parse(readFileSync(join(dir, name), 'utf8')) as unknown)
        .combinations) {
        const { colours } = combinationAppearance(entry);
        const ratio = contrastRatio(colours['warning-fg'], colours['warning-bg']);
        sets++;
        if (ratio < 4.5)
          under.push(
            `${name}/${entry.name}: ${colours['warning-fg']} on ${colours['warning-bg']} ${ratio.toFixed(2)}:1`,
          );
      }
    expect(under).toEqual([]);
    expect(sets).toBe(2000);
  });
});
