import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { copyZipReplacing } from '../deck/powerpoint/zip-copy';
import { readZipEntries } from '../files/zip';
import { makeTestDeck, placeholderDeckMedia } from './make-deck';

/*
 * alpha.28 (#9): a generated deck whose slides come in each its own way when no app makes its movie (deck/mixed-deck.ts),
 * nothing real. Slide 1: a box that fades in on a click (own reading draws it whole). Slide 2: a picture own reading
 * cannot copy (its placeholder bytes are no PNG: a region of the slide's picture stands in) beside a box that fades in.
 * Slide 3: hidden. Slide 4: a background picture fill own reading cannot copy (Q58-13: it is never drawn as a flat
 * colour, so own reading has no page for it), with a box that fades in.
 */
export async function writeMixedDeck(file: string, work: string): Promise<void> {
  const box = { x: 914_400, y: 914_400, w: 1_828_800, h: 1_828_800 };
  const beside = { x: 5_486_400, y: 914_400, w: 1_828_800, h: 1_828_800 };
  const fade = (target: number) => ({ kind: 'fade' as const, target, dur: 300, start: 'click' as const });
  const base = join(work, 'Placeholder mixed base.pptx');
  await writeFile(
    base,
    makeTestDeck(
      [
        {
          key: 'placeholder-own',
          bg: '244060',
          transition: { kind: 'fade', dur: 200 },
          notes: 'Placeholder own notes',
          shapes: [{ id: 2, type: 'shape', name: 'Placeholder box', fill: 'D02B25', ...box }],
          effects: [fade(2)],
        },
        {
          key: 'placeholder-picture',
          bg: '244060',
          transition: { kind: 'fade', dur: 200 },
          notes: 'Placeholder picture notes',
          shapes: [
            { id: 2, type: 'pic', name: 'Placeholder picture', media: 'pic1', ...box },
            { id: 3, type: 'shape', name: 'Placeholder box', fill: '2BD025', ...beside },
          ],
          effects: [fade(3)],
        },
        {
          key: 'placeholder-hidden',
          bg: '406024',
          hidden: true,
          transition: { kind: 'fade', dur: 200 },
          notes: '',
          shapes: [{ id: 2, type: 'shape', name: 'Placeholder box', fill: '252BD0', ...box }],
          effects: [],
        },
        {
          key: 'placeholder-fill',
          bg: '244060',
          transition: { kind: 'fade', dur: 200 },
          notes: 'Placeholder fill notes',
          shapes: [{ id: 2, type: 'shape', name: 'Placeholder box', fill: 'D0D025', ...box }],
          effects: [fade(2)],
        },
      ],
      placeholderDeckMedia(),
    ),
  );
  // Slide 4's background becomes a picture fill: the picture slide 2 shows.
  const parts = await readZipEntries(base, (name) =>
    [
      'ppt/slides/slide4.xml',
      'ppt/slides/_rels/slide4.xml.rels',
      'ppt/slides/_rels/slide2.xml.rels',
    ].includes(name),
  );
  const picture = /Target="(\.\.\/media\/[^"]+\.png)"/u.exec(
    parts.get('ppt/slides/_rels/slide2.xml.rels')?.toString('utf8') ?? '',
  )?.[1];
  const slide = parts.get('ppt/slides/slide4.xml')?.toString('utf8') ?? '';
  const rels = parts.get('ppt/slides/_rels/slide4.xml.rels')?.toString('utf8') ?? '';
  if (!picture || !slide.includes('<p:bgPr><a:solidFill>'))
    throw new Error('The generated deck changed shape.');
  await copyZipReplacing(
    base,
    file,
    new Map([
      [
        'ppt/slides/slide4.xml',
        Buffer.from(
          slide.replace(
            /<p:bgPr><a:solidFill>.*?<\/a:solidFill>/u,
            '<p:bgPr><a:blipFill><a:blip r:embed="rPlaceholderFill"/><a:stretch><a:fillRect/></a:stretch></a:blipFill>',
          ),
        ),
      ],
      [
        'ppt/slides/_rels/slide4.xml.rels',
        Buffer.from(
          rels.replace(
            '</Relationships>',
            `<Relationship Id="rPlaceholderFill" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="${picture}"/></Relationships>`,
          ),
        ),
      ],
    ]),
  );
}
