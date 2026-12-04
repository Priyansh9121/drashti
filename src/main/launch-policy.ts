/*
 * The Chromium switches a packaged Drashti will not start with (alpha.27, ELEC-3; reports/n-a27-switches.md).
 * Electron's fuses stop only Node's own (running as Node, NODE_OPTIONS, --inspect: electron-builder.yml).
 * These are Chromium's: they hand Drashti to other programs (remote debugging), to whoever sits on the network
 * path (certificate, proxy and DNS overrides), or weaken its isolation and run other code inside it. Only
 * whoever starts Drashti can give one, yet two reach past them: the debugging port takes any local program's
 * commands, and a certificate override any network's.
 *
 * Development and the tests are not packaged and keep them all (Playwright's own Electron launch adds
 * --remote-debugging-port=0 and --inspect=0). Nothing Drashti, its scripts, updater or guides start passes one.
 * Chromium's own parser decides (app.commandLine.hasSwitch, launch-guard.ts): its prefixes and case, not argv.
 */

/** Refused whenever a packaged Drashti is given one. */
export const REFUSED_SWITCHES: readonly string[] = [
  // Remote control.
  'remote-debugging-port',
  'remote-debugging-pipe',
  // Trust and routing: who Drashti's connections (access list, updates, links, YouTube) really reach.
  'ignore-certificate-errors',
  'ignore-certificate-errors-spki-list',
  'ssl-key-log-file',
  'proxy-server',
  'proxy-pac-url',
  'host-rules',
  'host-resolver-rules',
  // Isolation, and other programs or flags run inside Drashti.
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
 * Support's, allowed packaged only with DRASHTI_DIAGNOSTICS=1: a network log, and GPU crash triage. The GPU sandbox
 * off, or the GPU run inside the browser process (in-process-gpu), which is never sandboxed: the same sandbox gone.
 */
export const DIAGNOSTICS_SWITCHES: readonly string[] = [
  'log-net-log',
  'disable-gpu-sandbox',
  'in-process-gpu',
];

/** The refused switches this start was given (names, never values), in the lists' order; none unless packaged. */
export function refusedSwitches(
  has: (name: string) => boolean,
  packaged: boolean,
  diagnostics: boolean,
): string[] {
  if (!packaged) return [];
  return [...REFUSED_SWITCHES, ...(diagnostics ? [] : DIAGNOSTICS_SWITCHES)].filter((name) => has(name));
}

/** A configuration error (sysexits' EX_CONFIG): the start was refused before anything else ran. */
export const REFUSED_EXIT_CODE = 78;

/** The one line a refused start writes on stdout (a packaged check reads it): the switches' names only. */
export const refusedLine = (names: readonly string[]): string =>
  `DRASHTI_REFUSED_SWITCHES ${names.join(',')}\n`;

/** OWNER-CONFIRM (alpha.27): the box's title and words, drafted plainly; they may be reworded later. */
export const REFUSED_TITLE = 'Drashti did not start';
export const refusedText = (names: readonly string[]): string =>
  `Drashti was started with settings that make it unsafe (${names.map((name) => `--${name}`).join(', ')}). ` +
  'Start it normally from its own icon.';

/** What the guard needs from Electron and the process (launch-guard.ts gives the real ones). */
export interface LaunchGuard {
  has: (name: string) => boolean;
  packaged: boolean;
  diagnostics: boolean;
  /** A self-test is headless (CI): no box waits for a click. */
  selfTest: boolean;
  write: (line: string) => void;
  showErrorBox: (title: string, text: string) => void;
  exit: (code: number) => void;
}

/** Refuse this start, before anything else runs, when packaged and given a refused switch: what was refused. */
export function enforceLaunchPolicy(guard: LaunchGuard): string[] {
  const names = refusedSwitches(guard.has, guard.packaged, guard.diagnostics);
  if (names.length === 0) return names;
  guard.write(refusedLine(names));
  if (!guard.selfTest) guard.showErrorBox(REFUSED_TITLE, refusedText(names));
  guard.exit(REFUSED_EXIT_CODE);
  return names;
}

/**
 * B10(a) (alpha.27, owner item 15; q:3394, lead 16:1x): the start-up switches this start was given, for the
 * start line in the log: names only, never a value, never anything else given (a file to open, a path).
 */
export interface GivenSwitches {
  /** Each plain name once, in the order given. */
  names: string[];
  /** Switches whose names are not plain: counted, never written. */
  others: number;
}

/** A name the start line may write: ASCII letters, digits and '-', at most 64 (nothing that makes a line). */
const PLAIN_NAME = /^[A-Za-z0-9-]{1,64}$/u;

/**
 * The switches in a start's arguments (process.argv), as Chromium reads them: "--name" or "-name", and on
 * Windows "/name" too; what follows "=" is the value; a lone "--" ends them. The first argument (the program)
 * and anything not a switch are never read.
 */
export function givenSwitches(argv: readonly string[], platform: NodeJS.Platform): GivenSwitches {
  const given: GivenSwitches = { names: [], others: 0 };
  for (const arg of argv.slice(1)) {
    if (arg === '--') break;
    const prefix = prefixOf(arg, platform);
    if (prefix === 0 || arg.length === prefix) continue;
    const [name = ''] = arg.slice(prefix).split('=', 1);
    if (!PLAIN_NAME.test(name)) given.others += 1;
    else if (!given.names.includes(name)) given.names.push(name);
  }
  return given;
}

/** How long a switch's prefix is: "--", "-", and on Windows "/"; 0 for anything else. */
function prefixOf(arg: string, platform: NodeJS.Platform): number {
  if (arg.startsWith('--')) return 2;
  return arg.startsWith('-') || (platform === 'win32' && arg.startsWith('/')) ? 1 : 0;
}

/** The start line's end: each plain name, then how many others. */
export function startedWith({ names, others }: GivenSwitches): string {
  if (names.length === 0 && others === 0) return '; started with no switches';
  const counted = `${String(others)} other switch${others === 1 ? '' : 'es'}`;
  const named = names.map((name) => `--${name}`).join(', ');
  if (others === 0) return `; started with ${named}`;
  return `; started with ${names.length > 0 ? `${named} and ${counted}` : counted}`;
}

/**
 * B10(b) (alpha.27, owner item 15; lead 16:08 q:3395, 16:3x q:3578): the variable that has Chromium write every TLS
 * session's keys to the file it names, and a helper started from here (yt-dlp's Python) the same.
 */
export const KEY_LOG_VARIABLE = 'SSLKEYLOGFILE';

/** Whether this start was given it (the launch guard dropped it): the start line says so. */
let keyLogDropped = false;

/**
 * Drop SSLKEYLOGFILE from `env`: the launch guard's first act, on the process's own environment, before Chromium
 * reads it (its network service starts later), packaged or not, so no key log is written and nothing started from
 * here inherits it. Set or empty, it goes; its value is never read or kept. Whether it was there.
 */
export function dropKeyLogFile(env: NodeJS.ProcessEnv): boolean {
  if (!(KEY_LOG_VARIABLE in env)) return false;
  Reflect.deleteProperty(env, KEY_LOG_VARIABLE);
  keyLogDropped = true;
  return true;
}

/** The start line's note when the guard dropped SSLKEYLOGFILE: the variable's name only, never its value. */
export const keyLogNote = (): string => (keyLogDropped ? `; ${KEY_LOG_VARIABLE} ignored` : '');
