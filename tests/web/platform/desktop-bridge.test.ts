import {
  describe, expect, it, vi,
} from 'vitest';

import { DesktopBridge, WindowMode, type WindowApi } from '@platform/desktop-bridge';

const FOLDER = '/books';
const DROPPED = '/dropped';
const LINK = 'https://example.org/page';

const windowWith = (api?: Partial<WindowApi>): Window => (
  (api ? { pywebview: { api } } : {}) as unknown as Window
);

describe('DesktopBridge', () => {
  it('outside the desktop window every bridge call does nothing', async () => {
    const host = windowWith();
    const bridge = new DesktopBridge(host);
    expect(bridge.isDesktop).toBe(false);
    expect(await bridge.pickFolder()).toBeNull();
    expect(() => bridge.setWindowMode(WindowMode.Review)).not.toThrow();
    bridge.onCloseRequest(async () => true);
    await expect(host.reviewerRequestClose?.()).resolves.toBeUndefined();
  });

  it('inside the desktop window the folder dialog gives the chosen path', async () => {
    const bridge = new DesktopBridge(windowWith({ pick_folder: async () => FOLDER }));
    expect(bridge.isDesktop).toBe(true);
    expect(await bridge.pickFolder()).toBe(FOLDER);
  });

  it('the window is made small for home and large for review', () => {
    const setMode = vi.fn(async () => {});
    new DesktopBridge(windowWith({ set_mode: setMode })).setWindowMode(WindowMode.Home);
    expect(setMode).toHaveBeenCalledWith('home');
  });

  it('a window that cannot change its size is not an error', () => {
    const setMode = vi.fn(async () => {
      throw new Error('gone');
    });

    const bridge = new DesktopBridge(windowWith({ set_mode: setMode }));
    expect(() => bridge.setWindowMode(WindowMode.Review)).not.toThrow();
  });

  it('the window is told at once that the page heard its close request', async () => {
    const calls: string[] = [];
    let answer: (may: boolean) => void = () => {};

    const host = windowWith({
      close_pending: async () => {
        calls.push('pending');
      },
      close_now: async () => {
        calls.push('now');
      },
    });

    new DesktopBridge(host).onCloseRequest(() => new Promise<boolean>((resolve) => {
      answer = resolve;
    }));

    const closing = host.reviewerRequestClose?.();
    expect(calls).toEqual(['pending']);
    answer(true);
    await closing;
    expect(calls).toEqual(['pending', 'now']);
  });

  it('the window stays open when the page does not allow closing', async () => {
    const closeNow = vi.fn(async () => {});
    const host = windowWith({ close_pending: async () => {}, close_now: closeNow });
    new DesktopBridge(host).onCloseRequest(async () => false);
    await host.reviewerRequestClose?.();
    expect(closeNow).not.toHaveBeenCalled();
  });

  it('inside the desktop window a link is opened by the app, in the browser', () => {
    const openUrl = vi.fn(async () => {});
    new DesktopBridge(windowWith({ open_url: openUrl })).openExternal(LINK);
    expect(openUrl).toHaveBeenCalledWith(LINK);
  });

  it('outside the desktop window a link is opened in a new tab that cannot reach the page', () => {
    const open = vi.fn();
    new DesktopBridge({ open } as unknown as Window).openExternal(LINK);
    expect(open).toHaveBeenCalledWith(LINK, '_blank', 'noopener');
  });

  it('inside the desktop window a restart is asked of the app, which says whether it closes', async () => {
    const restart = vi.fn(async () => true);
    expect(await new DesktopBridge(windowWith({ restart })).restart()).toBe(true);
    expect(restart).toHaveBeenCalledTimes(1);
    const staying = windowWith({ restart: async () => false });
    expect(await new DesktopBridge(staying).restart()).toBe(false);
  });

  it('a restart the app cannot be asked for, or outside the desktop window, does not happen', async () => {
    const failing = windowWith({
      restart: async () => {
        throw new Error('gone');
      },
    });

    expect(await new DesktopBridge(failing).restart()).toBe(false);
    expect(await new DesktopBridge(windowWith()).restart()).toBe(false);
  });

  it('a dropped folder is handed to the page by its path', () => {
    const host = windowWith();
    const open = vi.fn();
    new DesktopBridge(host).onFolderDropped(open);
    host.reviewerDropped?.(DROPPED);
    expect(open).toHaveBeenCalledWith(DROPPED);
  });
});
