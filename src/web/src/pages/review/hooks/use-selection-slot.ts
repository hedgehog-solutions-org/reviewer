import { useEffect, useLayoutEffect } from 'preact/hooks';
import { useIssues } from '@contexts/issues';
import { MarkKind, MarkedText } from '@domain/marked-text';
import { caretSlot, markRange } from '@models/issue-slots';
import type {
  MarkRange, Selected, Slot, ValuePlace,
} from '@typings/issue-slots';
import ShownText from '../models/shown-text';
import { offsetIn, selectBetween } from './text-offsets';

const CURRENT = 'mark--current';

interface Read {
  readonly slot: Slot | null;
  readonly selected: Selected | null;
}

const hostOf = (node: Node): Element | null => (
  node instanceof Element ? node : node.parentElement
);

const placeOf = (value: HTMLElement): ValuePlace => ({
  record: Number(value.dataset.record), key: value.dataset.key ?? '',
});

const shownOf = (value: HTMLElement): ShownText => new ShownText(MarkedText.fromDom(value));

const valueAt = (owner: Document, { record, key }: ValuePlace): HTMLElement | null => (
  owner.querySelector<HTMLElement>(`.value[data-record="${record}"][data-key="${key.replace(/["\\]/g, '\\$&')}"]`)
);

// WHY: marks are drawn into a value's own content by drawMarks, outside Preact: found in the DOM.
const spanOf = (value: HTMLElement, shown: ShownText, range: MarkRange): HTMLElement | undefined => Array.from(value.querySelectorAll<HTMLElement>(`.${MarkedText.MARK_CLASS}`))
  .find((span) => {
    const start = offsetIn(value, span, 0);
    const end = start + (span.textContent ?? '').length;

    return shown.toText(start) === range.start && shown.toText(end) === range.end;
  });

const readSelection = (owner: Document): Read => {
  const selection = owner.getSelection();

  if (!selection?.rangeCount) {
    return { slot: null, selected: null };
  }

  const range = selection.getRangeAt(0);
  const host = hostOf(range.startContainer);
  const value = host?.closest<HTMLElement>('.value');

  if (!host || !value) {
    return { slot: null, selected: null };
  }

  const place = placeOf(value);
  const shown = shownOf(value);
  const start = shown.toText(offsetIn(value, range.startContainer, range.startOffset));
  const inValue = value.contains(range.endContainer);
  const end = inValue ? shown.toText(offsetIn(value, range.endContainer, range.endOffset)) : start;
  const span = host.closest(`.${MarkedText.MARK_CLASS}`);
  const spanStart = span ? shown.toText(offsetIn(value, span, 0)) : null;
  const slot = caretSlot(place, shown.text, start, spanStart, end);

  // WHY: a selection inside a mark, or reaching out of the value, has nothing to mark.
  if (hostOf(range.commonAncestorContainer) !== value) {
    return { slot, selected: null };
  }

  return { slot, selected: { ...place, start, end } };
};

const useSelectionSlot = (): void => {
  const {
    follow, recount, recountValue, request, currentMark,
  } = useIssues();

  useEffect(() => {
    const read = () => {
      const { slot, selected } = readSelection(document);
      follow(slot, selected);
    };

    const typed = (event: Event) => {
      const target = event.target instanceof Element ? event.target : null;

      // WHY: what is typed in a pane with keys of its own (the find bar) changes no value.
      if (target?.closest('[data-own-keys]')) {
        return;
      }

      const value = target?.closest<HTMLElement>('.value') ?? null;

      if (value) {
        recountValue(placeOf(value), shownOf(value).text);
      } else {
        recount();
      }

      read();
    };

    document.addEventListener('selectionchange', read);
    document.addEventListener('input', typed);
    // WHY: a value left may have been put back (Escape): count again.
    document.addEventListener('focusout', recount);

    return () => {
      document.removeEventListener('selectionchange', read);
      document.removeEventListener('input', typed);
      document.removeEventListener('focusout', recount);
    };
  }, [follow, recount, recountValue]);

  useLayoutEffect(() => {
    if (!request) {
      return;
    }

    const value = valueAt(document, request.slot);

    if (!request.caret) {
      value?.closest('.record')?.scrollIntoView({ block: 'start' });

      return;
    }

    if (!value) {
      return;
    }

    const shown = shownOf(value);
    const range = markRange(shown.text, request.slot.idx);

    if (!range) {
      return;
    }

    (spanOf(value, shown, range) ?? value).scrollIntoView({ block: 'center', behavior: 'smooth' });
    const end = shown.toDom(range.end);
    value.focus({ preventScroll: true });
    // WHY: typing replaces [unreadable]; other marks get the caret at their end.
    selectBetween(value, range.kind === MarkKind.Unreadable ? shown.toDom(range.start) : end, end);
  }, [request]);

  useLayoutEffect(() => {
    const value = currentMark && valueAt(document, currentMark);
    const shown = value ? shownOf(value) : null;
    const range = shown && currentMark ? markRange(shown.text, currentMark.idx) : null;
    const mark = value && shown && range ? spanOf(value, shown, range) : undefined;

    document.querySelectorAll(`.${CURRENT}`).forEach((element) => {
      if (element !== mark) {
        element.classList.remove(CURRENT);
      }
    });

    mark?.classList.add(CURRENT);
  });
};

export default useSelectionSlot;
