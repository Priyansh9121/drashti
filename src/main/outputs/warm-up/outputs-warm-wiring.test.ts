import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/*
 * One warm-up at a time across this app's output pages (O47): OutputsWarmedHere decides, and Main's start() in index.ts
 * wires it in, which no unit runs. So this reads the wiring from the source, as outputs-warm-stream-sender.test.ts does
 * (sc-rvmaxk-2: each of these five broken, every unit of outputs-warm passed).
 */

describe('Main wires the one-at-a-time warm-up in (O47)', () => {
  const index = readFileSync(join(__dirname, '..', '..', 'index.ts'), 'utf8');

  it('a waiting page is waited for by no cue', () => {
    expect(index).toMatch(
      /\(entry\) => !entry\.window\.isDestroyed\(\) && !outputsWarmed\.waits\(entry\.window\.webContentsId\),/u,
    );
  });

  it('each page is decided with its screen’s group, so a key and fill group shares one turn (F3)', () => {
    expect(index).toMatch(
      /outputsWarmed\.decide\(\n\s+win\.webContents\.id,\n\s+name,\n\s+role,\n\s+screenRepo\.screen\(screenId\)\?\.groupId,\n\s+\);/u,
    );
  });

  it('a waiting page is sent no context, and leaves and rejoins a waiting cue’s pages', () => {
    expect(index).toMatch(
      /const warmUp = outputWarmUpFact\(screenId, role\);\n\s+if \(warmUp === 'waits'\) return null;/u,
    );
    const fact = index.slice(
      index.indexOf('const outputWarmUpFact = ('),
      index.indexOf('const contextFor = ('),
    );
    expect(fact).toMatch(
      /if \(decision === 'waits' && !waitedBefore\)\n\s+setImmediate\(\(\) => \{\n\s+cuePagesChanged\(engine, cueAcks\);/u,
    );
  });

  it('the pages let go are sent their context, each window and page checked alive, and rejoin the cue', () => {
    const from = index.indexOf('outputsWarmed.onRelease((pageIds) => {');
    expect(from, 'onRelease').toBeGreaterThan(0);
    const release = index.slice(from, index.indexOf('followOutputs(', from));
    expect(release).toMatch(
      /if \(win\.isDestroyed\(\) \|\| win\.webContents\.isDestroyed\(\) \|\| !pageIds\.includes\(win\.webContents\.id\)\)\n\s+continue;/u,
    );
    expect(release).toMatch(
      /const context = contextFor\(screenId\);\n\s+if \(context\) sendToPage\(win, IPC\.output\.context, context\);/u,
    );
    expect(release).toMatch(/cuePagesChanged\(engine, cueAcks\);/u);
  });

  it('an output page loading again, or its renderer gone, is told for its own page', () => {
    const loading = index.slice(index.indexOf("window.webContents.on('did-start-loading', () => {"));
    expect(loading.slice(0, 300)).toMatch(/outputsWarmed\.loading\(h\.webContentsId\);/u);
    const gone = index.indexOf(
      "window.webContents.on('render-process-gone', () => {\n        outputsWarmed.crashed(h.webContentsId);",
    );
    expect(gone, 'render-process-gone tells crashed').toBeGreaterThan(0);
  });

  it('an output page loaded afresh (its page failed to load) is told so before it loads: never let go as one loaded again (F1)', () => {
    expect(index).toMatch(/afresh: \(\) => \{\n\s+outputsWarmed\.afresh\(h\.webContentsId\);/u);
    const failures = readFileSync(join(__dirname, '../watch/load-failures.ts'), 'utf8');
    expect(failures).toMatch(/o\.afresh\?\.\(\);\n\s+void loadPage\(window, 'output'/u);
  });

  it('a warm-up’s end is told with the page that said it, and pages that never warm take no turn', () => {
    expect(index).toMatch(/outputsWarmed\.ended\(warmUpEnd, e\.sender\.id\);/u);
    expect(index.split('outputsWarmed.ended(').length).toBe(2);
    expect(index).toMatch(/\(\) => !pagesSkipWarmUp\(\),\n\);/u);
  });

  it('the stream’s page goes by a hall screen’s warm-up only where the outputs’ own rule counts it (alpha.31)', () => {
    expect(index).toMatch(
      /const counted = outputsWarmed\.ended\(warmUpEnd, e\.sender\.id\);\n\s+if \(counted\) streamPageWarmUp\.hallEnded\(warmUpEnd\);/u,
    );
    // Beside it only an earlier start's, proven for this one (warmed-before.ts).
    expect(index.split('streamPageWarmUp.hallEnded(').length).toBe(3);
    expect(index).toMatch(/if \(counts\) streamPageWarmUp\.hallEnded\(\{ how: 'drawn' \}\);/u);
  });
});
