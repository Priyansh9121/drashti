import { test, type ElectronApplication, type Page } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  arrows,
  CHAT_POP,
  everyThing,
  focusNow,
  focusOn,
  forTheMouseAlone,
  ringLeast,
  ringSeen,
  type Thing,
  told,
  walk,
  wrongNames,
} from './everyone';
import { outFolder, type Place, showUp, Walk } from '../../helpers/walk';
import { problemsNow } from '../../helpers/seeing/fit-sweep';
import { dispatch } from '../../helpers/seeing/hall-looks';
import { letTimePass } from '../../helpers/helpers';

/*
 * Every person (alpha.31, the hard tests of 23 Dec 2026): the keyboard alone goes through every window, tool, dialog and
 * menu the app has (walk.ts), pressing everything that can be pressed. In each one: every control is
 * reached, by Tab or by its group's arrows; Tab goes round and never leaves a dialog; the keyboard's place is always
 * seen, at 3 to 1; nothing is for the mouse alone; every name a screen reader says is there; nothing is cut off or lies
 * over another thing in the smallest window; and closing gives the keyboard back to what opened it.
 *   A31_OPENERS=1   only what opens something is pressed   A31_DEPTH=3   and walk.ts's own
 */
const OUT = outFolder('a31-everyone');
const SMALL = { width: 1024, height: 645 } as const;
const NO_TOOLTIP = '[role="tooltip"] { visibility: hidden !important; }';

let app: ElectronApplication;
let win: Page;
/** Each kind of control's ring is looked at once in each place. */
const ringed = new Set<string>();

/** Everything that is checked where a place stands open. */
async function byKeyboard(walked: Walk, place: Place): Promise<void> {
  const { page, root, key } = place;
  if (page !== win) {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.addStyleTag({ content: NO_TOOLTIP });
  }
  let groupsWalked: string[] = [];
  // The keyboard goes round it.
  let start = await focusNow(page, root);
  if (!place.modal && !place.menu && root !== 'body' && !start?.inRoot) {
    const first = (await everyThing(page, root))[0];
    if (first && (await focusOn(page, first.id))) start = await focusNow(page, root);
  }
  if (place.modal || place.menu) {
    if (!start?.inRoot)
      walked.bad(key, `the keyboard is not in it as it opens (${start ? start.name : 'nowhere'})`);
  }
  const reached = new Map<number, Thing>();
  if (start?.inRoot) reached.set(start.id, start);
  // The arrows may choose, and what is chosen may draw other controls: each is known by its words, too.
  const called = (t: Thing) => `${t.role} ${t.testid} “${t.name}”`;
  if (place.menu) {
    const met = await arrows(page, root);
    if (start) for (const id of met.keys()) reached.set(id, start);
  } else {
    const there = await walk(page, root);
    for (const stop of there.stops) reached.set(stop.id, stop);
    if (place.modal && there.left.length > 0)
      walked.bad(
        key,
        `Tab leaves it, to ${there.left.map((l) => `${l.role} ${l.testid} “${l.name}”`).join(', ')}`,
      );
    if (place.modal && there.nowhere > 0)
      walked.bad(key, `Tab leaves the keyboard nowhere, ${String(there.nowhere)} times`);
    if (place.modal && !there.round && there.stops.length > 0)
      walked.bad(
        key,
        `Tab does not come round to its first stop (${String(there.stops.length)} stops, then ${(await focusNow(page, root))?.name ?? 'nowhere'})`,
      );
    const other = await walk(page, root, 'Shift+Tab');
    if (place.modal && other.left.length > 0)
      walked.bad(
        key,
        `Shift+Tab leaves it, to ${other.left.map((l) => `${l.role} ${l.testid} “${l.name}”`).join(', ')}`,
      );
    const missed = there.stops.filter((a) => !other.stops.some((b) => b.id === a.id));
    if (there.round && other.round && missed.length > 0)
      walked.bad(
        key,
        `Shift+Tab passes by ${missed.map((m) => `${m.role} ${m.testid} “${m.name}”`).join(', ')}`,
      );
    for (const stop of there.stops) {
      const at = `${stop.role} ${stop.testid} “${stop.name}”`;
      if (!stop.inSight) walked.bad(key, `the keyboard is on ${at}, out of sight`);
      else if (stop.under) {
        await focusOn(page, stop.id);
        await letTimePass(page, 500, 'what it scrolled is at rest');
        const now = await focusNow(page, root);
        if (!now?.under || now.id !== stop.id) continue;
        writeFileSync(join(OUT, `under-${String(walked.problems.length)}.png`), await page.screenshot());
        walked.bad(key, `the keyboard is on ${at}, under ${now.under}`);
      }
      if (stop.name === '' && stop.testid === '') walked.bad(key, `a stop with no name: ${at} (${stop.tag})`);
    }
    walked.notes.push(
      `${key} (${String(there.stops.length)} stops): ${there.stops.map((t) => `${t.role} ${t.testid || `“${t.name.slice(0, 24)}”`} @${String(Math.round(t.x))},${String(Math.round(t.y))}`).join(' > ')}`,
    );
    // Its composites, by their own arrows.
    const groups = new Map<number, Thing>();
    for (const stop of there.stops)
      if (stop.group > 0 && !groups.has(stop.group)) groups.set(stop.group, stop);
    groupsWalked = [];
    for (const first of groups.values()) {
      // A choice before it may have drawn this group anew, or taken it away: then it is met below.
      if (!(await focusOn(page, first.id))) continue;
      for (const [id, name] of await arrows(page, root)) {
        reached.set(id, first);
        groupsWalked.push(name);
      }
    }
  }
  if (page.isClosed()) return;
  let all = await everyThing(page, root);
  // A choice may have drawn other controls: they are gone round once more before any is called unreached.
  if (!place.menu && all.some((t) => !reached.has(t.id))) {
    const met = new Set(reached.keys());
    const again = new Map<number, Thing>();
    for (const stop of (await walk(page, root)).stops) {
      reached.set(stop.id, stop);
      if (stop.group > 0 && !met.has(stop.id) && !again.has(stop.group)) again.set(stop.group, stop);
    }
    for (const first of again.values()) {
      if (!(await focusOn(page, first.id))) continue;
      for (const [id, name] of await arrows(page, root)) {
        reached.set(id, first);
        groupsWalked.push(name);
      }
    }
    if (page.isClosed()) return;
    all = await everyThing(page, root);
  }
  const radios = await page.evaluate(() => {
    const kit = (globalThis as { a31Kit?: { id(el: Element): number } }).a31Kit;
    return [...document.querySelectorAll<HTMLInputElement>('input[type="radio"]')].map((r) => ({
      id: kit?.id(r) ?? 0,
      name: r.name,
    }));
  });
  const radioName = new Map(radios.map((r) => [r.id, r.name]));
  const reachedRadios = new Set([...reached.keys()].flatMap((id) => radioName.get(id) ?? []));
  const reachedNames = new Set([...reached.values()].map(called));
  const reachedGroups = new Set(groupsWalked);
  const chatKey = 'tool-rail-chat';
  for (const t of all) {
    // Not come to, rightly: but then it must be told of, and Chat be come to wherever the window has it.
    if (CHAT_POP.test(t.testid)) {
      const told = page.locator('[role="status"][aria-live="polite"]').getByTestId(t.testid);
      const chat = [...reachedNames, ...reachedGroups].some((name) => name.includes(` ${chatKey} `));
      const gone = (await page.getByTestId(t.testid).count()) === 0;
      if (gone || ((await told.count()) > 0 && (chat || (await page.getByTestId(chatKey).count()) === 0)))
        continue;
    }
    if (reached.has(t.id) || (radioName.has(t.id) && reachedRadios.has(radioName.get(t.id) ?? ''))) continue;
    if (reachedNames.has(called(t)) || (t.group > 0 && reachedGroups.has(called(t)))) continue;
    walked.bad(
      key,
      `not reached by the keyboard: ${t.role} ${t.testid} “${t.name}”${t.group ? ` in a ${t.groupRole}` : ''}`,
    );
  }
  for (const line of await forTheMouseAlone(page, root)) walked.bad(key, `for the mouse alone: ${line}`);
  // Its place is seen: each kind of control once in each surface.
  for (const t of [...reached.values()]) {
    const kind = `${key} ${t.testid || `${t.role} ${t.name.slice(0, 12)}`}`;
    if (ringed.has(kind) || walked.late()) continue;
    ringed.add(kind);
    let seen = await ringSeen(page, t);
    // On a loaded Mac the ring may still have been on its way.
    if (seen && seen.share < ringLeast(t.testid)) {
      await letTimePass(page, 500, 'the ring is at rest');
      seen = await ringSeen(page, t);
    }
    if (!seen) continue;
    if (seen.share < ringLeast(t.testid)) {
      writeFileSync(join(OUT, `ring-${String(walked.problems.length)}.png`), seen.picture);
      walked.bad(
        key,
        `the keyboard on ${t.role} ${t.testid} “${t.name}” is hardly seen: ${seen.share.toFixed(2)} of a line round it at 3 to 1 (best ${seen.best.toFixed(1)}, ${String(seen.changed)} px; ring-${String(walked.problems.length)}.png)`,
      );
    }
  }
  for (const line of wrongNames(await told(page))) walked.bad(key, line);
  // The main window's own floating drawers lie over its columns, rightly: fit-sweep.spec.ts opens each of those.
  if (root === '#root') return;
  // Closed by itself meanwhile (a notice, a menu whose time is over): said, and nothing more is looked for in it.
  if ((await page.locator(root).count()) === 0) walked.notes.push(`${key}: gone before its fit was read`);
  else
    for (const line of await problemsNow(page.locator(root).last(), ['access-table']))
      walked.bad(key, `does not fit: ${line}`);
}

test.beforeAll(async () => {
  ({ app, win } = await showUp(SMALL));
  await win.emulateMedia({ reducedMotion: 'reduce' });
  await win.addStyleTag({ content: NO_TOOLTIP });
  // One of each to stand in the lists.
  await dispatch(win, { type: 'showMessage', message: { id: 'a31-m', text: 'Placeholder 1' } });
});
test.afterAll(async () => {
  await app.close();
});

test('every place by the keyboard alone, and everything it opens', async () => {
  const walked: Walk = new Walk(app, win, (place) => byKeyboard(walked, place), {
    everything: process.env['A31_OPENERS'] !== '1',
    depth: Number(process.env['A31_DEPTH'] ?? '3'),
  });
  await walked.everywhere('keyboard', OUT);
});
