import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';
import { unitTempEnv } from './scripts/temp-root.mjs';

/**
 * The speed tests time the main process's own work against a budget. They
 * run after every other unit test, one file at a time: each fills a library
 * of 5,000 presentations first, and a full run used to time one while the
 * other was filling its library on another worker (CI's runners have 2 to 4
 * cores). What they measure, and their budgets, are the same either way.
 */
// The colour sweep is CPU-heavy too: keep it out of the concurrent FFmpeg/filesystem tests.
// Its per-test timeout and every accent checked stay the same.
// The speed tests' own clock is checked here too: it compares the thread's CPU time over two short stretches of
// hashing, and beside the other workers the first stretch read 17.6 ms where the second, twice the work, read 20.9
// (gate run 46835193826, macos-latest; also once on the shared Mac at load average 20). Its check stays 1.4 times.
// scrub()'s worst-shaped lines are timed by their work too (X09 S1), away from the other workers.
// The fetch scripts' download rows run on the wall clock: a stand-in server sends a part every 50 ms against a 0.25 s
// limit with no bytes. Beside the other workers on a loaded Mac (load average 33 on 10 cores), the process stalled for
// more than that between two parts, so the first try ended and the second found the server done: a 404 (the full unit
// run on 787dd7a636, sc-unitfast), and once before its 20 s timeout. Its limits and every row stay the same.
// The lower-third motions' frame bound times each frame() against 2 ms, the least of its tries. Beside the other
// workers on a 4-vCPU Ubuntu runner, ribbon-wave's first Calm out from mid-loop (its carry works out 32 still frames)
// stayed over it through every pass (reh1 win-R03, Xeon 8370C), where the same tree passed on 20 other runners, the
// slower ones only after its later passes. Its bound and every frame it times stay the same.
const SERIAL_TESTS = [
  'src/main/db/library/library-list.test.ts',
  'src/main/db/library/search-budget.test.ts',
  'src/main/logs/log-scrub-speed.test.ts',
  'tests/rules/releasing/fetch-download.test.ts',
  'src/main/testing/processes/work-time.test.ts',
  'src/shared/appearance/colours/derive.test.ts',
  'src/shared/lower-thirds/motion/kit/frame-cost.test.ts',
];

/**
 * Unit tests that live beside the window tests. Four check the judges two window tests use (a wrong judge would pass
 * anything), three check all 108 lower thirds from before alpha.29 and the 48 made in it, and one that no lower third
 * reaches the old art of flowers and lamps. Until alpha.31 someone had to start them by hand.
 */
const BESIDE_THE_WINDOW_TESTS = [
  'tests/e2e/lower-thirds/drawn/lt-art-source.test.ts',
  'tests/e2e/lower-thirds/drawn/lt-lifecycle-source.test.ts',
  'tests/e2e/lower-thirds/lt-phone-source.test.ts',
  'tests/e2e/lower-thirds/lt-readability-source.test.ts',
  'tests/e2e/lower-thirds/drawn/lt-takeover-steps.test.ts',
  'tests/e2e/top-bar-and-tools/operator-budget.test.ts',
  'tests/e2e/top-bar-and-tools/operator-motion-guards.test.ts',
  'tests/e2e/top-bar-and-tools/operator-motion-press.test.ts',
];

/**
 * What draws a lower third, and what moves a hall message, are pieces of their own in the built pages
 * (render/later-piece.ts: loaded once a page has drawn). A unit test that draws one, or a Scene with one, has it at
 * once, as before: the view's one import of its loader is given lower-third-drawing-now.ts instead. The loaders' own
 * tests import the real ones.
 */
const PIECES = {
  'lower-third/LowerThirdView.tsx': 'lower-third-drawing-load',
  'slide/HallMessages.tsx': 'message-motion-load',
};
const PIECES_NOW = resolve('src/renderer/src/render/lower-third/lower-third-drawing-now.ts');
const piecesNow = {
  name: 'drashti-pieces-now',
  enforce: 'pre' as const,
  resolveId(source: string, importer: string | undefined) {
    const from = importer?.replaceAll('\\', '/');
    return Object.entries(PIECES).some(
      ([view, load]) => source === `./${load}` && from?.endsWith(`/render/${view}`),
    )
      ? PIECES_NOW
      : null;
  },
};

export default defineConfig({
  plugins: [piecesNow],
  test: {
    environment: 'node',
    pool: 'forks',
    // CI's runners stall now and then for several seconds (a Windows runner took 10 to 13 s over
    // tests that write to disk and take 2 s): 20 s, not the default 5, before a test counts as hung.
    // Budgets are checked by the tests that time things, never by this.
    testTimeout: 20_000,
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          include: ['src/**/*.test.{ts,tsx}', 'tests/rules/**/*.test.{ts,tsx}', ...BESIDE_THE_WINDOW_TESTS],
          exclude: SERIAL_TESTS,
          // Its temporary files in /dev/shm when the run found a tmpfs with room there (Linux only;
          // scripts/vitest-electron.mjs says which in its log). The speed project stays on disk.
          env: unitTempEnv(),
          // F9's folder sync, recorded and never on the disk (a full disk flush on a Mac, after each flushed save):
          // no unit row can see its effect. folder-sync.test.ts takes the real one (the lead's 20:57 ruling).
          setupFiles: ['src/main/testing/processes/unit-folder-sync.ts'],
          sequence: { groupOrder: 0 },
        },
      },
      {
        extends: true,
        test: {
          name: 'speed',
          include: SERIAL_TESTS,
          fileParallelism: false,
          sequence: { groupOrder: 1 },
        },
      },
    ],
  },
});
