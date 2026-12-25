import { type ElectronApplication, expect, type Locator, type Page, test } from '@playwright/test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeTestDeck, placeholderDeckMedia, TRIAL_SLIDES } from '../../../src/main/import/testing/make-deck';
import { makeTestPdf } from '../../../src/main/import/testing/make-pdf';
import type { PageGlobals } from '../helpers/helpers';
import {
  importAndGetIds,
  launchApp,
  openLibrary,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  setUpScreen,
  slideEditorWindow,
} from '../helpers/helpers';
import { faultsOf, recordNeverBlank, said, screenOf } from '../helpers/seeing/never-blank';
import { goLive } from '../helpers/shows/placeholder-slides';

/*
 * alpha.31: the slide editor under a hasty volunteer. Slides chosen by the click, with Shift and with Cmd, and copied,
 * deleted, moved, hidden, taken back and made again, by button, by key and twice at once, at chance (seeded). Beside it
 * runs a list of what must be there, kept by these lines alone: after every press the editor's list must be it, and after
 * Save the library must hold those slides, in that order, each with the words it had. One Undo then puts all back.
 *   A31_SEED=1   what is pressed, and where
 */
const SEED = Number(process.env['A31_SEED'] ?? '1');
const PRESSES = 150;
const MOD = process.platform === 'darwin' ? 'Meta' : 'Control';

function chance(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** What the editor's list shows: its groups' slides in order (`~`: hidden in the show), those chosen, and the one shown. */
interface Seen {
  groups: string[][];
  chosen: string[];
  shown: string;
  choosing: boolean;
}
const look = (ed: Page): Promise<Seen> =>
  ed.evaluate(() => {
    const tiles = (within: ParentNode) =>
      [...within.querySelectorAll<HTMLElement>('[data-testid="editor-slide-thumb"]')].map((t) => ({
        id: t.dataset['slideId'] ?? '',
        hidden: t.querySelector('[data-testid="slide-hidden-mark"]') !== null,
        chosen: t.dataset['chosen'] === 'true',
        shown: t.getAttribute('aria-current') === 'true',
      }));
    const all = tiles(document);
    return {
      groups: [...document.querySelectorAll('[data-testid="editor-group"]')].map((g) =>
        tiles(g).map((t) => `${t.hidden ? '~' : ''}${t.id}`),
      ),
      chosen: all.filter((t) => t.chosen).map((t) => t.id),
      shown: all.find((t) => t.shown)?.id ?? '',
      choosing: document.querySelector('[data-testid="slides-choose"]')?.textContent === 'Done',
    };
  });

/** What must be there. A slide made by a press is `new…` until the list has told its own name. */
interface Must extends Omit<Seen, 'choosing'> {
  /** Each slide's words, as its first one's; a copy's are its original's. */
  words: Map<string, string>;
  /** Which change of itself a slide has last had: Undo and Redo go to a slide they change. */
  turns: Map<string, number>;
}
const bare = (id: string) => id.replace(/^~/u, '');
const flat = (m: Pick<Must, 'groups'>) => m.groups.flat().map(bare);

/** What each press does to that list, from what its button says it does. */
class Model {
  past: Must[] = [];
  future: Must[] = [];
  private made = 0;
  constructor(public now: Must) {}

  private acting(): string[] {
    const { chosen, shown } = this.now;
    return chosen.length > 0 ? chosen : [shown];
  }
  /** A change that Undo takes back; one that changes nothing is no step. */
  private to(next: Must): void {
    if (JSON.stringify(next.groups) !== JSON.stringify(this.now.groups)) {
      this.past.push(this.now);
      this.future = [];
    }
    this.now = next;
  }
  private place(ids: readonly string[], group: number, before: string | null): string[][] {
    const { groups } = this.now;
    const moving = groups.flat().filter((s) => ids.includes(bare(s)));
    return groups.map((g, i) => {
      const left = g.filter((s) => !ids.includes(bare(s)));
      if (i !== group) return left;
      const at = before === null ? left.length : left.findIndex((s) => bare(s) === before);
      return [...left.slice(0, at), ...moving, ...left.slice(at)];
    });
  }
  click(id: string, how: 'only' | 'toggle' | 'through'): void {
    const { chosen, shown } = this.now;
    const all = flat(this.now);
    const before = chosen.length > 0 ? chosen : [shown];
    let next: string[] = [];
    if (how === 'toggle') next = before.includes(id) ? before.filter((x) => x !== id) : [...before, id];
    if (how === 'through') {
      const [a, b] = [all.indexOf(shown), all.indexOf(id)];
      next = [...before, ...all.slice(Math.min(a, b), Math.max(a, b) + 1)];
    }
    this.now = { ...this.now, chosen: all.filter((x) => next.includes(x)), shown: id };
  }
  everything(): void {
    this.now = { ...this.now, chosen: flat(this.now) };
  }
  copy(): void {
    const ids = flat(this.now).filter((x) => this.acting().includes(x));
    const words = new Map(this.now.words);
    const copies = ids.map((id) => {
      const name = `new${String(++this.made)}`;
      words.set(name, words.get(id) ?? '');
      return this.now.groups.flat().includes(`~${id}`) ? `~${name}` : name;
    });
    const last = ids.at(-1) ?? '';
    const groups = this.now.groups.map((g) => {
      const at = g.findIndex((s) => bare(s) === last);
      return at < 0 ? g : [...g.slice(0, at + 1), ...copies, ...g.slice(at + 1)];
    });
    const names = copies.map(bare);
    this.to({ ...this.now, groups, words, chosen: names.length > 1 ? names : [], shown: names[0] ?? '' });
  }
  remove(): void {
    const ids = this.acting();
    const all = flat(this.now);
    const at = all.findIndex((x) => ids.includes(x));
    const shown = [...all.slice(at + 1), ...all.slice(0, at).reverse()].find((x) => !ids.includes(x));
    // Never every slide there is: then nothing goes, and none is chosen any more.
    if (shown === undefined) {
      this.now = { ...this.now, chosen: [] };
      return;
    }
    const groups = this.now.groups.map((g) => g.filter((s) => !ids.includes(bare(s))));
    this.to({ ...this.now, groups, chosen: [], shown });
  }
  move(step: -1 | 1): void {
    const ids = this.acting();
    const { groups } = this.now;
    const moving = groups.flat().filter((s) => ids.includes(bare(s)));
    const lead = (step < 0 ? moving[0] : moving.at(-1)) ?? '';
    const group = groups.findIndex((g) => g.includes(lead));
    const own = groups[group] ?? [];
    const at = own.indexOf(lead);
    let next: string[][];
    if (step < 0) {
      if (at > 0) {
        // Before the slide just above the first of them (the first is the topmost, so that one is not of them).
        next = this.place(ids, group, bare(own[at - 1] ?? ''));
      } else if (group === 0) return;
      else next = this.place(ids, group - 1, null);
    } else if (at < own.length - 1) {
      const after = own.slice(at + 2).find((s) => !ids.includes(bare(s)));
      next = this.place(ids, group, after === undefined ? null : bare(after));
    } else if (group === groups.length - 1) return;
    else {
      const first = (groups[group + 1] ?? []).find((s) => !ids.includes(bare(s)));
      next = this.place(ids, group + 1, first === undefined ? null : bare(first));
    }
    this.to({ ...this.now, groups: next });
  }
  add(): void {
    const all = flat(this.now);
    const last = all.filter((x) => this.acting().includes(x)).at(-1) ?? '';
    const name = `new${String(++this.made)}`;
    const groups = this.now.groups.map((g) => {
      const at = g.findIndex((s) => bare(s) === last);
      return at < 0 ? g : [...g.slice(0, at + 1), name, ...g.slice(at + 1)];
    });
    this.to({ ...this.now, groups, words: new Map(this.now.words).set(name, ''), chosen: [], shown: name });
  }
  hide(): void {
    const ids = this.acting();
    const first = flat(this.now).find((x) => ids.includes(x)) ?? '';
    const hidden = this.now.groups.flat().includes(first);
    const groups = this.now.groups.map((g) =>
      g.map((s) => (ids.includes(bare(s)) ? `${hidden ? '~' : ''}${bare(s)}` : s)),
    );
    const turn = ++this.made;
    this.to({
      ...this.now,
      groups,
      turns: new Map([...this.now.turns, ...ids.map((id) => [id, turn] as const)]),
    });
  }
  undo(): void {
    const was = this.past.pop();
    if (!was) return;
    this.future.push(this.now);
    this.back(was);
  }
  redo(): void {
    const next = this.future.pop();
    if (!next) return;
    this.past.push(this.now);
    this.back(next);
  }
  /**
   * What is chosen stays, as far as it is there. So does the slide shown, unless only others are changed: then the first
   * of those, so that it is seen. For one that is gone, the nearest before it that is there.
   */
  private back(to: Must): void {
    const [was, all] = [flat(this.now), flat(to)];
    const { chosen, shown, turns } = this.now;
    const changed = all.filter((x) => !was.includes(x) || to.turns.get(x) !== turns.get(x));
    const stays = all.includes(shown) && (changed.length === 0 || changed.includes(shown));
    const before = was.slice(0, was.indexOf(shown) + 1);
    this.now = {
      ...to,
      chosen: all.filter((x) => chosen.includes(x)),
      shown: stays ? shown : (changed[0] ?? before.findLast((x) => all.includes(x)) ?? all[0] ?? ''),
    };
  }
  /** The names the list gave to what was made. */
  learn(names: ReadonlyMap<string, string>): void {
    const own = (s: string) => {
      const name = names.get(bare(s));
      return name === undefined ? s : `${s.startsWith('~') ? '~' : ''}${name}`;
    };
    const all = (m: Must): Must => ({
      groups: m.groups.map((g) => g.map(own)),
      chosen: m.chosen.map(own),
      shown: own(m.shown),
      words: new Map([...m.words].map(([id, w]) => [own(id), w])),
      turns: new Map([...m.turns].map(([id, n]) => [own(id), n])),
    });
    this.now = all(this.now);
    this.past = this.past.map(all);
    this.future = this.future.map(all);
  }
}

/** Waits until the editor's list is what it must be; the names of new slides are learned from it. */
async function agrees(ed: Page, model: Model, after: string): Promise<void> {
  const known = new Set([model.now, ...model.past, ...model.future].flatMap(flat));
  let wrong = '';
  await expect
    .poll(
      async () => {
        const seen = await look(ed);
        const [is, must] = [seen.groups.flat(), model.now.groups.flat()];
        const names = new Map<string, string>();
        must.forEach((s, i) => {
          const there = is[i];
          if (/^~?new\d/u.test(s) && there !== undefined && !known.has(bare(there)))
            names.set(bare(s), bare(there));
        });
        const own = (s: string) => {
          const name = names.get(bare(s)) ?? bare(s);
          return `${s.startsWith('~') ? '~' : ''}${name}`;
        };
        const want = {
          groups: model.now.groups.map((g) => g.map(own)),
          chosen: model.now.chosen.map(own),
          shown: own(model.now.shown),
        };
        const has = { groups: seen.groups, chosen: seen.chosen, shown: seen.shown };
        wrong = '';
        for (const part of ['groups', 'chosen', 'shown'] as const)
          if (JSON.stringify(has[part]) !== JSON.stringify(want[part]))
            wrong += ` ${part} is ${short(has[part], must)}, must be ${short(want[part], must)}.`;
        if (wrong !== '') return wrong;
        model.learn(names);
        return '';
      },
      { message: `the list of slides after ${after}`, timeout: 6000, intervals: [30, 60, 120, 250] },
    )
    .toBe('');
}
/** Slides by their place in what must be, to be read by a person. */
function short(what: unknown, must: readonly string[]): string {
  const at = new Map(must.map((s, i) => [bare(s), String(i + 1)]));
  return JSON.stringify(what)
    .replace(/[\w-]{8,}/gu, (id) => at.get(id) ?? `(${id.slice(0, 6)})`)
    .slice(0, 700);
}

/**
 * What the library holds: each slide's words, and whether it is hidden, group by group; and all of it, to compare. Not
 * while the editor prepares a PDF's pages: read here, they are prepared for the window that asked last.
 */
const held = (win: Page, id: string) =>
  win.evaluate(async (pid) => {
    const read = await (globalThis as PageGlobals).drashti.library.slidesForEdit(pid);
    if (!read.ok) throw new Error(read.message);
    const wordsIn = (value: unknown): string =>
      typeof value === 'object' && value !== null
        ? Object.entries(value)
            .map(([key, v]) => (key === 'text' && typeof v === 'string' ? v : wordsIn(v)))
            .join('')
        : '';
    return {
      groups: read.doc.groups.map((g) =>
        g.slides.map((s) => `${s.enabled ? '' : '~'}${wordsIn(s.elements)}`),
      ),
      all: JSON.stringify(read.doc.groups),
    };
  }, id);

const dir = mkdtempSync(join(tmpdir(), 'drashti-hard-editor-'));

async function openEditor(app: ElectronApplication, win: Page, name: string) {
  await openLibrary(win);
  await win
    .getByTestId('presentation-list')
    .getByRole('button', { name: new RegExp(`^${name}`, 'u') })
    .click();
  await win.getByTestId('edit-slides').click();
  const { ed, editor } = await slideEditorWindow(app);
  ed.setDefaultTimeout(10_000);
  // A file's pages come in one after another; until then a page says it is being prepared, and is not copied.
  await expect(ed.locator('[data-source-preparing]')).toHaveCount(0, { timeout: 90_000 });
  return { ed, editor };
}
/** The list as the editor opens it, each slide with the words the library has for it. */
async function begin(ed: Page, before: Awaited<ReturnType<typeof held>>): Promise<Model> {
  const seen = await look(ed);
  expect(
    seen.groups.map((g) => g.length),
    'the editor’s list and the library',
  ).toEqual(before.groups.map((g) => g.length));
  const words = new Map(
    seen.groups.flatMap((g, i) =>
      g.map((s, k): [string, string] => [bare(s), (before.groups[i]?.[k] ?? '').replace(/^~/u, '')]),
    ),
  );
  return new Model({ groups: seen.groups, chosen: seen.chosen, shown: seen.shown, words, turns: new Map() });
}

const DECKS: { name: string; file: () => string; live: boolean }[] = [
  {
    name: 'Placeholder words',
    live: true,
    file: () => {
      const file = join(dir, 'Placeholder words.txt');
      const verse = (v: number) =>
        `[Verse ${String(v)}]\n${[1, 2, 3, 4, 5, 6].map((l) => `Placeholder ${String(v)}-${String(l)}`).join('\n\n')}\n`;
      writeFileSync(file, [1, 2, 3, 4, 5].map(verse).join('\n'));
      return file;
    },
  },
  {
    name: 'Placeholder deck',
    live: false,
    file: () => {
      const file = join(dir, 'Placeholder deck.pptx');
      writeFileSync(file, makeTestDeck(TRIAL_SLIDES, placeholderDeckMedia()));
      return file;
    },
  },
  {
    name: 'Placeholder pages',
    live: false,
    file: () => {
      const file = join(dir, 'Placeholder pages.pdf');
      const page = (i: number) => ({
        width: 595,
        height: i % 5 === 0 ? 420 : 842,
        color: [(i * 53) % 200, (i * 97) % 200, 60] as [number, number, number],
        text: `Placeholder page ${String(i + 1)}`,
      });
      writeFileSync(file, makeTestPdf(Array.from({ length: 24 }, (_, i) => page(i))));
      return file;
    },
  },
];

for (const deck of DECKS)
  test(`${deck.name}: ${String(PRESSES)} hasty presses on many slides, saved, and taken back`, async () => {
    test.setTimeout(240_000);
    const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_FAKE_DEVICES: '1' });
    try {
      const win = await operatorPage(app);
      await operatorReady(win);
      let hall: Page | null = null;
      if (deck.live) {
        await setUpScreen(win);
        hall = await outputPage(app);
        await outputReady(hall);
      }
      const [id = ''] = await importAndGetIds(win, [deck.file()]);
      if (hall) {
        await goLive(win, id, 7);
        await expect(hall.getByText('Placeholder 2-2')).toBeVisible();
      }
      const saved = await held(win, id);
      const { ed, editor } = await openEditor(app, win, deck.name);
      const rec = hall ? await recordNeverBlank(app, [{ name: 'hall', page: hall }]) : null;
      const model = await begin(ed, saved);
      const random = chance(SEED * 1009 + deck.name.length);
      const any = <T>(of: readonly T[]): T => of[Math.floor(random() * of.length)] as T;
      const tile = (slide: string): Locator => ed.locator(`[data-slide-id="${slide}"]`);
      const key = async (keys: string, times = 1) => {
        await tile(model.now.shown).focus();
        // Both presses as fast as they come, wherever the first left the keyboard.
        for (let i = 0; i < times; i++) await ed.keyboard.press(keys);
      };
      const press = (what: string, times = 1) =>
        editor.getByTestId(what).evaluate((b: HTMLButtonElement, n) => {
          for (let i = 0; i < n; i++) b.click();
        }, times);
      const done: string[] = [];
      const step = async (what: string, act: () => Promise<void>, must: () => void) => {
        done.push(what);
        await act();
        must();
        await agrees(ed, model, `${String(done.length)} presses (${done.slice(-6).join(', ')})`);
      };
      const counts = () => flat(model.now).length;
      while (done.length < PRESSES) {
        const slide = any(flat(model.now));
        const which = random();
        if (which < 0.16)
          await step(
            'a click',
            () => tile(slide).click(),
            () => {
              model.click(slide, 'only');
            },
          );
        else if (which < 0.34)
          await step(
            'a click with Cmd',
            () => tile(slide).click({ modifiers: ['ControlOrMeta'] }),
            () => {
              model.click(slide, 'toggle');
            },
          );
        else if (which < 0.44)
          await step(
            'a click with Shift',
            () => tile(slide).click({ modifiers: ['Shift'] }),
            () => {
              model.click(slide, 'through');
            },
          );
        else if (which < 0.45)
          await step(
            'all of them',
            () => key(`${MOD}+a`),
            () => {
              model.everything();
            },
          );
        else if (which < 0.55 && counts() < 60)
          await step(
            'Copy',
            () => (random() < 0.5 ? press('slide-duplicate') : key(`${MOD}+d`)),
            () => {
              model.copy();
            },
          );
        else if (which < 0.65 && counts() > 5)
          await step(
            'Delete',
            () => (random() < 0.5 ? press('slide-delete') : key('Delete')),
            () => {
              model.remove();
            },
          );
        else if (which < 0.67 && counts() > 5)
          await step(
            'Delete twice at once',
            () => press('slide-delete', 2),
            () => {
              model.remove();
              model.remove();
            },
          );
        else if (which < 0.78) {
          const way = random() < 0.5 ? -1 : 1;
          const by = random() < 0.5;
          const button = way < 0 ? 'slide-up' : 'slide-down';
          if (by && (await editor.getByTestId(button).isDisabled())) continue;
          await step(
            way < 0 ? 'Move up' : 'Move down',
            () => (by ? press(button) : key(way < 0 ? 'Alt+ArrowUp' : 'Alt+ArrowDown')),
            () => {
              model.move(way);
            },
          );
        } else if (which < 0.82 && counts() < 60)
          await step(
            'New slide',
            () => press('slide-new'),
            () => {
              model.add();
            },
          );
        else if (which < 0.86)
          await step(
            'Hide or show',
            async () => {
              const on = model.now.chosen[0] ?? model.now.shown;
              await tile(on).click({ button: 'right' });
              await ed
                .getByRole('menuitem', { name: /^(?:Hide in the show|Show in the show again)$/u })
                .click();
            },
            () => {
              model.hide();
            },
          );
        else if (which < 0.95) {
          const times = 1 + Math.floor(random() * 4);
          await step(
            `Undo ${String(times)} times`,
            async () => {
              for (let i = 0; i < times; i++)
                await key(`${MOD}+z`).catch(() => ed.keyboard.press(`${MOD}+z`));
            },
            () => {
              for (let i = 0; i < times; i++) model.undo();
            },
          );
        } else
          await step(
            'Redo',
            () => ed.keyboard.press(`${MOD}+Shift+z`),
            () => {
              model.redo();
            },
          );
      }
      // The keyboard: a slide deleted by key leaves it in the list, so the next key goes to the slides too.
      await tile(any(flat(model.now))).click();
      model.now = { ...model.now, chosen: [], shown: (await look(ed)).shown };
      await key('Delete');
      model.remove();
      await agrees(ed, model, 'Delete by key');
      expect
        .soft(
          await ed.evaluate(() => document.activeElement?.closest('[data-testid="editor-slides"]') !== null),
          'the keyboard is still in the list of slides after Delete',
        )
        .toBe(true);

      // Saved: the library holds what the list showed, every slide with its own words.
      const must = model.now.groups.map((g) =>
        g.map((s) => `${s.startsWith('~') ? '~' : ''}${model.now.words.get(bare(s)) ?? '?'}`),
      );
      await ed.keyboard.press(`${MOD}+s`);
      await expect
        .poll(async () => (await held(win, id)).groups, {
          message: 'the library holds what the editor’s list showed',
          timeout: 20_000,
        })
        .toEqual(must);
      if (hall && rec) {
        const report = await rec.stop();
        const faults = faultsOf(screenOf(report, 'hall'));
        expect(
          said(report, [...faults.black, ...faults.blank, ...faults.transient]),
          'the hall went blank while slides were edited',
        ).toEqual([]);
        await expect(hall.getByText('Placeholder 2-2'), 'what is up in the hall stays').toBeVisible();
      }
      // One Undo in the operator's window puts all of it back.
      await win.getByTestId('undo-removal').getByRole('button', { name: /Undo/u }).click();
      await expect
        .poll(async () => (await held(win, id)).all === saved.all, {
          message: 'one Undo after Save puts every slide back as it was',
          timeout: 20_000,
        })
        .toBe(true);
    } finally {
      console.log(`seed ${String(SEED)}`);
      await app.close();
    }
  });

test('words just typed are kept, whatever is pressed next', async () => {
  test.setTimeout(180_000);
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_FAKE_DEVICES: '1' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const file = join(dir, 'Placeholder typing.txt');
    const lines = Array.from({ length: 24 }, (_, i) => `Placeholder line ${String(i + 1)}`);
    writeFileSync(file, `[Verse]\n${lines.join('\n\n')}\n`);
    const [id = ''] = await importAndGetIds(win, [file]);
    const { ed, editor } = await openEditor(app, win, 'Placeholder typing');
    const words = (n: number) =>
      ed.getByTestId('editor-slide-thumb').filter({ hasText: `Placeholder line ${String(n)}` });
    const tile = (n: number) =>
      words(n)
        .filter({ hasNotText: `Placeholder line ${String(n)}0` })
        .first();
    const menu = async (n: number, name: RegExp) => {
      await tile(n).click({ button: 'right' });
      await ed.getByRole('menuitem', { name }).click();
    };
    /** What is pressed right after the last letter, and how many slides then have the words. */
    const next: [string, (n: number) => Promise<void>, number][] = [
      ['another slide', (n) => tile(n + 1).click(), 1],
      ['another slide with Cmd', (n) => tile(n + 1).click({ modifiers: ['ControlOrMeta'] }), 1],
      ['Copy', () => editor.getByTestId('slide-duplicate').click(), 2],
      ['Move down', () => editor.getByTestId('slide-down').click(), 1],
      ['New slide', () => editor.getByTestId('slide-new').click(), 1],
      [
        'Choose',
        async () => {
          await editor.getByTestId('slides-choose').click();
          await editor.getByTestId('slides-choose').click();
        },
        1,
      ],
      ['Hide another in the show', (n) => menu(n + 1, /^Hide in the show$/u), 1],
      ['Delete another by its menu', (n) => menu(n + 1, /^Delete/u), 1],
      ['Save by the key', () => ed.keyboard.press(`${MOD}+s`), 1],
    ];
    for (const [i, [, act]] of next.entries()) {
      const n = 1 + i * 2;
      await tile(n).click();
      await editor.getByTestId('editor-slide').locator('[data-element]').first().dblclick();
      await expect(editor.getByTestId('text-editing')).toBeVisible();
      await ed.keyboard.press(process.platform === 'darwin' ? 'Meta+ArrowDown' : 'Control+End');
      await ed.keyboard.type(` typed${String(n)}x`);
      await act(n);
    }
    await editor.getByTestId('editor-canvas').focus();
    await ed.keyboard.press(`${MOD}+s`);
    const count = async () => {
      const { groups } = await held(win, id);
      return next.map(([what], i) => {
        const typed = `typed${String(1 + i * 2)}x`;
        return `${what}: ${String(groups.flat().filter((w) => w.includes(typed)).length)}`;
      });
    };
    await expect
      .poll(count, { message: 'slides that hold the words typed before each press', timeout: 15_000 })
      .toEqual(next.map(([what, , slides]) => `${what}: ${String(slides)}`));
  } finally {
    await app.close();
  }
});

test('a presentation of 1,500 slides answers: all chosen, copied, moved, deleted and taken back', async () => {
  test.setTimeout(240_000);
  const { app } = await launchApp({ DRASHTI_WINDOWED_OUTPUTS: '1', DRASHTI_TEST_FAKE_DEVICES: '1' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const file = join(dir, 'Placeholder long.txt');
    const lines = Array.from({ length: 1500 }, (_, i) => `Placeholder ${String(i + 1)}`);
    writeFileSync(file, `[Verse]\n${lines.join('\n\n')}\n`);
    const [id = ''] = await importAndGetIds(win, [file]);
    const from = performance.now();
    const { ed, editor } = await openEditor(app, win, 'Placeholder long');
    const tiles = ed.getByTestId('editor-slide-thumb');
    await expect(tiles).toHaveCount(1500, { timeout: 60_000 });
    const took: Record<string, number> = { 'the editor opens': Math.round(performance.now() - from) };
    const time = async (what: string, act: () => Promise<void>, slides: number) => {
      const at = performance.now();
      await act();
      await expect(tiles).toHaveCount(slides, { timeout: 60_000 });
      // Answered: the page has drawn it (the second frame comes after the first is on screen).
      await ed.evaluate(
        () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
      );
      took[what] = Math.round(performance.now() - at);
    };
    const press = (what: string) => () => editor.getByTestId(what).click();
    await tiles.nth(700).click();
    await time('one copied', press('slide-duplicate'), 1501);
    await time('one deleted', press('slide-delete'), 1500);
    await tiles.nth(0).click();
    await time('all chosen', () => tiles.nth(0).press(`${MOD}+a`), 1500);
    await expect(editor.getByTestId('slides-chosen')).toHaveText('1,500 slides chosen');
    await time('all copied', press('slide-duplicate'), 3000);
    await time('the copies moved up', press('slide-up'), 3000);
    await time('the copies deleted', press('slide-delete'), 1500);
    await time('that taken back', () => ed.keyboard.press(`${MOD}+z`), 3000);
    await time(
      'four more taken back',
      async () => {
        for (let i = 0; i < 4; i++) await ed.keyboard.press(`${MOD}+z`);
      },
      1500,
    );
    const at = performance.now();
    await tiles.nth(3).click();
    await press('slide-delete')();
    await ed.keyboard.press(`${MOD}+s`);
    await expect.poll(async () => (await held(win, id)).groups.flat().length, { timeout: 60_000 }).toBe(1499);
    took['one deleted and saved'] = Math.round(performance.now() - at);
    console.log(`1,500 slides (ms): ${JSON.stringify(took)}`);
    const { 'the editor opens': opens = 0, ...rest } = took;
    expect(opens, 'the editor opens within 10 s').toBeLessThan(10_000);
    expect(
      Object.entries(rest).filter(([, ms]) => ms > 4000),
      'each answers within 4 s',
    ).toEqual([]);
  } finally {
    await app.close();
  }
});
