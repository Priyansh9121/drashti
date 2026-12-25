import { type ElectronApplication, expect, test, type Page } from '@playwright/test';
import { createHmac } from 'node:crypto';
import { createServer, type IncomingHttpHeaders, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { makeTestDeck, placeholderDeckMedia } from '../../../src/main/import/testing/make-deck';
import { SIMPLE_MODE_REFUSAL } from '../../../src/shared/controls/mode';
import { expectNoSeriousA11yIssues } from '../helpers/a11y';
import type { PageGlobals } from '../helpers/helpers';
import {
  chooseMenuItem,
  holdStill,
  importAndGetIds,
  launchApp,
  operatorPage,
  operatorReady,
  setTicked,
} from '../helpers/helpers';
import { logText } from '../helpers/log-lines';

/*
 * Events out (Session 28, decision 20): an address on this computer is added, and what it gets ticked;
 * Next reaches it within a second, signed two ways (checked here with node:crypto, apart from Drashti's own
 * code), with ids and kinds only until "Include the words" is ticked; a retry keeps its id; a 410 turns the
 * address off; a receiver that never answers changes neither slide changes nor quitting; Simple Mode cannot
 * open it, and Pro Mode opens it with no PIN (Session 54, E5); a deck's slide Drashti plays itself says only the
 * words on the screens, again at each click (W6's review L11). The receiver is this test, on 127.0.0.1 (the
 * test guard refuses anywhere else). The secret is made by Drashti as the test runs, and searched for in its
 * files afterwards.
 */

const MARKER = 'Zqxeventsmarker';

type Mode = 'ok' | 'fail-once' | 'gone' | 'hang';
interface Got {
  at: number;
  headers: IncomingHttpHeaders;
  body: string;
  type: string;
  data: Record<string, unknown>;
}

async function receiver(): Promise<{
  url: string;
  got: Got[];
  setMode: (m: Mode) => void;
  close: () => Promise<void>;
}> {
  const got: Got[] = [];
  let mode: Mode = 'ok';
  const failed = new Set<string>();
  const hung: ServerResponse[] = [];
  const server: Server = createServer((req, res) => {
    const chunks: Buffer[] = [];
    req.on('data', (c: Buffer) => chunks.push(c));
    req.on('end', () => {
      const body = Buffer.concat(chunks).toString('utf8');
      const parsed = JSON.parse(body) as { type: string; data: Record<string, unknown> };
      got.push({ at: Date.now(), headers: req.headers, body, type: parsed.type, data: parsed.data });
      const id = String(req.headers['webhook-id']);
      if (mode === 'hang') {
        hung.push(res);
        return;
      }
      if (mode === 'gone') res.writeHead(410).end();
      else if (mode === 'fail-once' && !failed.has(id)) {
        failed.add(id);
        res.writeHead(503).end();
      } else res.writeHead(204).end();
    });
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    url: `http://127.0.0.1:${String(port)}/hook/drashti`,
    got,
    setMode: (m) => {
      mode = m;
    },
    close: () =>
      new Promise((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}

/** Standard Webhooks' check and the GitHub-style header's, as a receiver would make them. */
function signedBy(secret: string, g: Got): { standard: boolean; githubStyle: boolean } {
  const id = String(g.headers['webhook-id']);
  const ts = String(g.headers['webhook-timestamp']);
  const key = Buffer.from(secret.replace(/^whsec_/u, ''), 'base64');
  const want = `v1,${createHmac('sha256', key).update(`${id}.${ts}.${g.body}`).digest('base64')}`;
  const github = `sha256=${createHmac('sha256', secret).update(g.body).digest('hex')}`;
  return {
    standard: String(g.headers['webhook-signature']).split(' ').includes(want),
    githubStyle: g.headers['x-drashti-signature-256'] === github,
  };
}

/** Every file under `dir` holding `needle`. */
function filesHolding(dir: string, needle: string): string[] {
  const found: string[] = [];
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    const s = statSync(path);
    if (s.isDirectory()) found.push(...filesHolding(path, needle));
    else if (s.size < 50_000_000 && readFileSync(path).includes(needle)) found.push(path);
  }
  return found;
}

const dispatch = (win: Page, command: Record<string, unknown>) =>
  win.evaluate((c) => (globalThis as PageGlobals).drashti.engine.dispatch(c as never), command);

async function placeholderSlides(win: Page): Promise<string> {
  return win.evaluate(async (marker) => {
    const made = await (globalThis as PageGlobals).drashti.library.newFromWords(
      'Placeholder events',
      `Placeholder first line ${marker}\n\nPlaceholder second line ${marker}\n\nPlaceholder third line ${marker}\n\nPlaceholder fourth line ${marker}`,
    );
    if (!made.ok) throw new Error(made.message);
    return made.id;
  }, MARKER);
}

async function addAddress(win: Page, url: string): Promise<string> {
  const dialog = win.getByTestId('events-dialog');
  await expect(dialog).toBeVisible();
  await dialog.getByTestId('events-url').fill(url);
  await dialog.getByTestId('events-add').click();
  const secret = (await dialog.getByTestId('events-secret-value').textContent()) ?? '';
  expect(secret).toMatch(/^whsec_[A-Za-z0-9+/]+=*$/u);
  // A window sees the host, never the path.
  await expect(dialog.getByTestId('events-host-0')).toHaveText(new URL(url).host);
  await expect(dialog).not.toContainText('/hook/drashti');
  return secret;
}

test('an address on this computer gets each slide within a second of Next, signed, ids only until the words are ticked; a retry keeps its id; a 410 turns it off', async () => {
  test.setTimeout(120_000);
  const r = await receiver();
  const { app, userData } = await launchApp();
  try {
    const win = await operatorPage(app);
    await win.setViewportSize({ width: 1280, height: 860 });
    await operatorReady(win);
    const presentationId = await placeholderSlides(win);

    // Nothing is on by default: the show goes on and nothing is sent.
    await dispatch(win, { type: 'goLive', presentationId, slideIndex: 0 });
    await chooseMenuItem(app, 'events-out');
    const secret = await addAddress(win, r.url);
    const dialog = win.getByTestId('events-dialog');
    await dispatch(win, { type: 'next' });
    await holdStill(() => r.got.length === 0, 500, 'nothing is on yet, so nothing is sent');

    await setTicked(dialog.getByTestId('events-kind-slide.changed-0'), true);
    await setTicked(dialog.getByTestId('events-kind-blackout.changed-0'), true);
    await expect(dialog.getByTestId('events-words-slide.changed-0')).not.toBeChecked();
    await expectNoSeriousA11yIssues(win, 'Events out');
    // Next: there within a second.
    const t0 = Date.now();
    await dispatch(win, { type: 'next' });
    await expect.poll(() => r.got.find((g) => g.type === 'slide.changed')).toBeTruthy();
    const first = r.got.find((g) => g.type === 'slide.changed');
    if (!first) throw new Error('no slide.changed');
    expect(first.at - t0).toBeLessThan(1000);
    expect(first.data).toMatchObject({ presentationId, slideIndex: 2, repeat: false });
    expect(signedBy(secret, first)).toEqual({ standard: true, githubStyle: true });
    expect(first.body).not.toContain(MARKER);

    // Include the words: now they come.
    await setTicked(dialog.getByTestId('events-words-slide.changed-0'), true);
    await dispatch(win, { type: 'goLive', presentationId, slideIndex: 1 });
    await expect.poll(() => r.got.filter((g) => g.type === 'slide.changed').length).toBe(2);
    expect(r.got.at(-1)?.body).toContain(MARKER);
    expect(r.got.at(-1)?.data['slideIndex']).toBe(1);

    // A receiver that fails once: tried again at once, with the same id and a fresh signature.
    r.setMode('fail-once');
    const before = r.got.length;
    await dispatch(win, { type: 'setBlackout', on: true });
    await expect.poll(() => r.got.length).toBe(before + 2);
    const [tried, again] = r.got.slice(before);
    expect(tried?.type).toBe('blackout.changed');
    expect(again?.headers['webhook-id']).toBe(tried?.headers['webhook-id']);
    if (again) expect(signedBy(secret, again).standard).toBe(true);

    // Send a test: said in words.
    r.setMode('ok');
    await dialog.getByTestId('events-test-0').click();
    await expect(dialog.getByTestId('events-test-result-0')).toHaveText(
      'The receiver answered 204: events reach it.',
    );

    // A 410: the address is turned off, the operator told, and nothing more goes to it.
    r.setMode('gone');
    await dispatch(win, { type: 'setBlackout', on: false });
    await expect(win.getByRole('alert').filter({ hasText: 'said it is gone' })).toBeVisible();
    await expect(dialog.getByTestId('events-address-0')).toContainText('Off');
    const sent = r.got.length;
    await dispatch(win, { type: 'next' });
    await holdStill(
      () => r.got.length === sent,
      1000,
      'nothing more goes to an address that said it is gone',
    );

    await app.close();
    // The secret and the address's path are nowhere in Drashti's files as written: only encrypted.
    expect(filesHolding(userData, secret)).toEqual([]);
    expect(filesHolding(userData, '/hook/drashti')).toEqual([]);
  } finally {
    await app.close().catch(() => undefined);
    await r.close();
  }
});

test('a receiver that never answers changes neither slide changes nor quitting', async () => {
  test.setTimeout(120_000);
  const r = await receiver();
  r.setMode('hang');
  const { app, userData } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const presentationId = await placeholderSlides(win);
    await dispatch(win, { type: 'goLive', presentationId, slideIndex: 0 });
    /** How long each of 12 slide changes takes the main process, there and back (the middle one). */
    const changes = async () => {
      const ms: number[] = [];
      for (let i = 0; i < 12; i++) {
        const index = i % 4;
        ms.push(
          await win.evaluate(
            async ({ id, index: slideIndex }) => {
              const t = performance.now();
              await (globalThis as PageGlobals).drashti.engine.dispatch({
                type: 'goLive',
                presentationId: id,
                slideIndex,
              });
              return performance.now() - t;
            },
            { id: presentationId, index },
          ),
        );
      }
      return ms.sort((a, b) => a - b)[6] ?? 0;
    };
    const without = await changes();
    await chooseMenuItem(app, 'events-out');
    await addAddress(win, r.url);
    await setTicked(win.getByTestId('events-dialog').getByTestId('events-kind-slide.changed-0'), true);
    await win.getByTestId('events-dialog').getByRole('button', { name: 'Close', exact: true }).click();
    const withHung = await changes();
    // The receiver has them, unanswered.
    await expect.poll(() => r.got.length).toBeGreaterThan(0);
    expect(withHung).toBeLessThan(without + 25);
    const t = Date.now();
    await app.close();
    const quitMs = Date.now() - t;
    // Judged by Drashti's own quit, as its log says, on its own clock (the owner's answer, Sessions 31–36: under 2 s).
    // The stop that stops the events process, the only one with anything to do with the receiver, by its own time
    // (waiting for a receiver that never answers takes 15 s, the events process's limit for an answer); and all of
    // Drashti's own stops by their work. What they wait on besides (the disk as the library closes, a busy
    // computer) is nothing of the receiver's, and CI's Windows has held them there: 2,219 ms in all once (12 Nov
    // 2026), and 11,793 ms in a test with no receiver at all (alpha.14's gate). The log has each stop's own time.
    // The whole quit (Electron's closing and the processes' exits, which a busy CI computer can slow) gets 30 s
    // (the owner's answer, Sessions 31–36).
    const quitLog = logText(userData);
    const own = /Quit: Drashti's own stops took (\d+) ms \((\d+) ms of it working\)/u.exec(quitLog);
    const each = /Quit: how long each stop took, in ms: (.*)/u.exec(quitLog)?.[1] ?? '';
    const stopMs = new Map(
      each.split(', ').flatMap((stop) => {
        const m = /^(.+) (\d+)$/u.exec(stop);
        return m?.[1] && m[2] ? [[m[1], Number(m[2])] as const] : [];
      }),
    );
    const said = `${own?.[0] ?? 'no line on the stops'}; each: ${each}`;
    if (Number(own?.[1] ?? 0) >= 2000) console.log(`A slow quit, its stops judged by their work: ${said}`);
    const eventsStop = stopMs.get('events out') ?? Infinity;
    expect(eventsStop, `the events process's stop (ms): ${said}`).toBeLessThan(2000);
    expect(Number(own?.[2] ?? Infinity), `Drashti's own stops, working (ms): ${said}`).toBeLessThan(2000);
    expect(quitMs, 'the whole quit (ms)').toBeLessThan(30_000);
  } finally {
    await app.close().catch(() => undefined);
    await r.close();
  }
});

test('Simple Mode cannot open events out, nor read them; Pro Mode opens it with no PIN asked (Session 54, E5)', async () => {
  test.setTimeout(90_000);
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    // Pro Mode: the menu opens it at once, and nothing asks for a PIN.
    await chooseMenuItem(app, 'events-out');
    const dialog = win.getByTestId('events-dialog');
    await expect(dialog).toBeVisible();
    await expect(win.getByRole('dialog')).toHaveCount(1);
    await dialog.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(dialog).toHaveCount(0);

    // Simple Mode: no File menu, and the main process refuses.
    await win.getByRole('button', { name: 'Simple Mode' }).dblclick();
    await expect
      .poll(() => win.evaluate(() => (globalThis as PageGlobals).drashti.app.getMode()))
      .toBe('simple');
    expect(
      await app.evaluate(({ Menu }) => Menu.getApplicationMenu()?.getMenuItemById('events-out') ?? null),
    ).toBeNull();
    const simple = await win.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      return { view: await d.events.view(), add: await d.events.add('http://127.0.0.1:9/x', false) };
    });
    expect(simple.view).toEqual({ available: false, message: SIMPLE_MODE_REFUSAL, addresses: [] });
    expect(simple.add).toEqual({ ok: false, message: SIMPLE_MODE_REFUSAL });
  } finally {
    await app.close().catch(() => undefined);
  }
});

test('a deck’s slide Drashti plays itself sends only the words on the screens, again at each click (W6’s review L11)', async () => {
  test.setTimeout(120_000);
  const r = await receiver();
  const dir = await mkdtemp(join(tmpdir(), 'drashti-events-deck-e2e-'));
  const inch = 914_400;
  const box = { type: 'text' as const, x: inch, w: 10 * inch, h: inch };
  const file = join(dir, 'Placeholder events deck.pptx');
  await writeFile(
    file,
    makeTestDeck(
      [
        {
          key: 'placeholder-clicks',
          bg: '244060',
          transition: { kind: 'fade', dur: 200 },
          notes: '',
          shapes: [
            { ...box, id: 2, name: 'Placeholder title', y: inch / 2, paras: [{ text: 'Placeholder title' }] },
            {
              ...box,
              id: 3,
              name: 'Placeholder leaving',
              y: 2 * inch,
              paras: [{ text: 'Placeholder leaving at click two' }],
            },
            {
              ...box,
              id: 4,
              name: 'Placeholder coming',
              y: 3.5 * inch,
              paras: [{ text: 'Placeholder in at click one' }],
            },
          ],
          effects: [
            { kind: 'fade', target: 4, dur: 300, start: 'click' },
            { kind: 'exit-fade', target: 3, dur: 300, start: 'click' },
          ],
        },
      ],
      placeholderDeckMedia(),
    ),
  );
  // As on a computer with no PowerPoint (CI's): the deck's slide is played by Drashti from its own shapes.
  const { app } = await launchApp({ DRASHTI_TEST_DECK_CONVERTER: '1' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const [presentationId = ''] = await importAndGetIds(win, [file]);
    expect(presentationId).not.toBe('');
    await chooseMenuItem(app, 'events-out');
    await addAddress(win, r.url);
    const dialog = win.getByTestId('events-dialog');
    await setTicked(dialog.getByTestId('events-kind-slide.changed-0'), true);
    await setTicked(dialog.getByTestId('events-words-slide.changed-0'), true);
    const slides = () => r.got.filter((g) => g.type === 'slide.changed');
    /** The slide change the receiver gets for a command: which click shows, and its words. */
    const sentFor = async (command: Record<string, unknown>) => {
      const had = slides().length;
      await dispatch(win, command);
      await expect.poll(() => slides().length).toBe(had + 1);
      const got = slides().at(-1);
      expect(got?.data).toMatchObject({ presentationId, slideIndex: 0 });
      return { step: got?.data['step'], words: String(got?.data['text']) };
    };

    // Coming in: the title and the box that goes at click 2; nothing of click 1's yet.
    let sent = await sentFor({ type: 'goLive', presentationId, slideIndex: 0 });
    expect(sent.step).toBe(0);
    expect(sent.words).toContain('Placeholder title');
    expect(sent.words).toContain('Placeholder leaving at click two');
    expect(sent.words).not.toContain('Placeholder in at click one');
    // Click 1 is said, with the words it brings.
    sent = await sentFor({ type: 'next' });
    expect(sent.step).toBe(1);
    expect(sent.words).toContain('Placeholder in at click one');
    expect(sent.words).toContain('Placeholder leaving at click two');
    // Click 2: the box that went is gone from the words too.
    sent = await sentFor({ type: 'next' });
    expect(sent.step).toBe(2);
    expect(sent.words).toContain('Placeholder title');
    expect(sent.words).toContain('Placeholder in at click one');
    expect(sent.words).not.toContain('Placeholder leaving at click two');
    // Back: click 1 again, as the screens show it.
    sent = await sentFor({ type: 'back' });
    expect(sent.step).toBe(1);
    expect(sent.words).toContain('Placeholder leaving at click two');
  } finally {
    await app.close().catch(() => undefined);
    await r.close();
    await rm(dir, { recursive: true, force: true });
  }
});

/**
 * In Main: whether the clipboard holds exactly the secret the operator window shows. Only true or false leaves Main,
 * so the secret (made by Drashti as the test runs) is never in the test's output, its report or CI's log.
 */
const clipboardHoldsTheSecret = (app: ElectronApplication) =>
  app.evaluate(async ({ BrowserWindow, clipboard }) => {
    for (const w of BrowserWindow.getAllWindows()) {
      const shown: unknown = await w.webContents
        .executeJavaScript(
          `document.querySelector('[data-testid="events-secret-value"]')?.textContent ?? null`,
        )
        .catch(() => null);
      if (typeof shown === 'string' && shown !== '') return (await clipboard.readText()) === shown;
    }
    return false;
  });

test('the new secret’s Copy puts it on the clipboard, checked in Main and never printed (alpha.20: a page’s own clipboard is refused)', async () => {
  test.setTimeout(90_000);
  const r = await receiver();
  const { app } = await launchApp();
  try {
    const win = await operatorPage(app);
    await win.setViewportSize({ width: 1280, height: 860 });
    await operatorReady(win);
    await chooseMenuItem(app, 'events-out');
    const dialog = win.getByTestId('events-dialog');
    await expect(dialog).toBeVisible();
    // An address on this computer, with nothing ticked: nothing is sent to it.
    await dialog.getByTestId('events-url').fill(r.url);
    await dialog.getByTestId('events-add').click();
    await expect(dialog.getByTestId('events-secret-value')).toBeVisible();
    await dialog.getByTestId('events-secret-copy').click();
    await expect
      .poll(() => clipboardHoldsTheSecret(app), {
        message: 'the clipboard holds the secret the window shows',
      })
      .toBe(true);
    await expect(dialog.getByTestId('events-secret-copy')).toHaveText('Copied');
  } finally {
    // The secret never stays on the computer's clipboard.
    await app.evaluate(({ clipboard }) => {
      clipboard.clear();
    });
    await app.close().catch(() => undefined);
    await r.close();
  }
});
