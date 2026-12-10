import { useEffect, useRef } from 'preact/hooks';
import type { AliveRef } from '@hooks/use-alive-ref';
import { useApp } from '../app';
import reportBug from '../services/report-bug';
import {
  entered, firstUsable, rememberedIndex, revealSelection,
} from './state';
import { Opening } from './review-context';
import type { ListBooks } from './use-book-list';
import type { Update } from './use-review-store';

interface Needs {
  listBooks: ListBooks;
  openAt(index: number, record?: number | string): Promise<Opening>;
  update: Update;
  aliveRef: AliveRef;
}

const useEntering = ({
  listBooks, openAt, update, aliveRef,
}: Needs): void => {
  const { state, sayNotResponding } = useApp();
  const placeRef = useRef(state.position);
  const enteredRef = useRef(false);

  useEffect(() => {
    if (enteredRef.current) {
      return;
    }

    enteredRef.current = true;

    const enter = async () => {
      const books = await listBooks();

      if (!aliveRef.current) {
        return;
      }

      if (!books) {
        sayNotResponding();

        return;
      }

      const place = placeRef.current;
      const last = rememberedIndex(books, place);
      let opening = place && last !== -1 ? await openAt(last, place.record) : Opening.Refused;

      if (opening === Opening.Opened) {
        update(revealSelection);

        return;
      }

      const first = firstUsable(books);

      if (opening === Opening.Refused && first !== -1) {
        opening = await openAt(first);
      }

      if (opening === Opening.NoAnswer) {
        sayNotResponding();
      }
    };

    enter().catch(reportBug).finally(() => {
      if (aliveRef.current) {
        update(entered);
      }
    });
  }, [listBooks, openAt, update, aliveRef, sayNotResponding]);
};

export default useEntering;
