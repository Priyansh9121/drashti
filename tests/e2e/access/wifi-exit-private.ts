import { expect, type Locator, type Page } from '@playwright/test';
import { decodeQR } from 'qr/decode.js';
import { readPng, type Pixels } from '../../../src/main/library/qr/qr-raster';
import { REPORT_PRIVATE_ATTR } from '../../../src/shared/help/report-private';

export interface ExitBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

interface HeldExit {
  host: HTMLElement;
  shadow: ShadowRoot;
  copy: HTMLElement;
  animations: Animation[];
  restore(): void;
}
interface Probe {
  held: HeldExit | null;
  restore(): void;
}
type Observed = typeof globalThis & { wifiExitProbe?: Probe };

/**
 * Retain references to genuine closed roots and hold only a connected, measured Phones exit after its own checks. Held as
 * it starts, where the panel stood and as large (alpha.31's copy shrinks back into its button from its first frame).
 */
export async function observeWifiExit(win: Page, publicReport = false): Promise<void> {
  await win.evaluate((publicReport) => {
    const roots = new WeakMap<Element, ShadowRoot>();
    const descriptor = Object.getOwnPropertyDescriptor(Element.prototype, 'attachShadow');
    if (!descriptor) throw new Error('Shadow observation unavailable.');
    const attach = descriptor.value as Element['attachShadow'];
    const state: Probe = { held: null, restore: () => undefined };
    Object.defineProperty(Element.prototype, 'attachShadow', {
      ...descriptor,
      value(this: Element, init: ShadowRootInit): ShadowRoot {
        const root = attach.call(this, init);
        roots.set(this, root);
        return root;
      },
    });
    const observer = new MutationObserver((records) => {
      for (const record of records)
        for (const node of record.addedNodes) {
          if (state.held || !(node instanceof HTMLElement) || !node.hasAttribute('data-leaving-host'))
            continue;
          const shadow = roots.get(node);
          if (!shadow || !node.isConnected) continue;
          const target = publicReport
            ? shadow.querySelector('h2')?.textContent === 'Report a Problem'
            : shadow.querySelector('[data-copy-testid="network-panel"]') !== null;
          const copy = shadow.querySelector<HTMLElement>('[data-leaving]');
          if (!target || !copy) continue;
          const box = node.getBoundingClientRect();
          // Never intercept a synchronous fail-closed removal, or make an invalid host appear valid.
          if (!(
            box.width > 0 &&
            box.height > 0 &&
            box.left <= 0 &&
            box.top <= 0 &&
            box.right >= innerWidth &&
            box.bottom >= innerHeight
          ))
            continue;
          const ownRemove = Object.getOwnPropertyDescriptor(node, 'remove');
          const remove = node.remove.bind(node);
          Object.defineProperty(node, 'remove', { configurable: true, value: () => undefined });
          const animations = copy.getAnimations({ subtree: true });
          for (const animation of animations) {
            animation.pause();
            animation.currentTime = 0;
          }
          state.held = {
            host: node,
            shadow,
            copy,
            animations,
            restore: () => {
              if (ownRemove) Object.defineProperty(node, 'remove', ownRemove);
              else Reflect.deleteProperty(node, 'remove');
              for (const animation of animations) animation.cancel();
              remove();
            },
          };
        }
    });
    observer.observe(document.body, { childList: true });
    state.restore = () => {
      observer.disconnect();
      Object.defineProperty(Element.prototype, 'attachShadow', descriptor);
      state.held?.restore();
      delete (globalThis as Observed).wifiExitProbe;
    };
    (globalThis as Observed).wifiExitProbe = state;
  }, publicReport);
}

export async function restoreWifiExit(win: Page): Promise<void> {
  await win.evaluate(() => (globalThis as Observed).wifiExitProbe?.restore());
}

export async function wifiExitFacts(win: Page, ssid: string, password: string, form: boolean) {
  return win.evaluate(
    ({ ssid, password, form, privateAttr }) => {
      const held = (globalThis as Observed).wifiExitProbe?.held;
      if (!held) return null;
      const box = (el: Element): ExitBox => {
        const r = el.getBoundingClientRect();
        return { left: r.left, top: r.top, width: r.width, height: r.height };
      };
      const inputs = [...held.shadow.querySelectorAll<HTMLInputElement>('input')];
      const name = form
        ? inputs.find((el) => el.value === ssid)
        : held.shadow.querySelector('[data-copy-testid="wifi-network-name"]');
      const secret = form
        ? inputs.find((el) => el.value === password && el.type === 'text')
        : held.shadow.querySelector('[data-copy-testid="qr-code"]');
      return {
        connected: held.host.isConnected,
        closed: held.shadow.mode === 'closed' && held.host.shadowRoot === null,
        inert: held.host.inert,
        hidden: held.host.getAttribute('aria-hidden') === 'true',
        marked: held.host.hasAttribute(privateAttr),
        animations: held.animations.length,
        opacity: Number(getComputedStyle(held.copy).opacity),
        nameMatches: form ? Boolean(name) : name?.textContent === ssid,
        viewport: { width: innerWidth, height: innerHeight },
        host: box(held.host),
        regions: name && secret ? [box(name), box(secret)] : [],
      };
    },
    { ssid, password, form, privateAttr: REPORT_PRIVATE_ATTR },
  );
}

export function exitCrop(
  bytes: Uint8Array,
  box: ExitBox,
  viewport: { width: number; height: number },
): Pixels {
  const image = readPng(bytes);
  if (!image) throw new Error('Raw window pixels unavailable.');
  const left = Math.max(0, Math.floor((box.left * image.width) / viewport.width));
  const top = Math.max(0, Math.floor((box.top * image.height) / viewport.height));
  const width = Math.min(image.width - left, Math.ceil((box.width * image.width) / viewport.width));
  const height = Math.min(image.height - top, Math.ceil((box.height * image.height) / viewport.height));
  if (width <= 0 || height <= 0) throw new Error('Exit region has no painted area.');
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const from = ((top + y) * image.width + left + x) * image.channels;
      const to = (y * width + x) * 4;
      for (let channel = 0; channel < 3; channel++)
        data[to + channel] = image.data[from + (image.channels === 1 ? 0 : channel)] ?? 0;
      data[to + 3] = image.channels === 4 ? (image.data[from + 3] ?? 255) : 255;
    }
  return { width, height, channels: 4, data };
}

export function exitInk(pixels: Pixels): number {
  let low = 255,
    high = 0;
  for (let y = 5; y < pixels.height - 5; y++)
    for (let x = 6; x < pixels.width - 6; x++) {
      const at = (y * pixels.width + x) * 4;
      for (let c = 0; c < 3; c++) {
        low = Math.min(low, pixels.data[at + c] ?? 255);
        high = Math.max(high, pixels.data[at + c] ?? 0);
      }
    }
  return Math.max(0, high - low);
}

/** Inspect the real report image at its original resolution, not a CSS-scaled preview. */
export async function reportExitPixels(
  image: Locator,
  boxes: ExitBox[],
  viewport: { width: number; height: number },
) {
  await expect(image).toHaveCount(1);
  return image.evaluate(
    async (el: HTMLImageElement, { boxes, viewport }) => {
      await el.decode();
      const canvas = document.createElement('canvas');
      canvas.width = el.naturalWidth;
      canvas.height = el.naturalHeight;
      const pen = canvas.getContext('2d');
      if (!pen) throw new Error('Report image pixels unavailable.');
      pen.drawImage(el, 0, 0);
      return boxes.map((box) => {
        // Include the complete small text line in the real thumbnail, with extra genuine surrounding pixels.
        // No resampling, required-count reduction or grey-tolerance change is involved.
        const left = Math.max(0, box.left - 24);
        const top = Math.max(0, box.top - 24);
        const right = Math.min(viewport.width, box.left + box.width + 24);
        const bottom = Math.min(viewport.height, box.top + box.height + 24);
        const x = Math.ceil((left * canvas.width) / viewport.width) + 4;
        const y = Math.ceil((top * canvas.height) / viewport.height) + 4;
        const width = Math.min(
          canvas.width - x,
          Math.floor(((right - left) * canvas.width) / viewport.width) - 8,
        );
        const height = Math.min(
          canvas.height - y,
          Math.floor(((bottom - top) * canvas.height) / viewport.height) - 8,
        );
        if (width <= 0 || height <= 0) return { count: 0, off: 255 };
        const data = pen.getImageData(x, y, width, height).data;
        let off = 0;
        for (let at = 0; at < data.length; at += 4)
          for (let c = 0; c < 3; c++) off = Math.max(off, Math.abs((data[at + c] ?? 0) - 128));
        return { count: data.length / 4, off };
      });
    },
    { boxes, viewport },
  );
}

/*
 * alpha.29: the operator window's exits are the operator motion owner's (847a5be00 "Add approved operator paint motion
 * with strict safety gates": ui/movement/motion.ts `leave` hands every one to motion/operator/operator-owner.ts `leaveOperatorPaint`), so
 * alpha.28's leaving copy above (a closed shadow root holding the panel's words and pixels) is never made there. A
 * pointer close plays the approved M1-07/M1-08/M1-09 exit as a ghost (motion/operator/operator-bindings.ts): a fixed, inert,
 * aria-hidden span at the panel's last box, painted with its colour only, "never a copied word or control"; Calm has no
 * close channel for them (motion/operator/operator-items.ts), and a keyboard or mode-switch close, or Off, makes none. The lead's
 * approved replacement for the private exit check (16 Dec 2026): after a pointer close the ghost is inert, hidden from
 * assistive tech and empty, and no QR code can be read from the window's or the report's picture; a keyboard or
 * mode-switch close makes no ghost at all.
 *
 * alpha.31 (325d0ca11, the owner's nine rules: "expand the same element"): in Lively, with nothing live, a dialog closed by
 * the pointer goes back into its button, as the leaving copy above (motion/showpieces/pour.ts, ui/movement/motion.ts `leave`): its words and
 * its QR are painted again, so the report's masks are what keeps them private, as in alpha.28. A computer that draws
 * slowly keeps the ghost.
 */
interface GhostProbe {
  seen: HTMLElement[];
  released: Map<HTMLElement, 'at once' | 'later'>;
  restore(): void;
}
type GhostObserved = typeof globalThis & { exitGhostProbe?: GhostProbe };

/**
 * Watch for exit ghosts from now on, each held in the window where it was painted (its removal waits for
 * restoreExitGhosts, as alpha.28's probe held its copy), and when the owner let it go: 'at once' (in the task that made
 * it, before it could be drawn) or 'later'.
 */
export async function observeExitGhosts(win: Page): Promise<void> {
  await win.evaluate(() => {
    const seen: HTMLElement[] = [];
    const released = new Map<HTMLElement, 'at once' | 'later'>();
    const held: HTMLElement[] = [];
    const remove = Reflect.get(Element.prototype, 'remove');
    const ghost = (el: Element): el is HTMLElement =>
      el instanceof HTMLElement &&
      el.dataset['operatorMotionPaint'] === 'ghost' &&
      el.parentElement === document.body;
    const hold = function (this: Element) {
      if (!ghost(this)) {
        Reflect.apply(remove, this, []);
        return;
      }
      released.set(this, seen.includes(this) ? 'later' : 'at once');
      held.push(this);
    };
    Reflect.set(Element.prototype, 'remove', hold);
    const observer = new MutationObserver((records) => {
      for (const record of records)
        for (const node of record.addedNodes) if (node instanceof Element && ghost(node)) seen.push(node);
    });
    observer.observe(document.body, { childList: true });
    (globalThis as GhostObserved).exitGhostProbe = {
      seen,
      released,
      restore: () => {
        observer.disconnect();
        Reflect.set(Element.prototype, 'remove', remove);
        for (const el of held) Reflect.apply(remove, el, []);
        delete (globalThis as GhostObserved).exitGhostProbe;
      },
    };
  });
}

export async function restoreExitGhosts(win: Page): Promise<void> {
  await win.evaluate(() => (globalThis as GhostObserved).exitGhostProbe?.restore());
}

/**
 * Each exit ghost seen so far, its paint held just in: whether it is in the window, inert, hidden from assistive tech,
 * its words (none), whether all it holds is paint (no copied word, control, picture or canvas: only the inert, hidden,
 * childless `data-operator-motion-paint` spans motion/operator/operator-paint.ts makes), its box and when the owner let it go.
 */
export async function exitGhostFacts(win: Page) {
  return win.evaluate(() => {
    const probe = (globalThis as GhostObserved).exitGhostProbe;
    if (!probe) throw new Error('The exit ghosts are not being watched.');
    return probe.seen.map((ghost) => {
      for (const animation of ghost.getAnimations({ subtree: true })) {
        animation.pause();
        animation.currentTime = 16;
      }
      const r = ghost.getBoundingClientRect();
      return {
        connected: ghost.isConnected,
        inert: ghost.inert,
        hidden: ghost.getAttribute('aria-hidden') === 'true',
        words: ghost.textContent,
        onlyPaint: [...ghost.querySelectorAll('*')].every(
          (el) =>
            el instanceof HTMLElement &&
            el.localName === 'span' &&
            el.hasAttribute('data-operator-motion-paint') &&
            el.getAttribute('aria-hidden') === 'true' &&
            el.inert &&
            el.childNodes.length === 0,
        ),
        box: { left: r.left, top: r.top, width: r.width, height: r.height },
        released: probe.released.get(ghost) ?? 'not yet',
      };
    });
  });
}

/** The QR code's words a picture shows, or null where none can be read in it. */
export function qrIn(pixels: Pixels): string | null {
  try {
    return decodeQR(pixels, { format: 'RGBA' });
  } catch {
    return null;
  }
}

/** A whole picture (PNG bytes) as RGBA pixels, at its own resolution. */
export function wholePicture(bytes: Uint8Array): Pixels {
  const image = readPng(bytes);
  if (!image) throw new Error('Picture pixels unavailable.');
  const size = { width: image.width, height: image.height };
  return exitCrop(bytes, { left: 0, top: 0, ...size }, size);
}

/** The report's own picture of the window, at its own resolution, as PNG bytes. */
export async function reportPicture(image: Locator): Promise<Uint8Array> {
  await expect(image).toHaveCount(1);
  const url = await image.evaluate(async (el: HTMLImageElement) => {
    await el.decode();
    const canvas = document.createElement('canvas');
    canvas.width = el.naturalWidth;
    canvas.height = el.naturalHeight;
    const pen = canvas.getContext('2d');
    if (!pen) throw new Error('Report image pixels unavailable.');
    pen.drawImage(el, 0, 0);
    return canvas.toDataURL('image/png');
  });
  return Uint8Array.from(Buffer.from(url.slice(url.indexOf(',') + 1), 'base64'));
}
