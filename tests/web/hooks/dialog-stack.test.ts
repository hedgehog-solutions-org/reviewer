import {
  describe, expect, it, vi,
} from 'vitest';
import dialogStack, { type StackEntry } from '@hooks/dialog-stack';

const entryOf = (root: HTMLElement | null): StackEntry => ({
  root: () => root,
  cancel: vi.fn(),
  forceCancel: vi.fn(),
  cycle: vi.fn(),
});

describe('dialogStack', () => {
  it('tells who listens of each dialog that joins, with its root', () => {
    const root = document.createElement('div');
    const joined = vi.fn();
    const stopListening = dialogStack.onJoin(joined);
    const leave = dialogStack.join(entryOf(root));
    expect(joined).toHaveBeenCalledWith(root);
    leave();
    stopListening();
  });

  it('tells no one who has stopped listening', () => {
    const joined = vi.fn();
    dialogStack.onJoin(joined)();
    const leave = dialogStack.join(entryOf(null));
    expect(joined).not.toHaveBeenCalled();
    leave();
    expect(dialogStack.anyShown).toBe(false);
  });
});
