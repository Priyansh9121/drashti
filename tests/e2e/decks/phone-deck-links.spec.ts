import { type ElectronApplication, expect, type Page, test } from '@playwright/test';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { compoundFile } from '../../../src/main/import/testing/compound-file';
import {
  type DeckMediaFiles,
  makeDeckMedia,
  makeTestDeck,
  type TestDeckSlide,
} from '../../../src/main/import/testing/make-deck';
import { makeZip } from '../../../src/main/import/testing/zip-writer';
import { readZipEntries } from '../../../src/main/import/files/zip';
import {
  importAndGetIds,
  launchApp,
  operatorPage,
  operatorReady,
  type PageGlobals,
} from '../helpers/helpers';
import { testFfmpeg } from '../helpers/shows/stream-helpers';

/*
 * A deck a phone sent (Session 54, C review; security PATH-4 and hardening's residual RISKS, alpha.27). Phones send
 * no files since alpha.23, but a deck one sent before still waits in the media folder's own folder
 * (Media/.phone-uploads), and is imported from there as a phone's: the copy Drashti reads links to nothing. A video
 * it links to, beside it in that folder, stays out; the same deck imported from a folder of this computer's own
 * brings the video beside it in. The two decks' notes differ, so each is a file of its own; and the phone's very deck,
 * byte for byte, from a folder here comes in as its own too (phonecopy: decideEarlier passes over the phones' copies
 * when it looks for the same bytes). Both decks also carry a hyperlink, a web add-in from a share, an ActiveX control
 * and an embedded OLE object, and still import. The deck's media are made by FFmpeg; hosts and addresses are words.
 */

const ffmpeg = testFfmpeg();
test.skip(!ffmpeg && !process.env['CI'], 'FFmpeg is not fetched here: run node scripts/fetch-ffmpeg.mjs');

const CLIP = 'Another phone clip.mp4';
const HOST = ['placeholder', 'host'].join('-');
const WEB = ['https:', '', ['placeholder', 'invalid'].join('.'), 'page'].join('/');
const SHARE = ['', '', HOST, 'share'].join('\\');
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const MS = 'http://schemas.microsoft.com/office';
const SLIDE_RELS = 'ppt/slides/_rels/slide1.xml.rels';

/** One slide with a video linked, not embedded: the file beside the deck. Its notes make each deck a file of its own. */
const slidesWith = (notes: string): TestDeckSlide[] => [
  {
    key: 'sent',
    bg: '1B2A4A',
    transition: { kind: 'fade', dur: 500 },
    notes,
    shapes: [
      {
        id: 3,
        type: 'video',
        name: 'Linked clip',
        media: 'clip1',
        poster: 'poster1',
        x: 1_000_000,
        y: 1_000_000,
        w: 4_000_000,
        h: 2_250_000,
        link: encodeURIComponent(CLIP),
      },
    ],
    effects: [],
  },
];

const link = (id: string, type: string, target: string, external = false): string =>
  `<Relationship Id="${id}" Type="${type}" Target="${target}"${external ? ' TargetMode="External"' : ''}/>`;

/** The deck, its slide also with a hyperlink to the web, an add-in from a share, a control and an OLE object. */
async function sentDeck(dir: string, media: DeckMediaFiles, notes: string): Promise<Buffer> {
  const plain = join(dir, 'plain.pptx');
  writeFileSync(plain, makeTestDeck(slidesWith(notes), media));
  const parts = await readZipEntries(plain, () => true, 256 * 1024 * 1024);
  const more = [
    link('rIdWeb', `${REL}/hyperlink`, WEB, true),
    link('rIdAddIn', `${MS}/2011/relationships/webextension`, '../webextensions/webextension1.xml'),
    link('rIdControl', `${REL}/control`, '../activeX/activeX1.xml'),
    link('rIdObject', `${REL}/oleObject`, '../embeddings/oleObject1.bin'),
  ].join('');
  const added: Record<string, string | Buffer> = {
    'ppt/webextensions/webextension1.xml': `<we:webextension xmlns:we="${MS}/webextensions/webextension/2010/11" id="{placeholder}"><we:reference id="placeholder-add-in" version="1.0.0.0" store="${SHARE}" storeType="FileSystem"/></we:webextension>`,
    'ppt/activeX/activeX1.xml': `<ax:ocx xmlns:ax="${MS}/2006/activeX" ax:persistence="persistPropertyBag"><ax:ocxPr ax:name="URL" ax:value="${SHARE}\\clip.wmv"/></ax:ocx>`,
    'ppt/embeddings/oleObject1.bin': compoundFile('\u0001Ole'),
  };
  return makeZip([
    ...[...parts].map(([name, data]) => ({
      name,
      deflate: true,
      data:
        name === SLIDE_RELS
          ? data.toString('utf8').replace('</Relationships>', `${more}</Relationships>`)
          : data,
    })),
    ...Object.entries(added).map(([name, data]) => ({ name, data, deflate: true })),
  ]);
}

/**
 * A deck's first slide's video: its kind, and how the main process answers for its file by its id, as the windows load
 * it (200: its file is in the library; 404: it is missing). Not from the Media list: a deck's media are the deck's,
 * left out of that list once their file is in (source 'drashti', media-store.ts), so only a missing one is listed.
 */
async function linkedVideo(app: ElectronApplication, win: Page, presentationId: string) {
  const video = await win.evaluate(async (id) => {
    const doc = await (globalThis as PageGlobals).drashti.library.getPresentation(id);
    const first = doc?.groups[0]?.slides[0]?.slide.deck?.media[0];
    return first ? { kind: first.kind, mediaId: first.mediaId } : null;
  }, presentationId);
  if (!video) return null;
  const status = await app.evaluate(
    async ({ net }, url) => (await net.fetch(url, { method: 'HEAD' })).status,
    `drashti-media://media/${video.mediaId}`,
  );
  return { kind: video.kind, status };
}

test('a deck a phone sent links to nothing, a video beside it in the phones’ folder staying out; the same deck from a folder here brings it in; both still import with a hyperlink, an add-in, a control and an OLE object', async () => {
  test.setTimeout(240_000);
  const { app, userData } = await launchApp({ DRASHTI_TEST_NO_CONVERTER: '1' });
  try {
    const win = await operatorPage(app);
    await operatorReady(win);
    const dir = mkdtempSync(join(tmpdir(), 'drashti-phone-deck-links-'));
    const media = makeDeckMedia(ffmpeg ?? '', join(dir, 'made'));
    const deck = await sentDeck(dir, media, 'Placeholder notes: a linked video.');

    // What a phone sent waits in the media folder's own folder: the deck, and another phone's video beside it.
    const uploads = join(userData, 'Media', '.phone-uploads');
    mkdirSync(uploads, { recursive: true });
    writeFileSync(join(uploads, CLIP), media.clip1);
    const sent = join(uploads, 'upload-1.pptx');
    writeFileSync(sent, deck);
    const [sentId = ''] = await importAndGetIds(win, [sent]);
    expect(sentId, 'the phone’s deck imports').not.toBe('');
    expect(await linkedVideo(app, win, sentId), 'the video beside it stays out').toEqual({
      kind: 'video',
      status: 404,
    });

    // The same deck and video in a folder of this computer's own: the video comes in.
    const own = mkdtempSync(join(tmpdir(), 'drashti-own-deck-'));
    writeFileSync(join(own, CLIP), media.clip1);
    const here = join(own, 'Placeholder own deck.pptx');
    writeFileSync(here, await sentDeck(dir, media, 'Placeholder notes: a linked video, from a folder here.'));
    const [hereId = ''] = await importAndGetIds(win, [here]);
    expect(hereId, 'the deck here imports').not.toBe('');
    expect(hereId, 'the deck here comes in as its own, not as the phone’s').not.toBe(sentId);
    expect(await linkedVideo(app, win, hereId), 'the video beside it comes in').toEqual({
      kind: 'video',
      status: 200,
    });

    // The phone's very deck, byte for byte, from a folder here (phonecopy): its own import, with the video beside it,
    // never "already in the library" as the phone's copy.
    const same = join(own, 'Placeholder phone deck here.pptx');
    writeFileSync(same, deck);
    const [sameId = ''] = await importAndGetIds(win, [same]);
    expect(sameId, 'the phone’s very deck from a folder here imports').not.toBe('');
    expect(sameId, 'the phone’s very deck from a folder here comes in as its own').not.toBe(sentId);
    expect(await linkedVideo(app, win, sameId), 'with the video beside it').toEqual({
      kind: 'video',
      status: 200,
    });
  } finally {
    await app.close();
  }
});
