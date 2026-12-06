import '@testing-library/jest-dom/vitest';
import { act, cleanup } from '@testing-library/preact';
import {
  afterEach, beforeEach, expect, vi,
} from 'vitest';

const NoResizeObserver = function NoResizeObserver(): ResizeObserver {
  return { observe() {}, unobserve() {}, disconnect() {} };
};

// WHY: jsdom has no ResizeObserver; the page only needs one to exist there.
globalThis.ResizeObserver ??= NoResizeObserver as unknown as typeof ResizeObserver;

const { error } = console;
const unexpected: unknown[][] = [];

beforeEach(() => {
  unexpected.length = 0;

  // WHY: a bug reported by accident fails its test; a test that provokes one spies on it.
  // eslint-disable-next-line no-console
  console.error = (...args: unknown[]) => {
    unexpected.push(args);
    error(...args);
  };
});

afterEach(() => {
  // WHY: Preact runs an effect's cleanup a frame after unmounting; act runs it while jsdom lives.
  act(() => {
    cleanup();
  });

  vi.restoreAllMocks();
  // eslint-disable-next-line no-console
  console.error = error;
  const root = document.documentElement;
  root.removeAttribute('data-theme');
  root.removeAttribute('lang');
  document.title = '';
  const leaked = [...document.body.querySelectorAll('.dialog')];
  // WHY: a dialog left behind would fail every later test of the file too.
  leaked.forEach((dialog) => dialog.remove());
  expect(leaked, 'a dialog was left on the page').toEqual([]);
  expect(unexpected, 'console.error was called without a spy').toEqual([]);
});
