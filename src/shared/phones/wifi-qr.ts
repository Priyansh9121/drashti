import { z } from 'zod';

/** Operator-only details. Never add these to NetworkStatus, engine state, a library setting or a phone message. */
export interface WifiJoinDetails {
  ssid: string;
  password: string;
  authentication: 'WPA' | 'WEP' | 'nopass';
  hidden: boolean;
}

export type WifiJoinResult = { ok: true; details: WifiJoinDetails | null } | { ok: false; message: string };
export const WIFI_ENTERPRISE_REFUSAL =
  'Work or school Wi-Fi (enterprise) cannot be joined with this QR code.';

const schema = z
  .object({
    ssid: z.string(),
    password: z.string(),
    authentication: z.enum(['WPA', 'WEP', 'nopass']),
    hidden: z.boolean(),
  })
  .strict();
const bytes = (text: string) => new TextEncoder().encode(text).length;
const controls = /[\p{Cc}\p{Cs}]/u;

/** Keep names and passwords exactly as typed: trimming or normalizing changes the network they identify. */
export function readWifiJoin(
  raw: unknown,
): { ok: true; details: WifiJoinDetails } | { ok: false; message: string } {
  if (
    typeof raw === 'object' &&
    raw !== null &&
    'authentication' in raw &&
    typeof raw.authentication === 'string' &&
    /eap|enterprise/iu.test(raw.authentication)
  ) {
    return { ok: false, message: WIFI_ENTERPRISE_REFUSAL };
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success)
    return { ok: false, message: 'Choose personal or open Wi-Fi and fill in its details.' };
  const value = parsed.data;
  if (bytes(value.ssid) < 1 || bytes(value.ssid) > 32 || controls.test(value.ssid)) {
    return { ok: false, message: 'The network name must be 1 to 32 bytes, without control characters.' };
  }
  if (controls.test(value.password))
    return { ok: false, message: 'The password cannot contain control characters.' };
  if (value.authentication === 'nopass' && value.password !== '') {
    return { ok: false, message: 'Open Wi-Fi has no password. Clear the password first.' };
  }
  if (value.authentication === 'WPA' && (bytes(value.password) < 8 || bytes(value.password) > 63)) {
    return {
      ok: false,
      message: 'A personal Wi-Fi password must be 8 to 63 bytes. Raw 64-digit keys are not supported.',
    };
  }
  if (
    value.authentication === 'WEP' &&
    !(
      (/^[\x20-\x7e]+$/u.test(value.password) && [5, 13].includes(value.password.length)) ||
      (/^[0-9a-f]+$/iu.test(value.password) && [10, 26].includes(value.password.length))
    )
  )
    return { ok: false, message: 'A WEP password must be 5 or 13 ASCII characters, or 10 or 26 hex digits.' };
  return { ok: true, details: value };
}

/** ZXing Barcode Contents, Wi-Fi Network config. Quote hex-looking text so cameras keep it as ASCII. */
function field(text: string, quoteHex = true): string {
  const escaped = text.replace(/[\\;,":]/gu, '\\$&');
  return quoteHex && /^[0-9a-f]+$/iu.test(text) ? `"${escaped}"` : escaped;
}

export function encodeWifiQr(details: WifiJoinDetails): string {
  const parsed = readWifiJoin(details);
  if (!parsed.ok) throw new Error(parsed.message);
  const value = parsed.details;
  // WEP's supported 10/26-digit raw keys are explicitly hexadecimal, not ASCII passphrases.
  const rawWep = value.authentication === 'WEP' && [10, 26].includes(value.password.length);
  return `WIFI:T:${value.authentication};S:${field(value.ssid)};${value.authentication === 'nopass' ? '' : `P:${field(value.password, !rawWep)};`}${value.hidden ? 'H:true;' : ''};`;
}
