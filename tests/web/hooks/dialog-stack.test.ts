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

  describe('opening only when no dialog is shown', () => {
    it('two openings in one turn open one dialog: the first holds its place until it joins', () => {
      const first = vi.fn();
      const second = vi.fn();
      expect(dialogStack.openIfFree(first)).toBe(true);
      expect(dialogStack.openIfFree(second)).toBe(false);
      expect(first).toHaveBeenCalledTimes(1);
      expect(second).not.toHaveBeenCalled();
      const leave = dialogStack.join(entryOf(null));
      expect(dialogStack.openIfFree(second)).toBe(false);
      leave();
      expect(dialogStack.openIfFree(second)).toBe(true);
      dialogStack.join(entryOf(null))();
    });

    it('nothing opens over a dialog that is shown', () => {
      const leave = dialogStack.join(entryOf(null));
      const open = vi.fn();
      expect(dialogStack.openIfFree(open)).toBe(false);
      expect(open).not.toHaveBeenCalled();
      leave();
    });

    it('an opening that drew no dialog keeps the others out only for a moment', () => {
      vi.useFakeTimers();
      expect(dialogStack.openIfFree(() => {})).toBe(true);
      expect(dialogStack.anyShown).toBe(true);
      vi.advanceTimersByTime(1000);
      expect(dialogStack.anyShown).toBe(false);
      vi.useRealTimers();
    });
  });
});
