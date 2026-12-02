import { TOOL_IDS, type ToolId } from './tool-dock-state';

/** Content-free facts supplied by the separately owned canonical-store adapter. */
export interface ToolDockStatusFacts {
  engineAvailable: boolean;
  audio: { present: boolean; music: boolean; paused: boolean; over: boolean };
  stageMessageShown: boolean;
  messageCount: number;
  timers: {
    runningCount: number;
    stoppedCount: number;
    /** Stopped countdown/countup timers retaining counted time; never all stopped timers. */
    stoppedCountingWithElapsedCount: number;
    audienceOverlayShown: boolean;
    timerAloneShown: boolean;
  };
  lowerThirdShown: boolean;
  chat: { available: boolean; unreadCount: number; hasError: boolean };
  window: 'off' | 'showing' | 'gone';
  link: 'off' | 'connecting' | 'playing' | 'reconnecting' | 'wallpaper' | 'ended';
  input: {
    onAudience: boolean;
    /** Already matched to the current input by the canonical adapter; no IDs enter this API. */
    stoppedCurrentInput: boolean;
    access: 'unread' | 'granted' | 'denied' | 'not-determined' | 'restricted' | 'unknown';
  };
  pipShown: boolean;
  midi: {
    access: 'off' | 'asking' | 'on' | 'refused' | 'unsupported';
    configured: boolean;
    connected: boolean;
    learning: boolean;
    hasProblem: boolean;
  };
  osc: {
    available: boolean;
    enabled: boolean;
    state: 'off' | 'starting' | 'listening' | 'failed';
    hasError: boolean;
  };
}

export type ToolDockStatusTone = 'running' | 'paused' | 'pending' | 'attention';

export interface ToolDockStatus {
  toolId: ToolId;
  tone: ToolDockStatusTone;
  /** Complete static application words and numeric counts, never a copied source payload. */
  label: string;
  badge?: string;
  private: boolean;
}

/** New nested objects on every call, with no inferred service connection or engine readiness. */
export function emptyToolDockFacts(): ToolDockStatusFacts {
  return {
    engineAvailable: false,
    audio: { present: false, music: false, paused: false, over: false },
    stageMessageShown: false,
    messageCount: 0,
    timers: {
      runningCount: 0,
      stoppedCount: 0,
      stoppedCountingWithElapsedCount: 0,
      audienceOverlayShown: false,
      timerAloneShown: false,
    },
    lowerThirdShown: false,
    chat: { available: false, unreadCount: 0, hasError: false },
    window: 'off',
    link: 'off',
    input: { onAudience: false, stoppedCurrentInput: false, access: 'unread' },
    pipShown: false,
    midi: { access: 'off', configured: false, connected: false, learning: false, hasProblem: false },
    osc: { available: false, enabled: false, state: 'off', hasError: false },
  };
}

/** A pure whitelist projection. Disclosure and eligibility never change the supplied running facts. */
export function projectToolStatuses(
  facts: ToolDockStatusFacts,
  eligible: readonly ToolId[] = TOOL_IDS,
): ToolDockStatus[] {
  const statuses = new Map<ToolId, ToolDockStatus>();
  const add = (toolId: ToolId, tone: ToolDockStatusTone, label: string, badge?: string) => {
    statuses.set(toolId, {
      toolId,
      tone,
      label,
      ...(badge === undefined ? {} : { badge }),
      private: toolId === 'chat',
    });
  };

  if (facts.engineAvailable) {
    if (facts.audio.present) {
      const transport = facts.audio.paused ? 'paused' : 'playing';
      add(
        'audio',
        facts.audio.paused ? 'paused' : 'running',
        `Audio: ${facts.audio.music ? 'music ' : ''}${transport}${facts.audio.over ? '; additional sound cue present' : ''}`,
      );
    }
    if (facts.stageMessageShown) add('stage', 'running', 'Stage screen: message shown');
    if (facts.messageCount > 0)
      add(
        'messages',
        'running',
        `Messages: ${String(facts.messageCount)} ${facts.messageCount === 1 ? 'message' : 'messages'} shown`,
      );

    const timers = facts.timers;
    const timerParts: string[] = [];
    if (timers.runningCount > 0) timerParts.push(`${String(timers.runningCount)} running`);
    if (timers.stoppedCountingWithElapsedCount > 0)
      timerParts.push(`${String(timers.stoppedCountingWithElapsedCount)} paused`);
    if (timers.audienceOverlayShown) timerParts.push('shown for the audience');
    if (timers.timerAloneShown) timerParts.push('shown alone');
    if (timerParts.length > 0)
      add(
        'timers',
        timers.runningCount > 0 || timers.audienceOverlayShown || timers.timerAloneShown
          ? 'running'
          : 'paused',
        `Timers: ${timerParts.join('; ')}`,
      );

    if (facts.lowerThirdShown) add('lower-thirds', 'running', 'Lower Thirds: shown');
    if (facts.pipShown) add('picture-in-picture', 'running', 'Picture in Picture: shown');
  }

  const input = facts.input;
  const inputOnAudience = facts.engineAvailable && input.onAudience;
  const permission =
    input.access === 'denied'
      ? 'camera permission denied'
      : input.access === 'restricted'
        ? 'camera permission restricted'
        : null;
  if (inputOnAudience || permission !== null) {
    const inputParts = inputOnAudience
      ? [input.stoppedCurrentInput ? 'stopped; last picture held' : 'on the audience']
      : [];
    if (permission !== null) inputParts.push(permission);
    add(
      'video-inputs',
      permission !== null || (inputOnAudience && input.stoppedCurrentInput) ? 'attention' : 'running',
      `Video inputs: ${inputParts.join('; ')}`,
    );
  }

  const chatCount = facts.chat.available ? facts.chat.unreadCount : 0;
  if (chatCount > 0 || facts.chat.hasError) {
    const unread =
      chatCount > 0 ? `${String(chatCount)} new ${chatCount === 1 ? 'message' : 'messages'}` : null;
    add(
      'chat',
      'attention',
      `Chat: ${[unread, facts.chat.hasError ? 'needs attention' : null].filter((part) => part !== null).join('; ')}`,
      chatCount > 0 ? (chatCount > 99 ? '99+' : String(chatCount)) : undefined,
    );
  }

  switch (facts.window) {
    case 'off':
      break;
    case 'showing':
      add('show-a-window', 'running', 'Show a Window: showing');
      break;
    case 'gone':
      add('show-a-window', 'attention', 'Show a Window: last picture held, window closed or hidden');
      break;
  }
  switch (facts.link) {
    case 'off':
      break;
    case 'connecting':
      add('show-a-stream-link', 'pending', 'Show a Stream Link: connecting');
      break;
    case 'playing':
      add('show-a-stream-link', 'running', 'Show a Stream Link: playing');
      break;
    case 'reconnecting':
      add('show-a-stream-link', 'attention', 'Show a Stream Link: reconnecting, last picture held');
      break;
    case 'wallpaper':
      add('show-a-stream-link', 'attention', 'Show a Stream Link: Wallpaper shown, still reconnecting');
      break;
    case 'ended':
      add('show-a-stream-link', 'attention', 'Show a Stream Link: ended');
      break;
  }

  const midi = facts.midi;
  const midiParts: string[] = [];
  let midiTone: ToolDockStatusTone = 'running';
  switch (midi.access) {
    case 'off':
      break;
    case 'asking':
      midiParts.push('asking for permission');
      midiTone = 'pending';
      break;
    case 'on':
      if (midi.configured) {
        midiParts.push(midi.connected ? 'connected' : 'not connected');
        if (!midi.connected) midiTone = 'attention';
      }
      break;
    case 'refused':
      midiParts.push('access refused');
      midiTone = 'attention';
      break;
    case 'unsupported':
      midiParts.push('not supported');
      midiTone = 'attention';
      break;
  }
  if (midi.learning) {
    midiParts.push('learning');
    if (midiTone !== 'attention') midiTone = 'pending';
  }
  if (midi.hasProblem) {
    midiParts.push('needs attention');
    midiTone = 'attention';
  }
  if (midiParts.length > 0) add('midi', midiTone, `MIDI controller: ${midiParts.join('; ')}`);

  const osc = facts.osc;
  if (!osc.available) {
    if (osc.hasError) add('osc', 'attention', 'OSC control: settings unavailable');
  } else if (osc.enabled || osc.hasError) {
    let tone: ToolDockStatusTone = 'attention';
    let state = 'disabled';
    if (osc.enabled) {
      switch (osc.state) {
        case 'off':
          state = 'enabled, not listening';
          break;
        case 'starting':
          state = 'starting';
          tone = 'pending';
          break;
        case 'listening':
          state = 'listening';
          tone = 'running';
          break;
        case 'failed':
          state = 'could not listen';
          break;
      }
    }
    add(
      'osc',
      osc.hasError ? 'attention' : tone,
      `OSC control: ${state}${osc.hasError ? '; needs attention' : ''}`,
    );
  }

  const allowed = new Set(eligible);
  return TOOL_IDS.flatMap((toolId) => {
    const status = allowed.has(toolId) ? statuses.get(toolId) : undefined;
    return status ? [status] : [];
  });
}
