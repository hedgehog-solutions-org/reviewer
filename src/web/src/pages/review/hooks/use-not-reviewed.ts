import { useCallback, useLayoutEffect, useRef } from 'preact/hooks';
import { useReview } from '@contexts/review';
import { useSyncView } from '@contexts/sync';
import { useTranslator } from '@i18n/provider';
import RepositoryBarModel from '../models/repository-bar-model';

const useNotReviewed = (): () => void => {
  const review = useReview();
  const view = useSyncView();
  const i18n = useTranslator();
  const latestRef = useRef({ review, view, i18n });

  useLayoutEffect(() => {
    latestRef.current = { review, view, i18n };
  });

  return useCallback(() => {
    const { review: now, view: shown, i18n: words } = latestRef.current;
    const book = now.document;

    if (!shown || !book || now.locked) {
      return;
    }

    const order = book.entries.map((entry) => entry.record.id);

    const next = new RepositoryBarModel(shown, 1, words)
      .nextNotReviewed(order, now.record?.id ?? null);

    if (next !== null) {
      now.showRecord(book.indexOf(next));
    }
  }, []);
};

export default useNotReviewed;
