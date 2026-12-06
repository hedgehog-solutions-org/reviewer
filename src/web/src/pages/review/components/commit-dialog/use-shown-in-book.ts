import { useLayoutEffect } from 'preact/hooks';
import { useCommit } from '@contexts/commit';

const quoted = (value: string) => value.replace(/["\\]/g, '\\$&');

const useShownInBook = (): void => {
  const { shownInBook } = useCommit();

  useLayoutEffect(() => {
    if (!shownInBook) {
      return;
    }

    const { part, record, editing } = shownInBook;

    // WHY: the item is drawn by the transcript, a tree beside the dialog that it holds no ref into.
    if (part !== null) {
      document.querySelector(`.part[data-part="${quoted(part)}"] .part__head`)
        ?.scrollIntoView({ block: 'start' });

      return;
    }

    if (!editing || record === null) {
      return;
    }

    document.querySelector<HTMLElement>(`.record[data-record="${record}"] .record__line .value`)
      ?.focus();
  }, [shownInBook]);
};

export default useShownInBook;
