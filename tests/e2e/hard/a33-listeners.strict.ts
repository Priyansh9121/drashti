import { expect, test } from '@playwright/test';
import { letTimePass, openLibrary, type PageGlobals } from '../helpers/helpers';
import { Child, type Put } from './hard-monkey';

/*
 * alpha.33: what the operator window opens and closes takes its event listeners and its elements with it. The same thing
 * fifty times, and what there is at rest before and after, as hard-monkey.ts counts it. Beside a camera's small picture
 * each change of Pro and Simple left all of the old columns: 1,900 elements and 450 listeners, while the camera was on.
 */
const TIMES = Number(process.env['A31_TIMES'] ?? '50');
/** What may come once and stay, whatever the times: React's listeners on two places it draws into, and a few rows. */
const MOST = { 'window listeners': 300, 'window gone': 1000 };

test('fifty times opened and closed, nothing keeps listening', async () => {
  test.setTimeout(1_500_000);
  const child = await Child.start({ mode: 'pro', width: 1280, height: 720, colour: 's76' });
  const { win, ids } = child;
  win.setDefaultTimeout(15_000);
  const long = await win.evaluate(async (presentationId) => {
    const d = (globalThis as PageGlobals).drashti;
    const made = await d.playlists.create('Placeholder many rows', null, false);
    const id = made.ok ? (made.ids[0] ?? '') : '';
    for (let i = 0; i < 6; i++)
      await d.playlists.addItems(
        id,
        null,
        Array.from({ length: 10 }, () => ({ kind: 'presentation' as const, presentationId })),
      );
    return (await d.playlists.items(id)).length;
  }, ids.long);
  expect(long, 'a long playlist').toBe(60);
  const list = (name: string) => win.getByTestId('playlist-node').filter({ hasText: name }).first();
  const put = (what: Put) => child.step({ do: 'put', what, then: 250 });
  const clear = () => child.step({ do: 'answers', which: 'clear all', then: 250 });
  const mode = (m: 'pro' | 'simple') =>
    win.evaluate((to) => (globalThis as PageGlobals).drashti.app.setMode(to), m);
  const tool = async (id: string) => {
    await win.getByTestId(`tool-rail-${id}`).click();
    await letTimePass(win, 120, 'it is drawn');
  };
  const media = async () => {
    if ((await win.getByTestId('library-tab-media').count()) === 0) await openLibrary(win);
    await win.getByTestId('library-tab-media').click();
    await expect(win.getByTestId('media-item').first()).toBeVisible();
  };
  const bothModes = async () => {
    for (const m of ['simple', 'pro'] as const) {
      await mode(m);
      await expect(win.getByTestId('simple-leave')).toHaveCount(m === 'simple' ? 1 : 0);
    }
  };
  const things: Record<string, () => Promise<unknown>> = {
    'a menu': async () => {
      await win.getByTestId('playlist-item').first().click({ button: 'right' });
      await expect(win.getByRole('menu').first()).toBeVisible();
      await win.keyboard.press('Escape');
      await expect(win.getByRole('menu')).toHaveCount(0);
    },
    'a long playlist': async () => {
      await list('Placeholder many rows').click();
      await expect(win.locator('[data-item-row]')).toHaveCount(60);
      await win.getByTestId('playlist-items').hover();
      await win.mouse.wheel(0, 3000);
      await letTimePass(win, 80, 'it is drawn');
      await list('Placeholder Ravi Sabha').click();
      await expect(win.locator('[data-item-row]')).not.toHaveCount(60);
    },
    Library: async () => {
      await win.getByTestId('library-button').click();
      await win.getByTestId('library-close').click();
      await expect(win.getByTestId('library-close')).toHaveCount(0);
    },
    'Pro and Simple': bothModes,
    'Edit video': async () => {
      await media();
      await win
        .getByTestId('media-item')
        .filter({ hasText: 'Placeholder long clip' })
        .first()
        .click({ button: 'right' });
      await win.getByRole('menuitem', { name: 'Edit video…', exact: true }).click();
      await expect(win.getByTestId('edit-video')).toBeVisible();
      await win.keyboard.press('Escape');
      await expect(win.getByTestId('edit-video')).toHaveCount(0);
    },
    'Pro and Simple beside a camera’s picture': async () => {
      await media();
      await expect(win.locator('video').first()).toBeAttached();
      await bothModes();
    },
    'the tools': async () => {
      for (const id of ['chat', 'timers', 'messages']) await tool(id);
    },
    'a box and a video': async () => {
      await put('box of video');
      await put('video');
      await clear();
    },
    timers: async () => {
      await child.step({
        do: 'timer',
        show: 'crystal',
        seconds: 70,
        place: 'full',
        atZero: 'stay',
        then: 250,
      });
      await clear();
    },
    'the hall off and on': async () => {
      await win.getByTestId('switch-audience').click();
      const off = win.getByTestId('screen-switch-turn-off');
      await off.click({ timeout: 3_000 }).catch(() => undefined);
      await letTimePass(win, 300, 'it is drawn');
      await win.getByTestId('switch-audience').click();
      await letTimePass(win, 500, 'it is drawn');
    },
  };
  const told: string[] = [];
  const left: string[] = [];
  try {
    for (const [what, once] of Object.entries(things)) {
      for (let i = 0; i < 3; i++) await once();
      const was = await child.rest();
      for (let i = 0; i < TIMES; i++) await once();
      const now = await child.rest();
      for (const [kind, most] of Object.entries(MOST)) {
        const said = `${what}, ${String(TIMES)} times: ${kind} from ${String(was[kind])} to ${String(now[kind])}`;
        told.push(said);
        if ((now[kind] ?? 0) - (was[kind] ?? 0) > most) left.push(said);
      }
    }
  } finally {
    console.log(told.join('\n'));
    await child.close();
  }
  expect(left, 'left behind').toEqual([]);
});
