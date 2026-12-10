import type { RefObject } from 'preact';
import { useFind } from '@contexts/find';
import Direction from '@domain/direction';
import ModKey from '@platform/mod-key';

interface FindKeys {
  leave(): void;
  onKey(event: KeyboardEvent): void;
  onFieldKey(event: KeyboardEvent): void;
}

interface Needs {
  readonly fieldRef: RefObject<HTMLInputElement | null>;
  readonly cameFromRef: RefObject<Element | null>;
  currentRange(): Range | null;
}

// WHY: Safari sends the Enter that confirms a composition after it ends, marked only by 229.
const IME_KEY_CODE = 229;

const composing = (event: KeyboardEvent): boolean => (
  event.isComposing || event.keyCode === IME_KEY_CODE
);

// WHY: the match found is left selected in its value, to be typed over, as a browser leaves it.
const select = (range: Range): void => {
  const host = range.startContainer instanceof Element
    ? range.startContainer
    : range.startContainer.parentElement;

  host?.closest<HTMLElement>('.value')?.focus({ preventScroll: true });
  const selection = document.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
};

const useFindKeys = ({ fieldRef, cameFromRef, currentRange }: Needs): FindKeys => {
  const { step, close } = useFind();

  const leave = () => {
    const range = currentRange();
    const back = cameFromRef.current;
    close();

    if (range) {
      select(range);
    } else if (back instanceof HTMLElement && back.isConnected) {
      back.focus({ preventScroll: true });
    }
  };

  const stepBy = (event: KeyboardEvent) => {
    event.preventDefault();
    step(event.shiftKey ? Direction.Back : Direction.Forward);
  };

  // WHY: the bar keeps the page's shortcuts out, so its buttons take these keys as its field does.
  const onKey = (event: KeyboardEvent) => {
    if (composing(event)) {
      return;
    }

    if (event.key === 'Escape') {
      event.preventDefault();
      leave();
    } else if (event.code === 'KeyG' && ModKey.own(event)) {
      stepBy(event);
    } else if (event.code === 'KeyF' && ModKey.held(event)) {
      event.preventDefault();
      fieldRef.current?.focus({ preventScroll: true });
      fieldRef.current?.select();
    }
  };

  const onFieldKey = (event: KeyboardEvent) => {
    if (event.key === 'Enter' && !composing(event)) {
      stepBy(event);
    } else {
      onKey(event);
    }
  };

  return { leave, onKey, onFieldKey };
};

export default useFindKeys;
