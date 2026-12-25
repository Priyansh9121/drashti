import type * as NodeOs from 'node:os';
import { describe, expect, it, vi } from 'vitest';
import { localInterfaceAddresses } from './addresses';

/*
 * The address the Pairing and Chat QR codes point at (NET-13, alpha.27): the first of this computer's local addresses,
 * so the hall's network comes first, never a VPN's or a virtual machine's adapter listed before it (phones on the
 * hall's Wi-Fi cannot reach those). Theirs stay listed after it (still this computer's own). Private placeholder
 * addresses and made-up hardware addresses only.
 */

const nics = vi.hoisted<{ now: Record<string, NodeOs.NetworkInterfaceInfo[]> }>(() => ({ now: {} }));
vi.mock('node:os', async (original) => ({
  ...(await original<typeof NodeOs>()),
  networkInterfaces: () => nics.now,
}));

const HW = '02:00:00:00:00:01';

/** An IPv4 adapter's address, as Node lists it. */
const v4 = (address: string, over: Partial<NodeOs.NetworkInterfaceInfo> = {}): NodeOs.NetworkInterfaceInfo =>
  ({
    address,
    netmask: '255.255.255.0',
    family: 'IPv4',
    mac: HW,
    internal: false,
    cidr: `${address}/24`,
    ...over,
  }) as NodeOs.NetworkInterfaceInfo;

/** An IPv6 adapter's address, as Node lists it. */
const v6 = (address: string): NodeOs.NetworkInterfaceInfo => ({
  address,
  netmask: 'ffff:ffff:ffff:ffff::',
  family: 'IPv6',
  mac: HW,
  internal: false,
  cidr: `${address}/64`,
  scopeid: 0,
});

const HALL = '192.168.1.10';

/** The addresses with these adapters, in the order the computer lists them. */
function withAdapters(
  adapters: Record<string, NodeOs.NetworkInterfaceInfo[]>,
  ...prefer: string[]
): string[] {
  nics.now = adapters;
  return localInterfaceAddresses(prefer);
}

describe('the hall’s network first (NET-13)', () => {
  it('puts the hall’s Wi-Fi first when a VPN is listed before it, and keeps the VPN’s after', () => {
    // A Mac on a VPN: its tunnel has no hardware address and a /32.
    const mac = withAdapters({
      utun4: [v4('10.8.0.2', { mac: '00:00:00:00:00:00', netmask: '255.255.255.255' })],
      en0: [v4(HALL)],
    });
    expect(mac).toEqual([HALL, '10.8.0.2']);
    // A Windows PC: an OpenVPN adapter and Hyper-V's switch before its Wi-Fi.
    const pc = withAdapters({
      'ProtonVPN TUN': [v4('10.2.0.2')],
      'vEthernet (Default Switch)': [v4('172.20.112.1', { netmask: '255.255.240.0' })],
      'Wi-Fi': [v4(HALL)],
    });
    expect(pc[0]).toBe(HALL);
    expect(pc).toHaveLength(3);
  });

  it('knows a VPN’s or a virtual machine’s adapter by its name alone', () => {
    for (const name of [
      'utun4',
      'ipsec0',
      'ppp0',
      'tun0',
      'tap0',
      'wg0',
      'ztks2aabbc',
      'docker0',
      'br-1a2b3c4d5e6f',
      'virbr0',
      'vEthernet (WSL)',
      'vboxnet0',
      'vmnet8',
      'vnic0',
      'bridge100',
      'VirtualBox Host-Only Network',
      'VMware Network Adapter VMnet1',
      'ZeroTier One [8056c2e21c000001]',
      'NordVPN',
    ])
      expect(withAdapters({ [name]: [v4('10.20.30.40')], en0: [v4(HALL)] })[0], name).toBe(HALL);
  });

  it('knows a tunnel by no hardware address, a point-to-point /32 or an address the computer gave itself', () => {
    expect(
      withAdapters({ en5: [v4('10.8.0.2', { mac: '00:00:00:00:00:00' })], en0: [v4(HALL)] })[0],
      'no hardware address',
    ).toBe(HALL);
    expect(
      withAdapters({ 'Ethernet 3': [v4('10.8.0.2', { netmask: '255.255.255.255' })], en0: [v4(HALL)] })[0],
      'a /32',
    ).toBe(HALL);
    expect(
      withAdapters({ en6: [v4('169.254.10.20', { netmask: '255.255.0.0' })], en0: [v4(HALL)] })[0],
      '169.254.x.x',
    ).toBe(HALL);
  });

  it('keeps IPv4 first, then the computer’s own order; a VPN’s IPv4 still before any IPv6', () => {
    const listed = withAdapters({
      utun4: [v4('10.8.0.2', { mac: '00:00:00:00:00:00' })],
      en7: [v4('192.168.2.5'), v6('fd00::7')],
      en0: [v6('fe80::1%en0'), v4(HALL)],
    });
    expect(listed).toEqual(['192.168.2.5', HALL, '10.8.0.2', 'fd00::7', 'fe80::1']);
  });

  it('lists a VPN’s address when it is the only one, and each address once; never loopback or the internet', () => {
    expect(withAdapters({ utun4: [v4('10.8.0.2', { mac: '00:00:00:00:00:00' })] })).toEqual(['10.8.0.2']);
    expect(
      withAdapters({
        lo0: [v4('127.0.0.1', { internal: true })],
        en1: [v4('203.0.113.5')],
        en0: [v4(HALL)],
        bridge0: [v4(HALL)],
      }),
    ).toEqual([HALL]);
  });

  it('puts the address this computer goes out by first (alpha.31): before a mixer’s network, or WSL’s by the hall’s own switch', () => {
    const cards = { Ethernet: [v4('10.0.5.2')], 'Wi-Fi': [v4(HALL)] };
    expect(withAdapters(cards, HALL)).toEqual([HALL, '10.0.5.2']);
    // The hall's before the way out where the codes are at it: a 4G stick's, wherever the computer lists it.
    const stick = '192.168.8.100';
    for (const plugged of [
      { Ethernet: [v4(HALL)], 'Ethernet 2': [v4(stick)] },
      { 'Ethernet 2': [v4(stick)], Ethernet: [v4(HALL)] },
    ])
      expect(withAdapters(plugged, HALL, stick)).toEqual([HALL, stick]);
    // The hall's gone: the way out.
    expect(withAdapters({ Ethernet: [v4('10.0.5.2')], 'Ethernet 2': [v4(stick)] }, HALL, stick)[0]).toBe(
      stick,
    );
    // Hyper-V's own switch over the hall's cable is named as WSL's is: the way out tells them apart.
    const switches = {
      'vEthernet (WSL)': [v4('172.20.112.1', { netmask: '255.255.240.0' })],
      'vEthernet (Hall)': [v4(HALL)],
    };
    expect(withAdapters(switches, HALL)[0]).toBe(HALL);
    // No way out, or by an address that is not here any more: the computer's own order, as before.
    expect(withAdapters(cards)).toEqual(['10.0.5.2', HALL]);
    expect(withAdapters(cards, '192.168.9.9')).toEqual(['10.0.5.2', HALL]);
  });

  it('keeps a VPN after the hall’s network though everything goes out by it, in its name or not', () => {
    for (const [name, mac] of [
      ['ProtonVPN TUN', HW],
      ['Ethernet 3', '00:05:9a:3c:7a:00'],
      ['Ethernet 4', '00:FF:12:34:56:78'],
    ] as const)
      expect(
        withAdapters({ [name]: [v4('10.8.0.2', { mac })], 'Wi-Fi': [v4(HALL)] }, '10.8.0.2'),
        name,
      ).toEqual([HALL, '10.8.0.2']);
  });
});
