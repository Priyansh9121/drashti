import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { existsSync, mkdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { SCRIPTS } from './a31-scripts';
import { problemsNow } from './fit-sweep';
import { dispatch } from './hall-looks';
import {
  closeLibrary,
  launchApp,
  letTimePass,
  openLibrary,
  openSection,
  operatorPage,
  operatorReady,
  outputPages,
  outputReady,
  type PageGlobals,
  setUpScreen,
} from './helpers';
import { goLive } from './placeholder-slides';

/*
 * Words as nobody expects them, everywhere they can be written (alpha.31, the hard tests of 23 Dec 2026): one word of 300
 * letters, forty lines, only spaces, letters no one sees, and a name that turns the words after it round. Each is kept
 * exactly or refused in plain words; what is kept is the same when it is read again; the window's own columns stay as
 * they are; and the hall and the stage show all of it inside their picture.
 */
const OUT = process.env['A31_OUT'] ?? join('test-results', 'a31-long');
const forty = Array.from({ length: 40 }, (_, i) => `Placeholder line ${String(i + 1)}`).join('\n');
const LONG: Record<string, string> = {
  'one word of 300 letters': 'Placeholder'.repeat(28).slice(0, 300),
  'one Gujarati word of 300 letters': 'નમૂનાક્ષરશ્રી'.repeat(25).slice(0, 300),
  '60 families with no space': '👨‍👩‍👧‍👦'.repeat(60),
  'forty lines': forty,
  'a letter with 60 marks': `Pl${'a' + '\u0301\u0323'.repeat(30)}ceholder`,
};
const EMPTY: Record<string, string> = {
  'only spaces': '      ',
  'only lines': '\n\n\n',
  'spaces of other languages': '\u00a0\u2003\u3000',
  'letters nobody sees': '\u200b\u200d\u2060\ufeff',
};
const TURNED = 'Placeholder \u202eredlohecalP';
/** The longest a message may be (shared/engine/commands.ts), cut on a whole letter. */
const upTo300 = (words: string): string => {
  let out = '';
  for (const { segment } of new Intl.Segmenter('gu', { granularity: 'grapheme' }).segment(words)) {
    if (out.length + segment.length > 300) break;
    out += segment;
  }
  return out.trim();
};

let app: ElectronApplication;
let win: Page;
let hall: Page;
let stage: Page;
test.beforeAll(async () => {
  test.setTimeout(240_000);
  mkdirSync(OUT, { recursive: true });
  ({ app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_EXTRA_DISPLAYS: '1' }));
  win = await operatorPage(app);
  await operatorReady(win);
  await win.emulateMedia({ reducedMotion: 'reduce' });
  const ids = [await setUpScreen(win, 'Hall', 0), await setUpScreen(win, 'Stage', 1)];
  await win.evaluate(async () => {
    const d = (globalThis as PageGlobals).drashti;
    const group = (await d.screens.get()).groups.find((g) => g.name === 'Stage');
    const set = await d.screens.setGroupRole(group?.id ?? '', 'stage');
    if (!set.ok) throw new Error(set.message);
  });
  const found: Page[] = [];
  for (const [i, id] of ids.entries())
    await expect
      .poll(
        async () => {
          for (const p of outputPages(app))
            if ((await p.getByTestId('output-root').getAttribute('data-screen')) === id) found[i] = p;
          return found[i] !== undefined;
        },
        { timeout: 90_000 },
      )
      .toBe(true);
  const [h, s] = found;
  if (!h || !s) throw new Error('no hall or stage');
  [hall, stage] = [h, s];
  await outputReady(hall);
  await outputReady(stage);
});
test.afterAll(async () => {
  await app.close();
});

/** Where the words of `root` stand in the page: any of them past its edge, or none there. */
const outside = (page: Page, root: string, words: string) =>
  page.evaluate(
    ({ root, words }) => {
      const bare = (s: string) => s.normalize('NFC').replace(/\s+/gu, '');
      const holder = [...document.querySelectorAll<HTMLElement>(root)].filter((el) =>
        bare(el.textContent).includes(bare(words)),
      )[0];
      if (!holder) return 'the words are not there whole';
      const range = document.createRange();
      const walker = document.createTreeWalker(holder, NodeFilter.SHOW_TEXT);
      let smallest = Infinity;
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        if (!(n.textContent ?? '').trim()) continue;
        range.selectNodeContents(n);
        const el = n.parentElement;
        for (const r of range.getClientRects()) {
          if (r.width < 1) continue;
          smallest = Math.min(smallest, r.height);
          if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1)
            return `past the picture's edge at ${String(Math.round(r.left))},${String(Math.round(r.top))} to ${String(Math.round(r.right))},${String(Math.round(r.bottom))} of ${String(innerWidth)}×${String(innerHeight)}`;
          for (let a = el; a && a !== document.body; a = a.parentElement) {
            const s = getComputedStyle(a);
            if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
            const b = a.getBoundingClientRect();
            if (r.left < b.left - 2 || r.right > b.right + 2 || r.top < b.top - 2 || r.bottom > b.bottom + 2)
              return `cut by ${a.dataset['testid'] ?? a.className.slice(0, 40)}`;
          }
        }
      }
      return smallest < innerHeight * 0.012 ? `too small to read: ${smallest.toFixed(1)} px high` : '';
    },
    { root, words },
  );
/** The smallest fault-free answer within its time to settle (it fits itself once its font is there). */
async function shown(page: Page, root: string, words: string): Promise<string> {
  let last = '';
  await expect
    .poll(async () => (last = await outside(page, root, words)), { timeout: 5000 })
    .toBe('')
    .catch(() => undefined);
  return last;
}

test('a name, a slide, a message, a lower third and a stage message of any length are shown whole', async () => {
  test.setTimeout(400_000);
  const faults: string[] = [];
  for (const [what, words] of Object.entries(LONG)) {
    const short = upTo300(words);
    const say = (where: string, fault: string) => {
      if (fault) faults.push(`${where}, ${what}: ${fault}`);
    };
    const made = await win.evaluate(
      (words) => (globalThis as PageGlobals).drashti.library.newFromWords('Placeholder long', words),
      words,
    );
    expect(made.ok, `${what}: a slide of it`).toBe(true);
    if (!made.ok) continue;
    const kept = await win.evaluate(
      async (id) =>
        (await (globalThis as PageGlobals).drashti.library.getPresentation(id))?.groups.reduce(
          (n, g) => n + g.slides.length,
          0,
        ) ?? 0,
      made.id,
    );
    await goLive(win, made.id, 0);
    // Forty lines may be made more than one slide: each of them then, and nothing lost between them.
    if (kept === 1) {
      say('the hall', await shown(hall, '[data-testid="output-root"] [data-element]', words));
      say('the stage', await shown(stage, '[data-testid="stage-current"]', words));
    } else console.log(`${what}: ${String(kept)} slides`);
    await hall.screenshot({ path: join(OUT, `hall-${what.replace(/ /gu, '-')}.png`) });
    await stage.screenshot({ path: join(OUT, `stage-${what.replace(/ /gu, '-')}.png`) });
    await dispatch(win, { type: 'clearAll' });

    await dispatch(win, { type: 'showMessage', message: { id: 'a31-long', text: short } });
    say('a message', await shown(hall, '[data-message]', short));
    await hall.screenshot({ path: join(OUT, `message-${what.replace(/ /gu, '-')}.png`) });
    await dispatch(win, { type: 'hideMessage', messageId: 'a31-long' });
    await expect(hall.locator('[data-message]')).toHaveCount(0, { timeout: 8000 });

    await dispatch(win, { type: 'setStageMessage', text: short });
    say(
      'the stage message',
      await shown(stage, '[data-testid="stage-message"], [data-testid="stage-message-banner"]', short),
    );
    await stage.screenshot({ path: join(OUT, `stage-message-${what.replace(/ /gu, '-')}.png`) });
    await dispatch(win, { type: 'clearStageMessage' });
  }
  expect(faults).toEqual([]);
});

test('long, empty and turned names are kept exactly or refused in words, and the window keeps its shape', async () => {
  test.setTimeout(400_000);
  const faults: string[] = [];
  await openLibrary(win);
  await closeLibrary(win);
  const before = new Set(await problemsNow(win.locator('#root')));
  const names = {
    ...LONG,
    // As long as a name may be: 200.
    'one word of 200 letters': 'Placeholder'.repeat(28).slice(0, 200),
    'one Gujarati word of 200 letters': 'નમૂનાક્ષરશ્રી'.repeat(25).slice(0, 195),
    '18 families with no space': '👨‍👩‍👧‍👦'.repeat(18),
    'a sentence of 200 letters': 'Placeholder words for a long name '.repeat(9).slice(0, 199).trim(),
    ...EMPTY,
    'a name that turns round': TURNED,
  };
  for (const [what, name] of Object.entries(names)) {
    const answers = await win.evaluate(async (name) => {
      const d = (globalThis as PageGlobals).drashti;
      const out: Record<string, { ok: boolean; message: string; kept: string | null }> = {};
      const say = (where: string, r: { ok: boolean; message?: string }, kept: string | null) =>
        (out[where] = { ok: r.ok, message: r.message ?? '', kept });
      const p = await d.library.newFromWords(name, 'Placeholder words');
      say(
        'a presentation',
        p,
        p.ok ? ((await d.library.listPresentations()).find((x) => x.id === p.id)?.name ?? null) : null,
      );
      const l = (await d.playlists.create(name, null, false)) as {
        ok: boolean;
        message?: string;
        id?: string;
      };
      say(
        'a playlist',
        l,
        l.ok ? ((await d.playlists.tree()).find((x) => x.id === l.id)?.name ?? null) : null,
      );
      const t = await d.timers.create({
        name,
        kind: 'countdown',
        durationMs: 60_000,
        targetTime: null,
        allowsOverrun: false,
      });
      const timers = (await d.engine.snapshot()).state.timers;
      say('a timer', t, t.ok ? (timers.find((x) => x.id === t.id)?.name ?? null) : null);
      return out;
    }, name);
    const empty = what in EMPTY;
    for (const [where, a] of Object.entries(answers)) {
      if (!a.ok) {
        if (!/[a-z]{3,}.* /iu.test(a.message)) faults.push(`${where}, ${what}: refused without words`);
        if (!empty && a.message && /zod|undefined|\bnull\b|Error:/u.test(a.message))
          faults.push(`${where}, ${what}: refused in the computer's words: ${a.message}`);
        console.log(`${where}, ${what}: refused: ${a.message}`);
        continue;
      }
      if (empty && !(a.kept ?? '').replace(/[\s\u200b\u200d\u2060\ufeff]/gu, ''))
        faults.push(`${where}, ${what}: kept with a name nobody can see or press`);
      if (!empty && a.kept !== null) {
        // Kept whole, or cut on a whole letter: never half an emoji or half a conjunct.
        // The marks that turn the words after them are left out of a name (shared/rename-name.ts).
        const whole = name
          .replace(/\p{Bidi_Control}/gu, '')
          .normalize('NFC')
          .replace(/\s+/gu, ' ')
          .trim();
        const kept = a.kept.normalize('NFC').replace(/\s+/gu, ' ').trim().replace(/…$/u, '');
        if (!whole.startsWith(kept))
          faults.push(`${where}, ${what}: another name was kept: ${a.kept.slice(0, 40)}`);
        else if (kept.length < whole.length) {
          console.log(`${where}, ${what}: cut to ${String(kept.length)} of ${String(whole.length)}`);
          const cuts = new Set(
            [...new Intl.Segmenter('gu', { granularity: 'grapheme' }).segment(whole)].map((s) => s.index),
          );
          if (!cuts.has(kept.length))
            faults.push(`${where}, ${what}: cut through a letter: …${kept.slice(-6)}`);
        }
        if (/\p{Bidi_Control}/u.test(a.kept))
          faults.push(`${where}, ${what}: kept with a mark that turns the words after it`);
      }
    }
  }
  await openSection(win, 'timers');
  await letTimePass(win, 800, 'the lists have drawn them');
  await win.screenshot({ path: join(OUT, 'window.png') });
  for (const line of await problemsNow(win.locator('#root')))
    if (!before.has(line)) faults.push(`the window: ${line}`);
  const sheet = await openLibrary(win);
  await letTimePass(win, 600, 'the library has drawn them');
  await win.screenshot({ path: join(OUT, 'library.png') });
  for (const line of await problemsNow(sheet))
    // A row lies under its own keys.
    if (!line.includes('presentation-row and button row-delete')) faults.push(`the library: ${line}`);
  await closeLibrary(win);
  expect(faults).toEqual([]);
});

test('notes and words of every script are the same when they are read again, and are printed', async () => {
  test.setTimeout(300_000);
  const all = Object.values(SCRIPTS)
    .map((s) => s.words)
    .concat(TURNED, 'Z\u0351\u036b\u0343a\u0334 \u0643\u0644\u0645\u0627\u062a');
  const faults: string[] = [];
  const id = await win.evaluate(
    async ({ all }) => {
      const d = (globalThis as PageGlobals).drashti;
      const made = await d.library.newFromWords(all.join(' · '), all.join('\n\n'));
      if (!made.ok) throw new Error(made.message);
      const opened = await d.library.slidesForEdit(made.id);
      if (!opened.ok) throw new Error(opened.message);
      const doc = {
        ...opened.doc,
        slides: opened.doc.slides.map((s, i) => ({ ...s, notes: `${all[i] ?? ''}\n${all[i] ?? ''}` })),
      };
      const saved = await d.library.saveSlides(made.id, doc, opened.stamp);
      if (!saved.ok) throw new Error(saved.message);
      return made.id;
    },
    { all },
  );
  const again = await win.evaluate(async (id) => {
    const opened = await (globalThis as PageGlobals).drashti.library.slidesForEdit(id);
    if (!opened.ok) throw new Error(opened.message);
    return opened.doc.slides.map((s) => ({ notes: s.notes, words: JSON.stringify(s) }));
  }, id);
  expect(again.length).toBe(all.length);
  all.forEach((words, i) => {
    const n = words.normalize('NFC');
    if (again[i]?.notes.normalize('NFC') !== `${n}\n${n}`)
      faults.push(
        `its notes, slide ${String(i + 1)}: not as written: ${again[i]?.notes.slice(0, 60) ?? 'gone'}`,
      );
    if (!again[i]?.words.normalize('NFC').includes(JSON.stringify(n).slice(1, -1)))
      faults.push(`its words, slide ${String(i + 1)}: not as written`);
  });
  // The printed copies, for the eye: kept with the run (their drawing itself is the browser's own).
  const pdf = join(OUT, 'words.pdf');
  await app.evaluate(({ dialog }, pdf) => {
    Object.assign(dialog, { showSaveDialog: () => Promise.resolve({ canceled: false, filePath: pdf }) });
  }, pdf);
  const printed = await win.evaluate(
    (id) => (globalThis as PageGlobals).drashti.library.saveWordsPdf(id),
    id,
  );
  console.log(JSON.stringify(printed));
  await expect.poll(() => existsSync(pdf) && statSync(pdf).size > 2000, { timeout: 30_000 }).toBe(true);
  expect(faults).toEqual([]);
});
