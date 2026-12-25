import { describe, expect, it } from 'vitest';
import { connectionSeats, PairedSeats } from './paired-seats';

/*
 * A connection's place is given back only by that connection (pairsafe27 858-B, the :858 hang). Places are keyed by
 * the peer's address and port (socketSeat), and a closing socket gives its place back by that key. A new connection
 * from the same peer port can be seated before the old socket's 'close' arrives, so the old close must leave the
 * new place alone: without it, the new connection has no place, and its pairing is answered "Drashti is busy"
 * (openFull is true for a connection with no place). Placeholder addresses only.
 */

describe('a closing connection gives back only its own place (pairsafe27 858-B)', () => {
  it('a new connection from the same peer port keeps its place when the old one’s close comes late', () => {
    const seats = new PairedSeats<string>(connectionSeats(8, 32), () => undefined);
    const key = '192.168.1.50:50000';
    const closeOld = () => undefined;
    const closeNew = () => undefined;
    expect(seats.add(key, '192.168.1.50', closeOld)).toBe(true);
    // The same peer port again, before the old socket's close has come.
    expect(seats.add(key, '192.168.1.50', closeNew)).toBe(true);
    seats.remove(key, closeOld);
    expect(seats.openFull(key), 'the new connection still has its place').toBe(false);
    seats.remove(key, closeNew);
    expect(seats.openFull(key), 'its own close gives it back').toBe(true);
  });
});
