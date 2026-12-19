import { useSearch } from '@contexts/search';
import { useTranslator } from '@i18n/provider';
import NothingFound from './nothing-found';
import PlaceSection from './place-section';

// WHY: what was found, grouped by place, under a line that counts it; or why there is nothing.
const SearchResults = () => {
  const i18n = useTranslator();

  const {
    results, status, summary, nothing, prompt, busy, retry,
  } = useSearch();

  const statusClass = ['browse__status', status?.error && 'browse__status--error',
    status?.loading && 'browse__status--loading'].filter(Boolean).join(' ');

  return (
    <div className="browse__results" aria-busy={results.some((place) => place.loading)}>
      <div className={statusClass} hidden={!status}>
        <span className="browse__status-text" role="status">{status?.text ?? ''}</span>

        <button className="dialog__button browse__retry" type="button" hidden={!status?.retry} onClick={retry}>
          {i18n.t('retry')}
        </button>
      </div>

      {summary && <p className="browse__summary">{summary}</p>}
      {prompt && <p className="browse__prompt" role="status">{prompt}</p>}
      {nothing && <NothingFound />}

      {!nothing && !prompt && results.map((place) => (
        <PlaceSection key={place.place.id} results={place} busy={busy} />
      ))}
    </div>
  );
};

export default SearchResults;
