import type { RefObject } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { useEditing } from '@contexts/editing';
import FieldHandle, { type FieldPlace } from './field-handle';

type Listener = (event: Event) => void;

// WHY: Safari sends the Enter that confirms a composition after it ends, marked only by 229.
const IME_KEY_CODE = 229;

const composing = (event: KeyboardEvent): boolean => (
  event.isComposing || event.keyCode === IME_KEY_CODE
);

const endOnKey = (event: KeyboardEvent, element: HTMLElement, handle: FieldHandle): void => {
  if (composing(event)) {
    return;
  }

  if (event.key === 'Enter' && !event.altKey) {
    event.preventDefault();
    element.blur();
  } else if (event.key === 'Escape') {
    event.preventDefault();
    handle.revert();
    element.blur();
  }
};

const pastePlain = (event: ClipboardEvent, element: HTMLElement): void => {
  event.preventDefault();
  const text = (event.clipboardData?.getData('text/plain') ?? '').replace(/\s+/g, ' ');
  // WHY: the browser's own insertion keeps its undo history and the caret where it belongs.
  element.ownerDocument.execCommand('insertText', false, text);
};

const useValueHandle = (
  ref: RefObject<HTMLElement | null>,
  place: FieldPlace,
): { readonly locked: boolean } => {
  const {
    register, left, locked, typed,
  } = useEditing();

  const placeRef = useRef<FieldPlace>(place);
  const lockedRef = useRef(locked);
  const leftRef = useRef(left);
  const typedRef = useRef(typed);

  useLayoutEffect(() => {
    placeRef.current = place;
    lockedRef.current = locked;
    leftRef.current = left;
    typedRef.current = typed;
  });

  useLayoutEffect(() => {
    const element = ref.current;

    if (!element) {
      return undefined;
    }

    const handle = new FieldHandle(element, placeRef);

    const held = (event: Event): boolean => {
      if (!lockedRef.current) {
        return false;
      }

      event.preventDefault();
      event.stopPropagation();

      return true;
    };

    const listeners: readonly (readonly [string, Listener])[] = [
      ['focusout', (event) => {
        const to = (event as FocusEvent).relatedTarget;
        leftRef.current(handle, to instanceof Element ? to : null);
      }],
      ['input', () => typedRef.current()],
      ['keydown', (event) => endOnKey(event as KeyboardEvent, element, handle)],
      ['beforeinput', (event) => {
        if (!held(event) && (event as InputEvent).inputType.startsWith('format')) {
          event.preventDefault();
        }
      }],
      ['paste', (event) => {
        if (!held(event)) {
          pastePlain(event as ClipboardEvent, element);
        }
      }],
      ['drop', (event) => {
        if (!held(event)) {
          event.preventDefault();
        }
      }],
      ['cut', held],
    ];

    listeners.forEach(([type, listener]) => element.addEventListener(type, listener));
    const unregister = register(handle);

    return () => {
      unregister();
      listeners.forEach(([type, listener]) => element.removeEventListener(type, listener));
    };
  }, [ref, register]);

  return { locked };
};

export default useValueHandle;
