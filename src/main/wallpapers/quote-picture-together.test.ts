import { describe, expect, it } from 'vitest';
import type { Quote } from '../../shared/wallpapers/idle';
import { openDatabase } from '../db/base/database';
import { MediaRepo } from '../db/media/media';
import { SettingsRepo } from '../db/base/settings';
import { WallpaperRepo } from '../db/show/wallpapers';
import { WallpaperService } from './wallpaper-service';

/*
 * A quote of the idle rotation's, drawn as a picture by the operator window (pairsafe27 SHOULD-4): it comes off the
 * list of quotes still to draw and goes into its wallpaper together, or not at all. A write the library refuses part
 * way (a full drive) must never take a quote off that list without its picture in the wallpaper: the quote stays
 * waiting, and is drawn again. The refusal is the library's own (a trigger), each write in turn. Placeholder names
 * and quotes only.
 */

const quotes: Quote[] = [
  { id: 'q1', words: { en: 'Placeholder quote one' }, attribution: 'Placeholder' },
  { id: 'q2', words: { en: 'Placeholder quote two' }, attribution: '' },
];

function setup() {
  const db = openDatabase(':memory:');
  const add = db.prepare('INSERT OR IGNORE INTO media (id, kind, name, path) VALUES (?, ?, ?, ?)');
  add.run('blue', 'image', 'Placeholder blue.png', 'ab/blue');
  const media = new MediaRepo(db);
  let drawn = 0;
  const service = new WallpaperService({
    repo: new WallpaperRepo(db),
    settings: new SettingsRepo(db),
    media: (id) => media.kindAndName(id),
    engine: { setChosenWallpaper: () => undefined },
    keepPicture: (_png, name) => {
      drawn += 1;
      const id = `drawn-${String(drawn)}`;
      add.run(id, 'image', `${name}.png`, `ab/${id}`);
      return Promise.resolve({ ok: true, mediaId: id });
    },
    changed: () => undefined,
  });
  service.start();
  service.fromIdleRotation({
    pictures: [{ mediaId: 'blue', name: 'Placeholder blue.png' }],
    secondsEach: 7,
    quoteOfTheDay: true,
    quotes,
  });
  const into = service.view().wallpapers[0]?.id ?? '';
  const pictures = () => service.view().wallpapers[0]?.pictures.map((p) => p.mediaId);
  const waiting = () => service.view().quotesToDraw?.quotes.map((q) => q.id) ?? [];
  return { db, service, into, pictures, waiting };
}

describe('a quote drawn as a picture when the library refuses a write (pairsafe27 SHOULD-4)', () => {
  it.each([
    ['its place in the wallpaper', 'INSERT ON wallpaper_pictures', ''],
    [
      'taking it off the quotes still to draw',
      'INSERT ON app_meta',
      "WHEN NEW.key = 'setting.wallpapers.quotesToDraw'",
    ],
    [
      'taking it off the quotes still to draw',
      'UPDATE ON app_meta',
      "WHEN NEW.key = 'setting.wallpapers.quotesToDraw'",
    ],
  ])(
    '%s refused (%s): still waiting, not in the wallpaper, and drawn again it goes in once',
    async (_what, on, when) => {
      const t = setup();
      expect(t.pictures()).toEqual(['blue']);
      expect(t.waiting()).toEqual(['q1', 'q2']);
      t.db.exec(
        `CREATE TRIGGER pairshould_refused BEFORE ${on} ${when} BEGIN SELECT RAISE(ABORT, 'placeholder: the drive is full'); END`,
      );
      await expect(t.service.addQuotePicture(t.into, 'q1', new Uint8Array([1, 2, 3]))).rejects.toThrow(
        'placeholder: the drive is full',
      );
      expect(t.waiting(), 'the quote is still waiting to be drawn').toEqual(['q1', 'q2']);
      expect(t.pictures(), 'nothing half added to the wallpaper').toEqual(['blue']);
      t.db.exec('DROP TRIGGER pairshould_refused');
      // Drawn again (as at the next start): into the wallpaper once, and off the list.
      expect(await t.service.addQuotePicture(t.into, 'q1', new Uint8Array([1, 2, 3]))).toEqual({
        ok: true,
        ids: [t.into],
      });
      expect(t.waiting()).toEqual(['q2']);
      expect(t.pictures()).toEqual(['blue', 'drawn-2']);
      t.db.close();
    },
  );

  it('the last quote drawn: in the wallpaper, and nothing left to draw', async () => {
    const t = setup();
    await t.service.addQuotePicture(t.into, 'q1', new Uint8Array([1]));
    expect(await t.service.addQuotePicture(t.into, 'q2', new Uint8Array([2]))).toEqual({
      ok: true,
      ids: [t.into],
    });
    expect(t.service.view().quotesToDraw).toBeNull();
    expect(t.pictures()).toEqual(['blue', 'drawn-1', 'drawn-2']);
    t.db.close();
  });
});
