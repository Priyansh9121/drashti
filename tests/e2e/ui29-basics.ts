import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { expect, type ElectronApplication, type Page, type TestInfo } from '@playwright/test';
import { z } from 'zod';
import { chooseMenuItem, importAndGetIds, type PageGlobals } from './helpers';
import { makeTestTone } from './test-media';
import { settled } from './a11y';
import { assertHeaderNameDateClear, openRegionTool } from './ui29-tool-regions';
import { launchQaApp, setMode, sizeQaWindow } from './ui29-arrangement-helpers';
import {
  BASICS_ARRANGEMENTS,
  BASICS_CORES,
  basicsFaults,
  basicsKey,
  type BasicsCell,
  type BasicsCheck,
} from './ui29-basics-contract';
import { basicsNativeMetric, measureBasicsDom, measureBasicsFocus } from './ui29-basics-dom';
import { startBasicsLayoutWatch, waitBasicsTokens } from './ui29-basics-motion';

/** Reuse the actual palette/mode/fixture routes in allocated probes; never create a second App or seed protocol. */
export { chooseBasicsCell as chooseBasicsCellForQa, runStep as runBasicsStepForQa };

const hash = z.string().regex(/^[0-9a-f]{64}$/u);
const sha = z.string().regex(/^[0-9a-f]{40}$/u);
const selector = z.string().min(1);
const tool = z.enum([
  'audio',
  'stage',
  'messages',
  'chat',
  'timers',
  'lower-thirds',
  'video-inputs',
  'qr-code',
  'midi',
  'osc',
]);
const text = z
  .object({ en: z.string().regex(/[A-Za-z]/u), gu: z.string().regex(/[\u0a85-\u0ab9]/u) })
  .strict();
const step = z.discriminatedUnion('action', [
  z.object({ action: z.literal('click'), selector }).strict(),
  z.object({ action: z.literal('hover'), selector }).strict(),
  z.object({ action: z.literal('press'), selector, key: z.string().min(1) }).strict(),
  z.object({ action: z.literal('fill'), selector, text }).strict(),
  z.object({ action: z.literal('visible'), selector }).strict(),
  z.object({ action: z.literal('count'), selector, count: z.number().int().nonnegative() }).strict(),
  z.object({ action: z.literal('attribute'), selector, name: z.string().min(1), value: z.string() }).strict(),
  z.object({ action: z.literal('menu'), id: z.string().min(1) }).strict(),
  z.object({ action: z.literal('open-tool'), id: tool }).strict(),
  z.object({ action: z.literal('seed-sound') }).strict(),
]);
const scenario = z
  .object({
    id: z.string().min(1),
    mode: z.enum(['pro', 'simple']),
    roots: z.array(selector).min(1),
    proSetup: z.array(step).default([]),
    prepare: z.array(step),
    /** Actual editable controls only; a builder supplies safe native-field fixtures, never alternate UI. */
    fields: z.array(z.object({ selector, text }).strict()),
    languageEvidence: z.array(selector).min(1),
    interactions: z
      .array(
        z
          .object({
            steps: z.array(step).min(1),
            settleTokens: z.array(z.string().regex(/^--(?:dur|delay|stagger)-[a-z-]+$/u)).min(1),
          })
          .strict(),
      )
      .min(1),
    alignment: z.array(
      z
        .object({
          kind: z.enum([
            'label-left',
            'label-gap',
            'row-top',
            'row-height',
            'equal-gap',
            'header-height',
            'column-edge',
          ]),
          selectors: z.array(selector).min(2),
          edge: z.enum(['left', 'top', 'width', 'height', 'gap']),
        })
        .strict(),
    ),
  })
  .strict();
const handoffSchema = z
  .object({
    version: z.literal(1),
    candidate: sha,
    catalogues: z
      .array(
        z
          .object({
            arrangement: z.enum(BASICS_ARRANGEMENTS),
            file: z.string().min(1),
            sha256: hash,
            checkerReceipt: z
              .object({ file: z.string().min(1), sha256: hash, fullRulesPassed: z.literal(true) })
              .strict(),
          })
          .strict(),
      )
      .min(1),
    scopes: z.record(
      z.string().min(1),
      z
        .object({
          source: sha,
          touchedFiles: z.array(z.string().min(1)).min(1),
          scenarios: z.array(scenario).min(1),
        })
        .strict(),
    ),
  })
  .strict();
type Scenario = z.infer<typeof scenario>;
type Step = z.infer<typeof step>;
export type BasicsRun = z.infer<typeof handoffSchema> & {
  samples: { arrangement: string; id: string; base: 'dark' | 'light'; tokens: Record<string, string> }[];
  scrollbars: 'native' | 'classic11';
};
const checksum = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');

/** No palette math, default promotion, receipt synthesis, borrowed catalogue or fake bridge. */
export function readBasicsRun(file = process.env['UI29_BASICS_HANDOFF']): BasicsRun {
  const scrollbars = process.env['UI29_BASICS_SCROLLBARS'] ?? 'native';
  assert(scrollbars === 'native' || scrollbars === 'classic11', 'Unknown actual basics scrollbar mode');
  assert(
    file,
    'UI29_BASICS_HANDOFF must pin the mounted candidate, own checked catalogues and reviewed real-App scenarios',
  );
  const root = dirname(resolve(file));
  const handoff = handoffSchema.parse(JSON.parse(readFileSync(file, 'utf8')) as unknown);
  execFileSync('git', ['merge-base', '--is-ancestor', handoff.candidate, 'HEAD'], { stdio: 'pipe' });
  assert.equal(
    new Set(handoff.catalogues.map((c) => c.arrangement)).size,
    handoff.catalogues.length,
    'duplicate basics catalogue',
  );
  const samples: BasicsRun['samples'] = [];
  for (const source of handoff.catalogues) {
    const bytes = readFileSync(resolve(root, source.file));
    assert.equal(checksum(bytes), source.sha256, 'actual own catalogue bytes changed');
    assert.equal(
      checksum(readFileSync(resolve(root, source.checkerReceipt.file))),
      source.checkerReceipt.sha256,
      'sole checker receipt bytes changed',
    );
    const data = z
      .looseObject({
        arrangement: z.literal(source.arrangement),
        combinations: z.array(
          z.looseObject({
            arrangement: z.literal(source.arrangement),
            id: z.string(),
            base: z.enum(['dark', 'light']),
            tokens: z.record(z.string(), z.string().regex(/^#[0-9a-f]{6}$/iu)),
          }),
        ),
      })
      .parse(JSON.parse(bytes.toString('utf8')) as unknown);
    for (const core of BASICS_CORES) {
      const entries = data.combinations.filter((entry) => entry.id === core);
      assert.equal(entries.length, 1, `${source.arrangement}: exactly one own ${core} required`);
      const entry = entries[0];
      assert(entry);
      assert(
        Object.keys(entry.tokens).some((key) => key.startsWith('--zone-')),
        'actual zone tokens required',
      );
      samples.push(entry);
    }
  }
  for (const [id, scope] of Object.entries(handoff.scopes)) {
    execFileSync('git', ['merge-base', '--is-ancestor', scope.source, handoff.candidate], { stdio: 'pipe' });
    execFileSync('git', ['diff', '--quiet', scope.source, '--', ...scope.touchedFiles], { stdio: 'pipe' });
    for (const path of scope.touchedFiles)
      execFileSync('git', ['cat-file', '-e', `${scope.source}:${path}`], { stdio: 'pipe' });
    assert.equal(
      new Set(scope.scenarios.map((s) => `${s.mode}/${s.id}`)).size,
      scope.scenarios.length,
      `${id}: duplicate scenario`,
    );
    for (const mode of ['pro', 'simple'])
      assert(
        scope.scenarios.some((s) => s.mode === mode),
        `${id}: missing original ${mode} scope or guard scenario`,
      );
  }
  return { ...handoff, samples, scrollbars };
}

async function chooseBasicsCell(app: ElectronApplication, win: Page, run: BasicsRun, cell: BasicsCell) {
  await setMode(win, 'pro');
  await chooseMenuItem(app, 'appearance-window');
  const dialog = win.getByTestId('appearance-dialog');
  await expect(dialog).toBeVisible();
  const arrangement = dialog.getByTestId(`arrangement-choice-${cell.arrangement}`);
  await arrangement.click();
  await expect(arrangement).toHaveAttribute('aria-checked', 'true');
  const sample = run.samples.find((s) => s.arrangement === cell.arrangement && s.id === cell.core);
  assert(sample, `${cell.arrangement}/${cell.core}: current full-pass own catalogue required`);
  const card = dialog.locator(`[data-testid="appearance-choice"][data-choice="${cell.core}"]`);
  await card.click();
  await expect(card).toHaveAttribute('aria-checked', 'true');
  await dialog.getByRole('button', { name: 'Close', exact: true }).click();
  await expect(dialog).toHaveCount(0);
  await expect(win.getByTestId('arrangement-grid')).toHaveAttribute('data-arrangement', cell.arrangement);
  await expect(win.locator('html')).toHaveAttribute('data-base', sample.base);
  await expect
    .poll(
      () =>
        win.evaluate((tokens) => {
          const style = getComputedStyle(document.documentElement);
          return Object.entries(tokens).filter(
            ([key, value]) => style.getPropertyValue(key).trim().toLowerCase() !== value.toLowerCase(),
          );
        }, sample.tokens),
      { message: 'all actual own-core roles applied' },
    )
    .toEqual([]);
  expect(
    await win.evaluate(
      (motion) => (globalThis as PageGlobals).drashti.appearance.setMotion(motion),
      cell.motion,
    ),
  ).toEqual({ ok: true });
  await expect(win.locator('html')).toHaveAttribute('data-interface-motion', cell.motion);
  await setMode(win, cell.mode);
  const [width, height] = cell.size.split('x').map(Number);
  assert(width && height);
  await sizeQaWindow(app, win, { width, height });
}

async function runStep(
  win: Page,
  app: ElectronApplication,
  action: Step,
  cell: BasicsCell,
  userData: string,
) {
  switch (action.action) {
    case 'click':
      await win.locator(action.selector).click();
      break;
    case 'hover':
      await win.locator(action.selector).hover();
      break;
    case 'press':
      await win.locator(action.selector).press(action.key);
      break;
    case 'fill':
      await win.locator(action.selector).fill(action.text[cell.language]);
      break;
    case 'visible':
      await expect(win.locator(action.selector)).toBeVisible();
      break;
    case 'count':
      await expect(win.locator(action.selector)).toHaveCount(action.count);
      break;
    case 'attribute':
      await expect(win.locator(action.selector)).toHaveAttribute(action.name, action.value);
      break;
    case 'menu':
      await chooseMenuItem(app, action.id);
      break;
    case 'open-tool':
      await openRegionTool(win, action.id);
      break;
    case 'seed-sound': {
      const title = cell.language === 'gu' ? 'પરીક્ષણ સંગીત' : 'Placeholder music';
      const [id] = await importAndGetIds(win, [
        makeTestTone(join(userData, `${title}.wav`), { seconds: 30 }),
      ]);
      assert(id, 'actual private test tone import required');
      await win.evaluate(
        async ({ id, title }) => {
          const d = (globalThis as PageGlobals).drashti;
          const muted = await d.sound.setLevel('audio', 0);
          if (!muted.ok) throw new Error(muted.message);
          const created = await d.music.create(title);
          if (!created.ok || !created.id) throw new Error('Could not create private audio fixture');
          const added = await d.music.addTracks(created.id, [id], null);
          if (!added.ok) throw new Error(added.message);
          const played = await d.music.play(created.id);
          if (!played.ok) throw new Error(played.message);
          const paused = await d.engine.dispatch({ type: 'pauseMusic' });
          if (!paused.ok) throw new Error(paused.message);
        },
        { id, title },
      );
      break;
    }
  }
}

async function alignmentChecks(win: Page, groups: Scenario['alignment']): Promise<BasicsCheck[]> {
  const checks: BasicsCheck[] = [];
  for (const group of groups) {
    const boxes: { selector: string; box: { x: number; y: number; width: number; height: number } }[] = [];
    for (const selector of group.selectors) {
      const box = await win.locator(selector).boundingBox();
      assert(box, `required alignment member ${selector}`);
      boxes.push({ selector, box });
    }
    const values = boxes.map(({ selector, box }, i) => ({
      selector,
      value:
        group.edge === 'left'
          ? box.x
          : group.edge === 'top'
            ? box.y
            : group.edge === 'gap'
              ? box.x - (boxes[i - 1]?.box.x ?? box.x) - (boxes[i - 1]?.box.width ?? 0)
              : box[group.edge],
    }));
    const applicable = group.edge === 'gap' ? values.slice(1) : values;
    const first = applicable[0];
    assert(first, 'alignment group has no actual comparison');
    for (const value of applicable)
      checks.push({
        kind: group.kind,
        element: value.selector,
        actual: value.value,
        expected: first.value,
        detail: `reviewed actual ${group.edge} group`,
      });
  }
  return checks;
}

/** Builder API. Caller must use the actual mounted candidate and the same checked handoff. */
export async function sweepBasicsCell(run: BasicsRun, scope: string, cell: BasicsCell, info: TestInfo) {
  const owned = run.scopes[scope];
  assert(owned, `reviewed basics scope missing: ${scope}`);
  const scenarios = owned.scenarios.filter((s) => s.mode === cell.mode);
  assert(scenarios.length > 0, `no ${cell.mode} scenario for ${scope}`);
  const { app, win, userData } = await launchQaApp(info, undefined, {
    classicScrollbars: run.scrollbars === 'classic11',
  });
  const evidence: unknown[] = [];
  try {
    await chooseBasicsCell(app, win, run, cell);
    for (const scenario of scenarios) {
      if (scenario.proSetup.length > 0) {
        await setMode(win, 'pro');
        for (const action of scenario.proSetup) await runStep(win, app, action, cell, userData);
        await setMode(win, cell.mode);
      }
      for (const action of scenario.prepare) await runStep(win, app, action, cell, userData);
      const placeholders = new Map<string, number>();
      for (const field of scenario.fields) {
        const input = win.locator(field.selector);
        if (await input.getAttribute('placeholder')) {
          await input.fill('');
          const blank = await measureBasicsDom(win, scope, scenario.roots, run.scrollbars);
          const metric = await basicsNativeMetric(win, blank, field.selector);
          assert(metric, `${field.selector}: actual placeholder baseline unavailable`);
          placeholders.set(field.selector, metric.baseline);
        }
        await input.fill(field.text[cell.language]);
      }
      for (const selector of scenario.languageEvidence) {
        await expect(win.locator(selector)).toBeVisible();
        expect(
          await win
            .locator(selector)
            .evaluate(
              (node, roots) =>
                roots.some((root) =>
                  [...document.querySelectorAll(root)].some((element) => element.contains(node)),
                ),
              scenario.roots,
            ),
          'language evidence must be inside a measured actual root',
        ).toBe(true);
        const content = await win
          .locator(selector)
          .evaluate((node) =>
            node instanceof HTMLInputElement || node instanceof HTMLTextAreaElement
              ? node.value
              : node.textContent,
          );
        expect(content, `${cell.language}: real native fixture content required`).toMatch(
          cell.language === 'gu' ? /[\u0a85-\u0ab9]/u : /[A-Za-z]/u,
        );
      }
      await win.evaluate(async () => {
        await document.fonts.ready;
      });
      await settled(win);
      const measured = await measureBasicsDom(win, scope, scenario.roots, run.scrollbars);
      measured.observation.checks.push(...(await alignmentChecks(win, scenario.alignment)));
      for (const [selector, expected] of placeholders)
        measured.observation.checks.push({
          kind: 'placeholder-baseline',
          element: selector,
          actual: (await basicsNativeMetric(win, measured, selector))?.baseline ?? Number.NaN,
          expected,
        });
      for (const ellipse of measured.ellipses) {
        await win.locator(ellipse.selector).hover();
        if (!ellipse.nativeTitle) await expect(win.getByRole('tooltip')).toContainText(ellipse.text);
      }
      for (const interaction of scenario.interactions) {
        const watcher = await startBasicsLayoutWatch(win, scenario.roots);
        try {
          for (const action of interaction.steps) await runStep(win, app, action, cell, userData);
          await waitBasicsTokens(win, interaction.settleTokens);
        } finally {
          const layout = await watcher.stop();
          measured.observation.checks.push(...layout.checks);
          if (layout.frames < 2) measured.observation.unmeasured.push('no real interaction frame interval');
          measured.observation.unmeasured.push(
            ...layout.missing.map((selector) => `layout root missing: ${selector}`),
          );
        }
      }
      await measureBasicsFocus(win, measured);
      if (cell.mode === 'pro') await assertHeaderNameDateClear(win);
      const faults = basicsFaults(measured.observation);
      evidence.push({
        cell,
        scope,
        scenario: scenario.id,
        candidate: run.candidate,
        scrollbars: run.scrollbars,
        source: owned.source,
        touchedFiles: owned.touchedFiles,
        observation: measured.observation,
        scrollEvidence: measured.scrollEvidence,
        faults,
      });
      expect(
        faults,
        `${basicsKey(cell)}/${scope}/${scenario.id}: rule / element / actual / expected / off pixels`,
      ).toEqual([]);
      // Measure the final settled state as well; the tracker never converts missing JS motion counters to zero.
      await settled(win);
      const rest = await measureBasicsDom(win, scope, scenario.roots, run.scrollbars);
      const restFaults = basicsFaults(rest.observation);
      evidence.push({
        cell,
        scope,
        scenario: scenario.id,
        phase: 'rest',
        observation: rest.observation,
        scrollEvidence: rest.scrollEvidence,
        faults: restFaults,
      });
      expect(restFaults, `${basicsKey(cell)}/${scope}/${scenario.id}: final resting geometry`).toEqual([]);
    }
  } finally {
    await info.attach('basics-measurements.json', {
      body: JSON.stringify(evidence, null, 2),
      contentType: 'application/json',
    });
    await app.close();
  }
}
