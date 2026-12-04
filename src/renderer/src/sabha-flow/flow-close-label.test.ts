import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const source = readFileSync(
  join(process.cwd(), 'src/renderer/src/sabha-flow/SabhaFlowPanel.tsx'),
  'utf8',
);

describe('the Sabha flow close button', () => {
  it('names the space it closes for a screen reader (B02)', () => {
    const name = /export const CLOSE_FLOW_LABEL = '([^']+)'/u.exec(source)?.[1];
    expect(name).toBe('Close the Sabha flow');
    expect(source).toMatch(/label=\{CLOSE_FLOW_LABEL\}[\s\S]*?data-testid="sabha-flow-close"/u);
  });
});
