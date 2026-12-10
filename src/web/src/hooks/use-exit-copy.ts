import type { RefObject } from 'preact';
import { useLayoutEffect } from 'preact/hooks';
import whenSettled from './when-settled';

const CLOSING = 'data-closing';

const withinOf = (root: Element): Element[] => [root, ...root.querySelectorAll('*')];

// WHY: a copy starts unscrolled and with each choice at its first option; it must look the same.
const lookAlike = (element: Element, copy: Element): void => {
  const copies = withinOf(copy);

  withinOf(element).forEach((source, index) => {
    const target = copies[index];

    if (!target) {
      return;
    }

    if (source.scrollTop !== 0 || source.scrollLeft !== 0) {
      target.scrollTop = source.scrollTop;
      target.scrollLeft = source.scrollLeft;
    }

    if (source instanceof HTMLSelectElement && target instanceof HTMLSelectElement) {
      target.selectedIndex = source.selectedIndex;
    }
  });
};

// WHY: what closes unmounts at once, its state gone; a copy nothing can reach plays its exit.
export const leaveExitCopy = (element: HTMLElement): void => {
  if (typeof element.getAnimations !== 'function' || !element.isConnected) {
    return;
  }

  const copy = element.cloneNode(true) as HTMLElement;
  copy.setAttribute(CLOSING, '');
  copy.setAttribute('aria-hidden', 'true');
  copy.setAttribute('inert', '');
  // WHY: a screen reader that misses aria-hidden would still take the copy for the open dialog.
  copy.removeAttribute('role');
  copy.removeAttribute('aria-modal');

  // WHY: a radio of the copy shares its group with the same radio reopened, and unchecks it.
  withinOf(copy).forEach((part) => {
    part.removeAttribute('id');
    part.removeAttribute('name');
  });

  element.after(copy);
  lookAlike(element, copy);
  whenSettled(copy, () => copy.remove());
};

const useExitCopy = (ref: RefObject<HTMLElement | null>): void => {
  useLayoutEffect(() => {
    const element = ref.current;

    return () => {
      if (element) {
        leaveExitCopy(element);
      }
    };
  }, [ref]);
};

export default useExitCopy;
