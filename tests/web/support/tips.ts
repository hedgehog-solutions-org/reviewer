import { type Matcher, buildQueries, queryAllByAttribute } from '@testing-library/preact';
import { TIP_ATTRIBUTE } from '@components/tooltip/tip';

const allByTip = (container: HTMLElement, text: Matcher) => (
  queryAllByAttribute(TIP_ATTRIBUTE, container, text)
);

const [queryBy, getAllBy, getBy] = buildQueries(
  allByTip,
  (_, text) => `Found more than one element with the tip ${String(text)}`,
  (_, text) => `Found no element with the tip ${String(text)}`,
);

// WHY: as screen's own queries, over the whole page, so a tip inside a dialog is found too.
export const getByTip = (text: Matcher): HTMLElement => getBy(document.body, text);

export const getAllByTip = (text: Matcher): HTMLElement[] => getAllBy(document.body, text);

export const queryByTip = (text: Matcher): HTMLElement | null => queryBy(document.body, text);

export const tipOf = (element: Element | null): string | null => (
  element?.getAttribute(TIP_ATTRIBUTE) ?? null
);
