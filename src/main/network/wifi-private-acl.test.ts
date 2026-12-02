import { describe, expect, it } from 'vitest';
import { collectWifiPrivateAcl, inspectWifiPrivateAcl } from './wifi-private-acl.test-helper';

const SID = 'S-1-5-21-1-2-3-1001';
const OTHER = 'S-1-5-21-4-5-6-1002';
const FULL = 0x1f01ff;
const ace = (flags = 'OICI', rights = 'FA', sid = SID, type = 'A') => `(${type};${flags};${rights};;;${sid})`;
// Documented-format fixtures, not captured descriptors from the failed Windows run.
const saved = (sddl: string, encoding: BufferEncoding = 'utf16le', bom = true) =>
  Buffer.from(`${bom ? '\uFEFF' : ''}Placeholder private directory\r\n${sddl}\r\n`, encoding);

describe('numeric-only observations of a native Wi-Fi ACL export', () => {
  it('keeps protection separate from auto-inheritance history', () => {
    const plain = inspectWifiPrivateAcl(saved(`D:P${ace()}`), SID);
    const inherited = inspectWifiPrivateAcl(saved(`D:PAI${ace()}`), SID);
    for (const result of [plain, inherited])
      expect(result).toMatchObject({
        parseOk: 1,
        records: 1,
        daclPresent: 1,
        protectedDacl: 1,
        aceCount: 1,
        currentAllowCount: 1,
        currentAllowMask: FULL,
        currentAllowFlags: 3,
        otherAceCount: 0,
      });
    expect(plain).toMatchObject({ autoInherited: 0, legacyLiteralMatch: 0 });
    expect(inherited).toMatchObject({ autoInherited: 1, legacyLiteralMatch: 1 });
  });

  it('reveals an additional principal even when the old substring predicate succeeds', () => {
    expect(inspectWifiPrivateAcl(saved(`D:PAI${ace()}${ace('OICI', 'FR', OTHER)}`), SID)).toMatchObject({
      parseOk: 1,
      legacyLiteralMatch: 1,
      aceCount: 2,
      currentAllowCount: 1,
      currentAllowMask: FULL,
      otherPrincipalCount: 1,
      otherAceCount: 1,
      otherAllowCount: 1,
      otherAllowMask: 0x120089,
      otherAllowFlags: 3,
    });
  });

  it('distinguishes a saved file inheritance flag from directory inheritance flags', () => {
    expect(inspectWifiPrivateAcl(saved(`D:AI${ace('ID')}`), SID)).toMatchObject({
      parseOk: 1,
      protectedDacl: 0,
      autoInherited: 1,
      currentAllowMask: FULL,
      currentAllowFlags: 16,
      currentAllowCount: 1,
      otherAceCount: 0,
    });
  });

  it.each([
    ['reordered inheritance flags', 'CIOI', 'FA', 3, FULL],
    ['hexadecimal full file rights', 'OICI', '0x001f01ff', 3, FULL],
    ['read-only rights', 'OICI', 'FR', 3, 0x120089],
    ['combined read and write rights', 'OICI', 'FRFW', 3, 0x12019f],
    ['unsigned generic read rights', 'OICI', 'GR', 3, 0x80000000],
    ['inherit-only entry', 'OICIIO', 'FA', 11, FULL],
    ['inherited entry', 'OICIID', 'FA', 19, FULL],
    ['non-propagating entry', 'OICINP', 'FA', 7, FULL],
    ['no inheritance flags', '', 'FA', 0, FULL],
  ])('observes %s without declaring permissions safe', (_name, flags, rights, flagMask, rightMask) => {
    expect(inspectWifiPrivateAcl(saved(`D:P${ace(flags, rights)}`), SID)).toMatchObject({
      parseOk: 1,
      currentAllowFlags: flagMask,
      currentAllowMask: rightMask,
    });
  });

  it('keeps matching-user and other-principal allow and deny masks separate', () => {
    const sddl = `D:PAI${ace('OICI', 'FR', SID, 'D')}${ace()}${ace('ID', 'FW', OTHER)}${ace('', 'GR', 'WD', 'D')}`;
    expect(inspectWifiPrivateAcl(saved(sddl), SID)).toMatchObject({
      parseOk: 1,
      aceCount: 4,
      currentAllowCount: 1,
      currentDenyCount: 1,
      currentAllowMask: FULL,
      currentDenyMask: 0x120089,
      currentDenyFlags: 3,
      otherPrincipalCount: 2,
      otherAceCount: 2,
      otherAllowCount: 1,
      otherDenyCount: 1,
      otherAllowMask: 0x120116,
      otherDenyMask: 0x80000000,
      otherAllowFlags: 16,
    });
  });

  it('does not confuse a longer SID with the current user', () => {
    expect(inspectWifiPrivateAcl(saved(`D:P${ace('OICI', 'FA', `${SID}0`)}`), SID)).toMatchObject({
      parseOk: 1,
      currentAllowCount: 0,
      otherPrincipalCount: 1,
      otherAllowCount: 1,
      otherAllowMask: FULL,
    });
  });

  it('counts duplicate current-user entries without collapsing them', () => {
    expect(inspectWifiPrivateAcl(saved(`D:P${ace()}${ace()}`), SID)).toMatchObject({
      parseOk: 1,
      aceCount: 2,
      currentAllowCount: 2,
      currentAllowMask: FULL,
    });
  });

  it('normalizes a well-known alias before matching the current numeric SID', () => {
    expect(inspectWifiPrivateAcl(saved(`D:P${ace('OICI', 'FA', 'SY')}`), 'S-1-5-18')).toMatchObject({
      parseOk: 1,
      currentAllowCount: 1,
      currentAllowMask: FULL,
      otherPrincipalCount: 0,
    });
  });

  it('counts an alias and its numeric SID as one other principal with two ACEs', () => {
    expect(
      inspectWifiPrivateAcl(saved(`D:P${ace('OICI', 'FA', 'WD')}${ace('OICI', 'FR', 'S-1-1-0')}`), SID),
    ).toMatchObject({
      parseOk: 1,
      otherPrincipalCount: 1,
      otherAceCount: 2,
      otherAllowMask: FULL,
    });
  });

  it.each([
    ['null', 'D:NO_ACCESS_CONTROL', 1, 0],
    ['empty', 'D:P', 0, 1],
  ])('distinguishes a %s DACL from a grant', (_name, sddl, nullDacl, protectedDacl) => {
    expect(inspectWifiPrivateAcl(saved(sddl), SID)).toMatchObject({
      parseOk: 1,
      daclPresent: 1,
      nullDacl,
      protectedDacl,
      aceCount: 0,
      currentAllowCount: 0,
    });
  });

  it('observes an unprotected DACL and an auto-inheritance request separately', () => {
    expect(inspectWifiPrivateAcl(saved(`D:AIAR${ace()}`), SID)).toMatchObject({
      parseOk: 1,
      protectedDacl: 0,
      autoInherited: 1,
      autoInheritRequested: 1,
    });
  });

  it.each([
    ['UTF-16LE with a BOM', 'utf16le', true, 16, 1, 0],
    ['UTF-16LE without a BOM', 'utf16le', false, 16, 0, 0],
    ['UTF-8 with a BOM', 'utf8', true, 8, 0, 1],
    ['UTF-8 without a BOM', 'utf8', false, 8, 0, 0],
  ] as const)(
    'identifies %s without changing the legacy assertion decoder',
    (_name, encoding, bom, code, le, u8) => {
      expect(inspectWifiPrivateAcl(saved(`D:PAI${ace()}`, encoding, bom), SID)).toMatchObject({
        parseOk: 1,
        encoding: code,
        utf16Bom: le,
        utf8Bom: u8,
        currentAllowMask: FULL,
        legacyLiteralMatch: encoding === 'utf16le' ? 1 : 0,
      });
    },
  );

  it.each([
    ['unknown type', `D:P${ace('OICI', 'FA', SID, 'XA')}`, 'unknownAceCount'],
    ['unknown rights', `D:P${ace('OICI', 'ZZ')}`, 'unknownRightsCount'],
    ['malformed entry', `D:PAI${ace()}(broken`, 'malformedCount'],
    ['unknown ACL flags', `D:PZZ${ace()}`, 'malformedCount'],
    ['duplicate ACE flags', `D:P${ace('OIOICI')}`, 'malformedCount'],
    ['object-specific entry', `D:P(A;OICI;FA;object-guid;;${SID})`, 'unknownAceCount'],
    ['domain-relative alias', `D:P${ace('OICI', 'FA', 'DA')}`, 'unknownAceCount'],
    ['audit flags on an allow entry', `D:P${ace('OICISA')}`, 'unknownAceCount'],
    ['prototype-name trustee', `D:P${ace('OICI', 'FA', '__proto__')}`, 'unknownAceCount'],
    ['inherited-object-name trustee', `D:P${ace('OICI', 'FA', 'toString')}`, 'unknownAceCount'],
  ])('marks %s unresolved rather than treating it as an ordinary grant', (_name, sddl, field) => {
    const result = inspectWifiPrivateAcl(saved(sddl), SID);
    expect(result.parseOk).toBe(0);
    expect(result[field as keyof typeof result]).toBeGreaterThan(0);
  });

  it('distinguishes a missing DACL and multiple exported records', () => {
    expect(inspectWifiPrivateAcl(saved(`O:${SID}`), SID)).toMatchObject({ parseOk: 0, daclPresent: 0 });
    const two = Buffer.concat([saved(`D:P${ace()}`), saved(`D:P${ace()}`, 'utf16le', false)]);
    expect(inspectWifiPrivateAcl(two, SID)).toMatchObject({ parseOk: 0, records: 2 });
  });

  it('bounds input and ACE retention explicitly', () => {
    expect(inspectWifiPrivateAcl(Buffer.alloc(65_537), SID)).toMatchObject({
      parseOk: 0,
      truncated: 1,
      bytes: 65_537,
    });
    expect(inspectWifiPrivateAcl(saved(`D:P${ace().repeat(65)}`), SID)).toMatchObject({
      parseOk: 0,
      truncated: 1,
      aceCount: 64,
    });
    const manyRecords = Buffer.concat(
      Array.from({ length: 65 }, () => saved(`D:P${ace()}`, 'utf16le', false)),
    );
    expect(inspectWifiPrivateAcl(manyRecords, SID)).toMatchObject({ parseOk: 0, truncated: 1, records: 65 });
  });

  it('returns numeric fields only, even for private malformed inputs or a missing current SID', () => {
    const result = inspectWifiPrivateAcl(saved(`D:P${ace()}(private-placeholder-error`), undefined);
    expect(result).toMatchObject({ parseOk: 0, invalidCurrentSid: 1 });
    expect(Object.values(result).every((value) => typeof value === 'number' && Number.isFinite(value))).toBe(
      true,
    );
    for (const privateText of [SID, 'Placeholder', 'private-placeholder-error', 'D:P'])
      expect(JSON.stringify(result)).not.toContain(privateText);
  });

  it('contains collector failures without reading or emitting private error properties', () => {
    const error = new Error('Placeholder private collection failure.');
    for (const name of ['message', 'path', 'stdout', 'stderr', 'sid', 'cause'])
      Object.defineProperty(error, name, {
        get: () => {
          throw new Error('Private error properties must never be inspected.');
        },
      });
    const bytes = new Uint8Array(0);
    Object.defineProperty(bytes, 'subarray', {
      value: () => {
        throw error;
      },
    });
    expect(collectWifiPrivateAcl(bytes, SID)).toEqual({ collectorStatus: 0 });
    expect(collectWifiPrivateAcl(saved(`D:P${ace()}`), SID)).toMatchObject({
      collectorStatus: 1,
      parseOk: 1,
      currentAllowMask: FULL,
    });
  });
});
