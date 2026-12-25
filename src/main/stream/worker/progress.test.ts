import { expect, it } from 'vitest';
import { ProgressReader } from './progress';

it('reads a letter parted between two chunks of FFmpeg’s words whole (alpha.31)', () => {
  const lines: string[] = [];
  const reader = new ProgressReader(
    () => undefined,
    (line) => lines.push(line),
  );
  const said = Buffer.from('નમૂનો.mp4: Invalid data\n');
  for (const byte of said) reader.push(Buffer.of(byte));
  expect(lines).toEqual(['નમૂનો.mp4: Invalid data']);
});
