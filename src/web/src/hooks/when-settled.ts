export const SETTLE_LIMIT_MS = 1000;

// WHY: jsdom, and a web view without Web Animations, has nothing to wait for.
const animationsOf = (element: Element): Animation[] => (
  typeof element.getAnimations === 'function' ? element.getAnimations() : []
);

// WHY: what leaves the page goes when its own animations end: at once if none run, or by the limit.
const whenSettled = (element: Element | null, done: () => void): (() => void) => {
  const animations = element ? animationsOf(element) : [];

  if (animations.length === 0) {
    done();

    return () => {};
  }

  let waiting = true;
  let limit = 0;

  const stop = () => {
    waiting = false;
    window.clearTimeout(limit);
  };

  const finish = () => {
    if (waiting) {
      stop();
      done();
    }
  };

  limit = window.setTimeout(finish, SETTLE_LIMIT_MS);
  // WHY: an animation cancelled halfway rejects; the wait ends all the same.
  Promise.allSettled(animations.map((animation) => animation.finished)).then(finish, finish);

  return stop;
};

export default whenSettled;
