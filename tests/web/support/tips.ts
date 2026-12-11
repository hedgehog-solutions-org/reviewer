import { TIP_ATTRIBUTE } from '@components/tooltip/tip';

// WHY: an element is found by its BEM class; the words of its tip are compared with t(key).
const tipOf = (element: Element | null): string | null => (
  element?.getAttribute(TIP_ATTRIBUTE) ?? null
);

export default tipOf;
