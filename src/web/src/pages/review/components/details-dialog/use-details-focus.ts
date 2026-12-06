import { type RefObject } from 'preact';
import { useLayoutEffect, useRef } from 'preact/hooks';
import { DetailsFocus } from '@contexts/details';
import type { DetailsForm } from '@typings/details-context';

// WHY: the field a problem or a step names is one of many the form's sections draw; found by class.
const INVALID = '.details__field--invalid, .details__author--invalid, .details__part--invalid';
const CONTROL = 'input:not([hidden]):not([readonly]), textarea, select';

const focusable = (element: Element | null | undefined): HTMLElement | null => (
  element instanceof HTMLElement && element.isConnected && !element.matches(':disabled')
    ? element : null
);

const focusProblem = (box: HTMLElement) => {
  const input = box.querySelector(INVALID)?.querySelector<HTMLElement>(CONTROL);

  if (input) {
    input.focus();
    input.scrollIntoView({ block: 'nearest' });
  } else {
    box.querySelector('.details__top')?.scrollIntoView({ block: 'nearest' });
  }
};

const SELECTORS: Readonly<Partial<Record<DetailsFocus, (author: number) => string>>> = {
  [DetailsFocus.Title]: () => '[data-field="title"] .details__input',
  [DetailsFocus.Reload]: () => '.details__reload',
  [DetailsFocus.Keep]: () => '.details__keep',
  [DetailsFocus.AddAuthor]: () => '.details__add-author',
  [DetailsFocus.NewAuthor]: (author) => `[data-author="${author}"] .details__input`,
  [DetailsFocus.MovedAuthor]: (author) => `[data-author="${author}"] .details__author-button:not([hidden])`,
  [DetailsFocus.OtherLicense]: () => '.details__input--license',
};

const useDetailsFocus = (form: DetailsForm, boxRef: RefObject<HTMLElement | null>) => {
  const askedFromRef = useRef<HTMLElement | null>(null);
  const savingFromRef = useRef<HTMLElement | null>(null);
  const { saving, focus } = form;

  // WHY: what was focused when Save was pressed has the focus again once the answer is in.
  useLayoutEffect(() => {
    if (saving) {
      savingFromRef.current = focusable(document.activeElement);
    } else {
      focusable(savingFromRef.current)?.focus();
    }
  }, [saving]);

  useLayoutEffect(() => {
    const box = boxRef.current?.closest('form');

    if (!box || focus.tick === 0) {
      return;
    }

    const { target, author } = focus;

    if (target === DetailsFocus.Keep) {
      const from = document.activeElement;
      askedFromRef.current = from instanceof HTMLElement && box.contains(from) ? from : null;
    }

    if (target === DetailsFocus.Problem) {
      focusProblem(box);
    } else if (target === DetailsFocus.Back) {
      (focusable(askedFromRef.current) ?? box.querySelector<HTMLElement>('.details__save'))?.focus();
      askedFromRef.current = null;
    } else {
      const selector = SELECTORS[target]?.(author);

      if (selector) {
        box.querySelector<HTMLElement>(selector)?.focus();
      }
    }
  }, [focus, boxRef]);
};

export default useDetailsFocus;
