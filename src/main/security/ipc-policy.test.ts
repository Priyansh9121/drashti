import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { bridgeFor, PAGE_GROUPS } from '../../preload/page-groups';
import { IPC, allChannels } from '../../shared/bridge/ipc';
import {
  bridgeMethodAllowed,
  ipcChannelAllowed,
  PAGE_METHODS,
  type IpcPage,
} from '../../shared/bridge/ipc-policy';

describe('trusted browser-camera app authority', () => {
  it('gives setup only to the operator and receive methods only to Main-owned screen pages', () => {
    const setup = [
      'readConfig',
      'configure',
      'setOn',
      'forget',
      'create',
      'pair',
      'cancelPairing',
      'disconnect',
    ];
    const receive = ['status', 'onChanged', 'attach', 'signal', 'playing', 'release', 'onReceiver'];
    for (const page of Object.keys(PAGE_METHODS) as IpcPage[]) {
      for (const method of setup)
        expect(bridgeMethodAllowed(page, `wirelessCameras.${method}`), `${page}: ${method}`).toBe(
          page === 'index',
        );
      for (const method of receive)
        expect(bridgeMethodAllowed(page, `wirelessCameras.${method}`), `${page}: ${method}`).toBe(
          ['index', 'output', 'stream'].includes(page),
        );
    }
    const method = () => undefined;
    const bridge = {
      wirelessCameras: { status: method, attach: method, configure: method, readConfig: method },
    };
    expect(bridgeFor(bridge, 'output')).toEqual({ wirelessCameras: { status: method, attach: method } });
    expect(bridgeFor(bridge, 'node')).toEqual({ wirelessCameras: {} });
    expect(bridgeFor(bridge, 'slide-editor')).toEqual({ wirelessCameras: {} });
  });
});

/** Independently read the actual preload, so adding or remapping a method cannot silently widen Main's table. */
function preloadMethods(): Map<string, string[]> {
  const file = join(__dirname, '../../preload/index.ts');
  const source = ts.createSourceFile(file, readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
  const methods = new Map<string, string[]>();
  const walk = (node: ts.Node, visit: (node: ts.Node) => void) => {
    visit(node);
    ts.forEachChild(node, (child) => walk(child, visit));
  };
  const valueOf = (node: ts.Expression): string => {
    const names = node.getText(source).split('.').slice(1);
    let value: unknown = IPC;
    for (const name of names) value = (value as Record<string, unknown>)[name];
    if (typeof value !== 'string') throw new Error('An IPC reference is not a known channel.');
    return value;
  };
  const object = (node: ts.ObjectLiteralExpression, prefix: string) => {
    for (const member of node.properties) {
      if (!ts.isPropertyAssignment(member))
        throw new Error('Review this bridge member before giving authority.');
      const method = `${prefix}${member.name.getText(source)}`;
      if (ts.isObjectLiteralExpression(member.initializer)) object(member.initializer, `${method}.`);
      else {
        const channels: string[] = [];
        walk(member.initializer, (child) => {
          if (ts.isCallExpression(child) && child.expression.getText(source) === 'invoke') {
            const channel = child.arguments[0];
            if (!channel) throw new Error('A preload invoke is missing its channel.');
            channels.push(valueOf(channel));
          }
        });
        methods.set(method, channels);
      }
    }
  };
  walk(source, (node) => {
    if (
      ts.isVariableDeclaration(node) &&
      node.name.getText(source) === 'bridge' &&
      node.initializer &&
      ts.isObjectLiteralExpression(node.initializer)
    )
      object(node.initializer, '');
  });
  return methods;
}

describe('alpha.24 explicit window/channel policy', () => {
  it('matches the actual preload method channels for every role and fails closed on all others', () => {
    const methods = preloadMethods();
    expect(methods.size).toBeGreaterThan(600);
    const assigned = new Set<string>(Object.values(PAGE_METHODS).flat());
    expect([...methods.keys()].filter((method) => !assigned.has(method))).toEqual([]);
    for (const page of Object.keys(PAGE_METHODS) as IpcPage[]) {
      const expected = new Set<string>([IPC.appearance.now]);
      for (const method of PAGE_METHODS[page]) {
        expect(methods.has(method), `${page}: ${method}`).toBe(true);
        expect(PAGE_GROUPS[page]).toContain(method.split('.')[0]);
        for (const channel of methods.get(method) ?? []) expected.add(channel);
      }
      for (const channel of [...allChannels(), 'placeholder:unlisted', '__proto__', 'toString'])
        expect(ipcChannelAllowed(page, channel), `${page}: ${channel}`).toBe(expected.has(channel));
    }
  });

  it('keeps separate tools off operator commands and unrelated media and streaming mutations', () => {
    expect(ipcChannelAllowed('tools', IPC.tools.command)).toBe(true);
    expect(ipcChannelAllowed('tools', IPC.tools.open)).toBe(false);
    expect(ipcChannelAllowed('index', IPC.tools.open)).toBe(true);
    expect(ipcChannelAllowed('index', IPC.tools.command)).toBe(false);
    // The small New/Edit window (alpha.28 P11) pins nothing and opens no calendar: those channels are gone, and no
    // page may ask for them (alpha.28 security review, tools-page-methods.test.ts).
    for (const page of ['tools', 'index'] as const)
      for (const gone of ['tools:pin-message', 'tools:calendar'])
        expect(ipcChannelAllowed(page, gone), `${page}: ${gone}`).toBe(false);
    for (const channel of [
      IPC.engine.command,
      IPC.media.remove,
      IPC.app.setMode,
      IPC.stream.goLive,
      IPC.playlists.addItems,
      IPC.quickBar.set,
      IPC.access.quit,
    ])
      expect(ipcChannelAllowed('tools', channel), channel).toBe(false);
  });

  it('keeps the Picture in Picture window (alpha.28 P8) to the box: its commands through tools.command, reading the show, the cameras, Media, the remembered place and the mode, and (the P10 join) reading and choosing a layout and asking for the editor; nothing else', () => {
    for (const channel of [
      // The mode, to read alone (alpha.31): Simple Mode's window leaves out what is Pro Mode's. Never to change it, nor
      // Simple Mode's features (below).
      IPC.app.getMode,
      IPC.pip.layouts,
      IPC.pip.chooseLayout,
      IPC.pip.openLayoutEditor,
      IPC.tools.command,
      IPC.engine.subscribe,
      IPC.engine.snapshot,
      IPC.videoInputs.list,
      IPC.library.listMedia,
      IPC.pip.place,
      IPC.app.renderError,
      IPC.appearance.now,
    ])
      expect(ipcChannelAllowed('pip', channel), channel).toBe(true);
    for (const channel of [
      IPC.tools.open,
      IPC.tools.close,
      // Gone with the small New/Edit window (alpha.28 security review, U2): no page's channel now.
      'tools:pin-message',
      'tools:calendar',
      IPC.pip.savePlace,
      // Making, changing and deleting a layout stay the operator window's editor's.
      IPC.pip.saveLayout,
      IPC.pip.removeLayout,
      IPC.engine.command,
      IPC.videoInputs.add,
      IPC.videoInputs.update,
      IPC.videoInputs.remove,
      IPC.videoInputs.choose,
      IPC.videoInputs.askAccess,
      IPC.videoInputs.openSettings,
      IPC.messages.list,
      IPC.messages.create,
      IPC.timers.create,
      IPC.quickBar.view,
      IPC.media.remove,
      IPC.library.importPaths,
      IPC.app.setMode,
      IPC.app.simpleFeatures,
      IPC.app.setSimpleFeature,
      IPC.app.getInfo,
      IPC.manual.read,
      IPC.stream.goLive,
      IPC.access.quit,
    ])
      expect(ipcChannelAllowed('pip', channel), channel).toBe(false);
    // Its bridge is its own groups, method by method: no Messages, Timers or quick bar of the Tools page.
    expect([...PAGE_GROUPS.pip].sort()).toEqual([
      'app',
      'engine',
      'health',
      'library',
      'pip',
      'tools',
      'videoInputs',
    ]);
    expect([...PAGE_METHODS.pip].sort()).toEqual(
      [
        'health.report',
        'app.getMode',
        'app.onModeChanged',
        'app.renderError',
        'engine.onMessage',
        'engine.snapshot',
        'engine.subscribe',
        'library.listMedia',
        'library.onChanged',
        'pip.chooseLayout',
        'pip.layouts',
        'pip.onLayoutsChanged',
        'pip.openLayoutEditor',
        'pip.place',
        'tools.command',
        'tools.onByKeyboard',
        'videoInputs.list',
        'videoInputs.onChanged',
      ].sort(),
    );
    // And the Tools page gains nothing of Picture in Picture's.
    for (const channel of [
      IPC.pip.place,
      IPC.pip.layouts,
      IPC.pip.chooseLayout,
      IPC.pip.openLayoutEditor,
      IPC.videoInputs.list,
      IPC.library.listMedia,
    ])
      expect(ipcChannelAllowed('tools', channel), channel).toBe(false);
  });

  it('keeps quit at the operator and access lock, and every worker at its own service', () => {
    for (const page of Object.keys(PAGE_METHODS) as IpcPage[]) {
      expect(ipcChannelAllowed(page, IPC.access.quit), page).toBe(page === 'index' || page === 'lock');
      expect(ipcChannelAllowed(page, IPC.sharpen.next), page).toBe(page === 'sharpen');
      expect(ipcChannelAllowed(page, IPC.displayCopies.next), page).toBe(page === 'display-copy');
      expect(ipcChannelAllowed(page, IPC.pictures.page), page).toBe(page === 'pdf');
      expect(ipcChannelAllowed(page, IPC.pdfExport.capture), page).toBe(page === 'pdf-export');
      expect(ipcChannelAllowed(page, IPC.accessList.approve), page).toBe(page === 'access-list');
      expect(ipcChannelAllowed(page, IPC.engine.command), page).toBe(page === 'index');
    }
  });

  it('retains drawing, cue acknowledgements, media reports and stream page methods without operator mutations', () => {
    for (const page of ['output', 'stream', 'node'] as const) {
      for (const method of [
        'engine.subscribe',
        'engine.snapshot',
        'engine.videoCueReady',
        'media.looks',
        'media.cannotPlay',
        'media.reportLength',
        'videoInputs.list',
        'videoInputs.report',
      ])
        expect(bridgeMethodAllowed(page, method), `${page}: ${method}`).toBe(true);
      for (const channel of [IPC.media.remove, IPC.media.setPlayback, IPC.app.setMode, IPC.stream.goLive])
        expect(ipcChannelAllowed(page, channel), `${page}: ${channel}`).toBe(false);
    }
    const context = () => undefined;
    const goLive = () => undefined;
    const bridge = bridgeFor({ stream: { goLive, page: { context } } }, 'stream');
    expect(bridge.stream?.page.context).toBe(context);
    expect(bridge.stream).not.toHaveProperty('goLive');
  });

  // And its faults' reports for the log, as the other screens' pages send their render errors (N11).
  it('gives the separate stream sound page its sound contract without picture or operator authority', () => {
    const method = () => undefined;
    const bridge = bridgeFor(
      {
        app: { setMode: method, getMode: method, renderError: method },
        engine: {
          onMessage: method,
          snapshot: method,
          subscribe: method,
          videoCueReady: method,
          command: method,
        },
        media: { reportLength: method, remove: method },
        output: { onGpuRestarted: method, onTestClock: method },
        stream: {
          goLive: method,
          page: {
            context: method,
            onContext: method,
            reportInputs: method,
            testSound: method,
            reportFrames: method,
          },
        },
      },
      'stream-sound',
    );
    expect(bridge).toEqual({
      app: { renderError: method },
      engine: { onMessage: method, snapshot: method, subscribe: method, videoCueReady: method },
      media: { reportLength: method },
      output: { onGpuRestarted: method, onTestClock: method },
      stream: {
        page: { context: method, onContext: method, reportInputs: method, testSound: method },
      },
    });
    expect(PAGE_METHODS).toHaveProperty('stream-sound', [
      'health.report',
      'app.renderError',
      'engine.onMessage',
      'engine.snapshot',
      'engine.subscribe',
      'engine.videoCueReady',
      'media.reportLength',
      'output.onGpuRestarted',
      'output.onTestClock',
      'stream.page.context',
      'stream.page.onContext',
      'stream.page.reportInputs',
      'stream.page.testSound',
    ]);
    const requests = new Set<string>([
      IPC.health.report,
      IPC.app.renderError,
      IPC.appearance.now,
      IPC.engine.snapshot,
      IPC.engine.subscribe,
      IPC.engine.videoCueReady,
      IPC.media.reportLength,
      IPC.stream.pageContext,
      IPC.stream.pageInputs,
      IPC.stream.pageTestSound,
    ]);
    for (const channel of [...allChannels(), 'placeholder:unlisted', '__proto__', 'toString'])
      expect(ipcChannelAllowed('stream-sound', channel), channel).toBe(requests.has(channel));
  });

  // K15: the stream's picture page alone says its warm-up drew whole (Main then lets a hall screen draw at once).
  it('lets only the stream’s picture page say its warm-up drew whole', () => {
    expect(bridgeMethodAllowed('stream', 'stream.page.reportWarmUp')).toBe(true);
    expect(ipcChannelAllowed('stream', IPC.stream.pageWarmUp)).toBe(true);
    for (const page of ['stream-sound', 'output', 'node'] as const) {
      expect(bridgeMethodAllowed(page, 'stream.page.reportWarmUp'), page).toBe(false);
      expect(ipcChannelAllowed(page, IPC.stream.pageWarmUp), page).toBe(false);
    }
  });

  // Show a Window… and Show a Stream Link… were removed after alpha.25 (the owner's items 4 and 5): no channel of
  // theirs is left for Main to answer, and no page, an alpha.25 page included, may call one by its old name.
  it('has no channel or method left of Show a Window… or Show a Stream Link…', () => {
    expect(allChannels().filter((c) => c.startsWith('livewindow:') || c.startsWith('livelink:'))).toEqual([]);
    expect(Object.keys(IPC)).not.toContain('liveWindow');
    expect(Object.keys(IPC)).not.toContain('liveLink');
    for (const groups of Object.values(PAGE_GROUPS)) {
      expect(groups).not.toContain('liveWindow');
      expect(groups).not.toContain('liveLink');
    }
    for (const page of Object.keys(PAGE_METHODS) as IpcPage[]) {
      for (const method of [
        'liveWindow.list',
        'liveWindow.show',
        'liveWindow.ask',
        'liveLink.show',
        'liveLink.join',
      ])
        expect(bridgeMethodAllowed(page, method), `${page}: ${method}`).toBe(false);
      for (const channel of [
        'livewindow:list',
        'livewindow:show',
        'livewindow:ask',
        'livelink:show',
        'livelink:join',
      ])
        expect(ipcChannelAllowed(page, channel), `${page}: ${channel}`).toBe(false);
    }
  });
});

it('lets only the operator open its current Main-owned stream completion, never a screen or editor', () => {
  for (const page of Object.keys(PAGE_METHODS) as IpcPage[]) {
    expect(bridgeMethodAllowed(page, 'stream.openCompletion'), page).toBe(page === 'index');
    expect(ipcChannelAllowed(page, IPC.stream.openCompletion), page).toBe(page === 'index');
  }
});
