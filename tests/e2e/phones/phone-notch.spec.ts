import type { Page } from '@playwright/test';
import { chromium, devices, expect, test } from '@playwright/test';
import { NETWORK_ENV, networkOn, pairByQr, pairingCode, PHONE } from '../helpers/shows/devices';
import { launchApp, operatorPage, operatorReady } from '../helpers/helpers';
import { addPhoneDeck, putUpFromComputer } from '../helpers/shows/phone-deck';
import { setUpPlaceholderShow } from '../helpers/shows/placeholder-show';

/*
 * Phones with a notch, a camera's cut-out or a home bar (alpha.27, the owner's "please fix all UI issues", ui-phones12).
 * Every phone page asks for the whole screen (viewport-fit=cover), so the browser tells it the room those take (the
 * safe area's insets), and body.web keeps the page clear of them. Until alpha.27 the remote and the chat page were the
 * screen's whole height inside that room, so on an iPhone the page itself scrolled by it (the remote is one screen:
 * only its middle scrolls), its Back, Next and tabs under the home bar until it did; and the remote's bar and side
 * column, and the chat page, kept the room a second time. The stage display's Full screen button sat under a notch.
 * Chrome's engine is told an iPhone's insets (Emulation.setSafeAreaInsetsOverride, over CDP; Safari's engine has no way
 * to): upright as it is from the Home Screen, and held sideways in Safari.
 */

test.use({ actionTimeout: 20_000 });

interface Insets {
  top: number;
  right: number;
  bottom: number;
  left: number;
}

interface Notched {
  what: string;
  size: { width: number; height: number };
  insets: Insets;
}

const NOTCHED: readonly [Notched, ...Notched[]] = [
  {
    what: 'an iPhone upright, from the Home Screen',
    size: { width: 390, height: 844 },
    insets: { top: 47, right: 0, bottom: 34, left: 0 },
  },
  {
    what: 'an iPhone held sideways',
    size: { width: 844, height: 390 },
    insets: { top: 0, right: 47, bottom: 21, left: 47 },
  },
];

/**
 * What is wrong with the page and its notch: the page scrolls where it is one screen; a control off the safe area; the
 * room kept twice (`edges`: a part that should reach the safe area's edge, and how far in its controls may stop).
 */
const notchFaults = ({
  insets,
  oneScreen,
  controls,
  edges,
}: {
  insets: Insets;
  oneScreen: boolean;
  controls: string;
  edges: { part: string; side: 'bottom' | 'right'; room: number }[];
}): string[] => {
  const out: string[] = [];
  const px = (n: number) => String(Math.round(n));
  const safe = {
    top: insets.top,
    left: insets.left,
    right: innerWidth - insets.right,
    bottom: innerHeight - insets.bottom,
  };
  const named = (el: Element) =>
    `“${el.getAttribute('data-testid') ?? el.textContent.replace(/\s+/gu, ' ').trim().slice(0, 30)}”`;
  if (oneScreen)
    for (const el of [document.documentElement, document.body])
      if (el.scrollHeight > el.clientHeight + 1)
        out.push(
          `the page scrolls (${el.tagName.toLowerCase()}: ${px(el.scrollHeight)} px in ${px(el.clientHeight)})`,
        );
  for (const el of document.querySelectorAll(controls)) {
    const r = el.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) continue;
    if (
      r.top < safe.top - 0.5 ||
      r.left < safe.left - 0.5 ||
      r.right > safe.right + 0.5 ||
      r.bottom > safe.bottom + 0.5
    )
      out.push(
        `${named(el)} is off the safe area (${px(r.left)}, ${px(r.top)} to ${px(r.right)}, ${px(r.bottom)}; the safe area ${px(safe.left)}, ${px(safe.top)} to ${px(safe.right)}, ${px(safe.bottom)})`,
      );
  }
  for (const { part, side, room } of edges) {
    const el = document.querySelector(`[data-testid="${part}"]`);
    if (!el) {
      out.push(`there is no ${part}`);
      continue;
    }
    const box = el.getBoundingClientRect();
    const edge = side === 'bottom' ? box.bottom : box.right;
    if (Math.abs(edge - safe[side]) > 1)
      out.push(`${part}'s ${side} is at ${px(edge)}, not at the safe area's (${px(safe[side])})`);
    const inner = [...el.querySelectorAll('button, textarea, input, [role="tab"], p')]
      .map((c) => c.getBoundingClientRect())
      .filter((r) => r.width > 0 && r.height > 0);
    const reach = Math.max(...inner.map((r) => (side === 'bottom' ? r.bottom : r.right)));
    if (safe[side] - reach > room + 0.5)
      out.push(
        `${part}'s controls stop ${px(safe[side] - reach)} px from the safe area's ${side} (${String(room)} at most: its room kept twice)`,
      );
  }
  return out;
};

/** The page at `size` with an iPhone's insets, laid out again. */
async function notched(p: Page, n: Notched): Promise<void> {
  await p.setViewportSize(n.size);
  const cdp = await p.context().newCDPSession(p);
  await cdp.send('Emulation.setSafeAreaInsetsOverride', { insets: n.insets });
  await cdp.detach();
  await p.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
      }),
  );
}

test('phones with a notch and a home bar: the remote, the chat page and the stage display keep clear of them, never scroll as a page, and keep their room once, in Chrome’s engine', async () => {
  test.setTimeout(240_000);
  const { app } = await launchApp(NETWORK_ENV);
  const browser = await chromium.launch();
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const show = await setUpPlaceholderShow(win);
    // A PDF up: a Pro Mode phone has Back and Next under its middle, or at its side held sideways.
    const deck = await addPhoneDeck(win, show.playlistId);
    await putUpFromComputer(win, show.playlistId, deck.itemId);
    const { base } = await networkOn(win);
    const context = await browser.newContext({ ...devices[PHONE.chromium], viewport: NOTCHED[0].size });
    const p = await context.newPage();
    const findings: string[] = [];
    type Edges = Parameters<typeof notchFaults>[0]['edges'];
    const look = async (
      what: string,
      args: { oneScreen: boolean; controls: string; upright: Edges; sideways: Edges },
    ) => {
      for (const n of NOTCHED) {
        await notched(p, n);
        const edges = n.size.width > n.size.height ? args.sideways : args.upright;
        const given = { oneScreen: args.oneScreen, controls: args.controls, edges, insets: n.insets };
        for (const f of await p.evaluate(notchFaults, given)) findings.push(`${n.what}, ${what}: ${f}`);
      }
    };

    await pairByQr(p, base, await pairingCode(win, 'remote', 'Placeholder phone with a notch'), '/remote');
    await expect(p.getByTestId('connection')).toHaveText('Connected');
    await expect(p.getByTestId('remote-next-button')).toBeVisible();
    await look('the remote', {
      oneScreen: true,
      controls:
        '[data-testid="remote-back"], [data-testid="remote-next-button"], [data-testid^="remote-tab-"], [data-testid="connection"]',
      // Its bar (upright) or side column (sideways) reaches the safe area's edge, its controls 12 px in (py-3, p-3).
      upright: [{ part: 'remote-back-next', side: 'bottom', room: 12 }],
      sideways: [
        { part: 'remote-back-next', side: 'bottom', room: 12 },
        { part: 'remote-back-next', side: 'right', room: 12 },
      ],
    });

    // The chat page, as a Remote phone opens it, its name given: the text box and Send 16 px over the safe area's bottom.
    await p.goto(`${base}/chat`);
    await p.getByTestId('chat-name').fill('Placeholder name');
    await p.getByTestId('chat-name-save').click();
    await expect(p.getByTestId('chat-text-box')).toBeVisible();
    await look('the chat page', {
      oneScreen: true,
      controls:
        '[data-testid="chat-text-box"], [data-testid="chat-send"], [data-testid="chat-rename"], [data-testid="connection"]',
      upright: [{ part: 'chat-page', side: 'bottom', room: 16 }],
      sideways: [{ part: 'chat-page', side: 'bottom', room: 16 }],
    });

    // The stage display: its picture the screen's whole size; its Full screen button clear of the notch.
    await p.goto('about:blank');
    await pairByQr(
      p,
      base,
      await pairingCode(win, 'stage', 'Placeholder stage phone with a notch'),
      '/stage',
    );
    await expect(p.getByTestId('stage-view')).toBeVisible();
    await expect(p.getByRole('button', { name: 'Full screen' })).toBeVisible();
    await look('the stage display', { oneScreen: true, controls: 'button', upright: [], sideways: [] });

    expect(findings).toEqual([]);
    await context.close();
  } finally {
    await browser.close();
    await app.close();
  }
});
