import type { RefObject } from 'preact';
import { useCallback } from 'preact/hooks';
import { useCommit } from '@contexts/commit';
import type { CommitSheet } from '@typings/commit-context';
import BookLogModel from '@models/history/book-log-model';

const useListKeys = (
  sheet: CommitSheet,
  listRef: RefObject<HTMLUListElement | null>,
): (event: KeyboardEvent) => void => {
  const { select, tick } = useCommit();
  const { rows, selected } = sheet;

  return useCallback((event: KeyboardEvent) => {
    if (event.target !== listRef.current) {
      return;
    }

    if (event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }

    if (event.key === ' ') {
      event.preventDefault();

      if (selected !== null) {
        tick(selected);
      }

      return;
    }

    const at = rows.findIndex((row) => row.id === selected);
    const to = BookLogModel.move(at, rows.length, event.key);

    if (to === null) {
      return;
    }

    event.preventDefault();
    const row = rows[to];

    if (row) {
      select(row.id);
    }
  }, [listRef, rows, selected, select, tick]);
};

export default useListKeys;
