import { mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fileStamp } from '../../shared/format';
import { SPEECH_RATE, type Heard } from '../../shared/speech';
import { SoundRecording } from './sound-recording';

const START = Date.UTC(2026, 10, 4, 12, 0, 0);
const KEEP_FREE = 2 * 1024 ** 3;
const TONE = Int16Array.from({ length: SPEECH_RATE / 10 }, (_, i) =>
  Math.round(12_000 * Math.sin((i * 2 * Math.PI * 440) / SPEECH_RATE)),
);

function phrase(text: string, startAt: number, endAt: number, final = true): Heard {
  return {
    id: 's1',
    text,
    startAt,
    endAt,
    final,
    heardAt: endAt + 100,
    language: 'en',
    languageConfidence: null,
    words: [{ text, startAt, endAt, confidence: null }],
  };
}

describe('Record sound from generated input', () => {
  let dir: string;
  const active: SoundRecording[] = [];
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'drashti-sound-test-'));
  });
  afterEach(async () => {
    await Promise.all(
      active.splice(0).map(async (rec) => {
        await rec.stop();
      }),
    );
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    vi.useRealTimers();
  });

  function setup(overrides: Partial<ConstructorParameters<typeof SoundRecording>[0]> = {}) {
    const notice = vi.fn();
    const rec = new SoundRecording({
      now: () => START,
      freeBytes: () => Promise.resolve(100 * 1024 ** 3),
      keepFree: KEEP_FREE,
      changed: () => undefined,
      notice,
      ...overrides,
    });
    active.push(rec);
    rec.start(dir);
    return { rec, notice };
  }

  it('saves only the selected input while recording, as playable PCM, without a caption draft', async () => {
    const { rec } = setup();
    rec.chunk(TONE, START - 100, START - 200);
    rec.chunk(TONE, START + 50, START - 50);
    rec.chunk(TONE, START + 150, START + 50);
    const stopping = rec.stop();
    rec.chunk(TONE, START + 250, START + 150);
    await stopping;

    const [file, ...extra] = await readdir(dir);
    expect(file).toMatch(/\.wav$/u);
    expect(extra).toEqual([]);
    const wave = await readFile(join(dir, file ?? ''));
    const samples = TONE.length / 2 + TONE.length;
    expect(wave.toString('ascii', 0, 4)).toBe('RIFF');
    expect(wave.toString('ascii', 8, 12)).toBe('WAVE');
    expect(wave.readUInt16LE(20)).toBe(1);
    expect(wave.readUInt16LE(22)).toBe(1);
    expect(wave.readUInt32LE(24)).toBe(SPEECH_RATE);
    expect(wave.readUInt16LE(34)).toBe(16);
    expect(wave.readUInt32LE(40)).toBe(samples * 2);
    expect(wave.length).toBe(44 + samples * 2);
    expect(wave.readInt16LE(44 + 2)).toBe(TONE[TONE.length / 2 + 1]);
  });

  it('writes settled phrases as a timed draft against recorded samples, including after a capture gap', async () => {
    const { rec } = setup();
    rec.chunk(TONE, START + 100, START);
    rec.chunk(TONE, START + 900, START + 800);
    rec.caption(phrase('Before', START - 90, START - 40));
    rec.caption(phrase('Partial', START + 810, START + 830, false));
    rec.caption(phrase('Test & <tone>', START + 810, START + 850));
    rec.caption(phrase('Outside', START + 910, START + 930));
    await rec.stop();

    const files = await readdir(dir);
    expect(files).toHaveLength(2);
    const draft = files.find((f) => f.endsWith('.draft.vtt'));
    expect(files).toContain(draft?.replace(/\.draft\.vtt$/u, '.wav'));
    expect(await readFile(join(dir, draft ?? ''), 'utf8')).toBe(
      'WEBVTT\n\nNOTE Draft from Live captions\n\n00:00:00.110 --> 00:00:00.150\nTest &amp; &lt;tone&gt;\n\n',
    );
  });

  it('keeps the first word of a long phrase that settles late', async () => {
    const { rec } = setup();
    rec.chunk(TONE, START + 100, START);
    rec.chunk(TONE, START + 12_000, START + 11_900);
    rec.chunk(TONE, START + 19_800, START + 19_700);
    const first = phrase('First', START + 20, START + 60);
    const last = phrase('last', START + 11_930, START + 11_980);
    rec.caption({
      ...phrase('First last', first.startAt, last.endAt),
      heardAt: START + 19_800,
      words: [...first.words, ...last.words],
    });
    await rec.stop();

    const draft = (await readdir(dir)).find((file) => file.endsWith('.draft.vtt'));
    expect(await readFile(join(dir, draft ?? ''), 'utf8')).toContain(
      '00:00:00.020 --> 00:00:00.180\nFirst last',
    );
  });

  it('rolls over at the part limit, with a valid file and its own caption times for each part', async () => {
    const { rec } = setup({ partBytes: TONE.byteLength + 44 });
    rec.chunk(TONE, START + 100, START);
    rec.chunk(TONE, START + 200, START + 100);
    rec.caption(phrase('First tone', START + 20, START + 40));
    rec.caption(phrase('Second tone', START + 120, START + 140));
    await rec.stop();

    const files = await readdir(dir);
    const waves = files.filter((file) => file.endsWith('.wav'));
    expect(waves).toHaveLength(2);
    for (const file of waves) {
      const wave = await readFile(join(dir, file));
      expect(wave.readUInt32LE(40)).toBe(TONE.byteLength);
      const draft = await readFile(join(dir, file.replace(/\.wav$/u, '.draft.vtt')), 'utf8');
      expect(draft).toContain('00:00:00.020 --> 00:00:00.040');
    }
  });

  it('keeps an existing draft and creates a new recording on retry', async () => {
    const stem = `Drashti sound ${fileStamp(new Date(START))}`;
    await writeFile(join(dir, `${stem}.draft.vtt`), 'Existing draft\n', 'utf8');
    const { rec } = setup();
    rec.chunk(TONE, START + 100, START);
    await rec.stop();
    rec.start(dir);
    rec.chunk(TONE, START + 100, START);
    await rec.stop();
    expect(await readdir(dir)).toEqual(
      expect.arrayContaining([`${stem}.draft.vtt`, `${stem} (2).wav`, `${stem} (3).wav`]),
    );
    expect(await readFile(join(dir, `${stem}.draft.vtt`), 'utf8')).toBe('Existing draft\n');
  });

  it('refuses to write under the reserved disk space and tells the operator', async () => {
    const { rec, notice } = setup({ freeBytes: () => Promise.resolve(KEEP_FREE - 1) });
    rec.chunk(TONE, START + 100, START);
    await rec.stop();
    expect(await readdir(dir)).toEqual([]);
    expect(rec.view(dir).state).toBe('off');
    expect(notice).toHaveBeenCalledWith(expect.stringContaining('Drashti keeps 2 GB free'));
  });

  it('warns about the room left but never about FAT32 (a WAV part holds 32 hours), and stops with a playable file if the disk fills later', async () => {
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
    let free = KEEP_FREE + 58 * 1024 ** 2;
    // Not even asked whether the drive is FAT32 (the stream service's test gives one that is: record-sound.test.ts).
    const { rec, notice } = setup({ freeBytes: () => Promise.resolve(free) });
    rec.chunk(TONE, START + 100, START);
    await vi.waitFor(() => expect(rec.view(dir).state).toBe('recording'));
    expect(rec.view(dir).warning).toContain('minutes of recording');
    // A WAV part of 3.5 GB holds about 32 hours of 16 kHz mono: a FAT32 drive's 4 GB limit never matters to it.
    await vi.advanceTimersByTimeAsync(0);
    expect(rec.view(dir).warning).not.toContain('FAT32');
    expect(notice).not.toHaveBeenCalledWith(expect.stringContaining('FAT32'));
    free = KEEP_FREE - 1;
    await vi.advanceTimersByTimeAsync(3_000);
    await vi.waitFor(() => expect(rec.view(dir).state).toBe('off'));
    expect(notice).toHaveBeenCalledWith(expect.stringContaining('Drashti keeps 2 GB free'));
    const file = rec.view(dir).file;
    expect(file).toMatch(/\.wav$/u);
    expect((await readFile(join(dir, file ?? ''))).readUInt32LE(40)).toBe(TONE.byteLength);
  });
});

describe('Record sound’s sound input (Session 58, X2: the alpha.16 review’s L1)', () => {
  let dir: string;
  let clock = START;
  const active: SoundRecording[] = [];
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'drashti-sound-input-'));
    clock = START;
    vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval'] });
  });
  afterEach(async () => {
    vi.useRealTimers();
    await Promise.all(
      active.splice(0).map(async (rec) => {
        await rec.stop();
      }),
    );
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  });

  /** How far the computer's clock was set from the time that has gone by. */
  let set = 0;

  function setup(overrides: Partial<ConstructorParameters<typeof SoundRecording>[0]> = {}) {
    const notice = vi.fn<(text: string) => void>();
    set = 0;
    sent = 0;
    const rec = new SoundRecording({
      now: () => clock + set,
      steady: () => clock,
      freeBytes: () => Promise.resolve(100 * 1024 ** 3),
      keepFree: KEEP_FREE,
      changed: () => undefined,
      notice,
      ...overrides,
    });
    active.push(rec);
    rec.start(dir);
    return { rec, notice };
  }

  /** Time passes, a second at a time, with nothing from the sound input unless `each` sends it. */
  async function pass(ms: number, each?: () => void): Promise<void> {
    for (let t = 0; t < ms; t += 1000) {
      clock += 1000;
      each?.();
      await vi.advanceTimersByTimeAsync(1000);
    }
  }

  /** 100 ms of sound ending now, as the stream's page sends it. */
  const heard = (rec: SoundRecording, samples = TONE) => {
    rec.chunk(samples, clock + set, clock + set - 100);
  };

  it('warns after 5 s with nothing from the sound input, and waits 30 s in all before it stops', async () => {
    const { rec, notice } = setup();
    await pass(4000);
    expect(rec.view(dir).warning).toBeNull();
    await pass(1000);
    const warning = rec.view(dir).warning;
    expect(warning).toMatch(/^Nothing has come from the sound input for 5 seconds\./u);
    expect(warning).toContain('Drashti stops the sound recording after 30 seconds');
    expect(notice).toHaveBeenCalledWith(warning);
    expect(rec.view(dir).state).toBe('starting');
    await pass(24_000);
    expect(rec.view(dir).state).toBe('starting');
    expect(notice).toHaveBeenCalledTimes(1);
    await pass(1000);
    await vi.waitFor(() => expect(rec.view(dir).state).toBe('off'));
    expect(rec.view(dir).message).toMatch(
      /^Sound recording stopped: nothing came from the sound input for 30 seconds\./u,
    );
    expect(notice).toHaveBeenLastCalledWith(rec.view(dir).message);
  });

  it('never counts the time a macOS question (or the stream’s page opening) holds the sound input back', async () => {
    let waiting = true;
    const { rec } = setup({ waiting: () => waiting });
    await pass(40_000);
    expect(rec.view(dir).state).toBe('starting');
    expect(rec.view(dir).warning).toBeNull();
    waiting = false;
    await pass(4000);
    expect(rec.view(dir).warning).toBeNull();
    await pass(1000);
    expect(rec.view(dir).warning).toMatch(/^Nothing has come from the sound input for 5 seconds\./u);
    await pass(2000, () => {
      heard(rec);
    });
    await vi.waitFor(() => expect(rec.view(dir).state).toBe('recording'));
  });

  it('takes its warning back, and says so, when sound comes again; the recording goes on in the same file', async () => {
    const { rec, notice } = setup();
    await pass(3000, () => {
      heard(rec);
    });
    await vi.waitFor(() => expect(rec.view(dir).state).toBe('recording'));
    const file = rec.view(dir).file;
    await pass(6000);
    expect(rec.view(dir).warning).toMatch(/^Nothing has come from the sound input for 5 seconds\./u);
    heard(rec);
    expect(rec.view(dir).warning).toBeNull();
    expect(notice).toHaveBeenLastCalledWith(
      'Sound is coming from the sound input again: the sound recording goes on.',
    );
    await pass(40_000, () => {
      heard(rec);
    });
    expect(rec.view(dir).state).toBe('recording');
    expect(rec.view(dir).file).toBe(file);
  });

  it('counts how long it has heard nothing above -50 dBFS, time with no sound at all included', () => {
    const silence = new Int16Array(TONE.length);
    const { rec } = setup();
    expect(rec.quietMs()).toBe(0);
    for (let i = 0; i < 20; i++) {
      clock += 100;
      heard(rec, silence);
    }
    expect(rec.quietMs()).toBe(2000);
    for (let i = 0; i < 10; i++) {
      clock += 100;
      heard(rec);
    }
    expect(rec.quietMs()).toBe(0);
    clock += 3000;
    expect(rec.quietMs()).toBe(3000);
  });

  it('says in its header how long the file is after every second of sound, so a crash loses at most the last second', async () => {
    const { rec } = setup();
    for (let i = 0; i < 25; i++) {
      clock += 100;
      heard(rec);
    }
    await vi.waitFor(async () => {
      expect(await readdir(dir)).toHaveLength(1);
    });
    const [file] = await readdir(dir);
    const path = join(dir, file ?? '');
    await vi.waitFor(async () => {
      expect((await readFile(path)).length).toBe(44 + 25 * TONE.byteLength);
    });
    const wave = await readFile(path);
    // 2.5 s of sound in the file: its header covers the first 2 s of it (whole seconds), not 0 until Stop.
    expect(wave.readUInt32LE(40)).toBe(2 * SPEECH_RATE * 2);
    expect(wave.readUInt32LE(4)).toBe(36 + 2 * SPEECH_RATE * 2);
  });

  /** Until so many batches are on the disk (or it is plain that they never come): it never falls behind in a test. */
  const onDisk = async (batches: number) => {
    const written = async () => {
      const [file] = await readdir(dir);
      return file ? (await stat(join(dir, file))).size : 0;
    };
    for (let i = 0; i < 500 && (await written()) < 44 + batches * TONE.byteLength; i++)
      await new Promise((next) => setImmediate(next));
  };
  /** Ten batches a second for `ms`, each second on the disk before the next. */
  let sent = 0;
  const speak = async (rec: SoundRecording, ms: number) => {
    for (let t = 0; t < ms; t += 1000) {
      await pass(1000, () => {
        for (let i = 0; i < 10; i++) heard(rec);
      });
      sent += 10;
      await onDisk(sent);
    }
  };
  const HOUR = 3_600_000;
  for (const [how, by] of [
    ['back an hour', -HOUR],
    ['on an hour', HOUR],
    ['back ten years', -87_660 * HOUR],
  ] as const)
    it(`keeps every word, and stops nothing, when the computer’s clock is set ${how} (alpha.31)`, async () => {
      const finished = vi.fn<(file: string, elapsedMs: number) => void>();
      const { rec, notice } = setup({ finished });
      await speak(rec, 60_000);
      const since = rec.view(dir).since ?? 0;
      set = by;
      // A second is looked at before the next sound is there, as happens one time in ten.
      await pass(1000);
      expect(rec.quietMs()).toBeLessThan(2000);
      await speak(rec, 59_000);
      expect(rec.view(dir)).toMatchObject({ state: 'recording', warning: null, since: since + by });
      expect(rec.quietMs()).toBe(0);
      const [file] = await readdir(dir);
      await rec.stop();
      expect(notice).not.toHaveBeenCalled();
      expect(finished).toHaveBeenCalledWith(join(dir, file ?? ''), 120_000);
      expect((await readFile(join(dir, file ?? ''))).readUInt32LE(40)).toBe(1190 * TONE.byteLength);
    });

  it('begins although the clock is set back while the microphone’s question is open (alpha.31)', async () => {
    let waiting = true;
    const { rec, notice } = setup({ waiting: () => waiting });
    await pass(5000);
    set = -HOUR;
    waiting = false;
    await speak(rec, 40_000);
    expect(rec.view(dir)).toMatchObject({ state: 'recording', warning: null });
    expect(notice).not.toHaveBeenCalled();
  });

  for (const by of [2000, 40_000, HOUR])
    it(`keeps the first words when the clock is set on ${String(by / 1000)} s as Record is pressed, though the sound's page tells the new time only 3 s later (alpha.31)`, async () => {
      const { rec, notice } = setup();
      set = by;
      for (let i = 0; i < 45; i++) {
        clock += 100;
        const page = clock + (i < 30 ? 0 : by);
        rec.chunk(TONE, page, page - 100);
        if (i % 10 !== 9) continue;
        await vi.advanceTimersByTimeAsync(1000);
        await onDisk(i + 1);
      }
      expect(rec.view(dir)).toMatchObject({ warning: null, message: null });
      await rec.stop();
      expect(notice).not.toHaveBeenCalled();
      const [file] = await readdir(dir);
      expect((await readFile(join(dir, file ?? ''))).readUInt32LE(40)).toBe(45 * TONE.byteLength);
    });

  it('leaves out what was said before Record was pressed, to the millisecond', async () => {
    const { rec } = setup();
    clock += 40;
    heard(rec);
    clock += 100;
    heard(rec);
    await rec.stop();
    const [file] = await readdir(dir);
    // 60 of the first batch's 100 ms came before.
    expect((await readFile(join(dir, file ?? ''))).readUInt32LE(40)).toBe(1.4 * TONE.byteLength);
  });
});
