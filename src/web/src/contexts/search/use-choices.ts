import { useEffect, useState } from 'preact/hooks';
import type { Answer } from '@api/answer';
import { createTimer } from '@hooks/use-timer';
import CountedChoices, {
  type ChoiceAsker, type CountedChoice,
} from '@models/search/counted-choices';
import type { ArchiveList, PlaceList } from '@typings/repository';
import type { ChoiceList } from '@typings/search-context';
import { useServices } from '../services';
import reportBug from '../services/report-bug';
import useRequest from '../services/use-request';

export interface Choices {
  readonly places: ChoiceList;
  readonly archives: ChoiceList;
}

// WHY: a place that refuses or does not answer is left out of the lists, and says nothing.
const counted = <T>(
  ask: Promise<Answer<T> | null>,
  read: (data: T) => readonly CountedChoice[],
): Promise<readonly CountedChoice[] | null> => ask.then(
  (answer) => (answer?.ok ? read(answer.data) : null),
  (error: unknown) => {
    reportBug(error);

    return null;
  },
);

const placesOf = (data: PlaceList) => data.places.map((one) => ({
  name: one.place, books: one.books,
}));

const archivesOf = (data: ArchiveList) => data.archives;

const listOf = (model: CountedChoices, askers: () => readonly ChoiceAsker[]): ChoiceList => ({
  choices: model.choices,
  loading: model.loading,
  text: model.text,
  terms: model.terms,
  open: () => model.open(askers()),
  type: (text) => model.type(text),
  close: () => model.close(),
});

// WHY: the places and the archives that the filters offer, of the places searched (wanted).
const useChoices = (
  wanted: () => { readonly local: boolean; readonly repositories: readonly string[] },
  changed: () => void,
): Choices => {
  const { search } = useServices();
  const localPlaces = useRequest((text: string) => search.getLocalPlaces(text));
  const placesOfOne = useRequest((at: string, text: string) => search.getPlaces(at, text));
  const localArchives = useRequest(() => search.getLocalArchives());
  const archivesOfOne = useRequest((at: string) => search.getArchives(at));

  const [places] = useState(() => (
    new CountedChoices(CountedChoices.PLACES, createTimer(), changed)
  ));

  const [archives] = useState(() => new CountedChoices(null, createTimer(), changed));

  useEffect(() => () => {
    places.close();
    archives.close();
  }, [places, archives]);

  const askers = (
    own: (text: string) => Promise<readonly CountedChoice[] | null>,
    one: (at: string, text: string) => Promise<readonly CountedChoice[] | null>,
  ): readonly ChoiceAsker[] => {
    const { local, repositories } = wanted();

    return [
      ...(local ? [own] : []),
      ...repositories.map((at) => (text: string) => one(at, text)),
    ];
  };

  return {
    places: listOf(places, () => askers(
      (text) => counted(localPlaces.run(text), placesOf),
      (at, text) => counted(placesOfOne.run(at, text), placesOf),
    )),
    archives: listOf(archives, () => askers(
      () => counted(localArchives.run(), archivesOf),
      (at) => counted(archivesOfOne.run(at), archivesOf),
    )),
  };
};

export default useChoices;
