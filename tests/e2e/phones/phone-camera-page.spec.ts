import { readFile } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { expect, test } from '@playwright/test';
import { device, PHONE, type Engine } from '../helpers/shows/devices';

/*
 * The phone camera page (web/camera, alpha.27's wireless camera) on a phone. It is Drashti's own phone page, so no
 * words under 16 px (docs/design.md §16), and its two pickers have 16 px words at least: under that, Safari on an
 * iPhone zooms the whole page in when one is tapped. The page is served here as built (out/renderer) from this
 * computer alone (127.0.0.1): without its secure address it shows all its words and no camera ("Open a new secure
 * camera link from Drashti."), and that is all this reads. The words shown only after a refused start (its alert)
 * are not seen here.
 */

const BUILT = resolve('out/renderer');
const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.ttf': 'font/ttf',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

let server: Server | undefined;
let origin = '';

test.beforeAll(async () => {
  const files = createServer((req, res) => {
    const file = normalize(
      join(BUILT, decodeURIComponent(new URL(req.url ?? '/', 'http://127.0.0.1').pathname)),
    );
    if (!file.startsWith(BUILT + sep)) {
      res.writeHead(404).end();
      return;
    }
    readFile(file).then(
      (body) => {
        res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }).end(body);
      },
      () => {
        res.writeHead(404).end();
      },
    );
  });
  await new Promise<void>((listening) => {
    files.listen(0, '127.0.0.1', listening);
  });
  server = files;
  origin = `http://127.0.0.1:${String((files.address() as AddressInfo).port)}`;
});

test.afterAll(async () => {
  const files = server;
  if (!files) return;
  files.closeAllConnections();
  await new Promise<void>((closed) => {
    files.close(() => {
      closed();
    });
  });
});

for (const engine of ['webkit', 'chromium'] as const satisfies readonly Engine[])
  test(`the phone camera page (${engine === 'webkit' ? 'Safari’s' : 'Chrome’s'} engine, ${PHONE[engine]}): no words under 16 px, and its pickers at 16 px, so a tap on one does not zoom the page in`, async () => {
    const phone = await device(engine);
    try {
      const { page } = phone;
      await page.goto(`${origin}/camera.html`);
      await expect(page.getByRole('heading', { name: 'Drashti camera', exact: true })).toBeVisible();
      await expect(page.getByTestId('camera-status')).toHaveText(
        'Open a new secure camera link from Drashti.',
      );
      await page.evaluate(async () => {
        await document.fonts.ready;
      });
      const small = await page.evaluate(() => {
        const out: string[] = [];
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const words = (node.nodeValue ?? '').trim();
          const holder = node.parentElement;
          if (!words || !holder || holder.getClientRects().length === 0) continue;
          const size = parseFloat(getComputedStyle(holder).fontSize);
          if (size < 16) out.push(`“${words.slice(0, 40)}”: ${String(size)} px`);
        }
        for (const box of document.querySelectorAll('select, input, textarea')) {
          const size = parseFloat(getComputedStyle(box).fontSize);
          const name = (box.closest('label')?.firstChild?.nodeValue ?? box.tagName).trim();
          if (size < 16) out.push(`the ${name} picker: ${String(size)} px`);
        }
        return out;
      });
      expect(small, 'words under 16 px on the phone camera page').toEqual([]);
    } finally {
      await phone.close();
    }
  });
