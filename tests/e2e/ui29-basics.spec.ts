import { test } from '@playwright/test';
import assert from 'node:assert/strict';
import { basicsCells, basicsFilter, basicsKey } from './ui29-basics-contract';
import { readBasicsRun, sweepBasicsCell, type BasicsRun } from './ui29-basics';

test.use({ screenshot: 'off', trace: 'off', video: 'off' });
const scopes = (process.env['UI29_BASICS_SCOPE'] ?? 'all').split(',').map((s) => s.trim());
assert(
  scopes.every(Boolean) && new Set(scopes).size === scopes.length,
  'nonempty distinct basics scopes required',
);
const cells = basicsCells(basicsFilter(process.env));
if (!process.argv.includes('--list')) {
  assert(process.env['UI29_BASICS_SCOPE'], 'Name the allocated touched scope explicitly');
  assert(
    cells.length < basicsCells().length || process.env['UI29_BASICS_FULL'] === '1',
    'Select an allocated chunk; a full sweep requires explicit UI29_BASICS_FULL=1',
  );
}
let run: BasicsRun;
test.beforeAll(() => {
  run = readBasicsRun();
});
for (const scope of scopes)
  for (const cell of cells)
    test(`${scope}/${basicsKey(cell)}: real-App basics`, async ({ browserName: _browserName }, info) => {
      await sweepBasicsCell(run, scope, cell, info);
    });
