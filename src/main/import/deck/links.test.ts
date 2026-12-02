import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { makeZip } from '../testing/zip-writer';
import { readZipEntries } from '../zip';
import { deadLinks, isRemoteTarget, NO_FILE, withoutOutsideLinks, withoutRemoteLinks } from './links';

/* A deck a phone sent (Session 54, C review): its links to files outside it made dead ends, its hyperlinks kept. */

const dir = mkdtempSync(join(tmpdir(), 'drashti-links-'));
afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

const RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/slideLayout" Target="../slideLayouts/slideLayout1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/video" Target="file:///Users/placeholder/Private%20clip.mp4" TargetMode="External"/><Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" TargetMode="External" Target="/Users/placeholder/Private.png"/><Relationship Id="rId4" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/hyperlink" Target="https://example.com/placeholder" TargetMode="External"/></Relationships>`;

describe('a deck a phone sent', () => {
  it('has every link to a file outside it made a dead end, its parts and hyperlinks as they were', () => {
    const { xml, count } = deadLinks(RELS);
    expect(count).toBe(2);
    expect(xml).not.toContain('Private');
    expect(xml.match(new RegExp(`Target="${NO_FILE}"`, 'gu'))).toHaveLength(2);
    expect(xml).toContain('Target="../slideLayouts/slideLayout1.xml"');
    expect(xml).toContain('Target="https://example.com/placeholder"');
  });

  it('is copied with its dead links, every other part as it was', async () => {
    const deck = join(dir, 'Placeholder sent.pptx');
    writeFileSync(
      deck,
      makeZip([
        { name: 'ppt/slides/_rels/slide1.xml.rels', data: RELS, deflate: true },
        { name: 'ppt/slides/slide1.xml', data: '<p:sld/>', deflate: true },
      ]),
    );
    const copy = join(dir, 'Placeholder sent copy.pptx');
    expect(await withoutOutsideLinks(deck, copy)).toBe(2);
    const parts = await readZipEntries(copy, () => true);
    expect(parts.get('ppt/slides/_rels/slide1.xml.rels')?.toString('utf8')).toBe(deadLinks(RELS).xml);
    expect(parts.get('ppt/slides/slide1.xml')?.toString('utf8')).toBe('<p:sld/>');
  });
});

describe('a deck imported on this computer (security PATH-4)', () => {
  it('has only its links to another computer or the web made dead ends', () => {
    for (const remote of [
      '\\\\placeholder-host\\share\\Beacon.png',
      '//placeholder-host/share/Beacon.png',
      'file://placeholder-host/share/Beacon.png',
      'http://placeholder.invalid/beacon.png',
      'https://placeholder.invalid/beacon.png?a=1&amp;b=2',
      'smb://placeholder-host/share/Beacon.png',
    ])
      expect(isRemoteTarget(remote)).toBe(true);
    for (const local of [
      'file:///Users/placeholder/Private%20clip.mp4',
      '/Users/placeholder/Private.png',
      'C:\\Users\\placeholder\\Private.png',
      'Beside%20clip.mp4',
      '../media/clip.mp4',
    ])
      expect(isRemoteTarget(local)).toBe(false);
    const { xml, count } = deadLinks(RELS, isRemoteTarget);
    expect(count).toBe(0);
    expect(xml).toBe(RELS);
  });

  it('is copied only when it has such a link', async () => {
    const deck = join(dir, 'Placeholder desktop.pptx');
    const remote = RELS.replace('/Users/placeholder/Private.png', 'http://placeholder.invalid/beacon.png');
    writeFileSync(deck, makeZip([{ name: 'ppt/slides/_rels/slide1.xml.rels', data: RELS, deflate: true }]));
    const copy = join(dir, 'Placeholder desktop copy.pptx');
    expect(await withoutRemoteLinks(deck, copy)).toBe(0);
    expect(existsSync(copy)).toBe(false);
    writeFileSync(deck, makeZip([{ name: 'ppt/slides/_rels/slide1.xml.rels', data: remote, deflate: true }]));
    expect(await withoutRemoteLinks(deck, copy)).toBe(1);
    const rels = (await readZipEntries(copy, () => true))
      .get('ppt/slides/_rels/slide1.xml.rels')
      ?.toString('utf8');
    expect(rels).not.toContain('placeholder.invalid');
    expect(rels).toContain('file:///Users/placeholder/Private%20clip.mp4');
  });
});
