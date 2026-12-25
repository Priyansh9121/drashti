import { EventEmitter } from 'node:events';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FOLLOW } from '../../shared/appearance/colours/appearances';
import { APPROVED_APPEARANCES_30 } from '../../shared/appearance/colours/approved-appearance';
import saved from './appearance-ids-every-version.v1.json';
import { APPEARANCE_FILE } from './appearance-file';
import { type ComputerTheme, createConsoleAppearanceService } from './appearance-service';

/*
 * Every colour any version of Drashti ever listed, from the first with colours (alpha.7) to alpha.30, still opens: as one
 * of the owner's 55. The ids were read from each release's own git tag, not from anything the app still carries, so this
 * holds even where the app forgets an old colour. alpha.29's and alpha.30's 2,000 sets are in earlier-colours.test.ts.
 */

class Computer extends EventEmitter implements ComputerTheme {
  themeSource: 'system' | 'light' | 'dark' = 'system';
  constructor(public shouldUseDarkColors: boolean) {
    super();
  }
}

const NOW = new Set(APPROVED_APPEARANCES_30.map((a) => a.id));
const EVERY = Object.entries(saved.firstListed).flatMap(([version, ids]) =>
  ids.map((id) => [version, id] as const),
);

/** A data folder with this file in it, opened as Main opens it. */
function opened(file: Record<string, unknown>, dark: boolean) {
  const userData = mkdtempSync(join(tmpdir(), 'every-saved-colour-'));
  const text = JSON.stringify({ version: 1, motion: 'calm', own: [], ...file });
  writeFileSync(join(userData, APPEARANCE_FILE), text);
  const said: string[] = [];
  const service = createConsoleAppearanceService({ userData, say: (line) => said.push(line) });
  service.start(new Computer(dark));
  // Opening it writes nothing and sets nothing aside: a step back still finds its own choice.
  expect(readFileSync(join(userData, APPEARANCE_FILE), 'utf8')).toBe(text);
  expect(said).toEqual([]);
  return { choice: service.choice, shown: service.shown() };
}

describe('every colour a version of Drashti ever listed opens as one of the 55', () => {
  it('has them all: 84 by alpha.28 and alpha.30’s own 51, none twice', () => {
    expect(EVERY).toHaveLength(84 + 51);
    expect(new Set(EVERY.map(([, id]) => id)).size).toBe(EVERY.length);
  });

  it.each(EVERY)('%s’s %s, on a dark computer and a light one', (version, id) => {
    for (const dark of [true, false]) {
      const files = [
        // As it was kept until alpha.28, and as alpha.29 and alpha.30 kept it.
        ...(version === '1.0.0-alpha.30' ? [] : [{ choice: id }]),
        {
          choice: id,
          arrangement: 'console',
          colourState: { version: 1, selections: { console: { mode: 'chosen', id } } },
        },
      ];
      for (const file of files) {
        const { choice, shown } = opened(file, dark);
        expect(NOW).toContain(shown.id);
        // Kept as a choice of one of them, or this computer followed: never the old name.
        expect([...NOW, FOLLOW]).toContain(choice);
        if (choice === FOLLOW) expect(shown.base).toBe(dark ? 'dark' : 'light');
        else expect(shown.id).toBe(choice);
      }
    }
  });

  it('one of the 55 opens as itself', () => {
    for (const id of NOW)
      expect(
        opened(
          {
            choice: id,
            arrangement: 'console',
            colourState: { version: 1, selections: { console: { mode: 'chosen', id } } },
          },
          true,
        ),
      ).toMatchObject({ choice: id, shown: { id } });
  });
});
