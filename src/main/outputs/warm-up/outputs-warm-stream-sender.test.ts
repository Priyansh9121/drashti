import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * K15 (sc-warm-2): the stream's page says its warm-up drew whole, and a hall screen decided from then draws the show at
 * once (outputs-warm.ts streamSaid). Main believes that word only from the stream's own picture page: ipc-policy lets
 * only that page's kind call the channel, and Main's handler checks that the sender is the stream's page now
 * (streaming.isProgram), so a page of that kind left over, or any other, never decides for the hall. The handler is
 * inline in index.ts's start(), which no unit runs, so this reads it from the source, as heartbeat.test.ts does
 * (secrev 34: without the check, every unit passed).
 */

describe('the stream’s warm-up word is Main’s only from the stream’s page now (K15, secrev 34)', () => {
  const index = readFileSync(join(__dirname, '..', '..', 'index.ts'), 'utf8');

  it('the handler tells outputsWarmed only for a sender that is the stream’s page, and says nothing back', () => {
    const from = index.indexOf('handle(IPC.stream.pageWarmUp,');
    const to = index.indexOf('handle(IPC.stream.pageFrames,');
    expect(from, 'the pageWarmUp handler').toBeGreaterThan(0);
    expect(to, 'the pageFrames handler after it').toBeGreaterThan(from);
    const handler = index.slice(from, to);
    expect(handler).toMatch(
      /\n\s+if \(streaming\.isProgram\(e\.sender\)\) outputsWarmed\.streamSaid\(word\);\n\s+return null;\n/u,
    );
  });

  it('nothing else in Main tells outputsWarmed the stream’s word', () => {
    expect(index.split('outputsWarmed.streamSaid(').length).toBe(2);
  });
});
