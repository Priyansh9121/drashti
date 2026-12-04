import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, it } from 'vitest';
import { STREAM_FAILED } from './stream-failed-words';
import { streamAction, useStream } from './stream-store';

/*
 * O29 widened A (decided by the lead for the owner, 4 Dec 2026): a stream request that fails outright in Main (its
 * invoke rejects: an uncaught database or key-file error) is answered in the panel's error line with the words of the
 * button that was pressed, never the error's own text, and hands the caller a refusal it already shows. Before, the
 * rejection was dropped and the panel said nothing (secfix27's scope check: 13 callers, every one void).
 */

describe('a stream request that fails in Main says which button did not work (O29)', () => {
  beforeEach(() => {
    useStream.setState({ error: null });
  });

  it('is answered with the button’s words in the panel’s error line, never the error’s own text', async () => {
    const outcome = await streamAction(
      () => Promise.reject(new Error('placeholder failure text')),
      STREAM_FAILED.end,
    ).then(
      (result) => result,
      () => 'still rejected',
    );
    expect(outcome).toEqual({ ok: false, message: STREAM_FAILED.end });
    expect(useStream.getState().error).toBe(STREAM_FAILED.end);
  });

  it('control: a refusal Main answers in words keeps its own words, and an answer clears the line', async () => {
    await streamAction(
      () => Promise.resolve({ ok: false as const, message: 'Placeholder refusal words.' }),
      STREAM_FAILED.goLive,
    );
    expect(useStream.getState().error).toBe('Placeholder refusal words.');
    await streamAction(() => Promise.resolve({ ok: true as const }), STREAM_FAILED.goLive);
    expect(useStream.getState().error).toBeNull();
  });

  it('has the decided words, byte for byte: a button names itself, a choice or a select what it changes', () => {
    expect(STREAM_FAILED).toEqual({
      goLive: 'Go live did not work. Try Go live again.',
      end: 'End the stream did not work. Try End the stream again.',
      layout: 'Changing what the stream shows did not work. Choose it again.',
      inputs: 'Changing the camera or sound input did not work. Choose it again.',
      saveProfile: 'Save profile did not work. Try Save profile again.',
      newProfile: 'New profile did not work. Try New profile again.',
      useProfile: 'Use this profile did not work. Try Use this profile again.',
      removeProfile: 'Remove profile did not work. Try Remove profile again.',
      removeKey: 'The key could not be removed. It is still saved: Remove key again to try once more.',
      chooseFolder: 'Choose recording folder did not work. Try Choose recording folder again.',
      changeFolder: 'Change recording folder did not work. Try Change recording folder again.',
      recordSound: 'Record sound did not work. Try Record sound again.',
      recordVideo: 'Record video did not work. Try Record video again.',
      stopSound: 'Stop sound recording did not work. Try Stop sound recording again.',
      stopVideo: 'Stop video recording did not work. Try Stop video recording again.',
    });
  });
});

/** Where each request is sent from, and the words its call hands streamAction (or recordAction). */
const CALLERS: { file: string; request: string; words: (keyof typeof STREAM_FAILED)[] }[] = [
  { file: 'StreamControls.tsx', request: 'window.drashti.stream.goLive(', words: ['goLive'] },
  { file: 'StreamControls.tsx', request: 'window.drashti.stream.end(', words: ['end'] },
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

const source = (file: string) => readFileSync(join(__dirname, file), 'utf8');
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
    const renderer = join(__dirname, '..');
    const calling = readdirSync(renderer, { recursive: true, encoding: 'utf8' })
      .filter((f) => /\.tsx?$/.test(f) && !/\.test\.tsx?$/.test(f))
      .filter((f) => /\b(streamAction|recordAction)\(/.test(readFileSync(join(renderer, f), 'utf8')))
      .map((f) => f.split('\\').join('/'))
      .sort();
    expect(calling).toEqual([
      'screens/ScreenCards.tsx',
      'stream/LayoutSwitch.tsx',
      'stream/RecordButton.tsx',
      'stream/StreamControls.tsx',
      'stream/StreamSettings.tsx',
    ]);
    const files = [
      'StreamControls.tsx',
      'LayoutSwitch.tsx',
      '../screens/ScreenCards.tsx',
      'StreamSettings.tsx',
      'RecordButton.tsx',
    ];
    const counted = files.map((f) => (source(f).match(/\b(streamAction|recordAction)\(/g) ?? []).length);
    // RecordButton: recordAction's definition, the streamAction call inside it, and its five calls (each listed above).
    expect(counted).toEqual([2, 1, 1, 5, 7]);
  });
});
