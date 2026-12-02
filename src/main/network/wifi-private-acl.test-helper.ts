/**
 * Test-only, bounded numeric observations. No descriptor, SID, filename or error text may leave this helper.
 * parseOk means recognized syntax, never permission approval: null/empty and unsafe ACL facts stay explicit.
 */
export function inspectWifiPrivateAcl(bytes: Uint8Array, currentSid: string | undefined) {
  const input = Buffer.from(bytes.subarray(0, 65_536));
  const legacyLiteralMatch = Number(
    input.toString('utf16le').includes(`D:PAI(A;OICI;FA;;;${currentSid ?? 'missing'})`),
  );
  const result = {
    bytes: Math.min(bytes.byteLength, 65_537),
    encoding: 0,
    utf16Bom: 0,
    utf8Bom: 0,
    legacyLiteralMatch,
    records: 0,
    daclPresent: 0,
    nullDacl: 0,
    protectedDacl: 0,
    autoInherited: 0,
    autoInheritRequested: 0,
    aceCount: 0,
    currentAllowCount: 0,
    currentDenyCount: 0,
    currentAllowMask: 0,
    currentDenyMask: 0,
    currentAllowFlags: 0,
    currentDenyFlags: 0,
    otherPrincipalCount: 0,
    otherAceCount: 0,
    otherAllowCount: 0,
    otherDenyCount: 0,
    otherAllowMask: 0,
    otherDenyMask: 0,
    otherAllowFlags: 0,
    otherDenyFlags: 0,
    unknownAceCount: 0,
    unknownRightsCount: 0,
    malformedCount: 0,
    invalidCurrentSid: Number(!currentSid || !/^S-1-\d+(?:-\d+)+$/u.test(currentSid)),
    parseOk: 0,
    truncated: Number(bytes.byteLength > 65_536),
  };
  if (result.truncated) return result;

  result.utf16Bom = Number(input[0] === 0xff && input[1] === 0xfe);
  result.utf8Bom = Number(input[0] === 0xef && input[1] === 0xbb && input[2] === 0xbf);
  const lines = (encoding: BufferEncoding) =>
    input
      .toString(encoding)
      .replace(/^\uFEFF/u, '')
      .split(/\r?\n/u)
      .filter((line) => line.length > 0);
  const utf16 = lines('utf16le');
  const utf8 = lines('utf8');
  const looksLikeRecord = (value: string[]) => value[1]?.startsWith('D:') ?? false;
  if (result.utf16Bom || (!result.utf8Bom && looksLikeRecord(utf16) && !looksLikeRecord(utf8)))
    result.encoding = 16;
  else if (result.utf8Bom || (looksLikeRecord(utf8) && !looksLikeRecord(utf16))) result.encoding = 8;
  else {
    result.malformedCount = 1;
    return result;
  }
  const records = result.encoding === 16 ? utf16 : utf8;
  result.records = Math.min(Math.floor(records.length / 2), 65);
  result.truncated = Number(records.length > 128);
  if (records.length !== 2 || (result.encoding === 16 && input.length % 2 !== 0)) {
    result.malformedCount = 1;
    return result;
  }
  const descriptor = records[1] ?? '';
  if (!descriptor.startsWith('D:')) {
    result.malformedCount = 1;
    return result;
  }
  result.daclPresent = 1;
  const dacl = descriptor.slice(2);
  const control = dacl.split('(', 1)[0] ?? '';
  const body = dacl.slice(control.length);
  result.nullDacl = Number(control.includes('NO_ACCESS_CONTROL'));
  if (result.nullDacl) {
    result.malformedCount = Number(control !== 'NO_ACCESS_CONTROL' || body !== '');
    result.parseOk = Number(!result.malformedCount && !result.invalidCurrentSid);
    return result;
  }
  const controlFlags: string[] = control.match(/AI|AR|P/gu) ?? [];
  result.protectedDacl = Number(controlFlags.includes('P'));
  result.autoInherited = Number(controlFlags.includes('AI'));
  result.autoInheritRequested = Number(controlFlags.includes('AR'));
  if (controlFlags.join('') !== control || new Set(controlFlags).size !== controlFlags.length)
    result.malformedCount++;

  const entries = body.match(/\([^()]*\)/gu) ?? [];
  if (body.replace(/\([^()]*\)/gu, '') !== '') result.malformedCount++;
  result.aceCount = Math.min(entries.length, 64);
  result.truncated = Number(entries.length > 64);
  const rights: Record<string, number> = {
    FA: 0x1f01ff,
    FR: 0x120089,
    FW: 0x120116,
    FX: 0x1200a0,
    GA: 0x10000000,
    GR: 0x80000000,
    GW: 0x40000000,
    GX: 0x20000000,
    RC: 0x20000,
    SD: 0x10000,
    WD: 0x40000,
    WO: 0x80000,
  };
  const flags: Record<string, number> = { OI: 1, CI: 2, NP: 4, IO: 8, ID: 16, SA: 64, FA: 128 };
  const mask = (value: string, values: Record<string, number>, unique = false): number | null => {
    if (value.length % 2 !== 0) return null;
    const tokens = value.match(/.{2}/gu) ?? [];
    if (unique && new Set(tokens).size !== tokens.length) return null;
    let bits = 0;
    for (const token of tokens) {
      const bit = values[token];
      if (bit === undefined) return null;
      bits = (bits | bit) >>> 0;
    }
    return bits;
  };
  // Only absolute well-known SIDs are normalized. Domain-relative/unknown aliases remain unresolved.
  const aliases: Record<string, string> = {
    WD: 'S-1-1-0',
    CO: 'S-1-3-0',
    CG: 'S-1-3-1',
    OW: 'S-1-3-4',
    BA: 'S-1-5-32-544',
    BU: 'S-1-5-32-545',
    BG: 'S-1-5-32-546',
    SY: 'S-1-5-18',
    LS: 'S-1-5-19',
    NS: 'S-1-5-20',
    AU: 'S-1-5-11',
    AN: 'S-1-5-7',
    IU: 'S-1-5-4',
    NU: 'S-1-5-2',
    SU: 'S-1-5-6',
    RC: 'S-1-5-12',
    AC: 'S-1-15-2-1',
  };
  const others = new Set<string>();
  for (const entry of entries.slice(0, 64)) {
    const fields = entry.slice(1, -1).split(';');
    const [type, inheritance = '', access = '', object = '', inheritedObject = '', sid = ''] = fields;
    if (fields.length !== 6 || (type !== 'A' && type !== 'D') || object || inheritedObject) {
      result.unknownAceCount++;
      continue;
    }
    const trustee = /^S-1-\d+(?:-\d+)+$/u.test(sid)
      ? sid
      : Object.hasOwn(aliases, sid)
        ? aliases[sid]
        : undefined;
    if (typeof trustee !== 'string') {
      result.unknownAceCount++;
      continue;
    }
    const inheritanceMask = mask(inheritance, flags, true);
    const accessMask = /^0x[\da-f]{1,8}$/iu.test(access)
      ? Number.parseInt(access.slice(2), 16)
      : mask(access, rights);
    if (inheritanceMask === null) result.malformedCount++;
    if (inheritanceMask !== null && (inheritanceMask & 192) !== 0) result.unknownAceCount++;
    if (accessMask === null) result.unknownRightsCount++;
    if (trustee === currentSid) {
      if (type === 'A') {
        result.currentAllowCount++;
        result.currentAllowMask = (result.currentAllowMask | (accessMask ?? 0)) >>> 0;
        result.currentAllowFlags = (result.currentAllowFlags | (inheritanceMask ?? 0)) >>> 0;
      } else {
        result.currentDenyCount++;
        result.currentDenyMask = (result.currentDenyMask | (accessMask ?? 0)) >>> 0;
        result.currentDenyFlags = (result.currentDenyFlags | (inheritanceMask ?? 0)) >>> 0;
      }
    } else {
      others.add(trustee);
      result.otherAceCount++;
      if (type === 'A') {
        result.otherAllowCount++;
        result.otherAllowMask = (result.otherAllowMask | (accessMask ?? 0)) >>> 0;
        result.otherAllowFlags = (result.otherAllowFlags | (inheritanceMask ?? 0)) >>> 0;
      } else {
        result.otherDenyCount++;
        result.otherDenyMask = (result.otherDenyMask | (accessMask ?? 0)) >>> 0;
        result.otherDenyFlags = (result.otherDenyFlags | (inheritanceMask ?? 0)) >>> 0;
      }
    }
  }
  result.otherPrincipalCount = others.size;
  result.parseOk = Number(
    !result.malformedCount &&
      !result.unknownAceCount &&
      !result.unknownRightsCount &&
      !result.invalidCurrentSid &&
      !result.truncated,
  );
  return result;
}

/** Native diagnostics must remain numeric even if collection itself fails. */
export function collectWifiPrivateAcl(bytes: Uint8Array, currentSid: string | undefined) {
  try {
    const facts = inspectWifiPrivateAcl(bytes, currentSid);
    if (!Object.values(facts).every((value) => typeof value === 'number' && Number.isFinite(value)))
      return { collectorStatus: 0 };
    return { collectorStatus: 1, ...facts };
  } catch {
    return { collectorStatus: 0 };
  }
}
