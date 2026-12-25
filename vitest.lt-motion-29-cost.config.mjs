import { defineConfig } from 'vitest/config';

/**
 * The lower-third motions' cost probe (SC-PERF; scripts/lt-motion-29-cost.mjs): one measuring run, never part of the
 * unit suite. Its file is not a *.test.ts, so only this list names it.
 */
export default defineConfig({
  test: {
    environment: 'node',
    pool: 'forks',
    include: ['src/shared/lower-thirds/motion/kit/frame-cost.run.ts'],
    fileParallelism: false,
    testTimeout: 600_000,
    // The table is the run's console output: the default reporter, which prints a passing test's logs (the minimal
    // one, picked for an agent's terminal, prints only a failing one's).
    reporters: ['default'],
    silent: false,
  },
});
