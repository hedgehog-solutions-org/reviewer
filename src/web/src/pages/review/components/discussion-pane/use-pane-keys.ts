import type { RefObject } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';
import type { ComposerRegistry } from '../../types/composer-keys';

const usePaneKeys = (
  paneRef: RefObject<HTMLElement | null>,
  keys: ComposerRegistry,
  close: () => void,
): void => {
  const closeRef = useRef(close);

  useLayoutEffect(() => {
    closeRef.current = close;
  });

  useLayoutEffect(() => {
    const pane = paneRef.current;

    const listen = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') {
        [...keys].some((handler) => handler.key(event));

        return;
      }

      event.preventDefault();

      if (![...keys].some((handler) => handler.escape())) {
        closeRef.current();
      }
    };

    // WHY: the role is "region", which the lint rules do not let take a key handler as a prop.
    pane?.addEventListener('keydown', listen);

    return () => pane?.removeEventListener('keydown', listen);
  }, [paneRef, keys]);
};

export default usePaneKeys;
