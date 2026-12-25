import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { STREAM_FAILED } from '../../../src/renderer/src/stream/stream-failed-words';

const streamDir = join(__dirname, '../../../src/renderer/src/stream');

/** Where each request is sent from, and the words its call hands streamAction (or recordAction). */
const CALLERS: { file: string; request: string; words: (keyof typeof STREAM_FAILED)[] }[] = [
  {
    file: 'StreamCompletionNotice.tsx',
    request: 'window.drashti.stream.openCompletion(',
    words: ['openStream', 'openRecording'],
  },
  { file: 'StreamControls.tsx', request: 'window.drashti.stream.goLive(', words: ['goLive'] },
  { file: 'StreamControls.tsx', request: 'window.drashti.stream.end(', words: ['end'] },
  { file: 'StreamControls.tsx', request: 'window.drashti.stream.stopWaiting(', words: ['stopWaiting'] },
  { file: 'LayoutSwitch.tsx', request: 'window.drashti.stream.setLayout(', words: ['layout'] },
  { file: '../screens/ScreenCards.tsx', request: 'window.drashti.stream.setInputs(', words: ['inputs'] },
  {
    file: 'StreamSettings.tsx',
    request: 'window.drashti.stream.saveProfile(profile.id',
    words: ['saveProfile'],
  },
  { file: 'StreamSettings.tsx', request: 'window.drashti.stream.saveProfile(null', words: ['newProfile'] },
  { file: 'StreamSettings.tsx', request: 'window.drashti.stream.useProfile(', words: ['useProfile'] },
  { file: 'StreamSettings.tsx', request: 'window.drashti.stream.removeProfile(', words: ['removeProfile'] },
  { file: 'StreamSettings.tsx', request: 'window.drashti.stream.removeKey(', words: ['removeKey'] },
  {
    file: 'RecordButton.tsx',
    request: 'window.drashti.stream.pickFolder()',
    words: ['chooseFolder', 'changeFolder'],
  },
  {
    file: 'RecordButton.tsx',
    request: 'window.drashti.stream.startSoundRecording()',
    words: ['recordSound'],
  },
  { file: 'RecordButton.tsx', request: 'window.drashti.stream.startRecording()', words: ['recordVideo'] },
  {
    file: 'RecordButton.tsx',
    request: 'window.drashti.stream.stopRecording()',
    words: ['stopSound', 'stopVideo'],
  },
];

const source = (file: string) => readFileSync(join(streamDir, file), 'utf8');
/** From each place the request is sent to the next call of either kind: the words that call hands on. */
function callsOf(file: string, request: string): string[] {
  const text = source(file);
  const calls: string[] = [];
  for (let at = text.indexOf(request); at !== -1; at = text.indexOf(request, at + 1)) {
    const rest = text.slice(at + request.length);
    const next = rest.search(/\b(streamAction|recordAction)\(/);
    calls.push(next === -1 ? rest : rest.slice(0, next));
  }
  return calls;
}

describe('every stream button hands on its own words (O29)', () => {
  for (const c of CALLERS)
    it(`${c.request.replace('window.drashti.stream.', '')} in ${c.file.replace('../screens/', '')}: ${c.words.join(' or ')}`, () => {
      const calls = callsOf(c.file, c.request);
      expect(calls.length, 'the request is sent from here').toBeGreaterThan(0);
      for (const call of calls) {
        const handed = Object.keys(STREAM_FAILED).filter((k) => call.includes(`STREAM_FAILED.${k}`));
        expect(handed.sort(), 'the words this call hands on').toEqual([...c.words].sort());
      }
    });

  it('completion Open hands on the words of the kind that actually ended', () => {
    expect(source('StreamCompletionNotice.tsx')).toContain(
      "done.kind === 'stream' ? STREAM_FAILED.openStream : STREAM_FAILED.openRecording",
    );
  });

  it('a button with two names hands on the words of the name it shows', () => {
    const text = source('RecordButton.tsx');
    const calls = (request: string) =>
      callsOf('RecordButton.tsx', request).map((call) => call.replace(/\s+/g, ' '));
    // Choose recording folder… until a folder is chosen, then Change recording folder…: the label's own test.
    expect(text).toContain("{rec?.folder ? 'Change recording folder…' : 'Choose recording folder…'}");
    expect(text).toContain("label: rec.folder ? 'Change recording folder…' : 'Choose recording folder…',");
    for (const call of calls('window.drashti.stream.pickFolder()'))
      expect(call).toMatch(/\brec\??\.folder \? STREAM_FAILED\.changeFolder : STREAM_FAILED\.chooseFolder\b/);
    // Stop sound recording while sound is recorded, else Stop video recording.
    expect(text).toContain("{rec.kind === 'sound' ? 'Stop sound recording' : 'Stop video recording'}");
    for (const call of calls('window.drashti.stream.stopRecording()'))
      expect(call).toMatch(
        /\brec\.kind === 'sound' \? STREAM_FAILED\.stopSound : STREAM_FAILED\.stopVideo\b/,
      );
  });

  it('recordAction hands the words it is given on to streamAction', () => {
    expect(source('RecordButton.tsx').replace(/\s+/g, ' ')).toContain(
      'function recordAction(run: () => Promise<StreamResult>, failed: string): void { void streamAction(run, failed).then(',
    );
  });

  it('no other caller: every streamAction and recordAction call in the renderer is one of the above', () => {
    const renderer = join(streamDir, '..');
    const calling = readdirSync(renderer, { recursive: true, encoding: 'utf8' })
      .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f))
      .filter((f) => /\b(streamAction|recordAction)\(/.test(readFileSync(join(renderer, f), 'utf8')))
      .map((f) => f.split('\\').join('/'))
      .sort();
    expect(calling).toEqual([
      'screens/ScreenCards.tsx',
      'stream/LayoutSwitch.tsx',
      'stream/RecordButton.tsx',
      'stream/StreamCompletionNotice.tsx',
      'stream/StreamControls.tsx',
      'stream/StreamSettings.tsx',
    ]);
    const files = [
      'StreamControls.tsx',
      'LayoutSwitch.tsx',
      '../screens/ScreenCards.tsx',
      'StreamSettings.tsx',
      'RecordButton.tsx',
      'StreamCompletionNotice.tsx',
    ];
    const counted = files.map((f) => (source(f).match(/\b(streamAction|recordAction)\(/g) ?? []).length);
    // StreamControls: Go live, End the stream and Stop waiting (the owner, 10 Dec 2026). RecordButton: recordAction's
    // definition, the streamAction call inside it, and its five calls (each listed above).
    expect(counted).toEqual([3, 1, 1, 5, 7, 1]);
  });
});
