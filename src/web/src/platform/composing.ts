// WHY: Safari sends the key that ends a composition after it ends, marked only by 229.
const IME_KEY_CODE = 229;

const composing = (event: KeyboardEvent): boolean => (
  event.isComposing || event.keyCode === IME_KEY_CODE
);

export default composing;
