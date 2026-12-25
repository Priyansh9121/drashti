import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { hostname } from 'node:os';
import { win32 } from 'node:path';
import type { AccessComputer } from '../../shared/access/access-protocol';
import { cutText } from '../../shared/words/text';
import type { Switches } from '../app/switches';
import { windowsRoot } from '../system/helper-paths';
import { powershellEnv, powershellPath } from '../system/powershell';

/*
 * This computer as the access list knows it (Session 54, E1). Its computer id is the SHA-256 (hex) of
 * "drashti-access:" and the computer's own hardware id (a Mac's IOPlatformUUID, from ioreg; a Windows PC's
 * MachineGuid, from the registry: asked of reg.exe, or, on a PC whose policy refuses that program, of Windows
 * PowerShell, which reads the same one), worked out at each start and never kept as the proof: a data folder copied
 * to another computer gives another id there, so the list never lets that computer in by it. Tests only: a
 * pretend hardware id (DRASHTI_TEST_HARDWARE_ID), which a packaged Drashti never reads.
 */

export const COMPUTER_ID_PREFIX = 'drashti-access:';

/** A program run with its arguments: what it printed. */
export type RunFile = (file: string, args: string[]) => Promise<string>;

export const runFile: RunFile = (file, args) =>
  new Promise((resolve, reject) => {
    execFile(
      file,
      args,
      { timeout: 10_000, windowsHide: true, env: powershellEnv(), maxBuffer: 1024 * 1024 },
      (error, stdout) => {
        if (error) reject(new Error(error.message));
        else resolve(stdout);
      },
    );
  });

/** The computer id for a hardware id. */
export function computerIdOf(hardwareId: string): string {
  return createHash('sha256').update(`${COMPUTER_ID_PREFIX}${hardwareId}`, 'utf8').digest('hex');
}

const UUID = /^[0-9A-F]{8}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{4}-[0-9A-F]{12}$/u;

/** A Mac's IOPlatformUUID, from `ioreg -rd1 -c IOPlatformExpertDevice`. */
export function macHardwareId(ioreg: string): string | null {
  const id = /"IOPlatformUUID"\s*=\s*"([^"]+)"/u.exec(ioreg)?.[1]?.trim().toUpperCase();
  return id !== undefined && UUID.test(id) ? id : null;
}

/** A Windows PC's MachineGuid, from `reg query HKLM\SOFTWARE\Microsoft\Cryptography /v MachineGuid`. */
export function windowsHardwareId(reg: string): string | null {
  const id = /MachineGuid\s+REG_SZ\s+(\S+)/u.exec(reg)?.[1]?.trim().toUpperCase();
  return id !== undefined && UUID.test(id) ? id : null;
}

export type ComputerIdResult = { ok: true; id: string } | { ok: false; reason: string };

/** The two that read a Windows PC's MachineGuid, in turn: the second only where the first gave none. */
const windowsAsks = (systemRoot?: string): readonly (readonly [program: string, args: string[]])[] => [
  // The 64-bit registry's, whichever Drashti asks (MachineGuid is only there).
  [
    win32.join(windowsRoot(systemRoot), 'System32', 'reg.exe'),
    ['query', 'HKLM\\SOFTWARE\\Microsoft\\Cryptography', '/v', 'MachineGuid', '/reg:64'],
  ],
  [
    win32.normalize(powershellPath({ SystemRoot: systemRoot })),
    [
      '-NoProfile',
      '-NonInteractive',
      '-Command',
      "'MachineGuid REG_SZ ' + [Microsoft.Win32.Registry]::GetValue('HKEY_LOCAL_MACHINE\\SOFTWARE\\Microsoft\\Cryptography', 'MachineGuid', '')",
    ],
  ],
];

/**
 * This computer's id: from its hardware id, or (development and the tests only) the pretend one. A computer
 * whose hardware id cannot be read has none, and cannot be let in (the lock says so).
 */
export async function computerId(o: {
  platform: NodeJS.Platform;
  packaged: boolean;
  switches: Switches;
  run?: RunFile;
  /** Windows' own folder (%SystemRoot%), where reg.exe is. */
  systemRoot?: string;
}): Promise<ComputerIdResult> {
  const pretend = o.packaged ? undefined : o.switches('DRASHTI_TEST_HARDWARE_ID');
  if (pretend !== undefined && pretend.trim() !== '') return { ok: true, id: computerIdOf(pretend.trim()) };
  const run = o.run ?? runFile;
  try {
    if (o.platform === 'darwin') {
      const id = macHardwareId(await run('/usr/sbin/ioreg', ['-rd1', '-c', 'IOPlatformExpertDevice']));
      return id ? { ok: true, id: computerIdOf(id) } : { ok: false, reason: 'ioreg gave no IOPlatformUUID' };
    }
    if (o.platform === 'win32') {
      let reason = 'the registry gave no MachineGuid';
      for (const [program, args] of windowsAsks(o.systemRoot))
        try {
          const id = windowsHardwareId(await run(program, args));
          if (id) return { ok: true, id: computerIdOf(id) };
        } catch (error) {
          reason = error instanceof Error ? error.message : String(error);
        }
      return { ok: false, reason };
    }
    return { ok: false, reason: `no hardware id on ${o.platform}` };
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * The answer asked for while Chromium started (alpha.31), or, with none asked for or none in it, the question asked
 * now: Main held for longer than runFile's limit then loses an answer that had come, and the lock would say that it
 * cannot tell which computer this is.
 */
export async function earlyOrNow(
  early: Promise<ComputerIdResult> | null,
  ask: () => Promise<ComputerIdResult>,
): Promise<ComputerIdResult> {
  const said = await early;
  return said?.ok ? said : ask();
}

/** This computer's name as the Access List shows it: its host name, without ".local", at most 60 letters. */
export function computerName(name: string = hostname()): string {
  const clean = name.replace(/\.local$/iu, '').trim();
  return clean === '' ? 'This computer' : cutText(clean, 60);
}

/**
 * This computer, as each call to the list names it. `name`: the tests' placeholder name (DRASHTI_TEST_COMPUTER_NAME,
 * never when packaged), else this computer's host name.
 */
export function accessComputer(
  id: string,
  version: string,
  platform: NodeJS.Platform,
  name?: string,
): AccessComputer {
  return { id, name: name === undefined ? computerName() : computerName(name), version, platform };
}
