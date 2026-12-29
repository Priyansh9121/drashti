import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { BackupSchedule, ScheduledBackupsView } from '../../shared/library/backups';
import { SCHEDULED_FOLDER } from '../../shared/library/backups';
import type { FromBackupWorker, ToBackupWorker } from './protocol';
import { ScheduledBackups } from './scheduled-backups';

/* When scheduled backups run, wait or are skipped (a fake worker and a clock the test moves). */

function setup(start = new Date(2026, 9, 6, 20, 0).getTime()) {
  const clock = { now: start };
  const settings = new Map<string, unknown>();
  const timers: { at: number; run: () => void }[] = [];
  const workers: { sent: ToBackupWorker[]; reply: (m: FromBackupWorker) => void; killed: boolean }[] = [];
  const views: ScheduledBackupsView[] = [];
  const logs: string[] = [];
  const state = { onAir: false, busy: false, held: false, full: false };
  let indexesDamaged = 0;
  const drive = mkdtempSync(join(tmpdir(), 'drashti-sched-'));
  const service = new ScheduledBackups({
    settings: { get: (k) => settings.get(k), set: (k, v) => settings.set(k, v) },
    keepLater: (k, v) => {
      if (!state.full) settings.set(k, v);
    },
    now: () => clock.now,
    engineNow: () => clock.now,
    onAir: () => state.onAir,
    busy: () => state.busy,
    spawn: () => {
      let listener: (m: FromBackupWorker) => void = () => undefined;
      const w = { sent: [] as ToBackupWorker[], reply: (m: FromBackupWorker) => listener(m), killed: false };
      workers.push(w);
      return {
        post: (m) => w.sent.push(m),
        onMessage: (l) => {
          listener = l;
        },
        onExit: () => undefined,
        kill: () => {
          w.killed = true;
        },
      };
    },
    dbFile: '/placeholder/drashti.sqlite',
    mediaDir: '/placeholder/Media',
    userData: '/placeholder',
    app: '1.0',
    schema: 31,
    changed: (v) => views.push(v),
    log: (level, message) => {
      logs.push(`${level}: ${message}`);
    },
    indexesDamaged: () => {
      indexesDamaged++;
      if (state.held) throw new Error('placeholder: the library is held');
    },
    schedule: (ms, run) => {
      const t = { at: clock.now + ms, run };
      timers.push(t);
      return () => {
        timers.splice(timers.indexOf(t), 1);
      };
    },
  });
  const tick = (ms: number) => {
    const end = clock.now + ms;
    for (;;) {
      const next = timers.filter((t) => t.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!next) break;
      clock.now = Math.max(clock.now, next.at);
      timers.splice(timers.indexOf(next), 1);
      next.run();
    }
    clock.now = end;
  };
  const schedule = (over: Partial<BackupSchedule> = {}): BackupSchedule => ({
    enabled: true,
    folder: drive,
    days: [0, 1, 2, 3, 4, 5, 6],
    time: '21:00',
    keep: 3,
    media: true,
    ...over,
  });
  return {
    indexesDamaged: () => indexesDamaged,
    clock,
    settings,
    workers,
    views,
    logs,
    state,
    drive,
    service,
    tick,
    schedule,
  };
}

describe('scheduled backups', () => {
  it('start at their time in a worker, and say how it went', () => {
    const t = setup();
    expect(t.service.save(t.schedule()).ok).toBe(true);
    expect(t.service.view().nextAt).toBe(new Date(2026, 9, 6, 21, 0).getTime());
    t.tick(59 * 60_000);
    expect(t.workers).toHaveLength(0);
    t.tick(61_000);
    expect(t.workers).toHaveLength(1);
    const start = t.workers[0]?.sent[0];
    expect(start).toMatchObject({ type: 'start', root: t.drive, keep: 3, mediaDir: '/placeholder/Media' });
    expect(t.service.view().state).toBe('running');
    t.workers[0]?.reply({
      type: 'done',
      folder: 'Drashti backup x',
      copied: 2,
      files: 5,
      bytesCopied: 10,
      removed: 1,
      poolRemoved: 0,
    });
    expect(t.service.view()).toMatchObject({
      state: 'idle',
      warning: null,
      last: { outcome: 'done', copied: 2, files: 5 },
    });
    expect(t.workers[0]?.killed).toBe(true);
  });

  it('a search index found damaged is no word to the operator: it is built again at the next start (alpha.31)', () => {
    const t = setup();
    t.service.save(t.schedule());
    t.tick(61 * 60_000);
    t.workers[0]?.reply({
      type: 'done',
      folder: 'Drashti backup x',
      copied: 0,
      files: 0,
      bytesCopied: 0,
      removed: 0,
      poolRemoved: 0,
      indexesDamaged: true,
    });
    expect(t.indexesDamaged()).toBe(1);
    expect(t.service.view()).toMatchObject({ warning: null, last: { outcome: 'done' } });
  });

  it('a library held as that is noted never keeps the next backup away (alpha.31)', () => {
    const t = setup();
    t.service.save(t.schedule());
    t.tick(61 * 60_000);
    t.state.held = true;
    expect(() =>
      t.workers[0]?.reply({
        type: 'done',
        folder: 'Drashti backup x',
        copied: 0,
        files: 0,
        bytesCopied: 0,
        removed: 0,
        poolRemoved: 0,
        indexesDamaged: true,
      }),
    ).toThrow('held');
    expect(t.service.view().state).toBe('idle');
    t.tick(24 * 3600_000);
    expect(t.workers, 'the next day’s').toHaveLength(2);
  });

  it('say once it has finished that an original was left out, until the next one or dismissed (alpha.15)', () => {
    const t = setup();
    t.service.save(t.schedule());
    t.tick(61 * 60_000);
    const original = { sha256: 'ab'.repeat(32), ext: 'pdf' as const, bytes: 1000 };
    t.workers[0]?.reply({
      type: 'done',
      folder: 'Drashti backup x',
      copied: 1,
      files: 4,
      bytesCopied: 10,
      removed: 0,
      poolRemoved: 0,
      originalsLeftOut: [{ ...original, name: 'Placeholder Deck' }],
    });
    const leftOut =
      '1 original document was missing or damaged, so it isn’t in this backup: “Placeholder Deck”. Its slides are in the backup.';
    expect(t.service.view()).toMatchObject({
      state: 'idle',
      last: { outcome: 'done', copied: 1, files: 4, leftOut },
      warning: `Backup at 21:00 finished, but ${leftOut}`,
    });
    t.service.dismiss();
    expect(t.service.view().warning).toBeNull();
    // Two the next day, one known only by its kind; a good one after that says nothing.
    t.tick(24 * 60 * 60_000);
    t.workers[1]?.reply({
      type: 'done',
      folder: 'Drashti backup y',
      copied: 0,
      files: 4,
      bytesCopied: 0,
      removed: 0,
      poolRemoved: 0,
      originalsLeftOut: [
        { ...original, name: 'Placeholder Deck' },
        { ...original, sha256: 'cd'.repeat(32), ext: 'pptx' },
      ],
    });
    expect(t.service.view().warning).toBe(
      'Backup at 21:00 finished, but 2 original documents were missing or damaged, so they aren’t in this backup: “Placeholder Deck” and a PowerPoint file. Their slides are in the backup.',
    );
    t.tick(24 * 60 * 60_000);
    t.workers[2]?.reply({
      type: 'done',
      folder: 'Drashti backup z',
      copied: 0,
      files: 4,
      bytesCopied: 0,
      removed: 0,
      poolRemoved: 0,
    });
    expect(t.service.view()).toMatchObject({ warning: null, last: { outcome: 'done' } });
    expect(t.service.view().last?.leftOut).toBeUndefined();
  });

  it('say which media file could not be read, and which was not taken from here, after any original left out (alpha.31)', () => {
    const t = setup();
    t.service.save(t.schedule());
    t.tick(61 * 60_000);
    t.workers[0]?.reply({
      type: 'done',
      folder: 'Drashti backup x',
      copied: 1,
      files: 4,
      bytesCopied: 10,
      removed: 0,
      poolRemoved: 0,
      originalsLeftOut: [{ sha256: 'ab'.repeat(32), ext: 'pdf', bytes: 1000 }],
      mediaUnread: ['Placeholder arti', `${'x'.repeat(200)}.mp4`],
      mediaKept: ['Placeholder katha'],
      mediaGone: ['Placeholder bhajan', 'Placeholder kirtan'],
      mediaDamaged: ['Placeholder dhun'],
    });
    expect(t.service.view().warning).toBe(
      `Backup at 21:00 finished, but 1 original document was missing or damaged, so it isn’t in this backup: a PDF. Its slides are in the backup. 2 media files could not be read, so they are not in this backup: “Placeholder arti”, “${'x'.repeat(119)}…”. The next backup tries again. 1 media file is damaged or could not be read on this computer, so the copy the backup already had was kept: “Placeholder katha”. 2 media files are missing on this computer, so the copies the backup already had were kept: “Placeholder bhajan”, “Placeholder kirtan”. 1 media file is damaged in this backup, as no whole copy of it could be taken from this computer: “Placeholder dhun”.`,
    );
    expect(t.logs.join('\n')).toContain('2 media file(s) not read, left out; 3 damaged');
    expect(t.logs.join('\n')).toContain('; 1 damaged in the backup');
    expect(t.logs.join('\n'), 'no name in the log').not.toContain('Placeholder');
  });

  it('say which older backup cannot be read now, in its window only, and never to delete it (alpha.31)', () => {
    const t = setup();
    t.service.save(t.schedule());
    t.tick(61 * 60_000);
    t.workers[0]?.reply({
      type: 'done',
      folder: 'Drashti backup x',
      copied: 2,
      files: 5,
      bytesCopied: 10,
      removed: 0,
      poolRemoved: 0,
      pruneError: 'unread',
      unreadBackup: 'Drashti backup old',
    });
    expect(t.service.view()).toMatchObject({
      warning: null,
      last: {
        outcome: 'done',
        older:
          'The backup “Drashti backup old” can’t be read just now, so Drashti keeps every media file on the backup drive. It may still be whole: check that its drive or OneDrive is connected.',
      },
    });
  });

  it('say a backup is done when only removing older ones stopped, and log that by its code (gatekeeper27 L10)', () => {
    const t = setup();
    t.service.save(t.schedule());
    t.tick(61 * 60_000);
    t.workers[0]?.reply({
      type: 'done',
      folder: 'Drashti backup x',
      copied: 2,
      files: 5,
      bytesCopied: 10,
      removed: 0,
      poolRemoved: 0,
      pruneError: 'EBUSY',
    });
    expect(t.service.view()).toMatchObject({
      state: 'idle',
      warning: null,
      last: { outcome: 'done', copied: 2, files: 5, message: `in ${SCHEDULED_FOLDER}, “Drashti backup x”.` },
    });
    expect(t.logs).toContain(
      'warn: Scheduled backup for 21:00: removing older backups stopped (EBUSY); the next backup removes them',
    );
    // A run with nothing stopped logs no such line.
    t.tick(24 * 60 * 60_000);
    t.workers[1]?.reply({
      type: 'done',
      folder: 'Drashti backup y',
      copied: 0,
      files: 5,
      bytesCopied: 0,
      removed: 1,
      poolRemoved: 0,
    });
    expect(t.logs.filter((line) => line.includes('removing older backups stopped'))).toHaveLength(1);
  });

  it('still start at their time once the computer’s clock is set back to before Drashti started (alpha.31)', () => {
    const { clock, workers, service, tick, schedule } = setup();
    service.save(schedule());
    // Its battery flat, the computer started a day ahead; the network then sets it right.
    clock.now -= 24 * 3_600_000;
    service.check();
    tick(59 * 60_000);
    expect(workers).toHaveLength(0);
    tick(2 * 60_000);
    expect(workers, 'no backup at 21:00').toHaveLength(1);
  });

  it('skip a time when the folder is not there, with a warning until the next good one or dismissed', () => {
    const t = setup();
    t.service.save(t.schedule({ folder: join(t.drive, 'USB drive taken out') }));
    t.tick(61 * 60_000);
    // The worker looks (alpha.33): a drive asleep, or a network folder gone, is never waited for in Main.
    t.workers[0]?.reply({ type: 'failed', code: 'no-folder', message: 'Placeholder' });
    expect(t.workers).toHaveLength(1);
    const view = t.service.view();
    expect(view.last?.outcome).toBe('skipped');
    expect(view.warning).toContain('Backup at 21:00 skipped');
    expect(view.warning).toContain('is the drive connected');
    t.service.dismiss();
    expect(t.service.view().warning).toBeNull();
  });

  it('how it went is told though it cannot be kept (a full drive), and the next day’s is made (alpha.33)', () => {
    const t = setup();
    t.service.save(t.schedule());
    t.tick(61 * 60_000);
    t.state.full = true;
    t.workers[0]?.reply({ type: 'failed', code: 'no-room', message: 'Placeholder: no room.' });
    expect(t.workers[0]?.killed).toBe(true);
    expect(t.service.view()).toMatchObject({
      state: 'idle',
      last: { outcome: 'failed' },
      warning: 'Backup at 21:00 stopped: Placeholder: no room.',
    });
    t.tick(24 * 3600_000);
    expect(t.workers).toHaveLength(2);
  });

  it('wait while the stream is on air, before and in the middle; pause and go on', () => {
    const t = setup();
    t.service.save(t.schedule());
    t.state.onAir = true;
    t.tick(61 * 60_000);
    expect(t.workers).toHaveLength(0);
    expect(t.service.view()).toMatchObject({
      state: 'waiting',
      waitingFor: 'the stream is on air or recording',
    });
    t.state.onAir = false;
    t.tick(3000);
    expect(t.workers).toHaveLength(1);
    t.state.onAir = true;
    t.tick(3000);
    expect(t.workers[0]?.sent.at(-1)).toEqual({ type: 'pause' });
    expect(t.service.view().state).toBe('waiting');
    t.state.onAir = false;
    t.tick(3000);
    expect(t.workers[0]?.sent.at(-1)).toEqual({ type: 'resume' });
  });

  it('never run a time that passed while Drashti was closed, and keep schedules outside the data folder', () => {
    const t = setup(new Date(2026, 9, 6, 21, 30).getTime());
    t.service.save(t.schedule());
    t.tick(10 * 60_000);
    expect(t.workers).toHaveLength(0);
    const inside = t.service.save(t.schedule({ folder: '/placeholder/Backups' }));
    expect(inside.ok ? '' : inside.message).toContain('outside Drashti’s own data folder');
    expect(t.service.save(t.schedule({ days: [] })).ok).toBe(false);
    // Back up now tries the folder at once.
    expect(t.service.runNow().ok).toBe(true);
    expect(t.workers).toHaveLength(1);
  });
});
