import { isValidElement, type ReactElement, type ReactNode } from 'react';
import { expect, it, vi } from 'vitest';
import { MessagesPanel } from './MessagesPanel';

/* Enter in a message's own field shows it once a press, however long it is held (alpha.31). Drawn without a DOM. */
const template = vi.hoisted(() => ({
  id: 'placeholder',
  name: 'Placeholder message',
  template: 'Placeholder {who}',
  fields: {},
}));
const dispatch = vi.hoisted(() => vi.fn(() => Promise.resolve()));
vi.mock('react', async (original) => ({
  ...(await original<object>()),
  // The templates have been read, and the field is filled in.
  useState: (first: unknown) => [first === null ? [template] : { who: 'Placeholder name' }, () => undefined],
  useEffect: () => undefined,
  useRef: (first: unknown) => ({ current: first }),
}));
vi.mock('../ui/structure-motion', () => ({ useListMotion: () => undefined }));
vi.mock('../motion/send-off', () => ({ useFliesUp: () => () => undefined }));
vi.mock('./actions', () => ({ dispatch }));
vi.mock('../engine/engine-store', () => ({ useEngine: () => undefined }));
vi.mock('../quick-bar/quick-bar-store', () => ({
  useQuickBar: (reads: (bar: { pins: readonly [] }) => unknown) => reads({ pins: [] }),
}));
vi.mock('../ui/rows-drawn', () => ({ useRowsDrawn: (_: string, count: number) => count }));
vi.mock('../simple/simple-features-store', () => ({ useOperateOnly: () => true }));

type View = ReactElement<Record<string, unknown>>;
const elements = (node: ReactNode): View[] =>
  Array.isArray(node)
    ? node.flatMap(elements)
    : isValidElement<Record<string, unknown>>(node)
      ? [node, ...elements(node.props['children'] as ReactNode)]
      : [];

it('a held Enter shows a message once', () => {
  const row = elements(MessagesPanel()).find((node) => node.props['t'] === template);
  if (!row) throw new Error('No message');
  const field = elements((row.type as (props: object) => ReactNode)(row.props)).find(
    (node) => node.props['aria-label'] === 'who',
  );
  const enter = field?.props['onKeyDown'] as (event: object) => void;
  for (const repeat of [false, true, true]) enter({ key: 'Enter', repeat });
  expect(dispatch).toHaveBeenCalledOnce();
});
