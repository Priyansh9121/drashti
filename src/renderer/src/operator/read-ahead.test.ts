import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readAhead31 } from './read-ahead';

let letGo: (() => void)[] = [];
vi.mock('../render/warm-up/hands-off', () => ({
  handsOff: () => new Promise<void>((resolve) => letGo.push(resolve)),
}));
const settled = () => new Promise((resolve) => setImmediate(resolve));
/** Nobody is at work in the window now. */
const quiet = async () => {
  for (const go of letGo.splice(0)) go();
  await settled();
};

const read: string[] = [];
const chunk = (name: string, comes = true) => ({
  load: () => {
    read.push(name);
    return comes ? Promise.resolve() : Promise.reject(new Error('not there'));
  },
});

beforeEach(() => {
  letGo = [];
  read.length = 0;
});

describe('dialogs nobody has opened, read ahead', () => {
  it('the first at once, each other only once nobody is at work in the window', async () => {
    void readAhead31([chunk('screens'), chunk('second'), chunk('third')], () => false);
    await settled();
    expect(read).toEqual(['screens']);
    await quiet();
    expect(read).toEqual(['screens', 'second']);
    await quiet();
    expect(read).toEqual(['screens', 'second', 'third']);
  });

  it('one that cannot be read holds none of the others back', async () => {
    void readAhead31([chunk('screens', false), chunk('second')], () => false);
    await settled();
    await quiet();
    expect(read).toEqual(['screens', 'second']);
  });

  it('ends with the window', async () => {
    let gone = false;
    void readAhead31([chunk('screens'), chunk('second')], () => gone);
    await settled();
    gone = true;
    await quiet();
    expect(read).toEqual(['screens']);
  });
});
