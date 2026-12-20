import type { RefObject } from 'preact';
import { useLayoutEffect } from 'preact/hooks';
import type CaretPlace from '@platform/caret-place';
import placeLetters, { type AnchorBox, LettersAnchor } from '../../models/letters-place';

const anchorOf = (button: HTMLElement, place: CaretPlace | null): AnchorBox => {
  if (!place) {
    return button.getBoundingClientRect();
  }

  const caret = place.box();

  return { ...caret, right: caret.left };
};

// WHY: drawn where its size is known, before the page is painted, so it never shows elsewhere.
const useTablePlace = (
  rootRef: RefObject<HTMLElement | null>,
  anchorRef: RefObject<HTMLElement | null>,
  place: CaretPlace | null,
): void => {
  useLayoutEffect(() => {
    const root = rootRef.current;
    const button = anchorRef.current;

    if (!root || !button) {
      return undefined;
    }

    const put = () => {
      const { clientWidth, clientHeight } = document.documentElement;
      const at = place ? LettersAnchor.Caret : LettersAnchor.Button;
      const table = { width: root.offsetWidth, height: root.offsetHeight };
      const viewport = { width: clientWidth, height: clientHeight };
      const { left, top } = placeLetters(anchorOf(button, place), at, table, viewport);
      root.style.left = `${left}px`;
      root.style.top = `${top}px`;
    };

    put();
    window.addEventListener('resize', put);

    return () => window.removeEventListener('resize', put);
  }, [rootRef, anchorRef, place]);
};

export default useTablePlace;
