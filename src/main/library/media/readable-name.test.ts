import { expect, it } from 'vitest';
import { openDatabase } from '../../db/base/database';
import { isHashName, readableName } from './readable-name';

const HASH = 'ab12'.repeat(16);

it('knows a name that is only a hash, and a second copy of one, from a name a person gave', () => {
  for (const name of [
    `${HASH}.mp4`,
    HASH,
    `${HASH.toUpperCase()}.MP4`,
    `${HASH} (1).mp4`,
    `${HASH} 2.mp4`,
    `${HASH} copy.mp4`,
  ])
    expect(isHashName(name), name).toBe(true);
  for (const name of [
    'Placeholder katha.mp4',
    '20261230.mp4',
    'facade.png',
    `Placeholder ${HASH}.mp4`,
    `${HASH} aarti.mp4`,
    '',
  ])
    expect(isHashName(name), name).toBe(false);
});

it('names it as the library knows it, else by its kind and day, each its own', () => {
  const db = openDatabase(':memory:');
  try {
    const day = new Date(2026, 11, 30, 9);
    const named = (kind: 'video' | 'audio' | 'image', known: string | null = null) =>
      readableName(db, `${HASH}.mov`, kind, known, day);
    expect(readableName(db, 'Placeholder.mp4', 'video', 'Placeholder known.mp4', day)).toBe(
      'Placeholder.mp4',
    );
    expect(named('video', 'Placeholder known.mp4')).toBe('Placeholder known.mp4');
    expect(named('video', `${HASH}.mov`)).toBe('Video, 30 Dec 2026.mov');
    expect(named('audio')).toBe('Sound, 30 Dec 2026.mov');
    expect(named('image')).toBe('Picture, 30 Dec 2026.mov');
    db.exec("INSERT INTO media (id, kind, name, path) VALUES ('one', 'video', 'Video, 30 Dec 2026.mov', '')");
    expect(named('video')).toBe('Video, 30 Dec 2026 (2).mov');
  } finally {
    db.close();
  }
});
