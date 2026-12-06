import { useEffect, useState } from 'preact/hooks';
import type { Answer } from '@api/answer';
import { useTimer } from '@hooks/use-timer';
import { useTranslator } from '@i18n/provider';
import BrowseModel from '@models/search/browse-model';
import HeldBooks from '@models/search/held-books';
import RecordSearchModel from '@models/search/record-search-model';
import type { AliveRef } from '@hooks/use-alive-ref';
import { useServices } from '../services';
import reportBug from '../services/report-bug';
import useRequest from '../services/use-request';

export interface SearchModels {
  readonly books: BrowseModel;
  readonly records: RecordSearchModel;
  readonly held: HeldBooks;
}

class Unanswered extends Error {}

// WHY: the models take a rejected promise as "the server did not answer"; a bug is reported too.
const answered = <A extends unknown[], T>(
  run: (...args: A) => Promise<Answer<T> | null>,
) => async (...args: A): Promise<Answer<T>> => {
  const answer = await run(...args).catch((error: unknown) => {
    reportBug(error);
    throw error;
  });

  if (!answer) {
    throw new Unanswered();
  }

  return answer;
};

const useSearchModels = (aliveRef: AliveRef): SearchModels => {
  const { search } = useServices();
  const i18n = useTranslator();
  const bookTimer = useTimer();
  const recordTimer = useTimer();
  const [, setDrawn] = useState(0);

  const findBooks = useRequest((repository: string, text: string, cursor: string | null) => (
    search.searchBooks(repository, text, cursor)
  ));

  const findRecords = useRequest((repository: string, text: string, cursor: string | null) => (
    search.searchRecords(repository, text, cursor)
  ));

  const askHeld = useRequest((repository: string, books: readonly string[]) => (
    search.getHeld(repository, books)
  ));

  const [models] = useState<SearchModels>(() => {
    const changed = () => {
      if (aliveRef.current) {
        setDrawn((count) => count + 1);
      }
    };

    return {
      books: new BrowseModel(answered(findBooks.run), bookTimer, i18n, changed),
      records: new RecordSearchModel(answered(findRecords.run), recordTimer, i18n, changed),
      held: new HeldBooks(answered(askHeld.run), changed),
    };
  });

  useEffect(() => () => {
    models.books.close();
    models.records.close();
  }, [models]);

  return models;
};

export default useSearchModels;
