import { render, renderHook } from '@testing-library/preact';
import { render as draw } from 'preact';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';

import { useTimer } from '@hooks/use-timer';

describe('useTimer()', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('runs once after the delay', () => {
    const run = vi.fn();
    const { result } = renderHook(() => useTimer());
    result.current.set(300, run);
    vi.advanceTimersByTime(299);
    expect(run).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('setting again restarts the delay and drops the earlier run', () => {
    const first = vi.fn();
    const second = vi.fn();
    const { result } = renderHook(() => useTimer());
    result.current.set(300, first);
    vi.advanceTimersByTime(200);
    result.current.set(300, second);
    vi.advanceTimersByTime(200);
    expect(first).not.toHaveBeenCalled();
    vi.advanceTimersByTime(100);
    expect(second).toHaveBeenCalledTimes(1);
    expect(first).not.toHaveBeenCalled();
  });

  it('clearing cancels what is waiting', () => {
    const run = vi.fn();
    const { result } = renderHook(() => useTimer());
    result.current.set(300, run);
    result.current.clear();
    vi.advanceTimersByTime(1000);
    expect(run).not.toHaveBeenCalled();
  });

  it('leaving the component cancels what is waiting', () => {
    const run = vi.fn();
    const { result, unmount } = renderHook(() => useTimer());
    result.current.set(300, run);
    unmount();
    vi.advanceTimersByTime(1000);
    expect(run).not.toHaveBeenCalled();
  });

  it('a timer is cancelled the moment its component goes, before the next frame', () => {
    const run = vi.fn();

    const Waiting = () => {
      useTimer().set(5, run);

      return null;
    };

    const { container } = render(<Waiting />);
    draw(null, container);
    vi.advanceTimersByTime(10);
    expect(run).not.toHaveBeenCalled();
  });

  it('a component keeps one timer for its whole life, so a run set earlier can still be cleared', () => {
    const { result, rerender } = renderHook(() => useTimer());
    const first = result.current;
    rerender();
    expect(result.current).toBe(first);
  });
});
