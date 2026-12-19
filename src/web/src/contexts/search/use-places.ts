import {
  useCallback, useEffect, useRef, useState,
} from 'preact/hooks';
import type { Answer } from '@api/answer';
import type { AliveRef } from '@hooks/use-alive-ref';
import { createTimer } from '@hooks/use-timer';
import { useTranslator } from '@i18n/provider';
import LocalSearchModel from '@models/search/local-search-model';
import refusalSentence from '@models/refusal-sentence';
import RepositoryPlace, { type PlaceSearchers } from '@models/search/repository-place';
import type { SearchFilters } from '@typings/search-filters';
import { useServices } from '../services';
import { wanted } from './place-results';
import reportBug from '../services/report-bug';
import useRequest from '../services/use-request';

export interface Places {
  readonly local: LocalSearchModel;
  readonly repositories: readonly RepositoryPlace[];
  readonly listed: boolean;
  readonly failure: string | null;
  read(): void;
}

// WHY: what is searched now: a place opened later is asked the same, if it is one of those chosen.
export interface CurrentSearch {
  text: string;
  filters: SearchFilters;
  chosen: readonly string[];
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

// WHY: every place there is to search: this computer at once, the repositories once listed.
const usePlaces = (
  aliveRef: AliveRef,
  askRef: { readonly current: CurrentSearch },
  changed: () => void,
): Places => {
  const { search, repositories: api } = useServices();
  const i18n = useTranslator();
  const [repositories, setRepositories] = useState<readonly RepositoryPlace[]>([]);
  const [listed, setListed] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const placesRef = useRef(repositories);

  const { run: readList } = useRequest(() => api.getAll());

  const localBooks = useRequest((text: string, filters: SearchFilters) => (
    search.searchLocalBooks(text, filters)
  ));

  const localRecords = useRequest((text: string, filters: SearchFilters) => (
    search.searchLocalRecords(text, filters)
  ));

  const findBooks = useRequest((
    repository: string,
    text: string,
    cursor: string | null,
    filters: SearchFilters,
  ) => search.searchBooks(repository, text, cursor, filters));

  const findRecords = useRequest((
    repository: string,
    text: string,
    cursor: string | null,
    filters: SearchFilters,
  ) => search.searchRecords(repository, text, cursor, filters));

  const askHeld = useRequest((repository: string, books: readonly string[]) => (
    search.getHeld(repository, books)
  ));

  const [searchers] = useState<PlaceSearchers>(() => ({
    books: answered(findBooks.run),
    records: answered(findRecords.run),
    held: answered(askHeld.run),
    timer: createTimer,
  }));

  const [local] = useState(() => new LocalSearchModel(
    answered(localBooks.run),
    answered(localRecords.run),
    createTimer(),
    i18n,
    changed,
  ));

  const read = useCallback(() => {
    const reading = async () => {
      setFailure(null);
      const answer = await readList();

      if (!aliveRef.current) {
        return;
      }

      if (!answer?.ok) {
        setFailure(answer ? refusalSentence(answer, i18n) : i18n.t('notResponding'));

        return;
      }

      placesRef.current.forEach((place) => place.close());

      const places = answer.data.repositories.map((repository) => (
        new RepositoryPlace(repository, searchers, i18n, changed)
      ));

      placesRef.current = places;
      const ask = askRef.current;

      places.filter((place) => wanted(ask.chosen, place.address))
        .forEach((place) => place.open(ask.text, ask.filters));

      setRepositories(places);
      setListed(true);
    };

    reading().catch(reportBug);
  }, [aliveRef, readList, i18n, searchers, changed, askRef]);

  useEffect(() => {
    local.open(askRef.current.text, askRef.current.filters);
    read();

    return () => {
      local.close();
      placesRef.current.forEach((place) => place.close());
    };
  }, [local, read, askRef]);

  return {
    local, repositories, listed, failure, read,
  };
};

export default usePlaces;
