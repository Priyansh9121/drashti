import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { onCiEpyc7763 } from '../../e2e/helpers/software-gl-crash-runner';

/*
 * CI's Windows runners on AMD EPYC 7763 (O75, the lead's ruling of 17 Dec 2026, class 2, on the owner's list): in the
 * runs that tell Drashti the chip is on over software WebGL, the screens' renderers crashed there and not on the other
 * processors (software-gl-crash-runner.ts has the counts). Those runs alone are not taken there; every other runner
 * keeps them.
 */

const EPYC_7763 = 'AMD EPYC 7763 64-Core Processor';

describe('CI’s EPYC 7763 Windows runners (O75)', () => {
  it('a Windows CI runner on EPYC 7763: yes', () => {
    expect(onCiEpyc7763('win32', EPYC_7763, 'true')).toBe(true);
  });

  it('the runners that passed them: no (EPYC 9V45, Intel 8573C)', () => {
    expect(onCiEpyc7763('win32', 'AMD EPYC 9V45 96-Core Processor', 'true')).toBe(false);
    expect(onCiEpyc7763('win32', 'INTEL(R) XEON(R) PLATINUM 8573C', 'true')).toBe(false);
  });

  it('never off CI, and never on another platform', () => {
    expect(onCiEpyc7763('win32', EPYC_7763, undefined)).toBe(false);
    expect(onCiEpyc7763('win32', EPYC_7763, '')).toBe(false);
    expect(onCiEpyc7763('darwin', EPYC_7763, 'true')).toBe(false);
    expect(onCiEpyc7763('linux', EPYC_7763, 'true')).toBe(false);
  });

  it('only flash-29’s screens, reworks :114, transitions-22 :548, stream-pictures :350, mid-crossfade-join :265 and lt-takeover-screen :573 call it, each before any app starts', () => {
    const callers: Record<string, RegExp> = {
      'flash/flash.ts':
        /async function screens\(setup: ScreenSetup = \{\}\) \{\n(?:\s*\/\/[^\n]*\n)*\s*skipOnCiEpyc7763\(/u,
      'transitions/transition-reworks.spec.ts': /\}, info\) => \{\n\s*skipOnCiEpyc7763\(/u,
      'transitions/transitions-22.spec.ts': /\}, info\) => \{\n\s*skipOnCiEpyc7763\(/u,
      'stream/stream-pictures.spec.ts': /\n\s*skipOnCiEpyc7763\([^)]*\);\n\s*test\.setTimeout\(180_000\);/u,
      'lower-thirds/drawn/lt-takeover-screen.spec.ts':
        /\n\s*skipOnCiEpyc7763\([^)]*\);\n\s*const motions = ltMotionIds29\(\);/u,
      'video/stream-mid-crossfade-join.spec.ts':
        /\n\s*skipOnCiEpyc7763\([^)]*\);\n\s*test\.setTimeout\(240_000\);\n\s*const \{ app \} = await launchApp/u,
    };
    for (const [file, first] of Object.entries(callers)) {
      const source = readFileSync(join(process.cwd(), 'tests/e2e', file), 'utf8');
      expect(source.match(/skipOnCiEpyc7763\(/gu)?.length, file).toBe(1);
      expect(first.test(source), file).toBe(true);
    }
  });
});
