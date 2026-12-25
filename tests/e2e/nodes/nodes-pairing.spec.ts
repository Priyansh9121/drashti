import { expect, type Page, test } from '@playwright/test';
import { versionMismatch } from '../../../src/shared/nodes/nodes';
import type { PageGlobals } from '../helpers/helpers';
import {
  launchMain,
  launchNode,
  nodesStatus,
  nodeView,
  pairNode,
  typePairing,
  nodeCode,
} from '../helpers/shows/nodes';
import { freePort } from '../helpers/shows/stream-helpers';
import { holdTo } from '../helpers/helpers';
/*
 * Output nodes, pairing and trust (Session 13): Main and a node as two
 * Drashti instances on this computer. The node pairs with the code Main
 * shows; removed on Main, it is cut off at once; a fake Main (another
 * certificate at Main's address) is refused; a node on another version is
 * refused, saying so on both sides. Codes and tokens are never printed.
 */

test('a node pairs with the code Main shows, and is cut off at once when removed on Main', async () => {
  test.setTimeout(120_000);
  const main = await launchMain();
  const node = await launchNode();
  try {
    // Before pairing: the node says so, and offers to pair.
    await expect(node.page.getByTestId('node-pair-form')).toBeVisible();
    expect((await nodeView(node.page)).paired).toBeNull();
    // A wrong code is refused, saying why (the right one still works afterwards).
    const code = await nodeCode(main.win);
    await typePairing(node.page, main.port, code === '000000' ? '111111' : '000000');
    await expect(node.page.getByTestId('node-pair-error')).toHaveText(
      'That code is wrong or has expired. Ask for a new code on Main.',
    );
    const nodeId = await pairNode(main, node);
    // Its key has gone with the form: the keyboard stays by Main, not nowhere.
    await expect(node.page.locator(':focus')).toContainText('Follows');
    const view = await nodeView(node.page);
    expect(view.paired?.main.addresses[0]).toBe('127.0.0.1');
    expect(view.paired?.main.fingerprint).toBe((await nodesStatus(main.win)).fingerprint);
    // Main's Screens lists it, online.
    await main.win.getByRole('button', { name: 'Screens', exact: true }).click();
    const card = main.win.getByTestId('node-card');
    await expect(card).toHaveCount(1);
    await expect(card.getByTestId('node-online')).toHaveText('Online');

    // Removed on Main: cut off at once; the node forgets its pairing and says why.
    await card.getByRole('button', { name: 'Remove' }).click();
    await holdTo(main.win.getByTestId('node-remove-confirm'), 'remove');
    await expect(main.win.getByTestId('node-card')).toHaveCount(0);
    await expect(node.page.getByTestId('node-pair-form')).toBeVisible({ timeout: 10_000 });
    await expect(
      node.page.getByText('This node was removed on Main. Pair it again to use it.'),
    ).toBeVisible();
    expect((await nodesStatus(main.win)).nodes.map((n) => n.id)).not.toContain(nodeId);
  } finally {
    await node.app.close();
    await main.app.close();
  }
});

test('a node and a phone paired with one Main: each has a port of its own, and both find it there after it starts again (alpha.31)', async () => {
  test.setTimeout(120_000);
  // Side by side, as 8740 and 8741 are: the phones' secure address was at the nodes' port too.
  const phones = await freePort(3);
  const main = await launchMain({}, { port: phones + 1 });
  const node = await launchNode();
  const secure = (win: Page) =>
    win.evaluate(async () => (await (globalThis as PageGlobals).drashti.network.status()).secure);
  try {
    await pairNode(main, node);
    const url = await main.win.evaluate(async (port) => {
      const { network } = (globalThis as PageGlobals).drashti;
      await network.setPort(port);
      await network.setOn(true);
      // eslint-disable-next-line no-restricted-syntax -- in the page: a status asked for, not a time waited
      while ((await network.status()).state === 'starting') await new Promise((go) => setTimeout(go, 50));
      const offered = await network.startPairing('remote', 'Placeholder phone');
      return offered.ok ? offered.status.pairing?.url : offered.message;
    }, phones);
    expect(url?.replace(/#.*/u, '')).toMatch(new RegExp(`^https://.+:${String(phones + 2)}/pair$`, 'u'));
    await expect(node.page.getByTestId('node-link-state')).toHaveText('Online');
    await main.app.close();
    const again = await launchMain({}, { port: phones + 1, userData: main.userData });
    try {
      await expect(node.page.getByTestId('node-link-state')).toHaveText('Online', { timeout: 30_000 });
      await expect.poll(() => secure(again.win)).toMatchObject({ state: 'on', port: phones + 2 });
    } finally {
      await again.app.close();
    }
  } finally {
    await node.app.close();
  }
});

test('a fake Main (another certificate at Main’s address) is refused', async () => {
  test.setTimeout(120_000);
  const main = await launchMain();
  const node = await launchNode();
  try {
    await pairNode(main, node);
    // Main goes; another Drashti (its own certificate) answers at the same address and port.
    await main.app.close();
    const fake = await launchMain({}, { port: main.port });
    try {
      // It has a node paired of its own, so it listens; nobody it does not know gets in either way.
      await nodeCode(fake.win);
      await expect(node.page.getByTestId('node-link-state')).toHaveText('Refused', { timeout: 20_000 });
      await expect(node.page.getByTestId('node-link-why')).toContainText(
        'is not the Main this node paired with (its certificate is different), so it is refused.',
      );
      expect((await nodesStatus(fake.win)).nodes).toEqual([]);
    } finally {
      await fake.app.close();
    }
  } finally {
    await node.app.close();
  }
});

test('a node on another version of Drashti is refused, saying so on both sides', async () => {
  test.setTimeout(150_000);
  const main = await launchMain({ DRASHTI_TEST_VERSION: '1.0.0-test.1' });
  // Pairing is refused at once.
  const other = await launchNode({ DRASHTI_TEST_VERSION: '1.0.0-test.2' });
  try {
    await typePairing(other.page, main.port, await nodeCode(main.win));
    await expect(other.page.getByTestId('node-pair-error')).toHaveText(
      versionMismatch('1.0.0-test.1', '1.0.0-test.2'),
    );
  } finally {
    await other.app.close();
  }
  // Paired on the same version, then started on another: refused on the feed, on both sides.
  const node = await launchNode({ DRASHTI_TEST_VERSION: '1.0.0-test.1' });
  try {
    const nodeId = await pairNode(main, node);
    await node.app.close();
    const updated = await launchNode({ DRASHTI_TEST_VERSION: '1.0.0-test.3' }, node.userData);
    try {
      await expect(updated.page.getByTestId('node-link-state')).toHaveText('Refused', { timeout: 20_000 });
      await expect(updated.page.getByTestId('node-link-why')).toHaveText(
        versionMismatch('1.0.0-test.1', '1.0.0-test.3'),
      );
      await expect
        .poll(async () => (await nodesStatus(main.win)).nodes.find((n) => n.id === nodeId)?.versionRefused)
        .toBe('1.0.0-test.3');
      await main.win.getByRole('button', { name: 'Screens', exact: true }).click();
      await expect(main.win.getByTestId('node-version-refused')).toContainText(
        'This node runs Drashti 1.0.0-test.3, and this computer runs 1.0.0-test.1.',
      );
      // Session 14: Main says it needs updating, and how; the node offers to match Main.
      await expect(main.win.getByTestId('node-version-refused')).toContainText(
        'It needs updating: on the node, press Update to Drashti 1.0.0-test.1',
      );
      await expect(updated.page.getByTestId('node-update')).toContainText(
        'Main runs Drashti 1.0.0-test.1; this node runs 1.0.0-test.3',
      );
      expect(
        await main.win.evaluate(
          async () => (await (globalThis as PageGlobals).drashti.nodes.status()).nodes[0]?.online,
        ),
      ).toBe(false);
    } finally {
      await updated.app.close();
    }
  } finally {
    await main.app.close();
  }
});
