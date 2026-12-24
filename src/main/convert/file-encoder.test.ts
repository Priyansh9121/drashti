import { describe, expect, it } from 'vitest';
import { chipKbps, fileEncoder, fileVideoArgs, SOFTWARE } from './file-encoder';

describe('fileEncoder', () => {
  const tried: string[] = [];
  const answers = (works: Record<string, boolean | null>) => (args: string[]) => {
    const name = args[args.indexOf('-c:v') + 1] ?? '';
    tried.push(name);
    return Promise.resolve(name in works ? (works[name] ?? null) : false);
  };
  it('is the first chip that makes the test picture, x264 where none does; asked once a run', async () => {
    tried.length = 0;
    expect(await fileEncoder('/one', answers({ h264_qsv: true, h264_amf: true }), 'win32')).toBe('h264_qsv');
    expect(await fileEncoder('/one', answers({}), 'win32')).toBe('h264_qsv');
    expect(tried).toEqual(['h264_nvenc', 'h264_qsv']);
    expect(await fileEncoder('/two', answers({}), 'darwin')).toBe(SOFTWARE);
    expect(await fileEncoder('/three', answers({}), 'linux')).toBe(SOFTWARE);
  });
  it('learns nothing from a try a show stopped: x264 now, and asked again next time', async () => {
    expect(await fileEncoder('/four', answers({ h264_videotoolbox: null }), 'darwin')).toBe(SOFTWARE);
    expect(await fileEncoder('/four', answers({ h264_videotoolbox: true }), 'darwin')).toBe(
      'h264_videotoolbox',
    );
  });
});

describe('fileVideoArgs', () => {
  const hd = { width: 1920, height: 1080, fps: 30 };
  it('gives every encoder a keyframe at least every 2 s, and a chip the bits its picture needs', () => {
    for (const encoder of ['h264_videotoolbox', 'h264_nvenc', 'h264_qsv', 'h264_amf', SOFTWARE]) {
      const args = fileVideoArgs(encoder, hd, { crf: 18, threads: 3 });
      expect(args.slice(0, 2)).toEqual(['-c:v', encoder]);
      expect(args[args.indexOf('-g') + 1]).toBe('60');
      // Never the stream's own settings: no low delay, no constant bitrate.
      expect(args.join(' ')).not.toMatch(/realtime|zerolatency|cbr|lowlatency/u);
      expect(args.includes('-crf')).toBe(encoder === SOFTWARE);
    }
    expect(fileVideoArgs('h264_qsv', hd, { crf: 18, threads: 3 }).at(-1)).toBe('nv12');
  });
  it('asks 12 Mb/s of 1080p at 30, more of a larger or quicker picture, and copes with no rate', () => {
    expect(chipKbps(hd)).toBe(12_442);
    expect(chipKbps({ ...hd, fps: 60 })).toBe(17_595);
    expect(chipKbps({ ...hd, fps: null })).toBe(12_442);
    expect(chipKbps({ width: 320, height: 180, fps: 25 })).toBe(2000);
  });
});
