import { expect, test } from '@playwright/test';
import { letTimePass } from '../helpers/helpers';
import { CHAT_API } from '../../../src/shared/phones/chat';
import { apiCall, networkOn, pairToken, NETWORK_ENV } from '../helpers/shows/devices';
import { launchMotionApp } from '../helpers/operator-motion-native';
import { sizeOperatorWindow } from '../helpers/seeing/window-size';
import { recordMomentHall } from '../transitions/big-moment-recording';
interface BadgeRecord30 {
  duration: number;
  frames: Keyframe[];
  arrival: boolean;
  owner: number;
  count: number;
}
interface BadgeWindow30 {
  badgeRecords30: BadgeRecord30[];
}
test('unread badges: first.6/160ms then rolling counts, Reduced and keyboard stay still', async () => {
  const { app, win } = await launchMotionApp({ ...NETWORK_ENV, DRASHTI_TEST_MOTION_AT_START: 'lively' });
  try {
    await sizeOperatorWindow(app, win, { width: 1280, height: 720 });
    const { port } = await networkOn(win),
      token = await pairToken(win, port, 'remote', 'Badge proof');
    expect(
      (await apiCall(port, CHAT_API.name, { method: 'POST', token, body: { name: 'Badge proof' } })).status,
    ).toBe(200);
    await win.mouse.move(2, 2);
    await expect(win.locator('html')).toHaveAttribute('data-console-motion30', 'on');
    await win.evaluate(() => {
      const state = globalThis as unknown as BadgeWindow30;
      state.badgeRecords30 = [];
      const owners = new Map<Element, number>();
      const original = Object.getOwnPropertyDescriptor(Element.prototype, 'animate')
        ?.value as Element['animate'];
      Element.prototype.animate = function (frames, options) {
        if (
          (this.hasAttribute('data-unread-arrival30') ||
            (this.closest('[data-roll-number30]') && this.closest('[data-unread-arrival30]'))) &&
          typeof options === 'object'
        ) {
          if (!owners.has(this)) owners.set(this, owners.size + 1);
          state.badgeRecords30.push({
            owner: owners.get(this) ?? 0,
            count: Number(this.getAttribute('data-unread-count30')),
            duration: Number(options.duration),
            frames: frames as Keyframe[],
            arrival: this.hasAttribute('data-unread-arrival30'),
          });
        }
        return original.call(this, frames, options);
      };
    });
    const stop = await recordMomentHall(win, test.info().outputPath('unread-recording'));
    const mark = win.getByTestId('tool-status-chat');
    for (let i = 1; i <= 6; i++) {
      // Keep the real per-person0.5/s limiter intact; the initial five are its allowed burst.
      if (i > 5)
        await letTimePass(
          win,
          2100,
          'refill the unchanged per-person chat rate limit before the next message',
        );
      expect(
        (
          await apiCall(port, CHAT_API.send, {
            method: 'POST',
            token,
            body: { text: `Supplied badge message ${i}` },
          })
        ).status,
      ).toBe(200);
      await expect(mark).toBeVisible();
      await expect(mark.locator('[data-tool-status-badge]')).toHaveText(String(i));
      await mark.evaluate(async (n) => {
        await Promise.all(n.getAnimations({ subtree: true }).map((a) => a.finished.catch(() => undefined)));
      });
    }
    const recording = await stop();
    await test.info().attach('unread recording', { path: recording.file, contentType: 'video/mp4' });
    const records = await win.evaluate(() => (globalThis as unknown as BadgeWindow30).badgeRecords30);
    const arrivals = records.filter((r) => r.arrival);
    console.log('BADGE_ARRIVALS', arrivals);
    expect(arrivals.length).toBeGreaterThan(0);
    expect(new Set(arrivals.map((r) => r.owner)).size).toBe(arrivals.length);
    expect(arrivals.every((r) => r.count === 1)).toBe(true);
    expect(arrivals[0]?.duration).toBe(160);
    expect(arrivals[0]?.frames[0]?.['transform']).toBe('scale(.6)');
    expect(records.some((r) => !r.arrival && r.duration === 300)).toBe(true);
    await win.evaluate(() => ((globalThis as unknown as BadgeWindow30).badgeRecords30 = []));
    await win.emulateMedia({ reducedMotion: 'reduce' });
    await letTimePass(win, 2100, 'refill the unchanged per-person chat rate limit before the next message');
    expect(
      (await apiCall(port, CHAT_API.send, { method: 'POST', token, body: { text: 'Reduced badge' } })).status,
    ).toBe(200);
    await expect(mark.locator('[data-tool-status-badge]')).toHaveText('7');
    expect(await win.evaluate(() => (globalThis as unknown as BadgeWindow30).badgeRecords30.length)).toBe(0);
    await win.emulateMedia({ reducedMotion: 'no-preference' });
    await letTimePass(win, 2100, 'refill the unchanged per-person chat rate limit before the next message');
    expect(await win.evaluate(() => (globalThis as unknown as BadgeWindow30).badgeRecords30.length)).toBe(0);
    await win.keyboard.press('Tab');
    expect(
      (await apiCall(port, CHAT_API.send, { method: 'POST', token, body: { text: 'Keyboard badge' } }))
        .status,
    ).toBe(200);
    await expect(mark.locator('[data-tool-status-badge]')).toHaveText('8');
    console.log(
      'KEYBOARD_BADGE',
      await win.evaluate(() => ({
        records: (globalThis as unknown as BadgeWindow30).badgeRecords30,
        pointer: document.documentElement.dataset['consolePointer30'],
      })),
    );
    expect(await win.evaluate(() => (globalThis as unknown as BadgeWindow30).badgeRecords30.length)).toBe(0);
    expect(await win.locator('[data-show-control] [data-unread-arrival30]').count()).toBe(0);
  } finally {
    await app.close();
  }
});
