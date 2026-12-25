import { createSocket } from 'node:dgram';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { isIP } from 'node:net';
import { type NetworkInterfaceInfo, networkInterfaces } from 'node:os';

/*
 * Who may talk to Drashti's network server, by address (the security model
 * in docs/reference/phones.md):
 *
 * - only from this computer, or from private and link-local addresses
 *   (192.168.x.x, 10.x.x.x, 172.16-31.x.x, 169.254.x.x; IPv6 unique-local
 *   and link-local): never from the internet;
 * - only when asked for by one of this computer's own addresses or its
 *   local name in the Host header, so a web page from elsewhere cannot use
 *   a name that points here (DNS rebinding);
 * - from a browser page only when that page came from Drashti (Origin).
 */

/** An address without an IPv4-mapped IPv6 prefix or an IPv6 zone (fe80::1%en0). */
export function plainAddress(address: string): string {
  let a = address.trim().toLowerCase();
  if (a.startsWith('[') && a.endsWith(']')) a = a.slice(1, -1);
  const zone = a.indexOf('%');
  if (zone >= 0) a = a.slice(0, zone);
  if (a.startsWith('::ffff:') && isIP(a.slice(7)) === 4) a = a.slice(7);
  return a;
}

function ipv4Parts(a: string): number[] | null {
  if (isIP(a) !== 4) return null;
  return a.split('.').map(Number);
}

/** This computer itself (127.x.x.x, ::1). */
export function isLoopback(address: string): boolean {
  const a = plainAddress(address);
  const v4 = ipv4Parts(a);
  if (v4) return v4[0] === 127;
  return a === '::1';
}

/** A private, link-local or loopback address: on this computer or the local network, never the internet. */
export function isLocalAddress(address: string): boolean {
  const a = plainAddress(address);
  const v4 = ipv4Parts(a);
  if (v4) {
    const [p0 = -1, p1 = -1] = v4;
    return (
      p0 === 10 ||
      p0 === 127 ||
      (p0 === 172 && p1 >= 16 && p1 <= 31) ||
      (p0 === 192 && p1 === 168) ||
      (p0 === 169 && p1 === 254)
    );
  }
  if (isIP(a) === 6) {
    if (a === '::1') return true;
    const head = a.split(':')[0] ?? '';
    const first = head === '' ? 0 : parseInt(head, 16);
    // fc00::/7 unique local, fe80::/10 link-local.
    return (first & 0xfe00) === 0xfc00 || (first & 0xffc0) === 0xfe80;
  }
  return false;
}

/** A VPN's or a virtual machine's adapter, by how the names macOS, Windows and Linux give them start (NET-13)… */
const AWAY_STARTS: readonly string[] = [
  'utun',
  'ipsec',
  'ppp',
  'tun',
  'tap',
  'wg',
  'zt',
  'docker',
  'br-',
  'virbr',
  'veth',
  'vboxnet',
  'vmnet',
  'vnic',
  'bridge',
];
/** …or by a word anywhere in them. */
const AWAY_WORDS: readonly string[] = ['virtualbox', 'vmware', 'zerotier', 'vpn'];
/** …or, where Windows calls it “Ethernet 3”, by the hardware address OpenVPN's and Cisco's adapters make up. */
const AWAY_MACS: readonly string[] = ['00:ff:', '00:05:9a:3c:7a:'];

/**
 * An adapter phones on the hall's network are unlikely to reach this computer through (NET-13, alpha.27): a VPN's or a
 * virtual machine's by its name or hardware address, a tunnel with no hardware address, a point-to-point /32, or an
 * address the computer gave itself (169.254.x.x).
 */
function awayAdapter(name: string, nic: NetworkInterfaceInfo): boolean {
  const n = name.toLowerCase();
  return (
    AWAY_STARTS.some((start) => n.startsWith(start)) ||
    AWAY_WORDS.some((word) => n.includes(word)) ||
    AWAY_MACS.some((start) => nic.mac.toLowerCase().startsWith(start)) ||
    nic.mac === '00:00:00:00:00:00' ||
    nic.netmask === '255.255.255.255' ||
    nic.address.startsWith('169.254.')
  );
}

/**
 * This computer's addresses on its local networks (not loopback), IPv4 first. The QR codes point at the first, so the
 * hall's network comes before a VPN's or a virtual machine's adapter listed ahead of it (NET-13); those stay listed,
 * after. Among each, the one it goes out by (`outBy`, goesOutBy below) comes first: a second network card, for the
 * mixer or the cameras, seldom leads anywhere. An iPhone's hotspot, joined for the internet beside the hall's network,
 * does not come first for that. Otherwise the computer's own order holds.
 */
export function localInterfaceAddresses(outBy: string | null = null): string[] {
  const found: { address: string; rank: number }[] = [];
  for (const [name, list] of Object.entries(networkInterfaces())) {
    for (const nic of list ?? []) {
      if (nic.internal) continue;
      if (!isLocalAddress(nic.address)) continue;
      const v4 = nic.family === 'IPv4';
      found.push({
        address: v4 ? nic.address : plainAddress(nic.address),
        rank:
          (v4 ? 0 : 4) +
          (awayAdapter(name, nic) ? 2 : 0) +
          (nic.address === outBy && !isPhoneHotspot(outBy) ? 0 : 1),
      });
    }
  }
  // A stable sort: the same rank keeps the computer's order.
  return [...new Set(found.sort((a, b) => a.rank - b.rank).map((f) => f.address))];
}

/**
 * Which of its own addresses this computer goes out by (alpha.31): its default route, as the system itself says it.
 * Nothing is sent: a UDP socket only has its way chosen as it is connected, here towards an address that is nobody's
 * (192.0.2.1, RFC 5737). Null where no way leads out; undefined when the system did not say in time.
 */
export async function goesOutBy(limitMs = 500): Promise<string | null | undefined> {
  const signal = AbortSignal.timeout(limitMs);
  try {
    const socket = createSocket('udp4');
    try {
      socket.connect(9, '192.0.2.1');
      await once(socket, 'connect', { signal });
      return socket.address().address;
    } finally {
      socket.close();
    }
  } catch {
    return signal.aborted ? undefined : null;
  }
}

/**
 * An address an iPhone's Personal Hotspot gives the computers that join it (172.20.10.0/28; the phone itself is
 * 172.20.10.1): Phones then says that phones must join that same hotspot (alpha.28, the owner's 11 Dec "says
 * unreachable").
 */
export function isPhoneHotspot(address: string): boolean {
  const v4 = ipv4Parts(plainAddress(address));
  return v4 !== null && v4[0] === 172 && v4[1] === 20 && v4[2] === 10 && (v4[3] ?? 16) < 16;
}

/**
 * Tests only (DRASHTI_TEST_NETWORK_ADDRESSES, which a packaged Drashti never reads): this computer's addresses as a
 * file lists them, so an end-to-end test can move it to another network while Phones listens (alpha.28). A file that
 * cannot be read lists none.
 */
export function addressesFromFile(path: string): string[] {
  try {
    return readFileSync(path, 'utf8')
      .trim()
      .split(/\s+/u)
      .filter((a) => a !== '');
  } catch {
    return [];
  }
}

/** The host names and addresses a request may name in its Host header (lower case, no port). */
export function allowedHostNames(interfaces: readonly string[], localName: string | null): Set<string> {
  const names = new Set(['localhost', '127.0.0.1', '::1']);
  for (const a of interfaces) names.add(plainAddress(a));
  if (localName) names.add(localName.toLowerCase());
  return names;
}

/** The host and port a Host header (or an origin's authority) names; null when it does not parse. */
export function parseAuthority(value: string): { host: string; port: number | null } | null {
  const v = value.trim().toLowerCase();
  if (v === '' || v.length > 300) return null;
  // [IPv6]:port
  const bracket = /^\[([0-9a-f:.%]+)\](?::(\d{1,5}))?$/u.exec(v);
  if (bracket) return { host: plainAddress(bracket[1] ?? ''), port: bracket[2] ? Number(bracket[2]) : null };
  const plain = /^([a-z0-9.-]+)(?::(\d{1,5}))?$/u.exec(v);
  if (!plain) return null;
  return { host: plain[1] ?? '', port: plain[2] ? Number(plain[2]) : null };
}

/** The Host header names this server: one of its own addresses or names, on its port (the secure one's, alpha.28). */
export function hostAllowed(
  hostHeader: string | undefined,
  port: number,
  allowed: ReadonlySet<string>,
  scheme: 'http' | 'https' = 'http',
): boolean {
  if (!hostHeader) return false;
  const parsed = parseAuthority(hostHeader);
  if (!parsed) return false;
  if ((parsed.port ?? (scheme === 'https' ? 443 : 80)) !== port) return false;
  return allowed.has(parsed.host);
}

/**
 * A browser page's Origin is Drashti's own (same scheme, host and port as
 * the request): https:// on the secure address (alpha.28), http:// on the
 * plain one. Requests without one (curl, Companion) are let through: they
 * still need a device token.
 */
export function originAllowed(
  originHeader: string | undefined,
  hostHeader: string | undefined,
  scheme: 'http' | 'https' = 'http',
): boolean {
  if (originHeader === undefined) return true;
  if (!hostHeader) return false;
  return originHeader.trim().toLowerCase() === `${scheme}://${hostHeader.trim().toLowerCase()}`;
}
