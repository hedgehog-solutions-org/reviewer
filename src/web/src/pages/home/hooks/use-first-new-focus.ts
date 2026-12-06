import type { RefObject } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';

const useFirstNewFocus = (
  listRef: RefObject<HTMLElement | null>,
  keys: readonly string[],
  wanted: () => boolean,
): void => {
  const beforeRef = useRef<readonly string[]>(keys);
  const signature = keys.join('\n');
  const wantedRef = useRef(wanted);

  useLayoutEffect(() => {
    wantedRef.current = wanted;
  });

  useLayoutEffect(() => {
    const before = new Set(beforeRef.current);
    beforeRef.current = signature ? signature.split('\n') : [];

    if (!wantedRef.current()) {
      return;
    }

    const first = beforeRef.current.findIndex((key) => !before.has(key));

    if (first < 0) {
      return;
    }

    // WHY: Download buttons come from two kinds of result rows; the new one is found by its place.
    listRef.current?.querySelectorAll<HTMLButtonElement>('.browse__download')[first]?.focus();
  }, [listRef, signature]);
};

export default useFirstNewFocus;
