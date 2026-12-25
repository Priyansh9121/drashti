import type { ElectronApplication, Page } from '@playwright/test';
/** Actual compositor PNG, reduced to320px for a stable hall-distance content floor. BGRA from Electron. */
export async function momentOccupancy(app: ElectronApplication, page: Page, png: Buffer) {
  const box = await page.locator('[data-layer="slide"]').evaluate((node) => {
    const b = node.getBoundingClientRect();
    return {
      x: b.x / innerWidth,
      y: b.y / innerHeight,
      width: b.width / innerWidth,
      height: b.height / innerHeight,
    };
  });
  return app.evaluate(
    ({ nativeImage }, { base64, box }) => {
      const original = nativeImage.createFromBuffer(Buffer.from(base64, 'base64')),
        size = original.getSize();
      const image = original
        .crop({
          x: Math.round(box.x * size.width),
          y: Math.round(box.y * size.height),
          width: Math.round(box.width * size.width),
          height: Math.round(box.height * size.height),
        })
        .resize({ width: 320 });
      const { width, height } = image.getSize(),
        data = image.toBitmap();
      let ink = 0,
        dark = 0;
      for (let i = 0; i < data.length; i += 4) {
        const r = data[i + 2] ?? 0,
          g = data[i + 1] ?? 0,
          b = data[i] ?? 0;
        if (Math.abs(r - 16) + Math.abs(g - 27) + Math.abs(b - 46) > 60 && Math.max(r, g, b) > 70) ink++;
        if (r + g + b < 30) dark++;
      }
      const cornerAt = (Math.min(10, height - 1) * width + Math.min(10, width - 1)) * 4;
      return {
        ink,
        dark,
        width,
        height,
        corner: [data[cornerAt + 2] ?? 0, data[cornerAt + 1] ?? 0, data[cornerAt] ?? 0],
      };
    },
    { base64: png.toString('base64'), box },
  );
}
