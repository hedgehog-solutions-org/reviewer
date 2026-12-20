import type { RefObject } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import { useLetters } from '@contexts/letters';
import dialogStack from '@hooks/dialog-stack';
import LetterSets, { type LetterSet } from '@models/letters/letter-sets';
import composing from '@platform/composing';
import ModKey from '@platform/mod-key';
import { FOCUSABLE, cycleFocus } from '@components/dialog/focus-cycle';

interface TableKeys {
  readonly capitals: boolean;
}

const KEY = '.letters__key';
const PICKS: ReadonlySet<string> = new Set(['Enter', ' ']);
// WHY: a press there takes the focus itself: the place given back must not take it from it.
const TAKES_FOCUS = `${FOCUSABLE}, [contenteditable]:not([contenteditable="false"])`;

const focusedCode = (): string | null => (
  document.activeElement?.closest<HTMLElement>(KEY)?.dataset.code ?? null
);

const useTableKeys = (
  rootRef: RefObject<HTMLElement | null>,
  anchorRef: RefObject<HTMLElement | null>,
  set: LetterSet,
): TableKeys => {
  const letters = useLetters();
  const lettersRef = useRef(letters);
  const [capitals, setCapitals] = useState(false);

  useLayoutEffect(() => {
    lettersRef.current = letters;
  });

  useLayoutEffect(() => {
    const root = rootRef.current;
    const anchor = anchorRef.current;

    if (!root) {
      return undefined;
    }

    const { place } = lettersRef.current;
    const hide = () => lettersRef.current.hide();
    const lift = (event: KeyboardEvent) => setCapitals(event.shiftKey);
    const away = () => setCapitals(false);

    const key = (event: KeyboardEvent) => {
      setCapitals(event.shiftKey);

      if (composing(event)) {
        return;
      }

      if (event.code === 'KeyL' && ModKey.held(event)) {
        event.preventDefault();
        hide();

        return;
      }

      if (event.ctrlKey || event.metaKey || event.altKey) {
        return;
      }

      const at = focusedCode();
      const chosen = PICKS.has(event.key) && at ? at : event.code;
      const letter = LetterSets.letterOf(set, chosen, event.shiftKey);
      const next = at && !letter ? LetterSets.step(set, at, event.key) : null;

      if (letter) {
        event.preventDefault();
        lettersRef.current.pick(letter);
      } else if (next) {
        event.preventDefault();
        root.querySelector<HTMLElement>(`${KEY}[data-code="${next}"]`)?.focus({ preventScroll: true });
      }
    };

    // WHY: a press on the button is the button's own: it closes the table by its click.
    const pressed = (event: MouseEvent) => {
      const { target } = event;

      if (!(target instanceof Element) || root.contains(target) || anchor?.contains(target)) {
        return;
      }

      hide();

      if (!target.closest(TAKES_FOCUS)) {
        event.preventDefault();
      }
    };

    // WHY: a press on the table itself must not take the focus from its keys: they hear the keys.
    const held = (event: MouseEvent) => event.preventDefault();

    root.querySelector<HTMLElement>(KEY)?.focus({ preventScroll: true });
    root.addEventListener('mousedown', held);

    const leave = dialogStack.join({
      root: () => rootRef.current,
      cancel: hide,
      forceCancel: hide,
      cycle: (event) => cycleFocus(root, event),
      key,
    });

    document.addEventListener('mousedown', pressed, true);
    window.addEventListener('keyup', lift, true);
    window.addEventListener('blur', away);

    return () => {
      // WHY: closed with no letter typed, the focus goes back where it was, or to the button.
      if (root.contains(document.activeElement)) {
        if (place?.kept) {
          place.restore();
        } else {
          anchor?.focus({ preventScroll: true });
        }
      }

      leave();
      root.removeEventListener('mousedown', held);
      document.removeEventListener('mousedown', pressed, true);
      window.removeEventListener('keyup', lift, true);
      window.removeEventListener('blur', away);
    };
  }, [rootRef, anchorRef, set]);

  return { capitals };
};

export default useTableKeys;
