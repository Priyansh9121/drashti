import { isDeepStrictEqual } from 'node:util';
import { describe, expect, it } from 'vitest';
import alpha28 from '../../../shared/__fixtures__/alpha28-stored-lower-thirds.v1.json';
import { LAYOUTS, INTERFACE_MOTIONS } from '../../../shared/appearance/colours/appearances';
import { isLowerThirdAnimation } from '../../../shared/lower-thirds/designs/lower-third-animations';
import { CHOREOGRAPHY_IDS } from '../../../shared/lower-thirds/designs/lower-third-choreographies';
import { LOWER_THIRD_FONTS } from '../../../shared/lower-thirds/templates/lower-third-fonts';
import {
  LOWER_THIRD_MOTIONS,
  LOWER_THIRD_STYLES,
} from '../../../shared/lower-thirds/templates/lower-third-styles';
import { LOWER_THIRD_TEMPLATES } from '../../../shared/lower-thirds/templates/lower-third-templates';
import { lowerThirdInputSchema, type LowerThirdInput } from '../../../shared/lower-thirds/lower-thirds';
import { TRANSITION_KINDS } from '../../../shared/slides/model';
import { openDatabase } from './database';
import { LowerThirdRepo } from '../show/lower-thirds';

/*
 * bh-upgrade (alpha.29 bug hunt): a library alpha.28 kept opens in alpha.29 with every lower third as it was.
 * The fixture was made by alpha.28's own code (d516cc4d0a: its 108 templates, and each one's row as its
 * LowerThirdRepo.create wrote it, the motion pair included), never by today's. A name alpha.29 no longer knows would
 * make the library read that lower third's whole look as the default (lookOf), or refuse its animation, so each
 * alpha.28 name is checked here, and each stored row is read back through alpha.29's own repo.
 */

interface Row {
  lines: string;
  look: string;
  target: string;
  animation: string;
  motionPair: string | null;
}
const TEMPLATES = alpha28.templates as unknown as { id: string; input: LowerThirdInput; row: Row }[];

const missing = (old: readonly (string | number)[], now: readonly (string | number)[]) =>
  old.filter((x) => !now.includes(x));
const evidence = (what: string, detail: unknown) =>
  `P_EVIDENCE_V1 bh-upgrade ${what} ${JSON.stringify(detail)}`;

describe('alpha.28 -> alpha.29: the lower thirds a library kept (bh-upgrade)', () => {
  it('the fixture is alpha.28’s, whole', () => {
    expect(alpha28.baseline).toBe('d516cc4d0a39c50de81651aee58fbd55379af1d5');
    expect(TEMPLATES).toHaveLength(108);
    expect(alpha28.animations.length).toBeGreaterThan(400);
  });

  it('every name alpha.28 could keep is still known: fonts, styles, motions, animations, choreographies', () => {
    const lost = {
      fonts: missing(alpha28.fonts, LOWER_THIRD_FONTS),
      styles: missing(alpha28.styles, LOWER_THIRD_STYLES),
      motions: missing(alpha28.motions, LOWER_THIRD_MOTIONS),
      animations: alpha28.animations.filter((id) => !isLowerThirdAnimation(id)),
      choreographies: missing(alpha28.choreographies, CHOREOGRAPHY_IDS),
    };
    expect(lost, evidence('lower-third-names-lost', lost)).toEqual({
      fonts: [],
      styles: [],
      motions: [],
      animations: [],
      choreographies: [],
    });
  });

  it('every transition, Layout and interface motion alpha.28 could keep is still known', () => {
    const lost = {
      transitions: missing(alpha28.transitions, TRANSITION_KINDS),
      layouts: missing(alpha28.layouts, LAYOUTS),
      interfaceMotions: missing(alpha28.interfaceMotions, INTERFACE_MOTIONS),
    };
    expect(lost, evidence('names-lost', lost)).toEqual({
      transitions: [],
      layouts: [],
      interfaceMotions: [],
    });
  });

  it('every alpha.28 template is still a template, so the studio’s starred and recent ones still point at one', () => {
    const now = LOWER_THIRD_TEMPLATES.map((t) => t.id);
    const lost = missing(
      TEMPLATES.map((t) => t.id),
      now,
    );
    expect(lost, evidence('templates-lost', lost)).toEqual([]);
    expect(missing(alpha28.best, now)).toEqual([]);
  });

  it('each lower third as alpha.28 stored it reads back in alpha.29 exactly, and reading rewrites nothing', () => {
    const db = openDatabase(':memory:');
    const insert = db.prepare(
      'INSERT INTO lower_thirds (id, position, lines, look, target, animation) VALUES (?, ?, ?, ?, ?, ?)',
    );
    const meta = db.prepare('INSERT INTO app_meta (key, value) VALUES (?, ?)');
    TEMPLATES.forEach((t, i) => {
      const id = `a28-${String(i).padStart(3, '0')}`;
      insert.run(id, i, t.row.lines, t.row.look, t.row.target, t.row.animation);
      if (t.row.motionPair !== null) meta.run(`lower-third.motion.${id}`, t.row.motionPair);
    });
    const before = db.prepare('SELECT * FROM lower_thirds ORDER BY id').all();
    const repo = new LowerThirdRepo(db);
    const read = repo.list();
    expect(read).toHaveLength(TEMPLATES.length);
    const differs: { template: string; got: unknown; want: unknown }[] = [];
    TEMPLATES.forEach((t, i) => {
      const id = `a28-${String(i).padStart(3, '0')}`;
      const got = read.find((r) => r.id === id);
      const want = { id, ...t.input };
      if (!isDeepStrictEqual(got, want) || !lowerThirdInputSchema.safeParse(t.input).success)
        differs.push({ template: t.id, got, want });
    });
    expect(differs.length, evidence('lower-thirds-changed', differs.slice(0, 3))).toBe(0);
    expect(db.prepare('SELECT * FROM lower_thirds ORDER BY id').all()).toEqual(before);
  });
});
