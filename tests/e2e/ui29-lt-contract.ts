/** Test-side observations only. Guard fixtures are never an output or Performance PASS. */
export type LtQaTier = 'standard' | 'pro' | 'max';
export const LT_QA_SURFACES = ['hall', 'stream', 'key', 'fill', 'phone', 'studio-preview'] as const;
export const LT_QA_COMFORTS = ['bold', 'calm', 'reduced'] as const;
export interface LtQaCell {
  template: string;
  surface: (typeof LT_QA_SURFACES)[number];
  comfort: (typeof LT_QA_COMFORTS)[number];
  language: 'en' | 'gu';
  height: 720 | 1080;
}
export type LtQaFilter = { [K in keyof LtQaCell]?: readonly LtQaCell[K][] };
export interface LtWordSample {
  /** Actual engine-relative time, including an explicitly sought 600ms frame. */
  atMs: number;
  x: number;
  y: number;
  opacity: number;
  rotationDeg: number;
  scale: number;
  blurPx: number;
  clippedPx: number;
  text: string;
}
export interface LtWordTrace {
  word: string;
  outputHeight: number;
  rest: { x: number; y: number };
  entry: readonly LtWordSample[];
  held: readonly LtWordSample[];
}
export interface LtLifecycleTrace {
  tier: LtQaTier;
  effectiveTier: LtQaTier;
  comfort: LtQaCell['comfort'];
  gpuReady: boolean;
  /** Actual owned LT work, not the page's unrelated video or the QA recorder. */
  work: { factories: number; tracks: number; rafs: number; gpuContexts: number };
  entry: { durationMs: number; properties: readonly string[] };
  exit: { durationMs: number; properties: readonly string[] };
  loop: {
    /** The pinned engine's actual period, null for a still design/Reduced. */
    periodMs: number | null;
    windows: readonly { fromMs: number; untilMs: number; fingerprints: readonly string[] }[];
  };
  takeover: {
    kind: 'none' | 'cut' | 'morph' | 'crossfade' | 'out-then-in';
    durationMs: number;
    frames: readonly { atMs: number; outgoingVisible: boolean; incomingVisible: boolean }[];
  };
}

export function ltQaKey(cell: LtQaCell): string {
  return [cell.template, cell.surface, cell.comfort, cell.language, cell.height].join('/');
}
export function ltQaCells(templates: readonly string[], filter: LtQaFilter = {}): LtQaCell[] {
  if (
    templates.length === 0 ||
    new Set(templates).size !== templates.length ||
    templates.some((id) => !/^[a-z0-9]+(?:-[a-z0-9]+)*$/u.test(id))
  )
    throw new Error('Expected distinct real template IDs');
  const axes = {
    template: templates,
    surface: LT_QA_SURFACES,
    comfort: LT_QA_COMFORTS,
    language: ['en', 'gu'],
    height: [720, 1080],
  } as const;
  for (const key of Object.keys(filter) as (keyof LtQaCell)[]) {
    const values = filter[key];
    const allowed: readonly unknown[] = axes[key];
    if (
      !values ||
      values.length === 0 ||
      new Set<string | number>(values).size !== values.length ||
      values.some((value) => !allowed.includes(value))
    )
      throw new Error(`Invalid LT filter: ${key}`);
  }
  const cells: LtQaCell[] = [];
  for (const template of templates)
    for (const surface of LT_QA_SURFACES)
      for (const comfort of LT_QA_COMFORTS)
        for (const language of axes.language)
          for (const height of axes.height) {
            const cell: LtQaCell = { template, surface, comfort, language, height };
            if (
              (Object.keys(filter) as (keyof LtQaCell)[]).every((key) => {
                const selected: readonly unknown[] = filter[key] ?? [];
                return selected.includes(cell[key]);
              })
            )
              cells.push(cell);
          }
  return cells;
}

export function ltWordFaults(trace: LtWordTrace): string[] {
  const phases = [trace.entry, trace.held];
  const valid =
    trace.word.trim() !== '' &&
    Number.isFinite(trace.outputHeight) &&
    trace.outputHeight > 0 &&
    Number.isFinite(trace.rest.x) &&
    Number.isFinite(trace.rest.y) &&
    phases.every(
      (phase) =>
        phase.length > 0 &&
        phase.every(
          (frame, i) =>
            ['atMs', 'x', 'y', 'opacity', 'rotationDeg', 'scale', 'blurPx', 'clippedPx'].every((key) =>
              Number.isFinite(frame[key as keyof Omit<LtWordSample, 'text'>]),
            ) &&
            frame.atMs >= 0 &&
            (i === 0 || frame.atMs > (phase[i - 1]?.atMs ?? frame.atMs)) &&
            frame.opacity >= 0 &&
            frame.opacity <= 1 &&
            frame.scale > 0 &&
            frame.blurPx >= 0 &&
            frame.clippedPx >= 0,
        ),
    );
  if (!valid) return ['missing or invalid word observations'];
  const faults = new Set<string>();
  for (const frame of [...trace.entry, ...trace.held]) {
    if ((Math.hypot(frame.x - trace.rest.x, frame.y - trace.rest.y) * 1080) / trace.outputHeight > 24)
      faults.add('word travel exceeds24px at1080p');
    if (Math.abs(frame.rotationDeg) > 6) faults.add('word rotation exceeds6deg');
    if (frame.scale > 1.06) faults.add('word scale exceeds1.06');
    if (frame.blurPx > 0) faults.add('blurred words');
  }
  const readable = (frame: LtWordSample) =>
    frame.text === trace.word && frame.opacity === 1 && frame.clippedPx === 0 && frame.blurPx === 0;
  const deadline = trace.entry.find((frame) => frame.atMs === 600);
  if (!deadline) faults.add('600ms word frame unmeasured');
  else if (!readable(deadline)) faults.add('words not fully readable by600ms');
  if (
    trace.held.some(
      (frame) =>
        frame.x !== trace.rest.x ||
        frame.y !== trace.rest.y ||
        frame.rotationDeg !== 0 ||
        frame.scale !== 1 ||
        !readable(frame),
    )
  )
    faults.add('held words changed or unreadable');
  return [...faults];
}

export function ltLifecycleFaults(trace: LtLifecycleTrace): string[] {
  const faults: string[] = [];
  const work = Object.values(trace.work);
  if (work.length !== 4 || work.some((count) => !Number.isSafeInteger(count) || count < 0))
    faults.push('invalid LT work counters');
  const validPhases = [trace.entry, trace.exit].every(
    (phase) =>
      Number.isFinite(phase.durationMs) &&
      phase.durationMs >= 0 &&
      phase.properties.every((property) => property.trim() !== ''),
  );
  if (!validPhases) faults.push('invalid LT phase observations');
  const reduced = trace.comfort === 'reduced';
  const windows = trace.loop.windows;
  const validWindows =
    windows.length > 0 &&
    windows.every(
      (window, i) =>
        Number.isFinite(window.fromMs) &&
        Number.isFinite(window.untilMs) &&
        window.fromMs >= 0 &&
        window.untilMs > window.fromMs &&
        (i === 0 || window.fromMs >= (windows[i - 1]?.untilMs ?? Infinity)) &&
        window.fingerprints.length >= 2 &&
        window.fingerprints.every((value) => value.trim() !== ''),
    );
  if (!validWindows) faults.push('on-air observation missing or invalid');
  if (reduced || trace.tier === 'standard') {
    if (trace.loop.periodMs !== null || new Set(windows.flatMap((window) => window.fingerprints)).size > 1)
      faults.push('still tier must not loop');
  } else {
    const period = trace.loop.periodMs;
    if (
      !validWindows ||
      period === null ||
      !Number.isFinite(period) ||
      period <= 0 ||
      windows.length < 2 ||
      windows.some(
        (window) => window.untilMs - window.fromMs < period || new Set(window.fingerprints).size < 2,
      )
    )
      faults.push('Pro/Max continuous loop unobserved');
    if (
      !validPhases ||
      [trace.entry, trace.exit].some((phase) => phase.durationMs <= 0 || phase.properties.length === 0)
    )
      faults.push('Pro/Max own in/out unobserved');
    if (!['morph', 'crossfade'].includes(trace.takeover.kind))
      faults.push('Pro/Max takeover must hand over without out-then-in');
    if (trace.comfort === 'calm' && trace.takeover.kind !== 'crossfade')
      faults.push('Calm takeover must crossfade');
    const first = trace.takeover.frames[0];
    const last = trace.takeover.frames.at(-1);
    if (
      !Number.isFinite(trace.takeover.durationMs) ||
      trace.takeover.durationMs <= 0 ||
      trace.takeover.frames.length < 2 ||
      first?.atMs !== 0 ||
      !last ||
      last.atMs < trace.takeover.durationMs
    )
      faults.push('handover window missing or incomplete');
    if (!first?.outgoingVisible || !last?.incomingVisible || last.outgoingVisible)
      faults.push('handover did not transfer visibility');
    if (
      trace.comfort === 'calm' &&
      !trace.takeover.frames.some((frame) => frame.outgoingVisible && frame.incomingVisible)
    )
      faults.push('Calm crossfade overlap unobserved');
    if (
      trace.takeover.frames.length === 0 ||
      trace.takeover.frames.some(
        (frame, i) =>
          !Number.isFinite(frame.atMs) ||
          frame.atMs < 0 ||
          (i > 0 && frame.atMs <= (trace.takeover.frames[i - 1]?.atMs ?? frame.atMs)) ||
          (!frame.outgoingVisible && !frame.incomingVisible),
      )
    )
      faults.push('blank or unmeasured takeover frame');
  }
  if (reduced) {
    if (work.some((count) => count !== 0)) faults.push('Reduced created LT work');
    if (
      trace.entry.durationMs !== 0 ||
      trace.exit.durationMs !== 0 ||
      trace.entry.properties.length > 0 ||
      trace.exit.properties.length > 0 ||
      trace.takeover.durationMs !== 0 ||
      trace.takeover.kind !== 'cut'
    )
      faults.push('Reduced must cut immediately');
  } else if (trace.tier === 'standard') {
    if (
      trace.entry.durationMs !== 250 ||
      trace.exit.durationMs !== 180 ||
      [trace.entry, trace.exit].some(
        (phase) => phase.properties.length !== 1 || phase.properties[0] !== 'opacity',
      )
    )
      faults.push('Standard must use only250ms-in/180ms-out opacity fades');
    if (trace.takeover.kind !== 'none' || trace.takeover.durationMs !== 0)
      faults.push('Standard must not have takeover choreography');
  }
  if (trace.tier === 'max') {
    if (!trace.gpuReady && (trace.effectiveTier !== 'pro' || trace.work.gpuContexts !== 0))
      faults.push('no-GPU Max must use actual Pro version without GPU work');
    if (trace.gpuReady && !reduced && (trace.effectiveTier !== 'max' || trace.work.gpuContexts <= 0))
      faults.push('GPU Max has no observed3D context');
  } else if (trace.effectiveTier !== trace.tier) faults.push('unexpected effective tier');
  return faults;
}
