import type { RefObject } from 'preact';
import { useBookLog } from '@contexts/book-log';
import BookLogModel from '@models/history/book-log-model';
import type { ShownList } from './shown-list';

const useLogKeys = (
  shown: ShownList,
  listRef: RefObject<HTMLUListElement | null>,
): (event: KeyboardEvent) => void => {
  const { select, openCommit } = useBookLog();

  return (event) => {
    if (event.target !== listRef.current || event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }

    if (event.key === 'Enter' && shown.commits) {
      event.preventDefault();
      openCommit();

      return;
    }

    const to = BookLogModel.move(shown.selected, shown.count, event.key);

    if (to === null) {
      return;
    }

    event.preventDefault();
    select(to);
  };
};

export default useLogKeys;
