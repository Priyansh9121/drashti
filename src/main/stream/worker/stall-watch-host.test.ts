import { expect, it, vi } from 'vitest';
import type * as Os from 'node:os';
import { StallWatch, type HostSample } from './stall-watch';

vi.mock('node:os', async (original) => ({
  ...(await original<typeof Os>()),
  loadavg: () => [999, 0, 0],
  availableParallelism: () => 4,
  totalmem: () => 100,
  freemem: () => 25,
}));

it.each([
  ['win32', null],
  ['darwin', 999],
] as const)('%s default host sample preserves load1=%s', (platform, load1) => {
  const before = Object.getOwnPropertyDescriptor(process, 'platform');
  try {
    Object.defineProperty(process, 'platform', { value: platform, configurable: true });
    const watch = new StallWatch({ say: () => undefined, who: { home: '', user: null } });
    // Call the actual default host provider installed by the constructor, without injecting options.host.
    const host = Reflect.get(watch, 'host') as () => HostSample;
    expect(host()).toEqual({ load1, cores: 4, freeMemoryPct: 25 });
  } finally {
    if (before) Object.defineProperty(process, 'platform', before);
  }
});
