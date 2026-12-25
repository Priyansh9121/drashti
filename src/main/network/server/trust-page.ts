import { X509Certificate } from 'node:crypto';

/*
 * The trust guide (alpha.28): how a phone trusts Drashti's own authority (phone-tls.ts) once, so the secure address
 * opens with no warning. Served on both addresses with no script and nothing of the show; the page never holds a
 * pairing code (Drashti's pairing QR carries it, to the secure address only). Its words never ask the reader to trust
 * this page itself: the check is the fingerprint Drashti's own window shows.
 */

export const TRUST_PAGE = '/secure';
/** For an iPhone or iPad: served as a certificate, which Safari offers to install as a profile. */
export const TRUST_CERTIFICATE = '/secure/drashti-phones.crt';
/**
 * For Android: the same certificate as a plain download, kept in Downloads (Android 11 and later install a CA
 * certificate only from Settings, and Chrome may not keep one it offered to install).
 */
export const TRUST_CERTIFICATE_SAVED = '/secure/drashti-phones-android.crt';

const escape = (text: string): string => text.replace(/[&<>"']/gu, (c) => `&#${c.charCodeAt(0)};`);

/** The authority's name as a phone lists it ("Drashti phones 9C74"). */
export function authorityName(authorityPem: string): string {
  try {
    const cn = /CN=([^\n]+)/u.exec(new X509Certificate(authorityPem).subject)?.[1];
    const name = cn?.trim() ?? '';
    return name.length > 0 ? name : 'Drashti phones';
  } catch {
    return 'Drashti phones';
  }
}

/** The authority's certificate as a phone downloads it (DER). */
export function trustCertificate(authorityPem: string): Buffer {
  return new X509Certificate(authorityPem).raw;
}

/** The guide's page. `secureAddress`: the secure address at the host the phone used (https://host:port), or null. */
export function trustPage(authorityPem: string | null, secureAddress: string | null): string {
  const head =
    '<!doctype html>\n<html lang="en">\n<meta charset="utf-8">\n' +
    '<meta name="viewport" content="width=device-width, initial-scale=1">\n' +
    '<title>Drashti: trust this computer</title>\n' +
    '<style>body{font:16px/1.5 system-ui,sans-serif;margin:0 auto;max-width:36rem;padding:1rem;color:#111;background:#fff}' +
    'h1{font-size:1.3rem}h2{font-size:1.05rem;margin-top:1.5rem}li{margin:.35rem 0}' +
    'a.get{display:inline-block;padding:.6rem 1rem;border-radius:.5rem;background:#1d4ed8;color:#fff;text-decoration:none;font-weight:600}' +
    '@media (prefers-color-scheme:dark){body{background:#111;color:#eee}}</style>\n';
  if (!authorityPem)
    return (
      `${head}<h1>Drashti’s secure address is not ready</h1>\n` +
      '<p>In Drashti, open <b>Phones</b> and pair a Remote or Stage device: Drashti makes its certificate then.</p>\n'
    );
  const name = escape(authorityName(authorityPem));
  const open = secureAddress
    ? `<p>Then scan the pairing QR code in Drashti. It opens <b>${escape(secureAddress)}</b>.</p>\n`
    : '<p>Then scan the pairing QR code in Drashti.</p>\n';
  return (
    `${head}<h1>Trust this computer’s Drashti</h1>\n` +
    '<p>Once on each phone or tablet: then Remote and Stage open at Drashti’s secure address, with no warning.</p>\n' +
    '<h2>iPhone or iPad (Safari)</h2>\n' +
    `<p><a class="get" href="${TRUST_CERTIFICATE}" data-for="apple">Get Drashti’s certificate</a></p>\n<ol>\n` +
    '<li>Tap <b>Get Drashti’s certificate</b>, then <b>Allow</b>.</li>\n' +
    `<li>Open <b>Settings</b>, tap <b>Profile Downloaded</b> (or <b>General › VPN &amp; Device Management</b>), tap <b>${name}</b>, then <b>Install</b>.</li>\n` +
    `<li>Open <b>Settings › General › About › Certificate Trust Settings</b> and turn on <b>${name}</b>.</li>\n` +
    `<li>Check it: in <b>VPN &amp; Device Management</b>, tap <b>${name}</b>, then <b>More Details</b>. Its SHA-256 fingerprint must start with the code Drashti shows under <b>First time on this phone</b>. If it does not, remove it and tell the operator.</li>\n` +
    '</ol>\n<h2>Android (Chrome)</h2>\n' +
    `<p><a class="get" href="${TRUST_CERTIFICATE_SAVED}" download="drashti-phones.crt" data-for="android">Get Drashti’s certificate</a></p>\n<ol>\n` +
    '<li>Tap <b>Get Drashti’s certificate</b>. It is saved in Downloads.</li>\n' +
    '<li>Open <b>Settings</b> and search for <b>CA certificate</b>. Tap it (<b>Encryption &amp; credentials › Install a certificate › CA certificate</b>), tap <b>Install anyway</b>, and choose <b>drashti-phones.crt</b>.</li>\n' +
    `<li>Check it: in <b>Trusted credentials › User</b>, tap <b>${name}</b>. Its SHA-256 fingerprint must start with the code Drashti shows under <b>First time on this phone</b>. If it does not, remove it and tell the operator.</li>\n` +
    '</ol>\n' +
    open +
    `<p>The certificate works only for addresses on a local network, never for websites. To stop trusting it, remove <b>${name}</b> in the same settings.</p>\n`
  );
}
