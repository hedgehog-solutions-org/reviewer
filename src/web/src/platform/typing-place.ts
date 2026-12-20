const TYPED_INTO = [
  '[contenteditable]:not([contenteditable="false"])',
  'textarea',
  'input:not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"])',
].join(', ');

export const typedField = (): HTMLElement | null => {
  const focused = document.activeElement;

  return focused instanceof HTMLElement && focused.matches(TYPED_INTO) ? focused : null;
};

// WHY: a person typing in a record, or in any field, must not be interrupted by a dialog.
const isTyping = (): boolean => typedField() !== null;

export default isTyping;
