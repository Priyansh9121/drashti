import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { childGoneWords } from '../../logs/crash-journal';

/*
 * robust27 R27-4: the stream's sound page's unexpected stops reach the crash journal and an automatic crash
 * report through Main's StreamService options (index.ts), as a utility process's stops do (app's
 * child-process-gone): never as Drashti quits, and one the system killed into the journal alone. The
 * service tells Main the page's role, Electron's reason and the exit code, nothing else
 * (stream-sound-renderer.test.ts); this pins what Main does with them, and that nothing else reaches the
 * journal: no address, label, device or renderer's words.
 */
const main = readFileSync(join(__dirname, '..', '..', 'index.ts'), 'utf8');

/** Main's StreamService options: from its making to the line after it. */
function streamOptions(): string {
  const from = main.indexOf('stream = new StreamService({');
  const to = main.indexOf('const streaming', from);
  if (to > from) expect(main.slice(to, to + 70)).toMatch(/^const streaming(?:: StreamService)? = stream;/u);
  return from >= 0 && to > from ? main.slice(from, to) : '';
}

describe('the stream sound page’s unexpected stops in Main (robust27 R27-4)', () => {
  it('go into the crash journal and an automatic crash report as a utility process’s do, never as Drashti quits', () => {
    expect(streamOptions()).toMatch(
      /unexpectedPageExit: \(role, reason, exitCode\) => \{\s*const words = quitting \? null : childGoneWords\(\{ type: `stream’s \$\{role\}`, reason, exitCode \}\);\s*if \(words\) \{\s*crashJournal\.add\(words\);\s*if \(reason !== 'killed'\) automaticErrorRuntime\?\.crash\(\);\s*\}\s*\},/u,
    );
    // The way it follows: a utility or GPU process that stops (index.ts's child-process-gone).
    expect(main).toMatch(
      /app\.on\('child-process-gone', \(_event, details\) => \{\s*const words = quitting \? null : childGoneWords\(details\);\s*if \(words\) \{\s*crashJournal\.add\(words\);/u,
    );
  });

  it('are said in the journal by the page’s role, the reason and the exit code alone', () => {
    expect(childGoneWords({ type: 'stream’s sound', reason: 'crashed', exitCode: 1 })).toBe(
      'the stream’s sound process crashed (code 1)',
    );
    expect(childGoneWords({ type: 'stream’s sound', reason: 'oom', exitCode: 0 })).toBe(
      'the stream’s sound process ran out of memory',
    );
    // One that ended as it should is no problem.
    expect(childGoneWords({ type: 'stream’s sound', reason: 'clean-exit', exitCode: 0 })).toBeNull();
  });
});
