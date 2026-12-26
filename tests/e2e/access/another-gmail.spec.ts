import { appendFileSync, existsSync, mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test, type ElectronApplication, type Page } from '@playwright/test';
import { ownerCall, PLACEHOLDER_PERSON, pressLink } from '../helpers/access';
import {
  chooseMenuItem,
  killApp,
  launchApp,
  lockPage,
  operatorPage,
  operatorReady,
  type PageGlobals,
  relaunchApp,
} from '../helpers/helpers';
import { logText } from '../helpers/log-lines';
import { alive } from '../helpers/processes';
import { expectFits } from '../helpers/seeing/fit';

/*
 * Use Another Gmail… (alpha.31; the owner, 25 Dec 2026: "how do i log out and log in using different gmail?"): under
 * Help, and on About Drashti beside the Gmail let in. Refused while something is on the screens; on yes Drashti quits,
 * forgets the Gmail and starts again at the access page, its box empty; another Gmail lets the same computer in, with
 * the library as it was; and the first Gmail comes back with a new token. Against the stand-in list on 127.0.0.1.
 */

const OTHER = 'other.placeholder@example.com';
const KEPT = 'Placeholder kept through it';

/** The question answered `answer` from now on, and written down; a restart is written down too, and not done. */
async function answers(app: ElectronApplication, answer: 0 | 1, notes: string): Promise<void> {
  await app.evaluate(
    ({ app, dialog }, { answer, notes }) => {
      const { appendFileSync } = process.getBuiltinModule('node:fs');
      app.relaunch = () => {
        appendFileSync(notes, 'restarts\n');
      };
      dialog.showMessageBox = ((_parent: unknown, box: { message: string }) => {
        appendFileSync(notes, `${box.message}\n`);
        return Promise.resolve({ response: answer, checkboxChecked: false });
      }) as unknown as typeof dialog.showMessageBox;
    },
    { answer, notes },
  );
}
const QUESTION = 'Use another Gmail on this computer?\n';

const presentations = (win: Page) =>
  win.evaluate(async () =>
    (await (globalThis as PageGlobals).drashti.library.listPresentations()).map((p) => p.name),
  );

/** About Drashti opened from the menu: the Gmail it shows, and its key. */
async function about(app: ElectronApplication, win: Page, gmail: string) {
  await chooseMenuItem(app, 'about');
  await expect(win.getByTestId('about-gmail')).toContainText(`Let in for ${gmail}`);
  return win.getByTestId('about-another-gmail');
}

/** Signed out by About Drashti's key: Drashti quits, restarting once, with nothing kept of the Gmail. */
async function signedOut(app: ElectronApplication, userData: string, gmail: string): Promise<void> {
  const notes = join(mkdtempSync(join(tmpdir(), 'drashti-another-gmail-')), 'notes.txt');
  const pid = await app.evaluate(() => process.pid);
  const win = await operatorPage(app);
  await answers(app, 1, notes);
  await (await about(app, win, gmail)).click();
  await expect.poll(() => alive(pid), { message: 'Drashti quits', timeout: 30_000 }).toBe(false);
  expect(readFileSync(notes, 'utf8')).toBe(`${QUESTION}restarts\n`);
  const kept = ['access.json', 'access-request.json'].filter((file) => existsSync(join(userData, file)));
  expect(kept, 'nothing is kept of the Gmail').toEqual([]);
}

/** Started again: the access page, asking for a Gmail as on a computer never let in, the keyboard in its empty box. */
async function lockedAnew(userData: string): Promise<{ app: ElectronApplication; lock: Page }> {
  const { app } = await relaunchApp(userData, {}, { as: 'locked' });
  const lock = await lockPage(app);
  await expect(lock.getByTestId('access-lock')).toHaveAttribute('data-step', 'gmail');
  await expect(lock.getByTestId('access-gmail')).toHaveValue('');
  await expect(lock.getByTestId('access-gmail')).toBeFocused();
  return { app, lock };
}

async function letIn(app: ElectronApplication, lock: Page, token: string): Promise<Page> {
  await lock.getByTestId('access-token').fill(token);
  await lock.getByTestId('access-redeem').click();
  const win = await operatorPage(app);
  await operatorReady(win);
  return win;
}

test('signed out for another Gmail: not while something is live; then the empty access page, the other Gmail let in, the library as it was, and back again', async () => {
  test.setTimeout(240_000);
  const first = await launchApp();
  const { userData, access: list } = first;
  let app = first.app;
  try {
    let win = await operatorPage(app);
    await operatorReady(win);
    await win.evaluate(
      (name) => (globalThis as PageGlobals).drashti.library.newFromWords(name, 'Placeholder'),
      KEPT,
    );
    const library = await presentations(win);

    // Live: it says why it has to wait, and asks nothing.
    const notes = join(mkdtempSync(join(tmpdir(), 'drashti-another-gmail-')), 'notes.txt');
    appendFileSync(notes, '');
    await answers(app, 0, notes);
    await win.evaluate(async () => {
      const d = (globalThis as PageGlobals).drashti;
      const [first] = await d.library.listPresentations();
      await d.engine.dispatch({ type: 'goLive', presentationId: first?.id ?? '', slideIndex: 0 });
    });
    await chooseMenuItem(app, 'another-gmail');
    await expect(win.getByText('Use Another Gmail… has to wait: something is on the screens.')).toBeVisible();
    expect(readFileSync(notes, 'utf8')).toBe('');
    await win.evaluate(() => (globalThis as PageGlobals).drashti.engine.dispatch({ type: 'clearAll' }));

    // Cancel, the safe key: nothing changes.
    const key = await about(app, win, PLACEHOLDER_PERSON);
    await expectFits(win.getByTestId('about'), 'About Drashti');
    await key.click();
    await expect.poll(() => readFileSync(notes, 'utf8')).toBe(QUESTION);
    await expect(win.getByTestId('about')).toHaveCount(0);
    expect(existsSync(join(userData, 'access.json'))).toBe(true);

    await signedOut(app, userData, PLACEHOLDER_PERSON);
    let lock: Page;
    ({ app, lock } = await lockedAnew(userData));

    // Another Gmail asks, is approved, and its token lets the same computer in.
    await lock.getByTestId('access-gmail').fill(OTHER);
    await lock.getByTestId('access-request').click();
    await expect(lock.getByTestId('access-lock')).toHaveAttribute('data-step', 'waiting');
    await pressLink(list.list.linksFor(OTHER)?.approve ?? '');
    await lock.getByTestId('access-check-request').click();
    win = await letIn(app, lock, list.list.tokenFor(OTHER) ?? '');
    expect(await presentations(win)).toEqual(library);

    // And back: the first Gmail is approved still, so the owner's Give access again brings its new token.
    await signedOut(app, userData, OTHER);
    ({ app, lock } = await lockedAnew(userData));
    expect(ownerCall(list, 'regrant', { target: PLACEHOLDER_PERSON }).ok).toBe(true);
    await lock.getByTestId('access-gmail').fill(PLACEHOLDER_PERSON);
    await lock.getByTestId('access-have-token').click();
    win = await letIn(app, lock, list.list.tokenFor(PLACEHOLDER_PERSON) ?? '');
    await about(app, win, PLACEHOLDER_PERSON);
    expect(await presentations(win)).toEqual(library);

    const log = logText(userData);
    expect(log).toContain('Access: signed out on this computer, for another Gmail');
    for (const gmail of [PLACEHOLDER_PERSON, OTHER]) expect(log).not.toContain(gmail);
  } finally {
    await killApp(app);
  }
});
