import { act, render } from '@testing-library/preact';
import { render as draw } from 'preact';
import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import type { SyncView } from '@typings/sync';
import useWatch from '@contexts/sync/use-watch';
import { LOCAL, linked } from '../../support/sync-views';

const MINUTE = 60_000;

interface Props {
  readonly view: SyncView | null;
  readonly opened: number;
  ask(): Promise<void>;
  busy(): boolean;
}

const Watch = ({
  view, opened, ask: asked, busy,
}: Props) => {
  useWatch({
    view, opened, ask: asked, busy,
  });

  return null;
};

const state = { busy: false };
let ask = vi.fn(async () => {});

const watch = (view: SyncView | null = linked(), opened = 1) => {
  const shown = render(<Watch view={view} opened={opened} ask={ask} busy={() => state.busy} />);

  return {
    ...shown,
    again: (next: SyncView | null, openedNow = opened) => shown.rerender(
      <Watch view={next} opened={openedNow} ask={ask} busy={() => state.busy} />,
    ),
  };
};

const pass = (ms: number) => act(async () => {
  await vi.advanceTimersByTimeAsync(ms);
});

const comeBack = () => act(async () => {
  window.dispatchEvent(new Event('focus'));
});

describe('the watch on the open book\'s repository', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    ask = vi.fn(async () => {});
    state.busy = false;
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('the repository is asked by itself every few minutes', async () => {
    watch();
    await pass(5 * MINUTE);
    expect(ask).toHaveBeenCalledTimes(1);
    await pass(5 * MINUTE);
    expect(ask).toHaveBeenCalledTimes(2);
  });

  it('the repository is not asked again before a few minutes since the book was opened', async () => {
    watch();
    await pass(4 * MINUTE);
    expect(ask).not.toHaveBeenCalled();
  });

  it('a local book is never asked of a repository while it is watched', async () => {
    watch(LOCAL);
    await pass(20 * MINUTE);
    await comeBack();
    expect(ask).not.toHaveBeenCalled();
  });

  it('a book its repository removed is not asked of it while it is watched', async () => {
    watch(linked({ bookRemoved: { note: null } }));
    await pass(20 * MINUTE);
    expect(ask).not.toHaveBeenCalled();
  });

  it('a link that only a signed-in pull can bring up to date is not asked of the repository while it is watched', async () => {
    watch(linked({ rebaseNeedsSignIn: true }));
    await pass(20 * MINUTE);
    expect(ask).not.toHaveBeenCalled();
  });

  it('the repository is left alone while an action runs or a dialog is open, and asked after', async () => {
    watch();
    state.busy = true;
    await pass(5 * MINUTE);
    expect(ask).not.toHaveBeenCalled();
    state.busy = false;
    await pass(5 * MINUTE);
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('the repository is not asked while the page is hidden', async () => {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    watch();
    await pass(20 * MINUTE);
    expect(ask).not.toHaveBeenCalled();
  });

  it('coming back to the window after a while asks the repository at once', async () => {
    watch();
    await pass(2 * MINUTE);
    await comeBack();
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('the page shown again after a while asks the repository at once', async () => {
    watch();
    await pass(2 * MINUTE);

    await act(async () => {
      document.dispatchEvent(new Event('visibilitychange'));
    });

    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('coming back to the window a moment after opening the book does not ask', async () => {
    watch();
    await pass(30_000);
    await comeBack();
    expect(ask).not.toHaveBeenCalled();
  });

  it('a check under way is never asked a second time', async () => {
    ask = vi.fn(() => new Promise<void>(() => {}));
    watch();
    await pass(5 * MINUTE);
    await pass(5 * MINUTE);
    await comeBack();
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('a book opened again starts the wait anew', async () => {
    const { again } = watch();
    await pass(4 * MINUTE);
    again(linked(), 2);
    await pass(2 * MINUTE);
    expect(ask).not.toHaveBeenCalled();
    await pass(3 * MINUTE);
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it('the watch stops when the open book is no longer of a repository', async () => {
    const { again } = watch();
    again(LOCAL);
    await pass(20 * MINUTE);
    await comeBack();
    expect(ask).not.toHaveBeenCalled();
  });

  it('coming back to the window the moment the review page goes asks nothing', async () => {
    const { container } = watch();
    await pass(2 * MINUTE);
    draw(null, container);
    window.dispatchEvent(new Event('focus'));
    expect(ask).not.toHaveBeenCalled();
  });

  it('the watch stops when the review page goes', async () => {
    const { unmount } = watch();
    unmount();
    await pass(20 * MINUTE);
    await comeBack();
    expect(ask).not.toHaveBeenCalled();
  });
});
