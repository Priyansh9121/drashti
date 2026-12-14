import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import {
  lowerThirdInputSchema,
  shownLines,
  type LowerThird,
  type LowerThirdInput,
} from '../../src/shared/lower-thirds';
import {
  importAndGetIds,
  outputPage,
  outputReady,
  setUpScreen,
  windowShowing,
  type PageGlobals,
} from './helpers';
import { makeTestImage } from './test-media';
import { launchQaApp, setMode } from './ui29-arrangement-helpers';
import { sizeOperatorWindow } from './window-size';
import baseline from './ui29-lt-legacy-baseline.json';
import oracle from './ui29-lt-retier-oracle.json';

function selected<T extends string>(variable: string, values: readonly T[]): T[] {
  const raw = process.env[variable];
  if (raw === undefined) return [...values];
  const list = raw.split(',');
  assert(
    list.length > 0 &&
      new Set(list).size === list.length &&
      list.every((value) => values.includes(value as T)),
    `Invalid ${variable}`,
  );
  return list as T[];
}
const ids = selected(
  'UI29_LT_COMPAT_IDS',
  baseline.rows.map((row) => row.id),
);
const languages = selected('UI29_LT_COMPAT_LANGUAGES', ['en', 'gu'] as const);
const sizes = selected('UI29_LT_COMPAT_SIZES', ['1024x645', '1280x720'] as const);
const chunks = Array.from({ length: Math.ceil(ids.length / 3) }, (_, i) => ids.slice(i * 3, i * 3 + 3));

test.beforeAll(() => {
  const candidate = process.env['UI29_LT_COMPAT_CANDIDATE'];
  assert(
    candidate && /^[0-9a-f]{40}$/u.test(candidate),
    'Pin the allocated assembled candidate before any App launch',
  );
  assert.equal(execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(), candidate);
  assert.equal(
    execFileSync('git', ['status', '--porcelain', '--untracked-files=all'], { encoding: 'utf8' }).trim(),
    '',
    'Allocated source must be clean and committed, including untracked implementation/tests',
  );
  assert(
    process.env['UI29_LT_COMPAT_IDS'] !== undefined || process.env['UI29_LT_COMPAT_FULL'] === '1',
    'Select a small allocated chunk explicitly; FULL is selection, not resource approval',
  );
  assert.equal(
    process.env['DRASHTI_WINDOWED_OUTPUTS'],
    '1',
    'The allocation must include the real windowed hall output',
  );
});

const save = (win: Page, input: LowerThirdInput) =>
  win.evaluate(async (value) => {
    const result = await (globalThis as PageGlobals).drashti.lowerThirds.save(null, value);
    if (!result.ok) throw new Error(result.message);
    return result.id;
  }, input);

for (const size of sizes)
  for (const language of languages)
    for (const chunk of chunks) {
      test(`saved108 ${size}/${language}/${chunk.join('+')}`, async ({ browserName: _browserName }, info) => {
        const profile = mkdtempSync(join(tmpdir(), 'ui29-lt-saved-'));
        const fixtureDirectory = mkdtempSync(join(tmpdir(), 'ui29-lt-user-picture-'));
        const first = await launchQaApp(info, profile, { seedPlaceholders: false });
        const saved: { template: string; id: string; input: LowerThirdInput }[] = [];
        try {
          await setMode(first.win, 'pro');
          // A private flat square created as test content; this never captures an app/display or supplies baked art.
          const picture = await makeTestImage(
            first.win,
            join(fixtureDirectory, 'Placeholder user picture.png'),
            { width: 32, height: 32, color: '#737373' },
          );
          const [media] = await importAndGetIds(first.win, [picture]);
          assert(media, 'Real private user picture must import through the native library');
          for (const template of chunk) {
            const original = baseline.rows.find((row) => row.id === template);
            assert(original);
            const input = lowerThirdInputSchema.parse(original.savedInput);
            saved.push({ template, id: await save(first.win, input), input });
            const user = lowerThirdInputSchema.parse({
              ...input,
              lines:
                language === 'gu'
                  ? ['મારા સાચવેલ શબ્દો', 'સાચવેલ ભૂમિકા', 'ત્રીજી સાચવેલ પંક્તિ']
                  : ['Saved user name28', 'Saved user role28', 'Saved user line28'],
              logo: { media, fit: 'contain' },
              seconds: 37,
              outAnimation: input.animation,
            });
            saved.push({ template, id: await save(first.win, user), input: user });
          }
        } finally {
          await first.app.close();
        }

        // Reopen the SAME real database/profile. No in-memory stand-in, DB repair, deletion or reset is used.
        const second = await launchQaApp(info, profile, { seedPlaceholders: false });
        try {
          await setMode(second.win, 'pro');
          const [width, height] = size.split('x').map(Number);
          assert(width && height);
          await sizeOperatorWindow(second.app, second.win, { width, height });
          const listed: LowerThird[] = await second.win.evaluate(() =>
            (globalThis as PageGlobals).drashti.lowerThirds.list(),
          );
          for (const row of saved)
            expect(
              listed.find((item) => item.id === row.id),
              row.template,
            ).toEqual({ id: row.id, ...row.input });
          await setUpScreen(second.win, 'Placeholder QA hall', 0);
          const out = await outputPage(second.app);
          await outputReady(out);
          const drawn = out.getByTestId('lower-third-layer');
          for (const row of saved) {
            expect(
              await second.win.evaluate(
                (id) => (globalThis as PageGlobals).drashti.lowerThirds.show(id),
                row.id,
              ),
            ).toMatchObject({ ok: true });
            await expect(drawn).toHaveAttribute('data-lt-id', row.id);
            await expect(drawn).toHaveAttribute('data-lt-phase', 'still');
            await expect(drawn).toHaveAttribute('data-lt-style', row.input.look.style ?? 'box');
            await expect(drawn).toHaveAttribute('data-lt-motion', row.input.look.motion ?? 'none');
            await expect(drawn).toHaveAttribute('data-lt-font', row.input.look.font);
            expect(await drawn.locator('[data-lt-line]').allTextContents()).toEqual(
              shownLines(row.input.lines),
            );
            const logo = drawn.locator('[data-lt-logo] img');
            if (row.input.logo) {
              await expect(logo).toHaveCount(1);
              const shown = new URL((await logo.getAttribute('src')) ?? 'about:blank');
              expect([shown.protocol, shown.hostname, shown.pathname]).toEqual([
                'drashti-media:',
                'media',
                `/${row.input.logo.media}`,
              ]);
              await expect
                .poll(() => logo.evaluate((image) => (image as HTMLImageElement).naturalWidth))
                .toBeGreaterThan(0);
            } else await expect(logo).toHaveCount(0);
            expect(
              await second.win.evaluate(() => (globalThis as PageGlobals).drashti.lowerThirds.hide()),
            ).toMatchObject({ ok: true });
            await expect(drawn).toHaveCount(0);
          }
          expect(
            await second.win.evaluate(() => (globalThis as PageGlobals).drashti.lowerThirds.studio(null)),
          ).toMatchObject({ ok: true });
          const studio = await windowShowing(
            second.app,
            (page) => page.url().includes('lower-thirds.html'),
            'native Lower Thirds studio',
          );
          await expect(studio.getByTestId('lt-studio')).toBeVisible();
          await studio.getByTestId('studio-templates').click();
          const picker = studio.getByRole('dialog', { name: 'Lower third templates' });
          for (const id of chunk) {
            const original = baseline.rows.find((row) => row.id === id);
            const tier = oracle.rows.find((row) => row.id === id)?.newTier;
            assert(original && tier);
            await picker.getByRole('searchbox', { name: 'Find a template' }).fill('');
            await picker
              .getByRole('button', {
                name: tier === 'standard' ? 'Standard' : tier === 'pro' ? 'Pro' : 'Max',
                exact: true,
              })
              .click();
            const tile = picker.locator(`[data-testid="studio-template"][data-template="${id}"]`);
            await expect(tile).toHaveCount(1);
            await expect(tile).toHaveAttribute('data-tier', tier);
            await picker.getByRole('button', { name: 'All templates', exact: true }).click();
            await picker.getByRole('searchbox', { name: 'Find a template' }).fill(`${tier} ${original.name}`);
            await expect(tile).toHaveCount(1);
          }
          await info.attach('saved108-native-roundtrip.json', {
            body: Buffer.from(
              JSON.stringify(
                { candidate: process.env['UI29_LT_COMPAT_CANDIDATE'], profile, language, size, saved },
                null,
                2,
              ),
            ),
            contentType: 'application/json',
          });
        } finally {
          await second.app.close();
        }
      });
    }
