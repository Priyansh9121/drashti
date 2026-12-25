import { ESLint } from 'eslint';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * The audience screens' drawing never imports the operator window's code (Sessions 31–36, ARCH-6):
 * render/ and output/ import only render/, output/, engine/, ui/, styles/ and src/shared. An import of an
 * operator folder planted in each is refused by ESLint (the repository's own config, as `pnpm lint`
 * does); the same import in the operator window's code is not; and the renderer's own bans (Electron,
 * Node) still hold there, as this rule's block replaces the renderer block's options for its files.
 */

const APP = join(__dirname, '..', '..', '..');
// One ESLint for the file, with the repository's own config, running only the rule read here, and parsing without the
// type service: no-restricted-imports reads the syntax alone. Building TypeScript's program for the planted file was
// nearly all of this file's time (11 to 20 s for the first lint under load, and a fresh ESLint at every call besides).
// Every rule's options, and every message read, are the same.
const eslint = new ESLint({
  cwd: APP,
  ruleFilter: ({ ruleId }) => ruleId === 'no-restricted-imports',
  overrideConfig: { languageOptions: { parserOptions: { projectService: false } } },
});

async function refused(file: string, line: string): Promise<string[]> {
  const [result] = await eslint.lintText(`${line}\nexport const planted = 1;\n`, {
    filePath: join(APP, file),
  });
  return (result?.messages ?? []).filter((m) => m.ruleId === 'no-restricted-imports').map((m) => m.message);
}

describe("the audience screens' imports (lint)", () => {
  it('refuses an operator folder in render/ and output/, and nowhere else', async () => {
    for (const file of ['src/renderer/src/render/Scene.tsx', 'src/renderer/src/output/main.tsx']) {
      for (const folder of ['operator', 'library', 'playlists', 'editor'])
        expect(await refused(file, `import '../${folder}/planted';`), `${folder} in ${file}`).not.toEqual([]);
      // What they may import.
      for (const allowed of [
        '../render/clock',
        '../ui/icons',
        '../engine/engine-store',
        '../../../shared/model',
      ])
        expect(await refused(file, `import '${allowed}';`), `${allowed} in ${file}`).toEqual([]);
      // The renderer's own bans still hold.
      expect(await refused(file, "import 'electron';")).not.toEqual([]);
      expect(await refused(file, "import 'node:fs';")).not.toEqual([]);
    }
    // A lower third's own movements are in render/ too; the operator window's motion/ is not, from any depth.
    const film = 'src/renderer/src/render/lower-third/films/FilmLowerThird.tsx';
    expect(await refused(film, "import '../motion/lt-motion-overlay-29';")).toEqual([]);
    expect(await refused(film, "import '../../../motion/planted';")).not.toEqual([]);
    // The operator window's code may import its own folders.
    expect(
      await refused('src/renderer/src/operator/live/LivePreview.tsx', "import '../library/planted';"),
    ).toEqual([]);
  }, 120_000);
});
