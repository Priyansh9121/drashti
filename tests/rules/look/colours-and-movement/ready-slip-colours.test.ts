import { expect, it } from 'vitest';
import { contrastRatio } from '../../../../src/shared/words/contrast';
import { windowStyleRules } from '../../../../src/main/testing/style-rules/window-style-rules';

it('the slip that Ready? prints is read at 7:1 on its paper in light and dark colours, its marks at 3:1', () => {
  const said = windowStyleRules()
    .filter(({ file }) => file === 'operator/tools/ready-slip.css')
    .map(({ body }) => body)
    .join(' ');
  const [light = '', dark = ''] =
    /--slip-paper: light-dark\((#\w{6}), (#\w{6})\)/u.exec(said)?.slice(1) ?? [];
  const ink = /--slip-ink: (#\w{6})/u.exec(said)?.[1] ?? '';
  const tick = /--color-success: (#\w{6})/u.exec(said)?.[1] ?? '';
  const stamp = /solid (#\w{6})/u.exec(said)?.[1] ?? '';
  for (const paper of [light, dark]) {
    expect(contrastRatio(ink, paper)).toBeGreaterThanOrEqual(7);
    expect(contrastRatio(tick, paper)).toBeGreaterThanOrEqual(3);
    expect(contrastRatio(stamp, paper)).toBeGreaterThanOrEqual(4.5);
  }
  expect(contrastRatio('#4a2a00', '#fbe9c6')).toBeGreaterThanOrEqual(7);
  for (const words of ['#c9c6bf', '#f7c871', '#8fd9a8'])
    for (const printer of ['#26282d', '#17181b'])
      expect(contrastRatio(words, printer)).toBeGreaterThanOrEqual(7);
});
