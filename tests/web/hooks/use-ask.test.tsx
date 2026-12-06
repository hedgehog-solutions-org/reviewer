import { renderHook, act } from '@testing-library/preact';
import { describe, expect, it } from 'vitest';
import useAsk from '@hooks/use-ask';

describe('useAsk', () => {
  it('ask resolves once with the answer', async () => {
    const { result } = renderHook(() => useAsk<string>('cancelled'));
    let asked!: Promise<string>;

    act(() => {
      asked = result.current.ask();
    });

    expect(result.current.shown).toBe(true);
    act(() => result.current.answer('yes'));
    act(() => result.current.answer('no'));
    await expect(asked).resolves.toBe('yes');
    expect(result.current.shown).toBe(false);
  });

  it('asking while it is shown throws', () => {
    const { result } = renderHook(() => useAsk<string>('cancelled'));

    act(() => {
      result.current.ask();
    });

    expect(() => result.current.ask()).toThrow('the dialog is already open');
  });

  it('can be asked again after it was answered', async () => {
    const { result } = renderHook(() => useAsk<string>('cancelled'));

    act(() => {
      result.current.ask();
    });

    act(() => result.current.answer('one'));
    let second!: Promise<string>;

    act(() => {
      second = result.current.ask();
    });

    act(() => result.current.answer('two'));
    await expect(second).resolves.toBe('two');
  });

  it('resolves as cancelled when the asking component goes while it is shown', async () => {
    const { result, unmount } = renderHook(() => useAsk<string>('cancelled'));
    let asked!: Promise<string>;

    act(() => {
      asked = result.current.ask();
    });

    unmount();
    await expect(asked).resolves.toBe('cancelled');
  });
});
