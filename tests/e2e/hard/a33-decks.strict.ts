import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { type ElectronApplication, expect, type Page, test } from '@playwright/test';
import {
  editablePicture,
  editablePptxFixture,
  REL_NS,
  relationshipsXml,
  slideXml,
  wordsShape,
} from '../../../src/main/import/testing/editable-pptx-fixture';
import type { EngineCommand } from '../../../src/shared/engine/commands';
import {
  importAndGetIds,
  launchApp,
  letTimePass,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  type PageGlobals,
  setUpScreen,
} from '../helpers/helpers';
import { faultsOf, recordNeverBlank, said, screenOf, summaryLines } from '../helpers/seeing/never-blank';

/*
 * alpha.33: a deck of 60 clicks a slide up in the hall while the hardest is done to it: thirty presses of Next at once,
 * a deck of 500 slides (30,000 clicks, one video of it damaged) coming in meanwhile, and the deck itself replaced by a
 * newer version of its file and the new version clicked to its end. The hall shows each press at once, is never
 * blank, and goes on in the version that is up until it leaves the slide. Placeholder words only. By hand:
 *   node_modules/.bin/playwright test -c tests/settings/strict.playwright.config.ts a33-decks
 */

const CLICKS = 60;
const dir = mkdtempSync(join(tmpdir(), 'drashti-a33-decks-'));
test.afterAll(() => {
  rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
});

/** A fade in at a click, as PowerPoint writes one, of the shape `spid`; its timing nodes numbered from `n`. */
const fade = (n: number, spid: number) => {
  const node = (id: number, attributes: string, delay: string, children: string) =>
    `<p:par><p:cTn id="${String(id)}" ${attributes} fill="hold"><p:stCondLst><p:cond delay="${delay}"/></p:stCondLst><p:childTnLst>${children}</p:childTnLst></p:cTn></p:par>`;
  const target = `<p:tgtEl><p:spTgt spid="${String(spid)}"/></p:tgtEl>`;
  const seen = `<p:set><p:cBhvr><p:cTn id="${String(n + 3)}" dur="1" fill="hold"><p:stCondLst><p:cond delay="0"/></p:stCondLst></p:cTn>${target}<p:attrNameLst><p:attrName>style.visibility</p:attrName></p:attrNameLst></p:cBhvr><p:to><p:strVal val="visible"/></p:to></p:set>`;
  const faded = `<p:animEffect transition="in" filter="fade"><p:cBhvr><p:cTn id="${String(n + 4)}" dur="300"/>${target}</p:cBhvr></p:animEffect>`;
  const effect = 'presetID="10" presetClass="entr" presetSubtype="0" nodeType="clickEffect"';
  return node(n, '', 'indefinite', node(n + 1, '', '0', node(n + 2, effect, '0', seen + faded)));
};

/** Slides of `CLICKS` words in Gujarati and English, each coming in at its own click. */
function deck(label: string, slides: number, video?: Buffer): Buffer {
  const each = Array.from({ length: CLICKS }, (_, i) => i);
  const timing = `<p:timing><p:tnLst><p:par><p:cTn id="1" nodeType="tmRoot"><p:childTnLst><p:seq><p:cTn id="2" nodeType="mainSeq"><p:childTnLst>${each.map((i) => fade(10 + i * 5, 10 + i)).join('')}</p:childTnLst></p:cTn></p:seq></p:childTnLst></p:cTn></p:par></p:tnLst></p:timing>`;
  const film =
    '<p:pic><p:nvPicPr><p:cNvPr id="900" name="Placeholder video"/><p:cNvPicPr/><p:nvPr><a:videoFile r:link="rId8"/></p:nvPr></p:nvPicPr><p:blipFill><a:blip r:embed="rId7"/></p:blipFill><p:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="914400" cy="914400"/></a:xfrm></p:spPr></p:pic>';
  return editablePptxFixture({
    slides: Array.from({ length: slides }, (_, s) =>
      slideXml(
        (video && s === 0 ? film : '') +
          each
            .map((i) =>
              wordsShape(
                `<a:p><a:r><a:rPr sz="1400"/><a:t>${label} પ્લેસહોલ્ડર ${String(s + 1)}.${String(i + 1)}</a:t></a:r></a:p>`,
                `<a:xfrm><a:off x="${String(300_000 + (i % 4) * 2_950_000)}" y="${String(300_000 + Math.floor(i / 4) * 420_000)}"/><a:ext cx="2900000" cy="400000"/></a:xfrm>`,
              ).replace('id="2"', `id="${String(10 + i)}"`),
            )
            .join(''),
      ).replace('</p:sld>', `${timing}</p:sld>`),
    ),
    ...(video
      ? {
          parts: {
            'ppt/media/image1.png': editablePicture(),
            'ppt/media/media1.mp4': video,
            'ppt/slides/_rels/slide1.xml.rels': relationshipsXml(
              `<Relationship Id="rId1" Type="${REL_NS}/slideLayout" Target="../slideLayouts/slideLayout1.xml"/><Relationship Id="rId7" Type="${REL_NS}/image" Target="../media/image1.png"/><Relationship Id="rId8" Type="${REL_NS}/video" Target="../media/media1.mp4"/>`,
            ),
          },
        }
      : {}),
  });
}

const dispatch = (win: Page, command: EngineCommand) =>
  win.evaluate((c) => (globalThis as PageGlobals).drashti.engine.dispatch(c), command);
const up = (win: Page) =>
  win.evaluate(async () => (await (globalThis as PageGlobals).drashti.engine.snapshot()).state.layers.slide);

let app: ElectronApplication;
test.afterEach(async () => {
  await app.close();
});

test('a deck of 60 clicks a slide, live through 30 presses at once, a 500-slide import and its own replacement', async () => {
  test.setTimeout(300_000);
  ({ app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_DECK_CONVERTER: '1' }));
  const wrong: string[] = [];
  const win = await operatorPage(app);
  await operatorReady(win);
  await setUpScreen(win, 'Main Hall', 0);
  const hall = await outputPage(app);
  await outputReady(hall);
  for (const page of [win, hall]) page.on('pageerror', (e) => wrong.push(e.message.slice(0, 200)));
  app.process().stderr?.on('data', (d: Buffer) => {
    if (/uncaught|unhandled/iu.test(d.toString())) wrong.push(`Main: ${d.toString().slice(0, 200)}`);
  });

  const file = join(dir, 'Placeholder live deck.pptx');
  writeFileSync(file, deck('First', 3));
  const [id = ''] = await importAndGetIds(win, [file]);
  expect(id).not.toBe('');
  expect(await dispatch(win, { type: 'goLive', presentationId: id, slideIndex: 0 })).toMatchObject({
    ok: true,
  });

  const word = (label: string, slide: number, n: number) =>
    hall.getByText(`${label} પ્લેસહોલ્ડર ${String(slide)}.${String(n)}`, { exact: true }).last();
  const opacity = (n: number) => hall.locator(`[data-deck-motion-target="${String(9 + n)}"]`).last();
  /** The hall as step `step` leaves it: its word whole, the next click's not there. */
  const settledAt = async (label: string, slide: number, step: number) => {
    await expect(word(label, slide, step)).toBeVisible();
    await expect(opacity(step)).toHaveCSS('opacity', '1');
    if (step < CLICKS) await expect(opacity(step + 1)).toHaveCSS('opacity', '0');
  };
  await dispatch(win, { type: 'next' });
  await settledAt('First', 1, 1);
  const rec = await recordNeverBlank(app, [{ name: 'hall', page: hall }]);

  // Thirty presses at once: none lost, none twice.
  rec.mark('30 presses');
  await Promise.all(Array.from({ length: 29 }, () => dispatch(win, { type: 'next' })));
  expect((await up(win))?.step).toBe(30);
  await settledAt('First', 1, 30);

  // A deck of 500 slides comes in, its video damaged; Next answers through it.
  const big = join(dir, 'Placeholder big deck.pptx');
  const bytes = deck('Big', 500, randomBytes(4000));
  const at = bytes.indexOf('ppt/media/media1.mp4') + 20;
  bytes.fill(0xff, at, at + 40);
  writeFileSync(big, bytes);
  rec.mark('500 slides');
  const began = Date.now();
  let ended = 0;
  const coming = win
    .evaluate(async (path) => {
      const d = (globalThis as PageGlobals).drashti;
      const result = await d.library.importPaths([path]);
      return result.ok ? ((await d.library.getImportReport(result.run.id))?.items[0] ?? null) : null;
    }, big)
    .finally(() => {
      ended = Date.now();
    });
  const answers: number[] = [];
  let step = 30;
  while (ended === 0 && step < 50) {
    const pressed = performance.now();
    await dispatch(win, { type: 'next' });
    answers.push(Math.round(performance.now() - pressed));
    step++;
    expect((await up(win))?.step).toBe(step);
    await letTimePass(win, 100, 'an operator’s next press, a tenth of a second on');
  }
  const item = await coming;
  console.log(`500 slides in ${String(ended - began)} ms; Next answered in ${answers.join(', ')} ms`);
  expect(item?.outcome).toBe('imported');
  expect(item?.issues.map((issue) => issue.code)).toContain('deck-media-damaged');
  expect(Math.max(0, ...answers), 'Next waited for the import').toBeLessThan(500);
  await settledAt('First', 1, step);

  // A newer version of the file up, in its place: the hall keeps what it shows and goes on through its clicks.
  writeFileSync(file, deck('Second', 4));
  rec.mark('replaced');
  const outcome = await win.evaluate(async (path) => {
    const d = (globalThis as PageGlobals).drashti;
    const result = await d.library.importPaths([path], { onConflict: 'replace' });
    if (!result.ok) return result.message;
    const made = (await d.library.getImportReport(result.run.id))?.items[0];
    return `${made?.outcome ?? ''} ${made?.target?.id ?? ''}`;
  }, file);
  expect(outcome).toBe(`replaced ${id}`);
  expect((await up(win))?.step).toBe(step);
  await settledAt('First', 1, step);
  await dispatch(win, { type: 'next' });
  step++;
  await settledAt('First', 1, step);
  await dispatch(win, { type: 'back' });
  step--;
  await settledAt('First', 1, step);
  await Promise.all(Array.from({ length: CLICKS - step }, () => dispatch(win, { type: 'next' })));
  await settledAt('First', 1, CLICKS);

  // Off the slide: the newer version's second slide, and to its end and back.
  await dispatch(win, { type: 'next' });
  await expect.poll(async () => (await up(win))?.slideIndex).toBe(1);
  await dispatch(win, { type: 'next' });
  await settledAt('Second', 2, 1);
  await dispatch(win, { type: 'goLive', presentationId: id, slideIndex: 3 });
  await Promise.all(Array.from({ length: CLICKS + 5 }, () => dispatch(win, { type: 'next' })));
  await settledAt('Second', 4, CLICKS);

  const report = await rec.stop();
  console.log(summaryLines(report).join(' | ').slice(0, 800));
  const faults = faultsOf(screenOf(report, 'hall'));
  // Its coming-in is a white slide with no words yet, so only black, or a flicker, is a fault here.
  expect(said(report, [...faults.black, ...faults.transient]), 'the hall').toEqual([]);
  expect(wrong, 'something threw').toEqual([]);
});
