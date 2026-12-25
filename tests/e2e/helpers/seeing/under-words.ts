import type { JSHandle, Locator, Page } from '@playwright/test';
import type { BrowserWindow } from 'electron';
import { contrastRatio } from '../../../../src/shared/words/contrast';
import { decodePng } from './png-decode';

/** The faintest an ink is on any pixel it lies on, and that pixel. */
export interface Faintest {
  ink: string;
  ground: string;
  ratio: number;
}

/** The window without a control's words, and without a mark in it, as long as this stays: `ElementHandle.evaluate((el) => el.remove())`. */
export const withoutWords = (win: Page, control: string, mark?: string) =>
  win.addStyleTag({
    content: `:is(${control}), :is(${control}) * { text-shadow: none !important; -webkit-text-fill-color: transparent !important; }
      ${mark === undefined ? '' : `:is(${control}) ${mark} { visibility: hidden !important; }`}`,
  });

/**
 * What a control's words, and a mark in it, are drawn on, in a picture of the window without them (withoutWords): a bar
 * of glass is seen through and a key's face is a gradient, which no style says at a point. Read by Main, so the pointer
 * stays on what it is on (the page's own screenshot takes it off). Ask for the page with PLAIN_COLOURS (pixels.ts).
 */
export async function onWhatIsDrawn(
  operator: JSHandle<BrowserWindow>,
  control: Locator,
  mark?: string,
): Promise<{ words: Faintest; mark: Faintest | null }> {
  const read = await control.evaluate(async (el, mark) => {
    const pen = new OffscreenCanvas(1, 1).getContext('2d', { willReadFrequently: true });
    const hex = (colour: string) => {
      if (!pen) throw new Error('No canvas to read colours with');
      pen.clearRect(0, 0, 1, 1);
      pen.fillStyle = colour;
      pen.fillRect(0, 0, 1, 1);
      const [r = 0, g = 0, b = 0, a = 0] = pen.getImageData(0, 0, 1, 1).data;
      if (a !== 255) throw new Error(`Ink that is seen through: ${colour}`);
      return `#${[r, g, b].map((v) => v.toString(16).padStart(2, '0')).join('')}`;
    };
    const plain = ({ x, y, width, height }: DOMRect) => ({ x, y, width, height });
    const boxes: ReturnType<typeof plain>[] = [];
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let text = walk.nextNode(); text; text = walk.nextNode()) {
      const room = text.parentElement?.getBoundingClientRect();
      // Words for a screen reader alone lie in one pixel: they are not drawn.
      if (!text.textContent?.trim() || !room || room.width <= 1 || room.height <= 1) continue;
      const range = document.createRange();
      range.selectNodeContents(text);
      boxes.push(...[...range.getClientRects()].map(plain));
    }
    if (boxes.length === 0) throw new Error('No words in sight');
    const dot = mark === undefined ? null : el.querySelector(mark);
    const said = {
      words: { ink: hex(getComputedStyle(el).color), boxes },
      mark: dot
        ? { ink: hex(getComputedStyle(dot).backgroundColor), boxes: [plain(dot.getBoundingClientRect())] }
        : null,
    };
    await new Promise<void>((drawn) => requestAnimationFrame(() => requestAnimationFrame(() => drawn())));
    return said;
  }, mark);
  // The part of the window they lie in, and no more: a whole picture takes many times as long to read.
  const all = [...read.words.boxes, ...(read.mark?.boxes ?? [])];
  const [x, y] = [Math.floor(Math.min(...all.map((b) => b.x))), Math.floor(Math.min(...all.map((b) => b.y)))];
  const part = {
    x,
    y,
    width: Math.ceil(Math.max(...all.map((b) => b.x + b.width))) - x,
    height: Math.ceil(Math.max(...all.map((b) => b.y + b.height))) - y,
  };
  const png = await operator.evaluate(
    async (w: BrowserWindow, part) =>
      (await w.webContents.capturePage(part, { stayHidden: true })).toPNG().toString('base64'),
    part,
  );
  const { width, height, rgba } = decodePng(Buffer.from(png, 'base64'));
  const [across, down] = [width / part.width, height / part.height];
  const faintest = ({ ink, boxes }: typeof read.words): Faintest => {
    const grounds = new Set<string>();
    for (const box of boxes)
      for (
        let y = Math.ceil((box.y - part.y) * down);
        y < Math.floor((box.y + box.height - part.y) * down);
        y++
      )
        for (
          let x = Math.ceil((box.x - part.x) * across);
          x < Math.floor((box.x + box.width - part.x) * across);
          x++
        ) {
          const at = (y * width + x) * 4;
          grounds.add(
            `#${[...rgba.subarray(at, at + 3)].map((v) => v.toString(16).padStart(2, '0')).join('')}`,
          );
        }
    const [worst] = [...grounds]
      .map((ground) => ({ ink, ground, ratio: contrastRatio(ink, ground) }))
      .sort((a, b) => a.ratio - b.ratio);
    if (!worst) throw new Error('Not a pixel read');
    return worst;
  };
  return { words: faintest(read.words), mark: read.mark && faintest(read.mark) };
}
