import type * as NodeFs from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';

/*
 * ELEC-3 (alpha.27, rmaudit F4): what the guard itself gives the policy. launch-policy.test.ts pins the policy;
 * this starts the real launch-guard.ts, with Electron, the switches and stdout faked, so a guard that read
 * diagnostics, packaged or the self-test wrongly, or wrote elsewhere, fails here.
 */

interface Start {
  packaged: boolean;
  env: Record<string, string | undefined>;
  switches: string[];
  did: string[];
}
const start = vi.hoisted((): Start => ({ packaged: true, env: {}, switches: [], did: [] }));

vi.mock('electron', () => ({
  app: {
    commandLine: { hasSwitch: (name: string) => start.switches.includes(name) },
    exit: (code: number) => start.did.push(`exit ${String(code)}`),
  },
  dialog: { showErrorBox: (title: string) => start.did.push(`box ${title}`) },
}));
vi.mock('./switches', () => ({
  packaged: () => start.packaged,
  sw: (name: string) => start.env[name],
}));
vi.mock('node:fs', async (importOriginal) => ({
  ...(await importOriginal<typeof NodeFs>()),
  writeSync: (fd: number, line: string) => {
    start.did.push(`write ${String(fd)} ${line}`);
    return line.length;
  },
}));

/** Start the guard as index.ts's first import does, and give what it did. */
async function guard(over: Partial<Omit<Start, 'did'>>): Promise<string[]> {
  Object.assign(start, { packaged: true, env: {}, switches: [] }, over, { did: [] });
  vi.resetModules();
  await import('./launch-guard');
  return start.did;
}

const REFUSED = (names: string) => [
  `write 1 DRASHTI_REFUSED_SWITCHES ${names}\n`,
  'box Drashti did not start',
  'exit 78',
];

beforeEach(() => {
  start.did = [];
});

describe('ELEC-3: the guard reads its own inputs', () => {
  it('refuses the network log and the GPU sandbox switch unless DRASHTI_DIAGNOSTICS is exactly 1', async () => {
    const switches = ['log-net-log', 'disable-gpu-sandbox'];
    expect(await guard({ switches })).toEqual(REFUSED('log-net-log,disable-gpu-sandbox'));
    expect(await guard({ switches, env: { DRASHTI_DIAGNOSTICS: '0' } })).toEqual(
      REFUSED('log-net-log,disable-gpu-sandbox'),
    );
    expect(await guard({ switches, env: { DRASHTI_DIAGNOSTICS: '1' } })).toEqual([]);
  });

  it('refuses only when packaged', async () => {
    expect(await guard({ switches: ['remote-debugging-port'] })).toEqual(REFUSED('remote-debugging-port'));
    expect(await guard({ switches: ['remote-debugging-port'], packaged: false })).toEqual([]);
  });

  it('writes the line on stdout and exits, with no box, in a self-test', async () => {
    expect(await guard({ switches: ['remote-debugging-port'], env: { DRASHTI_SELFTEST: 'ffmpeg' } })).toEqual(
      ['write 1 DRASHTI_REFUSED_SWITCHES remote-debugging-port\n', 'exit 78'],
    );
  });

  it('does nothing at all for a normal packaged start', async () => {
    expect(await guard({ switches: ['disable-gpu', 'lang'] })).toEqual([]);
  });
});
