import { act } from '@testing-library/preact';
import deferred, { type Deferred } from './deferred';

export interface RunningAnimations {
  end(): Promise<void>;
  remove(): void;
}

interface Animated {
  getAnimations?: () => Animation[];
}

// WHY: jsdom runs no animation: here each one asked for runs, as asked, until the test ends it.
const runningAnimations = (runs: (element: Element) => boolean = () => true): RunningAnimations => {
  const running: Deferred<void>[] = [];
  const prototype = Element.prototype as unknown as Animated;

  prototype.getAnimations = function getAnimations(this: Element) {
    if (!runs(this)) {
      return [];
    }

    const finished = deferred<void>();
    running.push(finished);

    return [{ finished: finished.promise } as unknown as Animation];
  };

  return {
    end: () => act(async () => {
      const ending = running.splice(0);
      ending.forEach((finished) => finished.resolve());
      await Promise.all(ending.map((finished) => finished.promise));
    }),
    remove: () => {
      delete prototype.getAnimations;
    },
  };
};

export default runningAnimations;
