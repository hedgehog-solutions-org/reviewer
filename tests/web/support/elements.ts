import { waitFor } from '@testing-library/preact';

// WHY: what closes leaves a copy, marked data-closing, as its exit plays; tests mean what is open.
const CLOSING = '[data-closing]';

const counted = (selector: string, count: number) => (
  `${count} element${count === 1 ? '' : 's'} on the page match ${selector}`
);

// WHY: Testing Library finds no element by its class; the page's BEM classes are what tests find.
export const allElements = <E extends Element = HTMLElement>(
  selector: string,
  root: ParentNode = document.body,
): E[] => [...root.querySelectorAll<E>(selector)].filter((element) => !element.closest(CLOSING));

export const queryElement = <E extends Element = HTMLElement>(
  selector: string,
  root: ParentNode = document.body,
): E | null => {
  const found = allElements<E>(selector, root);

  if (found.length > 1) {
    throw new Error(`${counted(selector, found.length)}, where at most one was expected`);
  }

  return found[0] ?? null;
};

export const getElement = <E extends Element = HTMLElement>(
  selector: string,
  root: ParentNode = document.body,
): E => {
  const found = allElements<E>(selector, root);

  if (found.length !== 1 || !found[0]) {
    throw new Error(`${counted(selector, found.length)}, where one was expected`);
  }

  return found[0];
};

export const findElement = <E extends Element = HTMLElement>(
  selector: string,
  root: ParentNode = document.body,
): Promise<E> => waitFor(() => getElement<E>(selector, root));
