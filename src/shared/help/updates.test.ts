import { describe, expect, it } from 'vitest';
import { compareVersions, fileUrlAllowed, manifestUrl, UPDATE_BASE, updateManifestSchema } from './updates';

describe('versions', () => {
  it('compare as semantic versions, a pre-release before its release', () => {
    const sorted = [
      '1.0.0',
      '1.0.0-alpha.10',
      '0.9.9',
      '1.0.0-alpha.2',
      '1.0.0-beta',
      '1.0.1',
      '1.0.0-alpha',
    ];
    expect([...sorted].sort(compareVersions)).toEqual([
      '0.9.9',
      '1.0.0-alpha',
      '1.0.0-alpha.2',
      '1.0.0-alpha.10',
      '1.0.0-beta',
      '1.0.0',
      '1.0.1',
    ]);
    expect(compareVersions('1.0.0-alpha.0', '1.0.0-alpha.0')).toBe(0);
  });

  it('find the newest release, or one version, on GitHub Releases', () => {
    expect(manifestUrl('https://github.com/o/r/releases', null)).toBe(
      'https://github.com/o/r/releases/latest/download/drashti-update.json',
    );
    expect(manifestUrl('https://github.com/o/r/releases', '1.0.1')).toBe(
      'https://github.com/o/r/releases/download/v1.0.1/drashti-update.json',
    );
  });

  it('read only manifests whose files are on https (or this computer, for tests)', () => {
    const file = {
      platform: 'win32',
      arch: 'x64',
      kind: 'nsis',
      name: 'Drashti-1.0.1-setup-x64.exe',
      url: 'https://github.com/o/r/releases/download/v1.0.1/Drashti-1.0.1-setup-x64.exe',
      size: 1000,
      sha512: `${'A'.repeat(86)}==`,
    };
    const m = { app: 'drashti', version: '1.0.1', releasedAt: '', notes: '', source: '', files: [file] };
    expect(updateManifestSchema.safeParse(m).success).toBe(true);
    expect(
      updateManifestSchema.safeParse({ ...m, files: [{ ...file, url: 'http://example.com/x.exe' }] }).success,
    ).toBe(false);
    expect(
      updateManifestSchema.safeParse({ ...m, files: [{ ...file, url: 'http://127.0.0.1:8080/x.exe' }] })
        .success,
    ).toBe(true);
    expect(updateManifestSchema.safeParse({ ...m, version: 'one' }).success).toBe(false);
  });

  it('packaged, take files from GitHub only (Session 30)', () => {
    expect(fileUrlAllowed(`${UPDATE_BASE}/download/v1.0.1/x.exe`, true)).toBe(true);
    expect(fileUrlAllowed('https://example.com/x.exe', true)).toBe(false);
    expect(fileUrlAllowed('https://github.com.example.com/x.exe', true)).toBe(false);
    expect(fileUrlAllowed('http://127.0.0.1:8080/x.exe', true)).toBe(false);
    expect(fileUrlAllowed('http://127.0.0.1:8080/x.exe', false)).toBe(true);
    expect(fileUrlAllowed('https://example.com/x.exe', false)).toBe(true);
  });
});

describe('packaged, an update’s file is one of this repository’s own release downloads (security UPD-2)', () => {
  // Built from words at run time: this repository's owner and name come from UPDATE_BASE.
  const releases = new URL(UPDATE_BASE).pathname;
  const [, owner = '', repo = ''] = releases.split('/');
  const other = ['someone', 'else'].join('-');
  const version = '1.0.0-alpha.27';
  const exe = `Drashti-${version}-setup-x64.exe`;
  const on = (path: string) => `https://github.com${path}`;
  const up = '../'.repeat(4);

  it.each([
    [
      'another owner’s repository of the same name',
      on(`/${other}/${repo}/releases/download/v${version}/${exe}`),
    ],
    ['another repository of the same owner', on(`/${owner}/${other}/releases/download/v${version}/${exe}`)],
    ['the made-up repository these tests used before', on('/o/r/releases/download/v1.0.1/x.exe')],
    [
      'this repository written in another case',
      on(`/${owner.toLowerCase()}/${repo.toUpperCase()}/releases/download/v${version}/${exe}`),
    ],
    ['a release’s page, not its download', on(`${releases}/tag/v${version}`)],
    ['the newest release’s download, not this version’s', on(`${releases}/latest/download/${exe}`)],
    ['the source archive', on(`/${owner}/${repo}/archive/refs/tags/v${version}.zip`)],
    ['a file in the repository', on(`/${owner}/${repo}/raw/main/${exe}`)],
    ['deeper than a tag and a name', on(`${releases}/download/v${version}/more/${exe}`)],
    ['a tag with no name', on(`${releases}/download/v${version}/`)],
    ['a tag alone', on(`${releases}/download/v${version}`)],
    ['an empty tag', on(`${releases}/download//${exe}`)],
    [
      'dot segments out of this repository',
      on(`${releases}/download/${up}${other}/${repo}/releases/download/v${version}/${exe}`),
    ],
    [
      'escaped dot segments out of it',
      on(
        `${releases}/download/${up.replaceAll('.', '%2e')}${other}/${repo}/releases/download/v${version}/${exe}`,
      ),
    ],
    [
      'an escaped slash in its tag',
      on(`${releases}/download/v${version}${'%2F..'.repeat(4)}%2F${other}/${exe}`),
    ],
    ['an escaped backslash in its name', on(`${releases}/download/v${version}/..%5C..%5C${exe}`)],
    ['a name that cannot be read', on(`${releases}/download/v${version}/%E0%A4%A`)],
  ])('is not taken from %s', (_title, url) => {
    expect(fileUrlAllowed(url, true)).toBe(false);
  });

  it.each([
    ['on http', `http://github.com${releases}/download/v${version}/${exe}`],
    ['with a user name', `https://${other}@github.com${releases}/download/v${version}/${exe}`],
    ['with a fragment', on(`${releases}/download/v${version}/${exe}#${other}`)],
    // D12: a release download has no query; one would be sent to GitHub with the file's address.
    ['with a query', on(`${releases}/download/v${version}/${exe}?${other}=1`)],
    ['on another port', `https://github.com:444${releases}/download/v${version}/${exe}`],
    ['on another host', `https://${other}.example${releases}/download/v${version}/${exe}`],
  ])('is still not taken %s, even at this repository’s path', (_title, url) => {
    expect(fileUrlAllowed(url, true)).toBe(false);
  });

  it.each([
    `Drashti-${version}-setup-x64.exe`,
    `Drashti-${version}-arm64-mac.zip`,
    `Drashti-${version}-mac.zip`,
    `Drashti ${version} (copy).zip`,
  ])('is taken where the release workflow puts it: %s', (name) => {
    // scripts/release-assets.mjs: https://github.com/<repo>/releases/download/<tag>/<encoded name>.
    expect(fileUrlAllowed(`${UPDATE_BASE}/download/v${version}/${encodeURIComponent(name)}`, true)).toBe(
      true,
    );
  });

  it('unpackaged, its tests still take files from https anywhere or this computer', () => {
    expect(fileUrlAllowed(on(`/${other}/${repo}/releases/download/v${version}/${exe}`), false)).toBe(true);
    expect(fileUrlAllowed(`http://127.0.0.1:8080/files/${exe}`, false)).toBe(true);
  });
});
