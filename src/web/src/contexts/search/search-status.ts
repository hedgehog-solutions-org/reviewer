import type { Translator } from '@i18n/translator';
import type BrowseModel from '@models/search/browse-model';
import type RecordSearchModel from '@models/search/record-search-model';
import type { SearchStatus } from '@typings/search-context';

export interface StatusSources {
  readonly listFailure: string | null;
  readonly listed: boolean;
  readonly openFailure: string | null;
  readonly active: BrowseModel | RecordSearchModel;
}

const say = (text: string, error = false, retry = false): SearchStatus => ({
  text, error, retry, loading: false,
});

const wait = (text: string): SearchStatus => ({ ...say(text), loading: true });

const searchStatus = (
  i18n: Translator,
  sources: StatusSources,
): SearchStatus | null => {
  const {
    listFailure, listed, openFailure, active,
  } = sources;

  if (listFailure !== null) {
    return say(listFailure, true, true);
  }

  if (!listed) {
    return wait(i18n.t('repositoriesLoading'));
  }

  if (openFailure !== null) {
    return say(openFailure, true);
  }

  if (active.loading) {
    return wait(i18n.t('browseLoading'));
  }

  if (active.failure) {
    return say(active.failure.text, true, active.failure.retry);
  }

  if (active.empty) {
    return say(active.empty);
  }

  return null;
};

export default searchStatus;
