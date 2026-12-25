import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const css = () =>
  readFileSync(
    new URL('../../../../src/renderer/src/operator/layout/arrangement-grid.css', import.meta.url),
    'utf8',
  );
describe('canonical bar boundaries are paint, not layout space (source/markup only)', () => {
  it('uses absolute2px faces with existing canonical colours and no border or padding', () => {
    const source = css();
    const face = /\.arrangement-boundary\s*\{([^}]*)\}/u.exec(source)?.[1] ?? '';
    expect(face).toContain('position: absolute;');
    expect(face).toContain('height: 2px;');
    expect(face).toContain('border: 0;');
    expect(face).toContain('padding: 0;');
    expect(face).toContain('pointer-events: none;');
    expect(source).toContain('background: var(--zone-top-line);');
    expect(source).toContain('background: var(--zone-bar-line);');
    expect(source).toContain('border-bottom-width: 0;');
    expect(source).toContain('border-top-width: 0;');
  });
  it('keeps the header overlay/focus host unclipped and leaves all approved numeric row tracks alone', () => {
    const source = css();
    const top =
      /\.arrangement-grid\s*>\s*\[data-arrangement-slot='top'\]\s*\{([^}]*)\}/u.exec(source)?.[1] ?? '';
    expect(top).toContain('position: relative;');
    expect(top).toContain('overflow: visible;');
    const clear = /\.arrangement-clear-host\s*\{([^}]*)\}/u.exec(source)?.[1] ?? '';
    expect(clear).toContain('height: var(--room-bar, 42px);');
    expect(clear).toContain('flex-shrink: 0;');
  });
});
