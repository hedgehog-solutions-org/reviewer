const TYPED_INTO = [
  '[contenteditable]:not([contenteditable="false"])',
  'textarea',
  'input:not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"])',
].join(', ');

// WHY: a person typing in a record, or in any field, must not be interrupted by a dialog.
const isTyping = (): boolean => document.activeElement?.matches(TYPED_INTO) ?? false;

export default isTyping;
