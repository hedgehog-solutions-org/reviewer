import { useLayoutEffect } from 'preact/hooks';
import LetterSets from '@models/letters/letter-sets';
import { typeText } from '@platform/caret-place';
import composing from '@platform/composing';

// WHY: AltGr is Ctrl+Alt to a browser on Windows, and types the layout's own characters there.
const letterChord = (event: KeyboardEvent): boolean => (
  event.ctrlKey && event.altKey && !event.metaKey
  && !event.getModifierState('AltGraph') && !composing(event)
);

const onKey = (event: KeyboardEvent): void => {
  if (!letterChord(event)) {
    return;
  }

  const letter = LetterSets.letterOf(LetterSets.EARLY_CYRILLIC, event.code, event.shiftKey);

  if (letter && typeText(letter)) {
    event.preventDefault();
    event.stopPropagation();
  }
};

// WHY: heard from the app's start, before the dialogs' own listener: a dialog's field takes them.
const useLetterKeys = (): void => {
  useLayoutEffect(() => {
    window.addEventListener('keydown', onKey, true);

    return () => window.removeEventListener('keydown', onKey, true);
  }, []);
};

export default useLetterKeys;
