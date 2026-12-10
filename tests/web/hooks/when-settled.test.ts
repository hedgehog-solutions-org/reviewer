import {
  afterEach, beforeEach, describe, expect, it, vi,
} from 'vitest';
import whenSettled, { SETTLE_LIMIT_MS } from '@hooks/when-settled';
import deferred from '../support/deferred';

const elementWith = (...animations: Partial<Animation>[]): Element => {
  const element = document.createElement('div');
  Object.assign(element, { getAnimations: () => animations });

  return element;
};

const turn = async (): Promise<void> => {
  await Promise.resolve();
  await Promise.resolve();
};

describe('whenSettled()', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('is done at once where animations cannot be asked for, as in jsdom', () => {
    const done = vi.fn();
    whenSettled(document.createElement('div'), done);
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('is done at once when nothing is animated, as with reduced motion', () => {
    const done = vi.fn();
    whenSettled(elementWith(), done);
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('is done at once when there is no element', () => {
    const done = vi.fn();
    whenSettled(null, done);
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('waits until every animation of the element has ended', async () => {
    const [fade, slide] = [deferred<Animation>(), deferred<Animation>()];
    const done = vi.fn();
    whenSettled(elementWith({ finished: fade.promise }, { finished: slide.promise }), done);
    fade.resolve({} as Animation);
    await turn();
    expect(done).not.toHaveBeenCalled();
    slide.resolve({} as Animation);
    await turn();
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('an animation cancelled halfway ends the wait as one that finished does', async () => {
    const done = vi.fn();
    whenSettled(elementWith({ finished: Promise.reject(new Error('cancelled')) }), done);
    await turn();
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('is done by the limit when an animation never ends', () => {
    const done = vi.fn();
    whenSettled(elementWith({ finished: new Promise<Animation>(() => {}) }), done);
    vi.advanceTimersByTime(SETTLE_LIMIT_MS - 1);
    expect(done).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('is done once, though the animation ends and the limit passes', async () => {
    const fade = deferred<Animation>();
    const done = vi.fn();
    whenSettled(elementWith({ finished: fade.promise }), done);
    fade.resolve({} as Animation);
    await turn();
    vi.advanceTimersByTime(SETTLE_LIMIT_MS);
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('stopped, it is never done', async () => {
    const fade = deferred<Animation>();
    const done = vi.fn();
    const stop = whenSettled(elementWith({ finished: fade.promise }), done);
    stop();
    fade.resolve({} as Animation);
    await turn();
    vi.advanceTimersByTime(SETTLE_LIMIT_MS);
    expect(done).not.toHaveBeenCalled();
  });
});
