import { describe, expect, it } from 'vitest';
import {
  base64url,
  canonicalEndpoint,
  encodeParts,
  MAX_COUNTER,
  MAX_RELAY_PAYLOAD,
  nonceFor,
  packPayload,
  unbase64url,
  unpackPayload,
} from './protocol';

describe('relay wire contract', () => {
  it('uses canonical base64url and unambiguous transcript fields', () => {
    expect(base64url(new Uint8Array([0, 255, 1]))).toBe('AP8B');
    expect(unbase64url('AP8B', 3)).toEqual(new Uint8Array([0, 255, 1]));
    for (const bad of ['AP8B=', 'AP8B\n', 'AB', '*', ''])
      expect(() => unbase64url(bad, 3)).toThrow('Relay refused');
    expect(encodeParts('a|b', 'c')).not.toEqual(encodeParts('a', 'b|c'));
  });
  it('accepts only canonical exact TLS endpoints by default', () => {
    expect(canonicalEndpoint('https://relay.example/relay/v1')).toEqual({
      url: 'wss://relay.example/relay/v1',
      origin: 'https://relay.example',
    });
    expect(canonicalEndpoint('wss://relay.example/relay/v1')).toEqual({
      url: 'wss://relay.example/relay/v1',
      origin: 'https://relay.example',
    });
    for (const bad of [
      'http://relay.example/relay/v1',
      'ws://relay.example/relay/v1',
      'wss://user:pass@relay.example/relay/v1',
      'wss://relay.example/relay/v1?ticket=x',
      'wss://relay.example/relay/v1#x',
      'wss://relay.example/relay/../relay/v1',
      'wss://relay.example/other',
      'wss://127.0.0.1/relay/v1',
      'wss://localhost/relay/v1',
      'wss://relay.example/relay/v1?',
      ' wss://relay.example/relay/v1',
      'wss://relay.example\\relay/v1',
    ])
      expect(() => canonicalEndpoint(bad)).toThrow('Relay refused');
    expect(canonicalEndpoint('ws://127.0.0.1:43210/relay/v1', true).origin).toBe('http://127.0.0.1:43210');
    expect(() => canonicalEndpoint('ws://192.168.0.1:43210/relay/v1', true)).toThrow('Relay refused');
  });
  it('uses exactly 96-bit nonces, distinct directions and overflow-safe counters', () => {
    const iv = nonceFor('host', 1n);
    expect(iv.byteLength).toBe(12);
    expect(Array.from(iv.subarray(4))).toEqual([0, 0, 0, 0, 0, 0, 0, 1]);
    expect(nonceFor('phone', 1n)).not.toEqual(iv);
    expect(nonceFor('host', MAX_COUNTER)).toHaveLength(12);
    expect(() => nonceFor('host', MAX_COUNTER + 1n)).toThrow('Relay refused');
    expect(() => nonceFor('host', -1n)).toThrow('Relay refused');
  });
  it('pads hidden payload kind and length, checks padding and bounds', () => {
    const data = new TextEncoder().encode('placeholder next');
    const padded = packPayload('data', data);
    expect(padded.byteLength).toBe(512);
    expect(unpackPayload(padded)).toEqual({ kind: 'data', payload: data });
    expect(packPayload('confirm', new Uint8Array()).byteLength).toBe(512);
    expect(packPayload('data', new Uint8Array(MAX_RELAY_PAYLOAD)).byteLength % 512).toBe(0);
    expect(() => packPayload('data', new Uint8Array(MAX_RELAY_PAYLOAD + 1))).toThrow('Relay refused');
    const corrupt = padded.slice();
    corrupt[511] = 1;
    expect(() => unpackPayload(corrupt)).toThrow('Relay refused');
    expect(() => unpackPayload(new Uint8Array(511))).toThrow('Relay refused');
  });
});
