import { useCallback } from 'preact/hooks';
import type { BookEntry } from '@typings/book';
import type { AliveRef } from '@hooks/use-alive-ref';
import { useServices } from '../services';
import useRequest from '../services/use-request';
import { listed } from './state';
import type { Update } from './use-review-store';

export type ListBooks = () => Promise<readonly BookEntry[] | null>;

const useBookList = (update: Update, aliveRef: AliveRef): ListBooks => {
  const { books } = useServices();
  const { run: read } = useRequest(() => books.getAll());

  return useCallback(async () => {
    const answer = await read();

    if (!answer || !aliveRef.current) {
      return null;
    }

    const list = answer.ok ? answer.data : [];
    update((state) => listed(state, list));

    return list;
  }, [read, update, aliveRef]);
};

export default useBookList;
