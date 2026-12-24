import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/** A page whose canvases have a graphics chip that keeps count of what it is asked, and may lose its context. */
function page() {
  const did = {
    contexts: 0,
    programs: 0,
    pictures: 0,
    drawn: [] as string[],
    lost: false,
    gone: 0,
    links: true,
  };
  const chip = () => {
    did.contexts++;
    const set: Record<string, number[]> = {};
    const known: Record<string, unknown> = {
      createProgram: () => ({ made: ++did.programs }),
      createShader: () => ({}),
      createTexture: () => ({ made: ++did.pictures }),
      getAttachedShaders: () => [],
      getProgramInfoLog: () => 'does not link',
      getProgramParameter: () => did.links,
      getUniformLocation: (_: unknown, name: string) => name,
      getExtension: (name: string) =>
        name === 'WEBGL_lose_context' ? { loseContext: () => did.gone++ } : null,
      isContextLost: () => did.lost,
      uniform4f: (name: string, ...values: number[]) => {
        set[name] = values;
      },
      drawArrays: () => did.drawn.push((set.uPlace ?? []).join()),
    };
    return new Proxy(known, {
      get: (all, name: string) => all[name] ?? (name === name.toUpperCase() ? name : () => undefined),
    });
  };
  vi.stubGlobal('document', {
    createElement: () => ({ width: 300, height: 150, getContext: chip }),
    documentElement: { dataset: {} },
  });
  return did;
}
const hall = () =>
  ({ drawImage: vi.fn() }) as unknown as CanvasRenderingContext2D & { drawImage: ReturnType<typeof vi.fn> };
const form = () => ({ w: 2, at: new Float32Array(16) });

beforeEach(() => {
  vi.resetModules();
  vi.doMock('../capability', () => ({ capabilityNow: () => ({ profile: 'full' }) }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.doUnmock('../capability');
});

describe('the graphics chip for timers', () => {
  it('has one context for all of them, makes each program and picture once, and lays the whole on the canvas', async () => {
    const did = page();
    const { onChip } = await import('./chip');
    const ctx = hall();
    for (const [w, h] of [
      [1920, 1080],
      [480, 270],
      [1920, 1080],
    ] as const)
      for (const show of ['one', 'two'])
        expect(
          onChip(ctx, w, h, (chip) => {
            chip.picture(1, 'a form', form);
            chip.with(show, 'void main() {}').over({ x: 1, y: 2, w: 3, h: 4 });
          }),
        ).toBe(true);
    expect([did.contexts, did.programs, did.pictures]).toEqual([1, 2, 1]);
    expect(did.drawn).toEqual(Array(6).fill('1,2,3,4'));
    // The smaller picture lies at the foot of the canvas, which never becomes smaller again.
    expect(ctx.drawImage.mock.calls[2]?.slice(1)).toEqual([0, 1080 - 270, 480, 270, 0, 0, 480, 270]);
  });

  it('leaves a chip alone that a drawing fails on, and one that loses its context after three times', async () => {
    const did = page();
    let { onChip } = await import('./chip');
    const ctx = hall();
    did.links = false;
    const draws = () =>
      onChip(ctx, 100, 100, (chip) => {
        chip.with('one', 'void main() {}');
      });
    expect([draws(), draws(), draws()]).toEqual([false, false, false]);
    expect([did.contexts, did.gone]).toEqual([1, 1]);
    vi.resetModules();
    ({ onChip } = await import('./chip'));
    did.links = true;
    did.lost = true;
    expect(Array.from({ length: 6 }, draws)).toEqual(Array(6).fill(false));
    expect([did.contexts, did.gone]).toEqual([4, 4]);
    expect(ctx.drawImage).not.toHaveBeenCalled();
  });

  it('is not used on a computer that has none or draws without it', async () => {
    const did = page();
    vi.doMock('../chipless', () => ({ drawsWithoutChip: () => true }));
    const { onChip } = await import('./chip');
    const draw = vi.fn();
    expect(onChip(hall(), 100, 100, draw)).toBe(false);
    expect(draw).not.toHaveBeenCalled();
    expect(did.contexts).toBe(0);
    vi.doUnmock('../chipless');
  });
});
