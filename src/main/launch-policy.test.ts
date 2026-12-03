import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  DIAGNOSTICS_SWITCHES,
  enforceLaunchPolicy,
  type LaunchGuard,
  REFUSED_EXIT_CODE,
  REFUSED_SWITCHES,
  refusedLine,
  refusedSwitches,
  refusedText,
  REFUSED_TITLE,
} from './launch-policy';

/** The lead's ruling (alpha.27, reports/n-a27-switches.md §8): refused whenever packaged. */
const RULED_REFUSED = [
  'remote-debugging-port',
  'remote-debugging-pipe',
  'ignore-certificate-errors',
  'ignore-certificate-errors-spki-list',
  'ssl-key-log-file',
  'proxy-server',
  'proxy-pac-url',
  'host-rules',
  'host-resolver-rules',
  'no-sandbox',
  'single-process',
  'disable-site-isolation-trials',
  'disable-web-security',
  'renderer-cmd-prefix',
  'gpu-launcher',
  'utility-cmd-prefix',
  'browser-subprocess-path',
  'js-flags',
];
/**
 * Allowed packaged only with DRASHTI_DIAGNOSTICS=1. in-process-gpu (hardening S1) runs the GPU inside the browser
 * process, which is never sandboxed: the GPU sandbox gone, as disable-gpu-sandbox does.
 */
const RULED_DIAGNOSTICS = ['log-net-log', 'disable-gpu-sandbox', 'in-process-gpu'];
/** Never refused: graphics and logging fixes, routing and cache tuning, the checks' own switches. */
const ALLOWED = [
  'disable-gpu',
  'disable-gpu-compositing',
  'use-angle',
  'use-gl',
  'ignore-gpu-blocklist',
  'force_high_performance_gpu',
  'force-device-scale-factor',
  'force-color-profile',
  'enable-logging',
  'log-file',
  'v',
  'lang',
  'no-proxy-server',
  'proxy-bypass-list',
  'disable-http-cache',
  'enable-features',
  'drashti-relaunch-check',
  'inspect',
];

const given =
  (...names: string[]) =>
  (name: string) =>
    names.includes(name);

describe('ELEC-3: the Chromium switches a packaged Drashti refuses', () => {
  it('refuses every switch the ruling lists, and only those, when packaged', () => {
    for (const name of RULED_REFUSED) {
      expect(refusedSwitches(given(name), true, false), name).toEqual([name]);
      expect(refusedSwitches(given(name), true, true), `${name}, diagnostics on`).toEqual([name]);
    }
    expect([...REFUSED_SWITCHES].sort()).toEqual([...RULED_REFUSED].sort());
    expect([...DIAGNOSTICS_SWITCHES].sort()).toEqual([...RULED_DIAGNOSTICS].sort());
  });

  it('allows the network log and the GPU sandbox switch only with diagnostics on', () => {
    for (const name of RULED_DIAGNOSTICS) {
      expect(refusedSwitches(given(name), true, false), name).toEqual([name]);
      expect(refusedSwitches(given(name), true, true), name).toEqual([]);
    }
  });

  it('never refuses graphics, logging, routing or the checks’ own switches', () => {
    expect(refusedSwitches(given(...ALLOWED), true, false)).toEqual([]);
  });

  it('refuses nothing when not packaged: development and the tests (Playwright adds remote debugging itself)', () => {
    const all = given(...RULED_REFUSED, ...RULED_DIAGNOSTICS);
    expect(refusedSwitches(all, false, false)).toEqual([]);
    expect(refusedSwitches(given('remote-debugging-port', 'inspect'), false, false)).toEqual([]);
  });

  it('names every refused switch given, in the list’s order, and never a value', () => {
    const names = refusedSwitches(given('ignore-certificate-errors', 'remote-debugging-port'), true, false);
    expect(names).toEqual(['remote-debugging-port', 'ignore-certificate-errors']);
    expect(refusedLine(names)).toBe(
      'DRASHTI_REFUSED_SWITCHES remote-debugging-port,ignore-certificate-errors\n',
    );
    expect(refusedText(names)).toBe(
      'Drashti was started with settings that make it unsafe (--remote-debugging-port, ' +
        '--ignore-certificate-errors). Start it normally from its own icon.',
    );
  });
});

describe('ELEC-3: what a refused start does', () => {
  const run = (over: Partial<LaunchGuard>) => {
    const did: string[] = [];
    const refused = enforceLaunchPolicy({
      has: given('remote-debugging-port'),
      packaged: true,
      diagnostics: false,
      selfTest: false,
      write: (line) => did.push(`write ${line}`),
      showErrorBox: (title, text) => did.push(`box ${title}: ${text}`),
      exit: (code) => did.push(`exit ${String(code)}`),
      ...over,
    });
    return { refused, did };
  };

  it('writes the line, shows the box, then exits 78', () => {
    const { refused, did } = run({});
    expect(refused).toEqual(['remote-debugging-port']);
    expect(did).toEqual([
      'write DRASHTI_REFUSED_SWITCHES remote-debugging-port\n',
      `box ${REFUSED_TITLE}: ${refusedText(['remote-debugging-port'])}`,
      'exit 78',
    ]);
    expect(REFUSED_EXIT_CODE).toBe(78);
    // OWNER-CONFIRM (alpha.27): the box's title, word for word.
    expect(REFUSED_TITLE).toBe('Drashti did not start');
  });

  it('shows no box in a self-test (headless, as CI runs it), and still exits', () => {
    expect(run({ selfTest: true }).did).toEqual([
      'write DRASHTI_REFUSED_SWITCHES remote-debugging-port\n',
      'exit 78',
    ]);
  });

  it('does nothing at all when nothing is refused, or when not packaged', () => {
    expect(run({ has: given('disable-gpu') }).did).toEqual([]);
    expect(run({ packaged: false }).did).toEqual([]);
  });
});

describe('ELEC-3: the guard runs first', () => {
  const main = (file: string) => readFileSync(join(__dirname, file), 'utf8');

  it('is index.ts’s first import, so it runs before every other module’s own code', () => {
    const first = /^import\s.*$/mu.exec(main('index.ts'))?.[0];
    expect(first).toBe("import './launch-guard';");
  });

  it('asks Chromium’s own parser, exits through Electron, and imports nothing that starts anything', () => {
    const guard = main('launch-guard.ts');
    expect(guard).toContain('app.commandLine.hasSwitch(name)');
    expect(guard).toContain('app.exit(code)');
    expect(guard).not.toContain('process.argv');
    const imports = [...guard.matchAll(/^import .* from '([^']+)';$/gmu)].map((m) => m[1]);
    expect(imports).toEqual(['node:fs', 'electron', './launch-policy', './switches']);
  });

  it('the packaged proof starts each app with every prefix Chromium reads, and Windows’ own (hardening N2)', () => {
    const proof = readFileSync(join(__dirname, '..', '..', 'scripts', 'check-ffmpeg.mjs'), 'utf8');
    expect(proof).toContain("['--remote-debugging-port=0', '--ignore-certificate-errors']");
    expect(proof).toContain("['-remote-debugging-port=0', '-ignore-certificate-errors']");
    expect(proof).toContain(
      "process.platform === 'win32' ? [['/Remote-Debugging-Port=0', '/Ignore-Certificate-Errors']] : []",
    );
    expect(proof).toContain('for (const given of UNSAFE_FORMS)');
  });
});
