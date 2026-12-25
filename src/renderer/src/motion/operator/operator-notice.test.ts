import { describe, expect, it } from 'vitest';
import { operatorNoticeHost } from './operator-notice';

const nativeHost = (attributes: Record<string, string>) => ({
  hasAttribute: (name: string) => Object.hasOwn(attributes, name),
  getAttribute: (name: string) => attributes[name] ?? null,
});

describe('M1-09 native host discovery', () => {
  it('keeps the existing Notice component eligible', () => {
    expect(operatorNoticeHost(nativeHost({ 'data-notice': '', role: 'alert' }))).toBe(true);
  });

  it('includes the real operator notice card', () => {
    expect(operatorNoticeHost(nativeHost({ 'data-notice-card': '', 'data-testid': 'operator-notice' }))).toBe(
      true,
    );
  });

  it('includes the original UndoBar without adding attributes or changing its words', () => {
    expect(operatorNoticeHost(nativeHost({ 'data-testid': 'undo-removal' }))).toBe(true);
  });

  it('does not promote arbitrary status or show readouts to decorative notices', () => {
    expect(operatorNoticeHost(nativeHost({ role: 'status' }))).toBe(false);
    expect(
      operatorNoticeHost(nativeHost({ 'data-notice-card': '', 'data-testid': 'import-notice-stack' })),
    ).toBe(false);
    expect(operatorNoticeHost(nativeHost({ 'data-testid': 'sound-muted-status' }))).toBe(false);
    expect(operatorNoticeHost(nativeHost({ 'data-testid': 'undo-room' }))).toBe(false);
  });
});
