import { describe, expect, it } from 'vitest';
import { decodeQR } from 'qr/decode.js';
import { encode } from 'uqr';
import { encodeWifiQr, readWifiJoin, type WifiJoinDetails } from './wifi-qr';

const details: WifiJoinDetails = {
  ssid: 'Placeholder Wi-Fi',
  password: 'placeholder-password',
  authentication: 'WPA',
  hidden: false,
};

/** Independent reader of the reference's escaped, semicolon-delimited fields. */
function fields(payload: string): Record<string, string> {
  const result: Record<string, string> = {};
  const entries: string[] = [];
  let part = '';
  let escaped = false;
  for (const c of payload.slice(5)) {
    if (escaped) {
      part += c;
      escaped = false;
    } else if (c === '\\') escaped = true;
    else if (c === ';') {
      entries.push(part);
      part = '';
    } else part += c;
  }
  for (const entry of entries) {
    const value = entry.slice(2);
    result[entry.slice(0, 1)] = /^"[0-9a-f]+"$/iu.test(value) ? value.slice(1, -1) : value;
  }
  return result;
}

describe('the Wi-Fi join payload (placeholder details only)', () => {
  it('is a separate WIFI payload, never a Drashti pairing URL', () => {
    expect(encodeWifiQr(details)).toBe('WIFI:T:WPA;S:Placeholder Wi-Fi;P:placeholder-password;;');
  });

  it.each(['WPA', 'WEP', 'nopass'] as const)(
    'round trips %s, including every escaped separator',
    (authentication) => {
      const value = {
        ...details,
        authentication,
        ssid: 'Placeholder;,:"\\name',
        password:
          authentication === 'nopass' ? '' : authentication === 'WEP' ? 'a;,:"' : 'p;,:"\\placeholder',
        hidden: true,
      };
      const payload = encodeWifiQr(value);
      expect(payload).toContain('S:Placeholder\\;\\,\\:\\"\\\\name;');
      expect(fields(payload)).toMatchObject({ T: authentication, S: value.ssid, H: 'true' });
      if (authentication === 'nopass') expect(payload).not.toContain('P:');
      else expect(fields(payload)['P']).toBe(value.password);
    },
  );

  it('quotes hex-looking ASCII names and passwords and preserves their case', () => {
    const payload = encodeWifiQr({ ...details, ssid: 'ABCD1234', password: 'deadBEEF' });
    expect(payload).toBe('WIFI:T:WPA;S:"ABCD1234";P:"deadBEEF";;');
    expect(fields(payload)).toMatchObject({ S: 'ABCD1234', P: 'deadBEEF' });
  });

  it('keeps explicitly supported raw WEP hex keys distinct from hex-looking ASCII passphrases', () => {
    expect(encodeWifiQr({ ...details, authentication: 'WEP', password: 'ABCDE12345' })).toContain(
      'P:ABCDE12345;',
    );
    expect(encodeWifiQr({ ...details, authentication: 'WEP', password: 'ABCDE' })).toContain('P:"ABCDE";');
  });

  it('preserves spaces, Unicode and a literal surrounding quote', () => {
    const value = { ...details, ssid: ' "Placeholder café" ', password: '  placeholder  ' };
    expect(fields(encodeWifiQr(value))).toMatchObject({ S: value.ssid, P: value.password });
  });

  it('decodes the installed QR encoder’s actual pixels back to the full maximum escaped payload', () => {
    const payload = encodeWifiQr({
      ...details,
      ssid: ';'.repeat(32),
      password: '\\'.repeat(63),
      hidden: true,
    });
    const qr = encode(payload, { ecc: 'M', border: 2 });
    const scale = 4;
    const size = qr.size * scale;
    const data = new Uint8Array(size * size * 4).fill(255);
    qr.data.forEach((row, y) =>
      row.forEach((dark, x) => {
        if (!dark) return;
        for (let dy = 0; dy < scale; dy++)
          for (let dx = 0; dx < scale; dx++) {
            const i = ((y * scale + dy) * size + x * scale + dx) * 4;
            data.set([0, 0, 0, 255], i);
          }
      }),
    );
    expect(decodeQR({ width: size, height: size, data }, { format: 'RGBA' })).toBe(payload);
  });
});

describe('typed Wi-Fi details', () => {
  it.each([
    { ...details, ssid: '' },
    { ...details, ssid: 'é'.repeat(17) },
    { ...details, ssid: 'placeholder\nname' },
    { ...details, password: 'short' },
    { ...details, password: 'p'.repeat(64) },
    { ...details, password: 'placeholder\u0000' },
    { ...details, authentication: 'WPA2-EAP' },
    { ...details, authentication: 'enterprise' },
    { ...details, authentication: 'nopass' },
    { ...details, hidden: 'true' },
    { ...details, unexpected: 'placeholder' },
    null,
  ])('refuses malformed or unsupported input without echoing its values', (raw) => {
    const parsed = readWifiJoin(raw);
    expect(parsed.ok).toBe(false);
    if (!parsed.ok) {
      expect(parsed.message).not.toContain(details.password);
      expect(parsed.message).not.toContain(details.ssid);
    }
    expect(() => encodeWifiQr(raw as WifiJoinDetails)).toThrow();
  });

  it('accepts exact boundaries, open and hidden networks, and refuses enterprise in plain words', () => {
    for (const value of [
      details,
      { ...details, ssid: 'é'.repeat(16), password: 'p'.repeat(63) },
      { ...details, authentication: 'nopass', password: '', hidden: true },
    ]) {
      expect(readWifiJoin(value)).toEqual({ ok: true, details: value });
    }
    expect(readWifiJoin({ ...details, authentication: 'WPA2-EAP' })).toEqual({
      ok: false,
      message: 'Work or school Wi-Fi (enterprise) cannot be joined with this QR code.',
    });
  });
});
