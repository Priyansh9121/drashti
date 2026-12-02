import { afterEach, expect, it, vi } from 'vitest';
import { finishFadeObservation } from './fade-observation';

afterEach(() => vi.useRealTimers());

it('keeps the first scenario intact through a fade whose engine lead outlasts the fixed sampling window', async () => {
  vi.useFakeTimers();
  vi.setSystemTime(10_000);
  const seen: { at: number; scenario: string }[] = [];
  let scenario = 'crossfade';
  // S5 starts a 2300ms frame sample before Next. The real fade starts 900ms after Next and lasts 2000ms.
  const fade = { at: Date.now() + 900, durationMs: 2000 };
  setInterval(() => seen.push({ at: Date.now(), scenario }), 20);
  await vi.advanceTimersByTimeAsync(2300);
  const finish = finishFadeObservation(
    fade,
    Date.now,
    (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  );
  const nextScenario = finish.then(() => {
    scenario = 'next scenario';
  });
  await vi.advanceTimersByTimeAsync(599);
  expect(scenario).toBe('crossfade');
  await vi.advanceTimersByTimeAsync(1);
  await nextScenario;
  expect(scenario).toBe('next scenario');
  expect(seen.filter((row) => row.at >= fade.at && row.at < fade.at + fade.durationMs)).toHaveLength(100);
  expect(
    seen.filter((row) => row.at < fade.at + fade.durationMs).every((row) => row.scenario === 'crossfade'),
  ).toBe(true);
});

it('does not add a wait when the actual fade already ended while the native sample was collected', async () => {
  const wait = vi.fn();
  expect(await finishFadeObservation({ at: 1000, durationMs: 2000 }, () => 3100, wait)).toBe(3100);
  expect(wait).not.toHaveBeenCalled();
});

it('fails closed if an observation wait ends early or has no real engine window', async () => {
  await expect(
    finishFadeObservation(
      { at: 1000, durationMs: 2000 },
      () => 2500,
      () => Promise.resolve(),
    ),
  ).rejects.toThrow('before the actual crossfade');
  await expect(
    finishFadeObservation(
      { at: 1000, durationMs: 0 },
      () => 2500,
      () => Promise.resolve(),
    ),
  ).rejects.toThrow('No complete crossfade');
});
