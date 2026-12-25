import { expect, test } from '@playwright/test';
import {
  LIGHT_CLIPS,
  LOWER_THIRD,
  dispatch,
  hall,
  ltSeen,
  maxLightInput,
  maxVolumeInput,
  profileOf,
  settled,
  volumeTemplateId,
  warm,
  webglChip,
} from './perf-profile';

/*
 * A light computer (alpha.29, sc-plow; render/warm-up/capability.ts): with a graphics chip, every Max effect on a hall screen
 * plays its Pro version once Main says the computer is light: a Max template's GPU volumes and an alpha.28 Max light's
 * clips. Pinned capable (every other test, and as before), they draw. The words are the same either way. Pinned
 * profiles only, so this holds on any computer (CI's two-to-four-core runners among them). A Max light's clips need
 * more than the profile: WebGL naming a graphics chip (alpha.28's rule, render/lower-third/max/max-light-allowed.ts). Where it names
 * none (CI's Windows runners draw WebGL in software) the light plays its Pro version pinned capable too, and the test
 * says so.
 */
test('a light computer plays every Max effect as its Pro version, a capable one as before, the words the same', async () => {
  test.setTimeout(300_000);
  const seen: { light: string; volume: string }[] = [];
  for (const pin of ['capable', 'light'] as const) {
    const { app, win, out } = await hall({
      DRASHTI_TEST_GPU_COMPOSITING: 'enabled',
      DRASHTI_TEST_PERFORMANCE: pin,
    });
    try {
      for (const page of [out, win])
        expect(await profileOf(page, pin)).toEqual({ mode: pin, profile: pin, why: 'pinned' });

      // An alpha.29 Max template: its GPU volumes, or its Pro version (reason no-gpu, as without a chip).
      const template = out.locator(`[data-lt-template="${volumeTemplateId()}"]`);
      await dispatch(win, { type: 'showLowerThird', lowerThird: maxVolumeInput('volume') });
      await expect(template).toHaveAttribute('data-lt-template-phase', 'hold', { timeout: 20_000 });
      const layer = template.locator('[data-lt29-max-volume]');
      if (pin === 'capable') {
        await expect(layer).toHaveAttribute('data-lt29-max-volume', 'max');
        await expect(layer).toHaveAttribute('data-lt29-max-reason', 'drawn');
        await expect(template.locator('[data-lt29-max-canvas]')).toHaveCount(1);
      } else {
        await expect(layer).toHaveAttribute('data-lt29-max-volume', 'pro');
        await expect(layer).toHaveAttribute('data-lt29-max-reason', 'no-gpu');
        await expect(template.locator('[data-lt29-max-canvas]')).toHaveCount(0);
      }
      const volume = (await ltSeen(out)).text;
      await dispatch(win, { type: 'hideLowerThird' });
      await expect(out.locator('[data-lt-template]')).toHaveCount(0, { timeout: 20_000 });

      // An alpha.28 Max lower third: its light's clips over the panel, or its Pro version (always without a chip).
      const { renderer, chip } = await webglChip(out);
      const clips = pin === 'capable' && chip ? 3 : 0;
      if (pin === 'capable' && !chip)
        test.info().annotations.push({
          type: 'no graphics chip',
          description: `WebGL names ${renderer || 'no GPU'}: the Max light plays its Pro version, capable or not`,
        });
      const input = maxLightInput('light');
      await warm(win, out, input);
      await dispatch(win, { type: 'showLowerThird', lowerThird: input });
      await expect(out.locator(LOWER_THIRD)).toContainText('Placeholder name', { timeout: 20_000 });
      await settled(out);
      await expect(out.locator(LIGHT_CLIPS), `WebGL: ${renderer}`).toHaveCount(clips);
      const light = await ltSeen(out);
      expect(light.light, JSON.stringify({ ...light, renderer })).toBe(clips);
      await dispatch(win, { type: 'hideLowerThird' });
      await expect(out.locator(LOWER_THIRD)).toHaveCount(0, { timeout: 20_000 });
      seen.push({ light: light.text, volume });
    } finally {
      await app.close();
    }
  }
  // The Pro versions never change the words.
  expect(seen[1]).toEqual(seen[0]);
  expect(seen[0]?.light).toContain('Placeholder name');
  expect(seen[0]?.volume).toContain('Placeholder name');
});
