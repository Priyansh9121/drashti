import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { NEW_LOWER_THIRD_TEMPLATES_29 } from '../../../shared/lower-thirds/designs/lower-third-designs-29';
import { DEFAULT_LOWER_THIRD_LOOK, lowerThirdInputSchema } from '../../../shared/lower-thirds/lower-thirds';
import { REMOTE_PHONE_OPS } from '../../../shared/phones/phone-rule';
import { mirrorAnswer } from '../../network/phones/mirror-answers';
import { openDatabase, type Db } from '../base/database';
import { LowerThirdRepo } from './lower-thirds';

describe('all200 reviewed template inputs kept in the actual library', () => {
  let db: Db;
  let repo: LowerThirdRepo;
  const savedRows: { id: string; lines: string[] }[] = [];
  beforeAll(() => {
    db = openDatabase(':memory:');
    repo = new LowerThirdRepo(db);
  });
  afterAll(() => db.close());

  it.each(NEW_LOWER_THIRD_TEMPLATES_29)(
    'loads saved $id with its exact style, animation, custom words and own logo',
    (template) => {
      const saved = {
        ...template.input,
        lines: [`User ${template.name}`, 'વપરાશકર્તાની ભૂમિકા', 'User third line'],
        logo: { media: '8cc06266-6341-449e-910c-000000000002', fit: 'contain' as const },
      };
      // Persist an actual UUID record carrying only animation/look/words, never templateId.
      // Write the serialized saved look directly so this exercises the real reader even
      // before native style validation is wired. No erased cast can make the old union accept it.
      const id = repo.create({ ...saved, look: { ...DEFAULT_LOWER_THIRD_LOOK } });
      db.prepare('UPDATE lower_thirds SET look = ? WHERE id = ?').run(JSON.stringify(saved.look), id);
      savedRows.push({ id, lines: saved.lines });
      expect(repo.get(id)).toEqual({ id, ...saved });
      const input = lowerThirdInputSchema.safeParse(saved);
      expect(input.success).toBe(true);
      if (input.success) {
        expect(repo.update(id, input.data)).toBe(true);
        expect(repo.get(id)).toEqual({ id, ...saved });
      }
    },
  );

  it('projects all200 saved rows through the native list answer without widening phone permissions', () => {
    expect(savedRows).toHaveLength(200);
    expect(REMOTE_PHONE_OPS.lowerThirds).toBe('never');
    const unrelated = (): never => {
      throw new Error('the library list must not read or run another feature');
    };
    const answer = mirrorAnswer(
      'lowerThirds',
      {},
      {
        lowerThirds: () => repo.list(),
        media: unrelated,
        music: unrelated,
        keys: unrelated,
        repeatStep: unrelated,
      },
      unrelated,
    );
    expect(answer).toEqual({ status: 200, body: { ok: true, lowerThirds: savedRows } });
  });
});
