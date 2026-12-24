import type { ElectronApplication, Page } from '@playwright/test';
import { expect, test } from '@playwright/test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { EngineState } from '../../src/shared/engine/state';
import { IPC } from '../../src/shared/ipc';
import { TRANSITION_KINDS } from '../../src/shared/transition-registry';
import { mulberry32, Model, type Row, type Slide } from './crowd-model31';
import { apiCall, NETWORK_ENV, networkOn, pairToken } from './devices';
import type { OutputGlobals, PageGlobals } from './helpers';
import {
  holdStill,
  letTimePass,
  importAndGetIds,
  killApp,
  launchApp,
  operatorPage,
  operatorReady,
  outputPage,
  outputReady,
  relaunchApp,
  setUpScreen,
} from './helpers';
import { generatedPdf } from './pdf-tools-fixtures';
import { setTransition } from './placeholder-slides';
import { makeTestImage, makeTestVideo } from './test-media';

/*
 * Three helpers and one show (alpha.31's hard testing, the field "crowd"), in the real window: the keyboard, a clicker,
 * the mouse, a phone's remote and a stage page press Next, Back, Oops, Black-out and Clear all in the same moment. No
 * press is lost, none is done twice: what the engine went through is what these very presses do in one order of theirs,
 * by a small show of the manual's words (crowd-model31.ts), and the hall's picture and Up next are that order's end.
 *   CROWD_SEED=1   CROWD_BURSTS=400   CROWD_MINUTES=8 (stops there, and says how many it did)
 */
const SEED = Number(process.env['CROWD_SEED'] ?? '1');
const BURSTS = Number(process.env['CROWD_BURSTS'] ?? '400');
/** A long run in short turns: no new moment is begun after this long. What was done is what the seed says, up to there. */
const UNTIL = Date.now() + Number(process.env['CROWD_MINUTES'] ?? 'Infinity') * 60_000;

/** What everyone sees of the show, short: the hall's slide and picture, its cover, the row, and what Up next names. */
interface Look {
  slide: string | null;
  picture: string | null;
  cover: string | null;
  row: string | null;
  next: string | null;
}
interface Crowd {
  rev: number;
  session: string | null;
  state: EngineState;
  /** Every look since the burst began, one after another, with the revision that brought it. */
  looks: { rev: number; look: Look }[];
  /** When each key or click of the burst was made, by the computer's clock. */
  presses: number[];
  /** Whether a button took the mouse's press: a greyed one takes none. */
  clicked: boolean;
  /** Whether Oops had something to put back, at the burst's beginning and after each change since. */
  canOops: boolean[];
  look: () => Look;
}
type CrowdGlobals = PageGlobals & { crowd: Crowd };

/** The window's own copy of the show, from the messages every window hears; nothing here sends or changes a thing. */
async function listen(win: Page): Promise<void> {
  await win.evaluate(async () => {
    const g = globalThis as CrowdGlobals;
    const first = await g.drashti.engine.snapshot();
    const crowd: Crowd = {
      rev: first.rev,
      session: (first as { session?: string }).session ?? null,
      state: structuredClone(first.state),
      looks: [],
      presses: [],
      clicked: false,
      canOops: [],
      look: () => {
        const { layers, live, blackout, wallpaper, next } = crowd.state;
        return {
          slide: layers.slide?.slide.id ?? null,
          picture: layers.background?.kind === 'media' ? layers.background.mediaId : null,
          cover: blackout ? 'blackout' : wallpaper ? 'wallpaper' : null,
          row: live.playlist?.itemId ?? null,
          next: next?.kind === 'slide' ? next.slide.id : next?.kind === 'media' ? next.mediaId : null,
        };
      },
    };
    g.crowd = crowd;
    g.drashti.engine.onMessage((message) => {
      if (message.rev <= crowd.rev) return;
      if (message.kind === 'snapshot') crowd.state = structuredClone(message.state);
      else
        for (const op of message.ops) {
          let parent = crowd.state as unknown as Record<string, unknown>;
          for (const key of op.path.slice(0, -1)) parent = parent[key] as Record<string, unknown>;
          const key = op.path.at(-1);
          if (key !== undefined) parent[key] = structuredClone(op.value);
        }
      crowd.rev = message.rev;
      crowd.looks.push({ rev: message.rev, look: crowd.look() });
      crowd.canOops.push(crowd.state.canOops === true);
    });
    const pressed = (event: Event) => {
      if (event instanceof KeyboardEvent && ['Shift', 'Meta', 'Control', 'Alt'].includes(event.key)) return;
      crowd.presses.push(performance.timeOrigin + event.timeStamp);
    };
    addEventListener('keydown', pressed, true);
    addEventListener('pointerdown', pressed, true);
    addEventListener(
      'click',
      ({ target, detail }) => {
        const button = target instanceof Element ? target.closest('button') : null;
        // The second press of a double-click is not for Put it back, which had just taken Clear all's place.
        crowd.clicked = button !== null && !(detail > 1 && button.matches('[data-testid$="put-back"]'));
      },
      true,
    );
  });
}

/**
 * How many of this computer's presses the main process has answered, and the last revision an answer named: a press still
 * on its way is no press lost, and no moment is judged before the last of its presses. There is no public way to hear a
 * handler, so this wraps the one Electron keeps (as quick-ticks.spec.ts does), and says so should it be elsewhere.
 */
type AnswerGlobals = typeof globalThis & { crowdAnswers: { count: number; rev: number; refused: string[] } };
const countAnswers = (app: ElectronApplication) =>
  app.evaluate(({ ipcMain }, channel) => {
    type Handler = (...args: unknown[]) => Promise<{ rev?: number; error?: string }>;
    const handlers = (ipcMain as unknown as { _invokeHandlers?: Map<string, Handler> })._invokeHandlers;
    const run = handlers?.get(channel);
    if (!handlers || !run) throw new Error('No handler of the presses to listen to');
    const said: AnswerGlobals['crowdAnswers'] = { count: 0, rev: 0, refused: [] };
    (globalThis as AnswerGlobals).crowdAnswers = said;
    handlers.set(channel, async (...args: unknown[]) => {
      const answer = await run(...args);
      said.count += 1;
      if (answer.error !== undefined) said.refused.push(answer.error);
      said.rev = Math.max(said.rev, answer.rev ?? 0);
      return answer;
    });
  }, IPC.engine.command);
const answered = (app: ElectronApplication) =>
  app.evaluate(() => ({ ...(globalThis as AnswerGlobals).crowdAnswers }));

/** What the audience sees now, by the hall's own page. */
const hallShows = (hall: Page) =>
  hall.evaluate(() => {
    const root = document.querySelector('[data-testid="output-root"]');
    const slide = root?.querySelector('[data-layer="slide"]:not([data-fading="true"]) [data-slide]');
    return {
      slide: slide?.getAttribute('data-slide') ?? null,
      black: root?.querySelector('[data-testid="blackout"]') !== null,
    };
  });

/** Every order of a few things. */
function orders<T>(list: readonly T[]): T[][] {
  if (list.length < 2) return [[...list]];
  return list.flatMap((one, i) =>
    orders([...list.slice(0, i), ...list.slice(i + 1)]).map((rest) => [one, ...rest]),
  );
}
const copy = (model: Model): Model => Object.assign(new Model(), structuredClone(model));
const lookOf = (model: Model): Look => ({
  slide: model.up.slide?.id ?? null,
  picture: model.up.picture,
  cover: model.cover,
  row: model.at.row?.id ?? null,
  next: model.promised(),
});
/** What came one after another, each thing once. */
const chain = (looks: Look[]): string =>
  looks
    .map(({ slide, picture, cover, row }) => JSON.stringify([slide, picture, cover, row]))
    .filter((look, i, all) => look !== all[i - 1])
    .join(' > ');
function nth<T>(list: readonly T[], i: number): T {
  const one = list[i];
  if (one === undefined) throw new Error(`no ${String(i)}. of ${String(list.length)}`);
  return one;
}
const quantile = (values: number[], of: number) =>
  [...values].sort((a, b) => a - b)[Math.max(0, Math.ceil(values.length * of) - 1)] ?? NaN;

interface Show {
  app: ElectronApplication;
  win: Page;
  hall: Page;
  port: number;
  phone: string;
  tablet: string;
  stage: string;
  playlistId: string;
  model: Model;
}

/** A playlist everyone may press in: a PDF of 12 pages (a phone goes along it), a picture, 12 slides of words, the PDF. */
async function sabha(env: Record<string, string> = {}, display = 0): Promise<Show> {
  const { app } = await launchApp({ ...NETWORK_ENV, DRASHTI_WINDOWED_OUTPUTS: '1', ...env });
  const win = await operatorPage(app);
  await operatorReady(win);
  const dir = mkdtempSync(join(tmpdir(), 'drashti-crowd-'));
  const pdf = join(dir, 'Placeholder crowd deck.pdf');
  writeFileSync(
    pdf,
    generatedPdf(
      Array.from({ length: 12 }, (_, i) => ({
        width: 480,
        height: 270,
        marker: `Placeholder page ${String(i + 1)}`,
      })),
    ),
  );
  const picture = await makeTestImage(win, join(dir, 'Placeholder crowd picture.png'), {
    width: 320,
    height: 180,
    color: '#1d4e89',
  });
  const [deck = ''] = await importAndGetIds(win, [pdf, picture]);
  const made = await win.evaluate(async (deck) => {
    const d = (globalThis as PageGlobals).drashti;
    const words = Array.from({ length: 12 }, (_, n) => `Placeholder slide ${String(n + 1)}`).join('\n\n');
    const text = await d.library.newFromWords('Placeholder crowd words', words);
    if (!text.ok) throw new Error(text.message);
    const mediaId =
      (await d.library.listMedia()).find((m) => m.name.startsWith('Placeholder crowd picture'))?.id ?? '';
    const list = await d.playlists.create('Placeholder crowd sabha', null, false);
    if (!list.ok) throw new Error(list.message);
    const playlistId = list.ids[0] ?? '';
    const added = await d.playlists.addItems(playlistId, null, [
      { kind: 'presentation', presentationId: deck },
      { kind: 'media', mediaId },
      { kind: 'presentation', presentationId: text.id },
      { kind: 'presentation', presentationId: deck },
    ]);
    if (!added.ok) throw new Error(added.message);
    const slides = async (id: string) =>
      (await d.library.getPresentation(id))?.groups.flatMap((g) => g.slides.map((s) => s.slide.id)) ?? [];
    return {
      playlistId,
      items: added.ids,
      mediaId,
      text: text.id,
      pages: await slides(deck),
      slides: await slides(text.id),
    };
  }, deck);
  expect(made.pages, 'the PDF has its 12 pages').toHaveLength(12);
  expect(made.slides, 'the words have their 12 slides').toHaveLength(12);
  const model = new Model();
  const slide = (id: string): Slide => ({ id, gone: false, words: '' });
  model.pres.set(deck, made.pages.map(slide));
  model.pres.set(made.text, made.slides.map(slide));
  const [first = '', shown = '', words = '', last = ''] = made.items;
  const deckRow = (id: string, presentationId: string): Row => ({
    id,
    gone: false,
    item: { id, kind: 'presentation', presentationId } as unknown as Row['item'],
  });
  model.rows = [
    deckRow(first, deck),
    {
      id: shown,
      gone: false,
      item: { id: shown, kind: 'media', mediaId: made.mediaId, media: 'image' } as never,
    },
    deckRow(words, made.text),
    deckRow(last, deck),
  ];
  await setUpScreen(win, 'Main Hall', display);
  const hall = await outputPage(app);
  await outputReady(hall);
  const { port } = await networkOn(win);
  const phone = await pairToken(win, port, 'remote', 'Placeholder phone');
  const tablet = await pairToken(win, port, 'remote', 'Placeholder tablet');
  const stage = await pairToken(win, port, 'stage', 'Placeholder stage page');
  await win.getByTestId('playlist-node').filter({ hasText: 'Placeholder crowd sabha' }).first().click();
  await expect(win.getByTestId('playlist-title')).toHaveText('Placeholder crowd sabha');
  await listen(win);
  return { app, win, hall, port, phone, tablet, stage, playlistId: made.playlistId, model };
}

/** The first row's name clicked with nothing up, and Next: it starts from its first slide, as the manual says. */
async function begin({ win, model }: Show): Promise<void> {
  const row = model.rows[0];
  if (row?.item?.kind !== 'presentation') throw new Error('no first row');
  await win
    .getByTestId('open-playlist')
    .locator(`[data-item-row="${row.id}"]`)
    .getByTestId('playlist-item')
    .click();
  await win.getByTestId('show-next').click();
  model.pressRow(row);
  await expect
    .poll(() => win.evaluate(() => (globalThis as CrowdGlobals).crowd.look()), { timeout: 20_000 })
    .toEqual(lookOf(model));
}

interface Press {
  who: string;
  what: 'next' | 'back' | 'oops' | 'black' | 'clear' | 'phone next' | 'phone back' | 'stage';
  does: () => Promise<unknown>;
}

test(`${String(BURSTS)} moments with two to five helpers pressing at once (seed ${String(SEED)}): no press lost, none done twice, the hall and Up next right`, async () => {
  test.setTimeout(10 * 60_000 + BURSTS * 1500);
  const show = await sabha();
  const { app, win, hall, port, phone, tablet, stage, playlistId } = show;
  let { model } = show;
  try {
    await begin(show);
    await countAnswers(app);
    const chance = mulberry32(SEED);
    const upTo = (n: number) => Math.floor(chance() * n);
    const places = await win.evaluate(() =>
      Object.fromEntries(
        ['show-next', 'show-back', 'show-oops', 'blackout-button', 'clear-all'].map((id) => {
          const r = document
            .querySelector(id === 'clear-all' ? '[data-clear-identity="all"]' : `[data-testid="${id}"]`)
            ?.getBoundingClientRect();
          return [id, r ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null];
        }),
      ),
    );
    const click = (id: string) => () => {
      const at = places[id];
      if (!at) throw new Error(`no ${id} to press`);
      return win.mouse.click(at.x, at.y);
    };
    const key = (name: string) => () => win.keyboard.press(name);
    const api = (token: string, path: string, body?: unknown) => () =>
      apiCall(port, `/api/v1/trigger/${path}`, { method: 'POST', token, body });
    /** A slide by its place, for the words of a failure: the second presentation's third is 2.3. */
    const place = (id: string | null) =>
      [...model.pres.values()].flatMap((slides, p) =>
        slides.flatMap((s, i) => (s.id === id ? [`${String(p + 1)}.${String(i + 1)}`] : [])),
      )[0] ?? id;
    const short = (looks: Look[]) =>
      looks
        .map(
          (l) =>
            `${String(place(l.slide))}${l.picture ? ' on a picture' : ''}${l.cover ? ` ${l.cover}` : ''}`,
        )
        .filter((l, i, all) => l !== all[i - 1])
        .join(' > ');
    const late: number[] = [];
    const story: string[] = [];
    let presses = 0;
    let refused = 0;
    let idle = 0;
    let told = false;
    let moments = 0;
    for (let burst = 1; burst <= BURSTS && Date.now() < UNTIL; burst++) {
      moments = burst;
      // Now and then the second computer's operator puts up a slide elsewhere, so no night ends at the last page.
      if (chance() < 0.2 || model.step(1) === null) {
        const row = [model.rows[0], model.rows[2], model.rows[3]][upTo(3)];
        if (row?.item?.kind !== 'presentation') throw new Error('no row');
        const { presentationId } = row.item;
        const slideIndex = upTo(12);
        await win.evaluate((c) => (globalThis as PageGlobals).drashti.engine.dispatch(c as never), {
          type: 'goLive',
          presentationId,
          slideIndex,
          playlist: { playlistId, itemId: row.id },
        });
        model.press(presentationId, '', slideIndex, row);
        await expect
          .poll(() => win.evaluate(() => (globalThis as CrowdGlobals).crowd.look()))
          .toEqual(lookOf(model));
      }
      const before = await win.evaluate(() => {
        const { crowd } = globalThis as CrowdGlobals;
        crowd.looks = [];
        crowd.presses = [];
        crowd.clicked = false;
        crowd.canOops = [crowd.state.canOops === true];
        return { rev: crowd.rev, session: crowd.session, look: crowd.look() };
      });
      expect(before.look, `burst ${String(burst)} begins where the last ended`).toEqual(lookOf(model));
      const mouse: Press[] = [
        { who: 'mouse', what: 'next', does: click('show-next') },
        { who: 'mouse', what: 'back', does: click('show-back') },
        { who: 'mouse', what: 'oops', does: click('show-oops') },
        { who: 'mouse', what: 'black', does: click('blackout-button') },
        { who: 'mouse', what: 'clear', does: click('clear-all') },
      ];
      const keys: Press[] = [
        {
          who: 'keyboard',
          what: 'next',
          does: key(['Space', 'ArrowRight', 'ArrowDown'][upTo(3)] ?? 'Space'),
        },
        { who: 'keyboard', what: 'back', does: key('ArrowLeft') },
        { who: 'keyboard', what: 'oops', does: key('F9') },
        { who: 'keyboard', what: 'black', does: key('b') },
        { who: 'keyboard', what: 'clear', does: key('F1') },
      ];
      const { rev, session } = before;
      const all: Press[] = [
        nth(keys, [0, 0, 0, 0, 1, 1, 2, 3, 4][upTo(9)] ?? 0),
        nth(mouse, [0, 0, 0, 1, 1, 2, 2, 3, 4][upTo(9)] ?? 0),
        { who: 'clicker', what: 'next', does: key('PageDown') },
        ...(chance() < 0.4 ? [{ who: 'clicker', what: 'back', does: key('PageUp') } as Press] : []),
        ...[
          { who: 'phone', token: phone, often: 1 },
          { who: 'tablet', token: tablet, often: 0.4 },
        ].flatMap(({ who, token, often }): Press[] => {
          if (chance() >= often) return [];
          return chance() < 0.7
            ? [
                {
                  who,
                  what: 'phone next',
                  does: api(token, 'next', { rev, ...(session === null ? {} : { session }) }),
                },
              ]
            : [{ who, what: 'phone back', does: api(token, 'back') }];
        }),
        // The second computer's operator, in the same moment too.
        ...(chance() < 0.3
          ? [
              {
                who: 'second computer',
                what: 'next',
                does: () =>
                  win.evaluate(() => (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'next' })),
              } as Press,
            ]
          : []),
        ...(chance() < 0.2 ? [{ who: 'stage page', what: 'stage', does: api(stage, 'next') } as Press] : []),
      ];
      while (all.length > 2 + upTo(4)) all.splice(upTo(all.length), 1);
      // The order they are asked in, by seed; which comes first is the computers' affair.
      const burstOf = orders(all)[upTo(orders(all).length)] ?? all;
      const asked = await answered(app);
      const said = `seed ${String(SEED)}, moment ${String(burst)}: ${burstOf.map((p) => `${p.who} ${p.what}`).join(' + ')}`;
      const answers = await Promise.all(burstOf.map((p) => p.does()));
      const own = burstOf.filter((p) => ['keyboard', 'mouse', 'clicker'].includes(p.who)).length;
      /** The mouse's press on a greyed button: no press at all, and checked below to have been greyed rightly. */
      const greyed =
        burstOf.some((p) => p.who === 'mouse') &&
        !(await win.evaluate(() => (globalThis as CrowdGlobals).crowd.clicked));
      const here = burstOf.filter(
        (p) =>
          ['keyboard', 'mouse', 'clicker', 'second computer'].includes(p.who) &&
          !(greyed && p.who === 'mouse'),
      );
      await expect
        .poll(async () => (await answered(app)).count - asked.count, {
          timeout: 8000,
          message: `${said}: presses answered`,
          intervals: [20, 50, 100, 250],
        })
        .toBe(here.length);
      const main = await answered(app);
      // Clear all as Put it back takes its place and another puts something up: turned away, and the window says so.
      const refusals = main.refused.slice(asked.refused.length);
      const tooLate = refusals.length > 0;
      if (tooLate) {
        expect(refusals, said).toEqual(['nothing-to-put-back']);
        const offered = model.cleared !== null || burstOf.filter((p) => p.what === 'clear').length > 1;
        expect(offered, `${said}: Put it back was there to press`).toBe(true);
      }
      const taken = (p: Press) => !((greyed || tooLate) && p.who === 'mouse');
      presses += burstOf.length;

      const answer = (i: number) => answers[i] as { status: number; json: Record<string, unknown> };
      const stageAt = burstOf.findIndex((p) => p.what === 'stage');
      if (stageAt >= 0) expect(answer(stageAt).status, `${said}: a stage page may not press`).toBe(403);
      const byPhone = (p: Press) => p.what === 'phone next' || p.what === 'phone back';
      const moved = (i: number) => answer(i).status === 200 && answer(i).json['changed'] === true;
      refused += burstOf.filter((p, i) => byPhone(p) && !moved(i)).length;

      /** What these presses do in one order; null where that order cannot be the one that happened. */
      const end = (order: number[], swapped: boolean): { model: Model; looks: Look[] } | null => {
        const m = copy(model);
        const looks = [lookOf(m)];
        let slides = 0;
        for (const i of order) {
          const p = burstOf[i];
          if (!p) return null;
          const at = chain([lookOf(m)]);
          if (!taken(p)) continue;
          if (p.what === 'next') m.next();
          else if (p.what === 'back') {
            const to = m.step(-1);
            if (to) m.change(to, 'put');
          } else if (p.what === 'oops') m.takeBack();
          else if (p.what === 'black') m.coverPressed('blackout');
          else if (p.what === 'clear') {
            // Straight after another's Clear all, Put it back is in its place, once the window has drawn it.
            if (swapped && p.who === 'mouse' && m.cleared) m.putBack();
            else m.clearAll();
          } else if (byPhone(p)) {
            const onDeck = m.at.pres === [...m.pres.keys()][0] && m.up.slide !== null;
            if (moved(i)) {
              // Its Next is for the slide it saw: never on top of another's (the phones' own rule).
              if (p.what === 'phone next' && slides > 0) return null;
              if (p.what === 'phone next') m.next(true);
              else m.back(null, true);
              if (chain([lookOf(m)]) === at) return null;
            } else {
              const could = copy(m);
              if (p.what === 'phone next') could.next(true);
              else could.back(null, true);
              // Turned away only where it had nothing to do, or another had just changed what it was for.
              if (onDeck && slides === 0 && chain([lookOf(could)]) !== at) return null;
            }
          }
          if (chain([lookOf(m)]) !== at) slides++;
          looks.push(lookOf(m));
        }
        return { model: m, looks };
      };
      const ends = orders(burstOf.map((_, i) => i)).flatMap((order) =>
        [false, true].flatMap((swapped) => end(order, swapped) ?? []),
      );
      const heard = () =>
        win.evaluate(() => {
          const { crowd } = globalThis as CrowdGlobals;
          return {
            looks: crowd.looks.map((l) => l.look),
            look: crowd.look(),
            rev: crowd.rev,
            presses: crowd.presses,
            canOops: crowd.canOops,
            revs: crowd.looks.map((l) => l.rev),
          };
        });
      let now = await heard();
      const right = () =>
        ends.find(
          (e) =>
            chain(e.looks) === chain([before.look, ...now.looks]) &&
            JSON.stringify(lookOf(e.model)) === JSON.stringify(now.look),
        );
      // Keys take effect in turn (operator/actions.ts), each once the window has seen the one before.
      await expect
        .poll(
          async () => {
            now = await heard();
            if (now.rev < main.rev) return `the window is at ${String(now.rev)} of ${String(main.rev)}`;
            return right()
              ? 'one order of these presses'
              : `${short([before.look, ...now.looks])}, next ${String(place(now.look.next))}; they give ${[...new Set(ends.map((e) => `${short(e.looks)}, next ${String(place(lookOf(e.model).next))}`))].join(' or ')}; before: ${story.slice(-3).join('; ')}`;
          },
          { timeout: 8000, message: said, intervals: [20, 50, 100, 250] },
        )
        .toBe('one order of these presses');
      expect(now.presses.length, `${said}: every key and click reached the window`).toBe(own);
      if (greyed) {
        idle += 1;
        const what = burstOf.find((p) => p.who === 'mouse')?.what;
        const looks = [before.look, ...now.looks];
        const dark = looks.some((l) => l.slide === null && l.picture === null);
        const rightly =
          what === 'back' || what === 'clear' ? dark : what === 'oops' ? now.canOops.includes(false) : false;
        expect(rightly, `${said}: the mouse’s press fell on a greyed button, with something to do`).toBe(
          true,
        );
      }
      model = right()?.model ?? model;
      story.push(
        `${burstOf.map((p) => `${p.who} ${p.what}`).join(' + ')}: ${short([before.look, ...now.looks])}`,
      );

      // The hall is LIVE's picture.
      const want = lookOf(model);
      await expect
        .poll(() => hallShows(hall), { timeout: 5000, message: `${said}: the hall` })
        .toEqual({ slide: want.slide, black: want.cover === 'blackout' });
      const lastRev = now.revs.at(-1);
      const firstPress = Math.min(...now.presses);
      if (lastRev !== undefined && now.presses.length > 0) {
        const painted = await hall.evaluate(
          (rev) => (globalThis as OutputGlobals).drashtiPaintLog?.find((p) => p.rev >= rev)?.wallAt ?? null,
          lastRev,
        );
        if (painted !== null) late.push(painted - firstPress);
      }
      // The words of a press turned away stay until the next one that is not.
      if (here.length > 0) told = tooLate;
      const alerts = await win.getByRole('alert').allTextContents();
      if (!told) expect(alerts, `${said}: no error said`).toEqual([]);
    }
    console.log(
      `CROWD seed ${String(SEED)}: ${String(moments)} moments, ${String(presses)} presses, ${String(refused)} of a phone's turned away as they should be, ${String(idle)} of the mouse's on a greyed button; first press to the last one's picture, ms: p50 ${quantile(late, 0.5).toFixed(0)}, p95 ${quantile(late, 0.95).toFixed(0)}, most ${Math.max(...late).toFixed(0)}`,
    );
    expect(
      quantile(late, 0.95),
      'ninety-five of a hundred moments are in the hall within a second',
    ).toBeLessThan(1000);
  } finally {
    await app.close();
  }
});

/** What another helper does to a presentation, as its editor or a phone's saves it. */
type Edit = { out: string } | { mend: string; words: string } | { before: string; words: string };
/** Another helper's change saved; the ids of the slides the presentation then has, in order. */
const edit = (win: Page, presentationId: string, what: Edit): Promise<string[]> =>
  win.evaluate(
    async ({ presentationId, what }) => {
      const d = (globalThis as PageGlobals).drashti;
      const opened = await d.library.slidesForEdit(presentationId);
      if (!opened.ok) throw new Error(opened.message);
      const { doc } = opened;
      const id = 'out' in what ? what.out : 'mend' in what ? what.mend : what.before;
      const group = doc.groups.find((g) => g.slides.some((s) => s.id === id));
      const at = group?.slides.findIndex((s) => s.id === id) ?? -1;
      const slide = group?.slides[at];
      if (!group || !slide) throw new Error('no such slide');
      const say = (one: typeof slide, words: string) => {
        for (const e of one.elements)
          if (e.kind === 'text') {
            e.text = words;
            e.runs = e.runs?.slice(0, 1).map((r) => ({ ...r, text: words }));
          }
      };
      if ('out' in what) group.slides.splice(at, 1);
      else if ('mend' in what) say(slide, what.words);
      else {
        const more = { ...structuredClone(slide), id: crypto.randomUUID() };
        more.elements = more.elements.map((e) => ({ ...e, id: crypto.randomUUID() }));
        say(more, what.words);
        group.slides.splice(at, 0, more);
      }
      const saved = await d.library.saveSlides(presentationId, doc, opened.stamp);
      if (!saved.ok) throw new Error(saved.message);
      const now = await d.library.getPresentation(presentationId);
      return now?.groups.flatMap((g) => g.slides.map((s) => s.slide.id)) ?? [];
    },
    { presentationId, what },
  );
const look = (win: Page): Promise<Look> => win.evaluate(() => (globalThis as CrowdGlobals).crowd.look());
/** The slide rows of the open playlist said to be LIVE. */
const liveRows = (win: Page): Promise<(string | null)[]> =>
  win
    .locator('[data-testid="slide-thumb"][aria-current="true"]')
    .evaluateAll((rows) => rows.map((r) => r.getAttribute('data-slide-id')));
const slideIs = async (win: Page, hall: Page, id: string | null, why: string): Promise<void> => {
  await expect.poll(async () => (await look(win)).slide, { message: `${why}: LIVE` }).toBe(id);
  await expect.poll(async () => (await hallShows(hall)).slide, { message: `${why}: the hall` }).toBe(id);
};
/** The words' row up at its slide `index`, by the second computer. */
async function wordsUp(show: Show, index: number): Promise<{ id: string; ids: string[]; item: string }> {
  const row = show.model.rows[2];
  if (row?.item?.kind !== 'presentation') throw new Error('no row of words');
  const id = row.item.presentationId;
  const ids = await show.win.evaluate(
    async (id) =>
      (await (globalThis as PageGlobals).drashti.library.getPresentation(id))?.groups.flatMap((g) =>
        g.slides.map((s) => s.slide.id),
      ) ?? [],
    id,
  );
  await show.win.evaluate((c) => (globalThis as PageGlobals).drashti.engine.dispatch(c as never), {
    type: 'goLive',
    presentationId: id,
    slideIndex: index,
    playlist: { playlistId: show.playlistId, itemId: row.id },
  });
  await slideIs(show.win, show.hall, ids[index] ?? null, 'put up');
  return { id, ids, item: row.id };
}

test('another helper deletes the slide up, or the next one, mends its words, puts one in, takes its row out and puts it back: Next and Back go on from where the hall is, and LIVE is never on another row', async () => {
  test.setTimeout(5 * 60_000);
  const show = await sabha();
  const { app, win, hall, playlistId, model } = show;
  const next = () => win.keyboard.press('Space');
  try {
    await begin(show);
    let { id, ids, item } = await wordsUp(show, 3);

    // The slide in the hall deleted: the hall keeps it, no row is LIVE, Up next names the one after it.
    const live = ids[3] ?? '';
    const after = ids[4] ?? '';
    ids = await edit(win, id, { out: live });
    await expect
      .poll(async () => (await look(win)).next, { message: 'Up next, the live slide deleted' })
      .toBe(after);
    await slideIs(win, hall, live, 'the live slide deleted: the hall keeps it');
    await expect.poll(() => liveRows(win), { message: 'no other slide’s row is LIVE' }).toEqual([]);
    await next();
    await slideIs(win, hall, after, 'Next after the live slide was deleted: the one after it, none missed');
    await expect.poll(() => liveRows(win)).toEqual([after]);
    // The same, and Back.
    ids = await edit(win, id, { out: after });
    await win.keyboard.press('ArrowLeft');
    await slideIs(win, hall, ids[2] ?? '', 'Back after the live slide was deleted: the one before it');

    // The next one deleted, then one put in just before what is next.
    ids = await edit(win, id, { out: ids[3] ?? '' });
    await expect.poll(async () => (await look(win)).next).toBe(ids[3]);
    ids = await edit(win, id, { before: ids[3] ?? '', words: 'Placeholder put in' });
    await expect.poll(async () => (await look(win)).next).toBe(ids[3]);
    await next();
    await slideIs(win, hall, ids[3] ?? '', 'Next: the one just put in');

    // Its words mended: the hall has them, and Oops never brings the old ones back.
    await edit(win, id, { mend: ids[3] ?? '', words: 'Placeholder mended' });
    const hallWords = () => hall.locator('[data-layer="slide"]').innerText();
    await expect.poll(hallWords, { message: 'the mended words in the hall' }).toContain('Placeholder mended');
    await next();
    await slideIs(win, hall, ids[4] ?? '', 'Next after the words were mended');
    await win.keyboard.press('F9');
    await slideIs(win, hall, ids[3] ?? '', 'Oops');
    await expect.poll(hallWords).toContain('Placeholder mended');

    // Oops goes on from where its slide is now, though one before it was deleted meanwhile.
    await next();
    ids = await edit(win, id, { out: ids[0] ?? '' });
    await win.keyboard.press('F9');
    await slideIs(win, hall, ids[2] ?? '', 'Oops, one before it deleted since');
    await expect.poll(async () => (await look(win)).next).toBe(ids[3]);

    // Its row taken out of the playlist: Next goes through its slides, on to the row after it, and on along that.
    ({ id, ids, item } = await wordsUp(show, ids.length - 2));
    await win.evaluate(async (item) => {
      const done = await (globalThis as PageGlobals).drashti.playlists.removeItems([item]);
      if (!done.ok) throw new Error(done.message);
    }, item);
    await next();
    await slideIs(win, hall, ids.at(-1) ?? '', 'its row taken out: Next still goes along it');
    const pages = [...model.pres.values()][0]?.map((s) => s.id) ?? [];
    await expect
      .poll(async () => (await look(win)).next, { message: 'Up next: the row after' })
      .toBe(pages[0]);
    await next();
    await slideIs(win, hall, pages[0] ?? '', 'Next: the row after the one taken out');
    await next();
    await slideIs(win, hall, pages[1] ?? '', 'and Next again: along that row, never the one taken out');
    // Undo by the other helper: the row is back before this one, and Back from its first slide goes to it.
    await win.evaluate(async (item) => {
      const done = await (globalThis as PageGlobals).drashti.playlists.restoreItems([item]);
      if (!done.ok) throw new Error(done.message);
    }, item);
    await win.keyboard.press('ArrowLeft');
    await slideIs(win, hall, pages[0] ?? '', 'Back');
    await win.keyboard.press('ArrowLeft');
    await slideIs(win, hall, ids.at(-1) ?? '', 'Back into the row put back');
    expect((await look(win)).row).toBe(item);
    expect(playlistId).not.toBe('');
  } finally {
    await app.close();
  }
});

test('Next in the middle of every slide change, again in the middle of that, and Back in the middle of that: each counts, and the hall ends on the right slide alone', async () => {
  test.setTimeout(20 * 60_000);
  const show = await sabha();
  const { app, win, hall } = show;
  try {
    await begin(show);
    const { id, ids } = await wordsUp(show, 0);
    const only = (process.env['CROWD_KINDS'] ?? '').split(',').filter(Boolean);
    const wrong: string[] = [];
    for (const kind of TRANSITION_KINDS.filter((k) => only.length === 0 || only.includes(k))) {
      await setTransition(win, id, { kind, durationMs: kind === 'cut' ? 0 : 700 });
      await wordsUp(show, 0);
      const changing = () =>
        hall
          .waitForFunction(
            () => document.querySelector('[data-layer="slide"][data-fading="true"]') !== null,
            undefined,
            { timeout: kind === 'cut' ? 1 : 1500, polling: 'raf' },
          )
          .catch(() => null);
      await win.keyboard.press('Space');
      await changing();
      await win.keyboard.press('Space');
      await changing();
      await win.keyboard.press('ArrowLeft');
      await changing();
      await win.keyboard.press('Space');
      const drawn = () =>
        hall.evaluate(() =>
          [...document.querySelectorAll('[data-testid="output-root"] [data-layer="slide"]')].map((layer) => ({
            slides: [...layer.querySelectorAll('[data-slide]')].map((s) => s.getAttribute('data-slide')),
            fading: layer.getAttribute('data-fading') === 'true',
            seen: [...layer.querySelectorAll<HTMLElement>('[data-slide]')].every((s) =>
              s.checkVisibility({ opacityProperty: true, visibilityProperty: true }),
            ),
          })),
        );
      let was: unknown = null;
      const want = JSON.stringify([{ slides: [ids[2]], fading: false, seen: true }]);
      await expect
        .poll(
          async () => {
            was = { look: (await look(win)).slide, hall: await drawn() };
            return JSON.stringify((was as { hall: unknown }).hall) === want;
          },
          { timeout: 6000 },
        )
        .toBe(true)
        .catch(() => {
          wrong.push(`${kind}: ${JSON.stringify(was)}`);
        });
    }
    expect(wrong, 'every slide change ends on the slide the presses ask for, alone and seen').toEqual([]);
  } finally {
    await app.close();
  }
});

test('Next during a video’s first frame, a long import, a mode switch, a dialog opening and the window being resized: each press counts once', async () => {
  test.setTimeout(8 * 60_000);
  const show = await sabha();
  const { app, win, hall, playlistId, model } = show;
  const next = () => win.keyboard.press('Space');
  try {
    await begin(show);
    const pages = [...model.pres.values()][0]?.map((s) => s.id) ?? [];
    const dir = mkdtempSync(join(tmpdir(), 'drashti-crowd-more-'));

    // A video's row between the words and the last PDF: Next to it, and Next again before its first frame.
    const clip = await makeTestVideo(win, join(dir, 'Placeholder crowd clip.webm'), {
      seconds: 4,
      width: 640,
      height: 360,
      hue: 30,
    });
    const [video = ''] = await importAndGetIds(win, [clip]);
    const videoRow = await win.evaluate(
      async ({ playlistId, video }) => {
        const added = await (globalThis as PageGlobals).drashti.playlists.addItems(playlistId, 3, [
          { kind: 'media', mediaId: video },
        ]);
        if (!added.ok) throw new Error(added.message);
        return added.ids[0] ?? '';
      },
      { playlistId, video },
    );
    for (let i = 0; i < 5; i++) {
      const { ids } = await wordsUp(show, 11);
      expect((await look(win)).slide).toBe(ids[11]);
      await Promise.all([next(), win.keyboard.press('PageDown')]);
      await slideIs(win, hall, pages[0] ?? '', `Next twice onto and past a video, time ${String(i + 1)}`);
      await win.keyboard.press('ArrowLeft');
      await expect.poll(async () => (await look(win)).row, { message: 'Back to the video' }).toBe(videoRow);
    }

    // A clicker's button or an arrow key held down, its repeats coming about 30 times a second: one press.
    let { ids } = await wordsUp(show, 0);
    for (const [i, key] of ['PageDown', 'ArrowRight', 'ArrowDown', 'Space', 'PageDown'].entries()) {
      for (let n = 0; n < 12; n++) {
        await win.keyboard.down(key);
        await letTimePass(win, 35, 'a held key repeats about 30 times a second');
      }
      await win.keyboard.up(key);
      await slideIs(win, hall, ids[i + 1] ?? '', `${key} held down is one Next`);
    }

    // The window resized all the while.
    ({ ids } = await wordsUp(show, 0));
    const sizes = [
      [1024, 645],
      [1440, 831],
      [1280, 720],
    ] as const;
    for (let i = 1; i <= 9; i++) {
      const [width, height] = sizes[i % 3] ?? [1280, 720];
      await Promise.all([
        app.evaluate(
          ({ BrowserWindow }, size) => {
            const w = BrowserWindow.getAllWindows().find(
              (b) => !b.webContents.getURL().includes('output.html') && b.isVisible(),
            );
            w?.setContentSize(size.width, size.height);
          },
          { width, height },
        ),
        next(),
      ]);
      await slideIs(win, hall, ids[i] ?? '', `Next as the window is resized, time ${String(i)}`);
    }

    // Simple Mode and back, Next in the same moment.
    ({ ids } = await wordsUp(show, 0));
    for (let i = 1; i <= 8; i++) {
      await Promise.all([
        win.evaluate(
          (mode) => (globalThis as PageGlobals).drashti.app.setMode(mode),
          i % 2 === 1 ? ('simple' as const) : ('pro' as const),
        ),
        next(),
      ]);
      await slideIs(win, hall, ids[i] ?? '', `Next as the mode is switched, time ${String(i)}`);
    }

    // The keys' own list opened in the same moment: Next counts or waits for it to shut, and never twice.
    ({ ids } = await wordsUp(show, 0));
    let at = 0;
    for (let i = 1; i <= 5; i++) {
      await Promise.all([win.keyboard.press('?'), next()]);
      const sheet = win.getByTestId('keys-sheet');
      await expect(sheet).toBeVisible();
      const now = ids.indexOf((await look(win)).slide ?? '');
      expect([at, at + 1], `Next as a dialog opens, time ${String(i)}: once at most`).toContain(now);
      await win.keyboard.press('Escape');
      await expect(sheet).toHaveCount(0);
      at = now + 1;
      await next();
      await slideIs(win, hall, ids[at] ?? '', 'the dialog shut, Next counts');
    }

    // A long import, one presentation of it put again in the place of the one that is next: Up next names its new
    // slides as soon as they are what Next puts up, and every Next all the while counts.
    const texts = Array.from({ length: 60 }, (_, i) => {
      const file = join(dir, `Placeholder import ${String(i)}.txt`);
      writeFileSync(file, Array.from({ length: 30 }, (_, n) => `Placeholder line ${String(n)}`).join('\n\n'));
      return file;
    });
    ({ ids } = await wordsUp(show, 0));
    const done = win.evaluate(
      (files) => (globalThis as PageGlobals).drashti.library.importPaths(files, { onConflict: 'replace' }),
      texts,
    );
    let over = false;
    const isOver = () => over;
    void done.then(() => {
      over = true;
    });
    let during = 0;
    for (let i = 1; i <= 11; i++) {
      await next();
      await slideIs(win, hall, ids[i] ?? '', `Next during an import, time ${String(i)}`);
      if (!isOver()) during = i;
    }
    await done;
    expect(during, 'the import was still going on').toBeGreaterThan(2);
  } finally {
    await app.close();
  }
});

test('the next row’s presentation imported anew at the start of a long import: Up next names its new slides at once, not when the whole import is over', async () => {
  test.setTimeout(5 * 60_000);
  const show = await sabha();
  const { app, win, hall, playlistId } = show;
  const next = () => win.keyboard.press('Space');
  try {
    await begin(show);
    const dir = mkdtempSync(join(tmpdir(), 'drashti-crowd-again-'));
    const file = (name: string, words: string, slides: number) => {
      const path = join(dir, `${name}.txt`);
      writeFileSync(path, Array.from({ length: slides }, (_, n) => `${words} ${String(n + 1)}`).join('\n\n'));
      return path;
    };
    const again = file('Placeholder again', 'Placeholder old words', 3);
    const [id = ''] = await importAndGetIds(win, [again]);
    await win.evaluate(
      async ({ playlistId, id }) => {
        const added = await (globalThis as PageGlobals).drashti.playlists.addItems(playlistId, 3, [
          { kind: 'presentation', presentationId: id },
        ]);
        if (!added.ok) throw new Error(added.message);
      },
      { playlistId, id },
    );
    await wordsUp(show, 11);
    const first = () =>
      win.evaluate(
        async (id) =>
          (await (globalThis as PageGlobals).drashti.library.getPresentation(id))?.groups[0]?.slides[0]?.slide
            .id ?? null,
        id,
      );
    const old = await first();
    await expect.poll(async () => (await look(win)).next).toBe(old);
    file('Placeholder again', 'Placeholder new words', 3);
    const many = Array.from({ length: 900 }, (_, i) =>
      file(`Placeholder many ${String(i)}`, `Placeholder ${String(i)}`, 40),
    );
    let over = 0;
    const from = Date.now();
    const done = win
      .evaluate(
        (files) => (globalThis as PageGlobals).drashti.library.importPaths(files, { onConflict: 'replace' }),
        [again, ...many],
      )
      .then((result) => {
        over = Date.now() - from;
        return result.ok ? result.run.totals.imported + result.run.totals.replaced : result.message;
      });
    await expect.poll(first, { timeout: 60_000, intervals: [20] }).not.toBe(old);
    const now = await first();
    const wrote = Date.now() - from;
    await expect
      .poll(async () => (await look(win)).next, {
        timeout: 1000,
        intervals: [20],
        message: 'Up next has the new slide',
      })
      .toBe(now);
    const named = Date.now() - from;
    if (over > 0) expect(await done, 'files the import took').toBe(many.length + 1);
    expect(
      over,
      `the import still goes on (written at ${String(wrote)} ms, named at ${String(named)} ms)`,
    ).toBe(0);
    await next();
    await slideIs(win, hall, now, 'and Next puts it up');
    expect(await done, 'files the import took').toBe(many.length + 1);
    console.log(
      `CROWD import: written at ${String(wrote)} ms, named at ${String(named)} ms, over at ${String(over)} ms`,
    );
  } finally {
    await app.close();
  }
});

/** The first pretend display's id (main/outputs/electron-outputs.ts EXTRA_DISPLAY_ID). */
const PRETEND = 900_000_000;
/** A projector as the system lists it; never one of this computer's own. */
interface Projector {
  id: number;
  label: string;
  x: number;
  width: number;
  height: number;
  scale: number;
}
/** The projectors there are now, which of them the system calls the main display, and the hall's window at its size. */
const plugged = (app: ElectronApplication, list: Projector[], main: number | null = null) =>
  app.evaluate(
    ({ screen, BrowserWindow }, { list, main }) => {
      const g = globalThis as {
        crowdScreens?: { all: () => Electron.Display[]; first: () => Electron.Display };
        drashtiTestDisplays?: (n: number) => void;
      };
      g.crowdScreens ??= {
        all: screen.getAllDisplays.bind(screen),
        first: screen.getPrimaryDisplay.bind(screen),
      };
      const { all, first } = g.crowdScreens;
      const own = first();
      const made = list.map((p): Electron.Display => ({
        ...own,
        id: p.id,
        label: p.label,
        internal: false,
        scaleFactor: p.scale,
        size: { width: p.width, height: p.height },
        workAreaSize: { width: p.width, height: p.height },
        bounds: { x: p.x, y: 60, width: p.width, height: p.height },
        workArea: { x: p.x, y: 60, width: p.width, height: p.height },
      }));
      screen.getAllDisplays = () => [...all(), ...made];
      screen.getPrimaryDisplay = () => made.find((d) => d.id === main) ?? first();
      for (const w of BrowserWindow.getAllWindows())
        if (list[0] && w.webContents.getURL().includes('output.html'))
          w.setContentSize(Math.round(list[0].width / 2), Math.round(list[0].height / 2));
      g.drashtiTestDisplays?.(0);
    },
    { list, main },
  );
/** The hall's windows: whether each is on show. */
const hallWindows = (app: ElectronApplication): Promise<boolean[]> =>
  app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()
      .filter((w) => !w.isDestroyed() && w.webContents.getURL().includes('output.html'))
      .map((w) => w.isVisible()),
  );
const SCREEN_ENV = { DRASHTI_EXTRA_DISPLAYS: '1', DRASHTI_TEST_DISPLAY_CHANGES: '1' };
const ACTS = Number(process.env['CROWD_SCREENS'] ?? '80');

test(`${String(ACTS)} times the projector is unplugged, plugged in, swapped, changed in size or scale, or made the main display while Next and Back are pressed (seed ${String(SEED)}): the hall has the slide LIVE says as soon as it is back`, async () => {
  test.setTimeout(4 * 60_000 + ACTS * 6000);
  const show = await sabha(SCREEN_ENV, 1);
  const { app, win } = show;
  let { hall } = show;
  try {
    await begin(show);
    const { ids } = await wordsUp(show, 0);
    const chance = mulberry32(SEED);
    const upTo = (n: number) => Math.floor(chance() * n);
    const projector: Projector = {
      id: PRETEND,
      label: 'Extra display 1',
      x: 60,
      width: 1280,
      height: 720,
      scale: 1,
    };
    const second: Projector = { ...projector, id: PRETEND + 1, label: 'Placeholder second', x: 1500 };
    let at = 0;
    let there = true;
    let two = false;
    let main: number | null = null;
    const back: number[] = [];
    const done: string[] = [];
    let changes = 0;
    for (let i = 1; i <= ACTS && Date.now() < UNTIL; i++) {
      changes = i;
      const act = ['away', 'away', 'size', 'scale', 'second', 'swap', 'main'][upTo(7)] ?? 'size';
      if (!there || act === 'away') there = !there;
      else if (act === 'size')
        [projector.width, projector.height] = (
          [
            [1920, 1080],
            [1024, 768],
            [1280, 720],
            [1280, 800],
          ] as const
        )[upTo(4)] ?? [1280, 720];
      else if (act === 'scale') projector.scale = [1, 1.25, 1.5, 2][upTo(4)] ?? 1;
      else if (act === 'second') two = !two;
      else if (act === 'swap') [projector.x, second.x] = [second.x, projector.x];
      else main = main === null ? PRETEND : null;
      const forward = at === 0 || (at < 11 && chance() < 0.6);
      at += forward ? 1 : -1;
      done.push(`${there ? act : 'unplugged'} + ${forward ? 'Next' : 'Back'}`);
      const said = `seed ${String(SEED)}, ${String(i)}: ${done.slice(-4).join(', ')}`;
      const list = [...(there ? [projector] : []), ...(two ? [second] : [])];
      const began = Date.now();
      await Promise.all([
        plugged(app, list, there ? main : null),
        win.keyboard.press(forward ? 'Space' : 'ArrowLeft'),
      ]);
      await expect.poll(async () => (await look(win)).slide, { message: `${said}: LIVE` }).toBe(ids[at]);
      // Every tenth time it stays away longer than Drashti keeps its window (10 s): closed, and opened anew.
      if (!there && i % 10 === 0) await expect.poll(() => hallWindows(app), { timeout: 20_000 }).toEqual([]);
      await expect
        .poll(
          async () => {
            const windows = await hallWindows(app);
            if (!there) return windows.every((on) => !on);
            if (windows.length !== 1 || !windows[0]) return windows;
            if (hall.isClosed()) hall = await outputPage(app);
            return (await hallShows(hall)).slide === ids[at];
          },
          {
            timeout: 20_000,
            message: `${said}: ${there ? 'one window, on the slide up' : 'no window left on show'}`,
            intervals: [20],
          },
        )
        .toBe(true);
      if (there) back.push(Date.now() - began);
    }
    console.log(
      `CROWD screens, seed ${String(SEED)}: ${String(changes)} changes; the slide in the hall again, ms: p50 ${quantile(back, 0.5).toFixed(0)}, most ${Math.max(...back).toFixed(0)}`,
    );
  } finally {
    await app.close();
  }
});

test('two projectors of one name, the hall’s in the other one’s socket: dark and said so at once, and one press has LIVE’s slide on it', async () => {
  const show = await sabha(SCREEN_ENV, 1);
  const { app, win } = show;
  try {
    await begin(show);
    const { ids } = await wordsUp(show, 0);
    const projector: Projector = {
      id: PRETEND,
      label: 'Extra display 1',
      x: 60,
      width: 1280,
      height: 720,
      scale: 1,
    };
    const twin: Projector = { ...projector, id: PRETEND + 1, x: 1500 };
    await plugged(app, [projector, twin]);
    const given = await win.evaluate(
      (id) => (globalThis as PageGlobals).drashti.screens.setJob(id, 'none'),
      twin.id,
    );
    expect(given.ok, 'the other one is Not used').toBe(true);
    await expect.poll(() => hallWindows(app)).toEqual([true]);
    const dark = win.getByTestId('hall-dark-notice');
    await expect(dark, 'nothing is said while the hall has its picture').toHaveCount(0);
    await plugged(app, [{ ...twin, x: projector.x }]);
    await expect(dark, 'the hall is dark, and the window says so').toBeVisible({ timeout: 3000 });
    expect(await hallWindows(app), 'no picture on a display it cannot tell').toEqual([false]);
    await win.screenshot({ path: test.info().outputPath('hall-dark.png') });
    await win.keyboard.press('Space');
    await dark.getByTestId('hall-dark-show-there').click();
    // (Keep these screens? is asked too, but never in tests that are not about it: DRASHTI_TEST_KEEP_SCREENS.)
    await expect.poll(async () => (await hallWindows(app)).filter(Boolean)).toEqual([true]);
    await expect(dark).toHaveCount(0);
    // The window of the display that is away is kept hidden for 10 s; then this one is alone.
    await expect.poll(() => hallWindows(app), { timeout: 20_000 }).toEqual([true]);
    await slideIs(win, await outputPage(app), ids[1] ?? '', 'the hall again');
    // It was only the cable: both show the audience picture, the hall's never the stage's.
    await plugged(app, [projector, twin]);
    await expect.poll(() => hallWindows(app)).toEqual([true, true]);
    const roles = await win.evaluate(async () =>
      (await (globalThis as PageGlobals).drashti.screens.get()).uses.map((u) => u.role),
    );
    expect(roles.filter((role) => role !== null)).toEqual(['audience', 'audience']);
  } finally {
    await app.close();
  }
});

test('Clear all double-clicked, as an icon is: the hall stays clear, and one press on Put it back after that brings it back', async () => {
  const show = await sabha();
  const { win, hall } = show;
  try {
    await begin(show);
    const { ids } = await wordsUp(show, 2);
    const slide = ids[2] ?? '';
    const box = await win.locator('[data-clear-identity="all"]').boundingBox();
    if (!box) throw new Error('no Clear all');
    const press = async (nth: number) => {
      await win.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await win.mouse.down({ clickCount: nth });
      await win.mouse.up({ clickCount: nth });
    };
    for (const apart of [0, 60, 120, 250, 400]) {
      await press(1);
      if (apart > 0) await letTimePass(win, apart, 'the hand between the two presses of a double-click');
      await press(2);
      await slideIs(win, hall, null, `${String(apart)} ms apart: clear`);
      await holdStill(
        async () => (await look(win)).slide === null,
        500,
        `${String(apart)} ms apart: nothing is brought back`,
      );
      await win.getByTestId('put-back').click();
      await slideIs(win, hall, slide, 'Put it back');
    }
  } finally {
    await show.app.close();
  }
});

test('Drashti hidden by the Mac (Hide Drashti, or Hide Others in another app): the hall keeps its picture, and Next goes on', async () => {
  test.skip(process.platform !== 'darwin', 'the Mac’s own Hide');
  const show = await sabha(SCREEN_ENV, 1);
  const { app, win, hall } = show;
  try {
    await begin(show);
    const { ids } = await wordsUp(show, 0);
    await expect.poll(() => hallWindows(app)).toEqual([true]);
    for (let i = 1; i <= 4; i++) {
      await app.evaluate(({ app }) => {
        app.hide();
      });
      await expect
        .poll(() => hallWindows(app), {
          timeout: 2000,
          message: 'the hall’s window is on show',
          intervals: [20],
        })
        .toEqual([true]);
      await holdStill(async () => (await hallWindows(app))[0] === true, 500, 'and stays so');
      await win.keyboard.press('Space');
      await slideIs(win, hall, ids[i] ?? '', 'Next');
    }
    // With its projector away it stays hidden, whatever the Mac hides.
    await plugged(app, []);
    await expect.poll(() => hallWindows(app)).toEqual([false]);
    await app.evaluate(({ app }) => {
      app.hide();
    });
    await holdStill(async () => (await hallWindows(app))[0] !== true, 1000, 'no window for a display away');
  } finally {
    await app.close();
  }
});

test('a verse shown in pieces, Drashti stopped dead: the same words are back in the hall at the next start', async () => {
  test.setTimeout(240_000);
  const file = join(mkdtempSync(join(tmpdir(), 'drashti-crowd-book-')), 'placeholder-book.json');
  const lines = (what: string, many: number, by: string) =>
    Array.from({ length: many }, (_, i) => `${what} ${String(i + 1)}.`).join(by);
  writeFileSync(
    file,
    JSON.stringify({
      format: 'drashti-shastra',
      version: 1,
      name: 'Placeholder Pieces',
      abbreviation: 'PP',
      items: [1, 2, 3].map((n) => ({
        number: n,
        text: {
          sa: lines(`नमूना श्लोकः ${String(n)}`, 14, '\n'),
          en: lines(`Placeholder sentence ${String(n)}`, 30, ' '),
        },
      })),
    }),
  );
  let { app, userData } = await launchApp();
  /** The words the hall shows, those of the slide that is up. */
  const words = async () =>
    (await outputPage(app)).evaluate(
      () =>
        document.querySelector('[data-layer="slide"]:not([data-fading="true"]) [data-slide]')?.textContent ??
        document.querySelector('[data-testid="lower-third"]')?.textContent ??
        '',
    );
  try {
    let win = await operatorPage(app);
    await operatorReady(win);
    await importAndGetIds(win, [file]);
    await setUpScreen(win);
    for (const where of ['keyfill', 'audience'] as const) {
      const id = await win.evaluate(async (where) => {
        const d = (globalThis as PageGlobals).drashti;
        const group = (await d.screens.get()).groups.find((g) => g.name === 'Main Hall')?.id ?? '';
        for (const done of [
          await d.screens.setGroupRole(group, where),
          await d.screens.setGroupLanguages(group, where === 'audience' ? ['en'] : null),
        ])
          if (!done.ok) throw new Error(done.message);
        // The second verse, from its first piece on to its third.
        const presentationId = 'shastra:pp#1-3';
        for (let slideIndex = 0; slideIndex < 60; slideIndex++) {
          const went = await d.engine.dispatch({ type: 'goLive', presentationId, slideIndex });
          if (!went.ok) throw new Error(`no third piece of the second verse: ${went.message}`);
          const { state } = await d.engine.snapshot();
          if (state.layers.slide?.slide.id.endsWith('#2.3')) return state.layers.slide.slide.id;
        }
        throw new Error('no third piece of the second verse');
      }, where);
      await outputReady(await outputPage(app));
      await expect.poll(words).toMatch(/2 \d/u);
      await holdStill(async () => (await words()) !== '', 1200, 'saved, and the change of slide over');
      const before = await words();
      await killApp(app);
      ({ app, userData } = await relaunchApp(userData));
      win = await operatorPage(app);
      await operatorReady(win);
      await outputReady(await outputPage(app));
      await expect
        .poll(
          () =>
            win.evaluate(
              async () =>
                (await (globalThis as PageGlobals).drashti.engine.snapshot()).state.layers.slide?.slide.id ??
                'nothing up',
            ),
          { message: `${where}: the piece of the verse that was up` },
        )
        .toBe(id);
      await expect.poll(words, { message: `${where}: the words the hall showed` }).toBe(before);
    }
  } finally {
    await app.close().catch(() => undefined);
  }
});

/*
 * What careless hands do all evening: the mouse half pressed as another's Next moves the list under it, the wrong button
 * of the mouse, a press begun in one place and let go in another, a menu left open, a key and a click at once. Every
 * fault is said at the end, one a line.
 */
test('careless hands: a list that moves under the mouse, the wrong mouse button, a press let go elsewhere, a menu left open, a clicked button held as Space comes', async () => {
  test.setTimeout(5 * 60_000);
  const show = await sabha();
  const { app, win, hall, model } = show;
  const wrong: string[] = [];
  try {
    await begin(show);
    const words = await wordsUp(show, 0);
    const last = model.rows[3];
    if (last?.item?.kind !== 'presentation') throw new Error('no last row');
    const lastIds = (model.pres.get(last.item.presentationId) ?? []).map((s) => s.id);
    const thumb = (item: string, index: number) =>
      win.locator(`[data-item-row="${item}"] [data-testid="slide-thumb"][data-index="${String(index)}"]`);
    const upNow = async () => (await look(win)).slide;
    /** The slide named is up within two seconds, and is what the hall shows. */
    const comes = async (id: string | undefined, why: string) => {
      try {
        await expect.poll(upNow, { timeout: 2000 }).toBe(id ?? 'none');
        await expect.poll(async () => (await hallShows(hall)).slide, { timeout: 2000 }).toBe(id ?? 'none');
      } catch {
        const all = [
          ...words.ids.map((s, i) => [s, `words ${String(i + 1)}`]),
          ...lastIds.map((s, i) => [s, `page ${String(i + 1)}`]),
        ];
        const named = (s: string | null | undefined) => all.find(([one]) => one === s)?.[1] ?? String(s);
        wrong.push(`${why}: ${named(await upNow())} is up, not ${named(id)}`);
      }
    };
    const stays = async (id: string | undefined, why: string) => {
      const over = performance.now() + 400;
      let up = await upNow();
      while (performance.now() < over && up === id) up = await upNow();
      if (up !== id) wrong.push(`${why}: something else went up`);
    };
    const words1 = (index: number) =>
      win.evaluate((c) => (globalThis as PageGlobals).drashti.engine.dispatch(c as never), {
        type: 'goLive',
        presentationId: words.id,
        slideIndex: index,
        playlist: { playlistId: show.playlistId, itemId: words.item },
      });
    /** The first words up again, and in view: nothing is left to wind the list by itself. */
    const home = async () => {
      await words1(0);
      await comes(words.ids[0], 'the first words again');
      await expect(thumb(words.item, 0), 'LIVE in view again').toBeInViewport();
    };
    /** The list wound to one of the last deck's pages, far from LIVE, and the mouse brought onto it. */
    const aim = async (index: number) => {
      await home();
      const one = thumb(last.id, index);
      await one.evaluate((el) => {
        el.scrollIntoView({ block: 'center' });
      });
      const box = await one.boundingBox();
      if (!box) throw new Error('no such slide in the list');
      const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      await win.mouse.move(at.x - 60, at.y - 10);
      await win.mouse.move(at.x, at.y, { steps: 6 });
      return at;
    };
    const theirNext = async () => {
      await win.evaluate(() => (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'next' }));
      await comes(words.ids[1], 'another helper’s Next');
      await win.evaluate(
        () => new Promise((drawn) => requestAnimationFrame(() => requestAnimationFrame(drawn))),
      );
    };

    /** Whether a row's middle is seen where it stands. */
    const seen = (row: Element) => {
      const { x, y, width, height } = row.getBoundingClientRect();
      return row.contains(document.elementFromPoint(x + width / 2, y + height / 2));
    };
    await win.evaluate(() => {
      const { crowd } = globalThis as CrowdGlobals;
      crowd.looks = [];
      const page = globalThis as typeof globalThis & { rested?: number };
      let moved = 0;
      window.addEventListener('pointermove', () => (moved = performance.now()), true);
      window.addEventListener('pointerdown', () => (page.rested = performance.now() - moved), true);
    });
    for (const index of [3, 6, 9]) {
      await aim(index);
      await win.mouse.down();
      await theirNext();
      await win.mouse.up();
      await comes(lastIds[index], 'a slide pressed as another’s Next came between down and up');

      // Judged only when the hand was quick, as a hand is: at rest for 0.7 s first, LIVE comes into view rightly.
      let rested = Infinity;
      for (let go = 0; go < 8 && rested > 600; go += 1) {
        await aim(index);
        await theirNext();
        await win.mouse.down();
        await win.mouse.up();
        rested = await win.evaluate(
          () => (globalThis as typeof globalThis & { rested?: number }).rested ?? Infinity,
        );
      }
      if (rested > 600) wrong.push('a slide aimed at: never pressed quickly enough here');
      else await comes(lastIds[index], 'a slide aimed at, another’s Next just before the press');
    }
    // A hand that rests on the list: LIVE comes into view, as it always did.
    await aim(9);
    await letTimePass(win, 1500, 'the hand rests');
    await theirNext();
    try {
      await expect(thumb(words.item, 1)).toBeInViewport({ timeout: 1500 });
    } catch {
      wrong.push('a hand resting on the list: LIVE never came into view');
    }

    // A slide in sight pressed, or the last strip of one at the edge of the list, the list then rolled on to look at the
    // next songs, the hand at rest there: it stays there.
    for (const [index, strip] of [
      [2, false],
      [5, true],
    ] as const) {
      await home();
      const pressed = thumb(words.item, index);
      const by = strip ? 'by its last strip at the edge of the list' : 'in sight';
      const at = await pressed.evaluate((el, strip) => {
        el.scrollIntoView({ block: strip ? 'start' : 'center' });
        let list = el.parentElement;
        while (
          list &&
          !(list.scrollHeight > list.clientHeight && getComputedStyle(list).overflowY !== 'visible')
        )
          list = list.parentElement;
        const above = el.getBoundingClientRect().top - (list?.getBoundingClientRect().top ?? 0);
        if (strip) list?.scrollBy({ top: above + el.clientHeight * 0.7, behavior: 'instant' });
        const { x, y, width, height } = el.getBoundingClientRect();
        return { x: x + width / 2, y: y + height * (strip ? 0.88 : 0.5) };
      }, strip);
      expect(await pressed.evaluate(seen), `the slide to press ${by}: its middle in sight`).toBe(!strip);
      await win.mouse.move(at.x, at.y);
      await win.mouse.down();
      await win.mouse.up();
      await comes(words.ids[index], `a slide pressed ${by}`);
      await win.mouse.wheel(0, 1400);
      await expect(pressed, 'the list rolled on, LIVE out of sight').not.toBeInViewport();
      let ahead = NaN;
      await expect
        .poll(async () => {
          const was = ahead;
          ahead = await thumb(last.id, 0).evaluate((el) => el.getBoundingClientRect().top);
          return ahead === was;
        })
        .toBe(true);
      await letTimePass(win, 2000, 'the hand rests on the next songs');
      const after = await thumb(last.id, 0).evaluate((el) => el.getBoundingClientRect().top);
      if (Math.abs(after - ahead) > 1 || (await pressed.evaluate(seen)))
        wrong.push(
          `a slide pressed ${by}, then the list rolled on and the hand at rest: the list went back by itself`,
        );
    }

    // The mouse rests on the list, far from LIVE, and Next is pressed on the keyboard, four times quickly: LIVE is in view
    // in the first frame that marks it, each time.
    const far = await aim(9);
    await letTimePass(win, 1000, 'the mouse rests on the list');
    for (const index of [1, 2, 3, 4]) {
      await thumb(last.id, 9).evaluate((el) => {
        el.scrollIntoView({ block: 'center' });
      });
      await win.evaluate(
        ([item, index]) => {
          const page = globalThis as typeof globalThis & { firstLive?: Promise<boolean> };
          page.firstLive = new Promise((seen) => {
            const look = () => {
              const row = document.querySelector(
                `[data-item-row="${item ?? ''}"] [data-testid="slide-thumb"][data-index="${index ?? ''}"]`,
              );
              if (row?.getAttribute('aria-current') !== 'true') return void requestAnimationFrame(look);
              const { x, y, width, height } = row.getBoundingClientRect();
              seen(row.contains(document.elementFromPoint(x + width / 2, y + height / 2)));
            };
            look();
          });
        },
        [words.item, String(index)],
      );
      await win.keyboard.press('Space');
      const inView = await win.evaluate(
        () => (globalThis as typeof globalThis & { firstLive?: Promise<boolean> }).firstLive,
      );
      if (!inView)
        wrong.push(
          `Next by the keyboard, the mouse at rest: words ${String(index + 1)} not in view as it turned live`,
        );
      await comes(words.ids[index], 'Next by the keyboard, the mouse at rest on the list');
    }

    // A finger on a page: another's Next comes before it lifts, the page goes up; or it winds the list, which stays its own.
    const topOf = (one: ReturnType<typeof thumb>) => one.evaluate((el) => el.getBoundingClientRect().top);
    const inViewSoon = async (what: string) => {
      try {
        await expect(thumb(words.item, 1)).toBeInViewport({ timeout: 2500 });
      } catch {
        wrong.push(`${what}: LIVE never came into view`);
      }
    };
    const cdp = await win.context().newCDPSession(win);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', y?: number) =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: y === undefined ? [] : [{ x: Math.round(far.x), y: Math.round(y) }],
      });
    let tapped = Infinity;
    for (let go = 0; go < 6 && tapped > 400; go += 1) {
      const { y } = await aim(6);
      const from = performance.now();
      await touch('touchStart', y);
      await theirNext();
      await touch('touchEnd');
      tapped = performance.now() - from;
      // Longer than a tap, it is a press held, which opens the slide's menu.
      if (tapped <= 400)
        await comes(lastIds[6], 'a slide tapped as another’s Next came before the finger lifted');
      else await win.keyboard.press('Escape');
    }
    if (tapped > 400) wrong.push('the finger: never quick enough to be a tap here');
    const { y } = await aim(6);
    await touch('touchStart', y);
    for (const by of [10, 25, 45, 70]) await touch('touchMove', y - by);
    await letTimePass(win, 1000, 'the finger, down still, rests');
    const wound = await topOf(thumb(last.id, 6));
    await theirNext();
    await letTimePass(win, 1000, 'LIVE would be in view by now');
    if (Math.abs((await topOf(thumb(last.id, 6))) - wound) > 1)
      wrong.push('a finger holding the list: the list wound itself');
    await touch('touchEnd');
    await inViewSoon('a finger lifted from the list');

    // A slide picked up, another's Next meanwhile: the list stays, and the slide lands where it was let go.
    await home();
    const [taken, target] = [thumb(words.item, 10), thumb(words.item, 8)];
    await taken.evaluate((el) => {
      el.scrollIntoView({ block: 'center' });
    });
    const [picked, place] = [await taken.boundingBox(), await target.boundingBox()];
    if (!picked || !place) throw new Error('no slide to drag');
    await win.mouse.move(picked.x + picked.width / 2, picked.y + picked.height / 2);
    await win.mouse.down();
    await win.mouse.move(picked.x + picked.width / 2 + 8, picked.y + picked.height / 2 - 8);
    await win.mouse.move(picked.x + picked.width / 2 + 12, picked.y + picked.height / 2 - 12);
    const lay = await topOf(target);
    await theirNext();
    await letTimePass(win, 1000, 'LIVE would be in view by now');
    if (Math.abs((await topOf(target)) - lay) > 1) wrong.push('a slide being dragged: the list wound itself');
    await win.mouse.move(place.x + place.width / 2, place.y + 3, { steps: 5 });
    await win.mouse.up();
    const landed = () =>
      win
        .locator(`[data-item-row="${words.item}"] [data-testid="slide-thumb"]`)
        .evaluateAll((all) => all.map((r) => r.getAttribute('data-slide-id')));
    try {
      await expect
        .poll(landed, { timeout: 5000 })
        .toEqual([
          ...words.ids.slice(0, 8),
          words.ids[10],
          words.ids[8],
          words.ids[9],
          ...words.ids.slice(11),
        ]);
    } catch {
      const order = (await landed()).map((s) => String(words.ids.indexOf(s ?? '') + 1)).join(' ');
      wrong.push(`words 11 dragged above words 9 as another’s Next came: ${order}`);
    }
    await inViewSoon('a slide dropped');

    const next = await win.getByTestId('show-next').boundingBox();
    if (!next) throw new Error('no Next');
    const on = { x: next.x + next.width / 2, y: next.y + next.height / 2 };
    const off = { x: on.x, y: on.y - 260 };
    await words1(2);
    await comes(words.ids[2], 'the third words');
    for (const button of ['right', 'middle'] as const) {
      await win.mouse.click(on.x, on.y, { button });
      await stays(words.ids[2], `the ${button} mouse button on Next`);
      await win.keyboard.press('Escape');
    }
    await win.mouse.move(on.x, on.y);
    await win.mouse.down();
    await win.mouse.move(off.x, off.y, { steps: 4 });
    await win.mouse.up();
    await stays(words.ids[2], 'Next pressed and let go elsewhere');
    await win.mouse.move(off.x, off.y);
    await win.mouse.down();
    await win.mouse.move(on.x, on.y, { steps: 4 });
    await win.mouse.up();
    await stays(words.ids[2], 'the mouse pressed elsewhere and let go on Next');
    // Next held by the mouse as Space comes: two presses, two steps.
    await win.mouse.move(on.x, on.y);
    await win.mouse.down();
    await win.keyboard.press('Space');
    await win.mouse.up();
    await comes(words.ids[4], 'Next held by the mouse as Space came');
    // Three quick clicks are three presses.
    await win.mouse.click(on.x, on.y, { clickCount: 3 });
    await comes(words.ids[7], 'Next clicked three times');
    // Black-out or Oops held by the mouse as Space comes: Next, then that button once.
    const centre = async (id: string) => {
      const box = await win.getByTestId(id).boundingBox();
      if (!box) throw new Error(`no ${id}`);
      return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
    };
    for (const [id, up, cover] of [
      ['blackout-button', 3, 'blackout'],
      ['show-oops', 2, null],
    ] as const) {
      await words1(2);
      await comes(words.ids[2], 'the third words');
      const at = await centre(id);
      await win.mouse.move(at.x, at.y);
      await win.mouse.down();
      await win.keyboard.press('Space');
      await comes(words.ids[3], `Space as the mouse held ${id}`);
      await win.mouse.up();
      await comes(words.ids[up], `${id} let go after Space`);
      await stays(words.ids[up], `${id} let go after Space`);
      const now = (await look(win)).cover;
      if (now !== cover) wrong.push(`${id} let go after Space: the cover is ${String(now)}`);
    }
    // The other way about: Space held as the mouse presses Next, let go before the mouse or after it: two steps.
    for (const spaceFirst of [true, false]) {
      await words1(2);
      await comes(words.ids[2], 'the third words');
      await win.mouse.move(on.x, on.y);
      await win.keyboard.down('Space');
      await win.mouse.down();
      if (spaceFirst) await win.keyboard.up('Space');
      await win.mouse.up();
      if (!spaceFirst) await win.keyboard.up('Space');
      const said = `Space held as the mouse pressed Next, ${spaceFirst ? 'Space' : 'the mouse'} let go first`;
      await comes(words.ids[4], said);
      await stays(words.ids[4], said);
    }
    // A slide's menu left open keeps the clicker's key to itself (docs/design.md, Menus); closed, it is Next's again.
    await words1(2);
    await comes(words.ids[2], 'the third words');
    await thumb(words.item, 4).click({ button: 'right' });
    await expect(win.getByRole('menu')).toBeVisible();
    await win.keyboard.press('PageDown');
    await stays(words.ids[2], 'the clicker with a slide’s menu left open');
    await win.keyboard.press('Escape');
    await win.keyboard.press('PageDown');
    await comes(words.ids[3], 'the clicker once the menu is closed');
    // A clicked button has the keyboard: Space held long is one Next, and not that button again; Enter held is one press.
    await words1(2);
    await comes(words.ids[2], 'the third words');
    const hold = async (key: string) => {
      for (let n = 0; n < 15; n++) {
        await win.keyboard.down(key);
        await letTimePass(win, 35, 'a held key repeats about 30 times a second');
      }
      await win.keyboard.up(key);
    };
    await win.mouse.click(on.x, on.y);
    await comes(words.ids[3], 'Next clicked');
    await hold('Space');
    await comes(words.ids[4], 'Space held after Next was clicked');
    await hold('Enter');
    await comes(words.ids[5], 'Enter held after Next was clicked');
    await win.getByTestId('blackout-button').click();
    await hold('Space');
    await comes(words.ids[6], 'Space held after Black-out was clicked');
    if ((await look(win)).cover !== null)
      wrong.push('Space held after Black-out was clicked: the hall is black');
    expect(wrong, wrong.join('\n')).toEqual([]);
  } finally {
    await app.close();
  }
});

/*
 * One helper has a slide's menu open, or a slide in the air under the mouse, as another deletes a slide above it: the
 * slide meant is the one taken out of its deck, or moved, never the one that has its number now.
 */
test('a slide’s menu open, or a slide being dragged, as another helper deletes one above it: the slide meant is the one that moves', async () => {
  test.setTimeout(3 * 60_000);
  const show = await sabha();
  const { app, win } = show;
  const wrong: string[] = [];
  try {
    await begin(show);
    const { id, ids, item } = await wordsUp(show, 0);
    const word = (one: string | undefined) => `words ${String(ids.indexOf(one ?? '') + 1)}`;
    const rowsOf = (itemId: string) => win.locator(`[data-item-row="${itemId}"] [data-testid="slide-thumb"]`);
    const drawn = async (itemId: string) =>
      (await rowsOf(itemId).evaluateAll((all) => all.map((r) => r.getAttribute('data-slide-id') ?? ''))).map(
        word,
      );
    const rowOf = (one: string | undefined) =>
      win.locator(`[data-item-row="${item}"] [data-slide-id="${one ?? ''}"]`);
    const items = () =>
      win
        .getByTestId('open-playlist')
        .getByTestId('playlist-item')
        .evaluateAll((all) => all.map((i) => i.getAttribute('data-item-id') ?? ''));
    const deletedAbove = async (one: string | undefined) => {
      await edit(win, id, { out: one ?? '' });
      await expect(rowOf(one), 'the slide another helper deleted is gone from the list').toHaveCount(0);
    };

    // The menu of the fifth, the third deleted by another helper meanwhile.
    const before = await items();
    await rowOf(ids[4]).click({ button: 'right' });
    const own = win.getByRole('menu').getByRole('menuitem', { name: 'Make it an item of its own' });
    await expect(own).toBeVisible();
    await deletedAbove(ids[2]);
    if ((await own.count()) === 0) wrong.push('the menu: closed by the other helper’s change');
    else {
      await own.click();
      await expect.poll(async () => (await items()).length).toBe(before.length + 1);
      const made = (await items()).find((i) => !before.includes(i)) ?? '';
      await expect(rowsOf(made)).toHaveCount(1);
      const [alone] = await drawn(made);
      if (alone !== word(ids[4]))
        wrong.push(`the menu of ${word(ids[4])}: ${String(alone)} became an item of its own`);
    }

    // The ninth picked up, to be the second; the fourth deleted by another helper while it is in the air.
    await rowOf(ids[8]).evaluate((el) => {
      el.scrollIntoView({ block: 'center' });
    });
    await win.evaluate(() => {
      const note = (e: Event) => {
        const row = (e.target as Element | null)?.closest('[data-slide-id]');
        (globalThis as typeof globalThis & { inAir?: string }).inAir =
          row?.getAttribute('data-slide-id') ?? 'something else';
      };
      window.addEventListener('dragstart', note, { capture: true, once: true });
    });
    const from = await rowOf(ids[8]).boundingBox();
    if (!from) throw new Error('no row to drag');
    await win.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await win.mouse.down();
    await win.mouse.move(from.x + from.width / 2 + 8, from.y + from.height / 2 - 8);
    await win.mouse.move(from.x + from.width / 2 + 12, from.y + from.height / 2 - 12);
    expect(
      await win.evaluate(() => (globalThis as typeof globalThis & { inAir?: string }).inAir),
      'the slide in the air is the one picked up',
    ).toBe(ids[8]);
    await deletedAbove(ids[3]);
    const left = (await drawn(item)).filter((w) => w !== word(ids[8]));
    await rowOf(ids[1]).evaluate((el) => {
      el.scrollIntoView({ block: 'nearest' });
    });
    const to = await rowOf(ids[1]).boundingBox();
    if (!to) throw new Error('no row to drop on');
    await win.mouse.move(to.x + to.width / 2, to.y + 3, { steps: 5 });
    await win.mouse.up();
    const want = left.toSpliced(1, 0, word(ids[8]));
    try {
      await expect.poll(() => drawn(item), { timeout: 5000 }).toEqual(want);
    } catch {
      wrong.push(`dragged ${word(ids[8])} to the second place: ${(await drawn(item)).join(', ')}`);
    }
    expect(wrong, 'the slide meant is the one that moves').toEqual([]);
  } finally {
    await app.close();
  }
});
