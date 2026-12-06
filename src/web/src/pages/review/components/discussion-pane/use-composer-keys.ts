import type { RefObject } from 'preact';
import { useEffect, useLayoutEffect, useRef } from 'preact/hooks';
import type { Person } from '@typings/discussion';
import ModKey from '@platform/mod-key';
import type { ComposerRegistry } from '../../types/composer-keys';

export interface ComposerState {
  readonly offered: readonly Person[];
  readonly highlighted: number;
  highlight(index: number): void;
  pick(person: Person): void;
  send(): void;
  closePicker(): void;
  onCancel?: (() => void) | undefined;
}

const moved = (state: ComposerState, key: string): number => {
  const size = state.offered.length;
  const step = key === 'ArrowDown' ? 1 : -1;

  return (state.highlighted + step + size) % size;
};

const useComposerKeys = (
  keys: ComposerRegistry,
  areaRef: RefObject<HTMLTextAreaElement | null>,
  state: ComposerState,
): void => {
  const stateRef = useRef(state);

  useLayoutEffect(() => {
    stateRef.current = state;
  });

  useEffect(() => {
    const handler = {
      key: (event: KeyboardEvent): boolean => {
        const now = stateRef.current;
        const picking = now.offered.length > 0;

        if (event.target !== areaRef.current) {
          return false;
        }

        if (picking && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
          event.preventDefault();
          now.highlight(moved(now, event.key));

          return true;
        }

        const person = now.offered[now.highlighted];

        if (person && event.key === 'Enter' && !event.shiftKey) {
          event.preventDefault();
          now.pick(person);

          return true;
        }

        if (event.key === 'Enter' && ModKey.held(event)) {
          event.preventDefault();
          now.send();

          return true;
        }

        return false;
      },
      escape: (): boolean => {
        const now = stateRef.current;

        if (now.offered.length > 0) {
          now.closePicker();

          return true;
        }

        if (!now.onCancel || !areaRef.current?.contains(document.activeElement)) {
          return false;
        }

        now.onCancel();

        return true;
      },
    };

    keys.add(handler);

    return () => {
      keys.delete(handler);
    };
  }, [keys, areaRef]);
};

export default useComposerKeys;
