import SearchAsk from '@domain/search';
import SearchIcon from '@components/icons/search';
import { useSearch } from '@contexts/search';
import { useTranslator } from '@i18n/provider';

const nothingKey = (query: boolean, filtered: boolean): string => {
  if (!query) {
    return 'searchNothingFiltered';
  }

  return filtered ? 'searchNothingChosen' : 'searchNothingQuery';
};

// WHY: nothing anywhere at this match: a looser one may find something, or fewer filters.
const NothingFound = () => {
  const i18n = useTranslator();

  const {
    query, filters, filtered, filter, clearFilters,
  } = useSearch();

  const looser = SearchAsk.looser(filters.match);
  const asked = query.trim();

  return (
    <div className="browse__nothing" role="status">
      <SearchIcon className="browse__nothing-icon" />
      <p className="browse__nothing-title">{i18n.t('searchNothingTitle', { match: filters.match })}</p>
      <p className="browse__nothing-text">{i18n.t(nothingKey(asked !== '', filtered), { query: asked })}</p>

      <div className="browse__nothing-buttons">
        {looser !== null && (
          <button
            className="dialog__button dialog__button--primary browse__looser"
            type="button"
            onClick={() => filter({ match: looser })}
          >
            {i18n.t('searchTryMatch', { match: looser })}
          </button>
        )}

        {filtered && (
          <button className="dialog__button browse__nothing-clear" type="button" onClick={clearFilters}>
            {i18n.t('searchClearFilters')}
          </button>
        )}
      </div>
    </div>
  );
};

export default NothingFound;
