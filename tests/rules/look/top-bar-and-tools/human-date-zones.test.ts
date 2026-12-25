import { expect, it } from 'vitest';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import ts from 'typescript';
const source = readFileSync(
  resolve(__dirname, '../../../../src/renderer/src/ui/numbers/human-date.ts'),
  'utf8',
);
it('uses the computer zone in two fresh runtimes, not a fixed zone or24-hour interval', () => {
  const js = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS } }).outputText;
  const labels = ['Pacific/Honolulu', 'Asia/Kolkata'].map(
    (zone) =>
      JSON.parse(
        execFileSync(
          process.execPath,
          [
            '-e',
            `const exports={};new Function('exports',${JSON.stringify(js)})(exports);console.log(JSON.stringify(exports.humanDate30('2026-12-20T10:00:00Z',new Date('2026-12-20T20:00:00Z'))));`,
          ],
          { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1', TZ: zone }, encoding: 'utf8' },
        ),
      ) as { label: string },
  );
  expect(labels.map((v) => v.label)).toEqual(['Today', 'Yesterday']);
});
