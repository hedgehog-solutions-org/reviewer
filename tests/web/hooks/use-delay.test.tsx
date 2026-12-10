import { act, renderHook } from '@testing-library/preact';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import useDelay, { SHOW_DELAY_MS } from '@hooks/use-delay';

const pass = (ms: number) => act(() => {
  vi.advanceTimersByTime(ms);
});

describe('useDelay', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('is not yet passed when its component comes', () => {
    const { result } = renderHook(() => useDelay());
    expect(result.current).toBe(false);
  });

  it('has passed once the delay is over, and not a moment sooner', () => {
    const { result } = renderHook(() => useDelay());
    pass(SHOW_DELAY_MS - 1);
    expect(result.current).toBe(false);
    pass(1);
    expect(result.current).toBe(true);
  });

  it('waits a time short enough to be felt as at once, and long enough to pass a fast answer by', () => {
    expect(SHOW_DELAY_MS).toBeGreaterThanOrEqual(150);
    expect(SHOW_DELAY_MS).toBeLessThanOrEqual(200);
  });

  it('waits the time it is given', () => {
    const { result } = renderHook(() => useDelay(50));
    pass(49);
    expect(result.current).toBe(false);
    pass(1);
    expect(result.current).toBe(true);
  });

  it('stays passed when its component is drawn again', () => {
    const { result, rerender } = renderHook(() => useDelay());
    pass(SHOW_DELAY_MS);
    rerender();
    expect(result.current).toBe(true);
  });

  it('a component gone before the delay is over is not drawn again', () => {
    const drawn = vi.fn();

    const { unmount } = renderHook(() => {
      drawn();

      return useDelay();
    });

    unmount();
    drawn.mockClear();
    pass(SHOW_DELAY_MS * 2);
    expect(drawn).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });
});
