import Skeleton from '@components/skeleton';
import BookCoverIcon from '@components/icons/book-cover';
import CloudIcon from '@components/icons/cloud';
import MonitorIcon from '@components/icons/monitor';
import { useTranslator } from '@i18n/provider';
import type { PlaceResults } from '@typings/search-context';
import BookCard from './book-card';
import RecordHit from './record-hit';
import ReferencePill from './reference-pill';
import ResultList from './result-list';

// WHY: what one place holds of what was asked: its books first, then the records of a name.
interface Props {
  results: PlaceResults;
  busy: boolean;
}

const PlaceSection = ({ results, busy }: Props) => {
  const i18n = useTranslator();

  const {
    place, loading, failure, empty, books, groups, terms,
  } = results;

  const hits = groups.flatMap((group) => group.hits);
  const Icon = place.local ? MonitorIcon : CloudIcon;

  return (
    <section
      className={place.local ? 'browse__place browse__place--local' : 'browse__place'}
      data-place={place.id}
      aria-busy={loading}
    >
      <h4 className="browse__place-head">
        <Icon className="browse__place-icon" />
        <span className="browse__place-name">{place.name}</span>
      </h4>

      {loading && <Skeleton label={i18n.t('browseLoading')} rows={2} lines={2} className="browse__skeleton" />}

      {failure && (
        <div className="browse__place-failure">
          <span className="browse__failure-text" role="status">{failure.text}</span>

          {failure.retry && (
            <button className="dialog__button browse__place-retry" type="button" onClick={results.retry}>
              {i18n.t('retry')}
            </button>
          )}
        </div>
      )}

      {empty && <p className="browse__none" role="status">{empty}</p>}

      {(books.length > 0 || results.moreBooks) && (
        <ResultList
          kind="books"
          title={i18n.t('searchBooks')}
          count={books.length}
          keys={books.map((book) => book.key)}
          more={results.moreBooks}
          busy={busy}
        >
          {books.map((book) => <BookCard key={book.key} book={book} terms={terms} busy={busy} />)}
        </ResultList>
      )}

      {(groups.length > 0 || results.moreRecords) && (
        <ResultList
          kind="records"
          title={i18n.t('searchRecords')}
          count={hits.length}
          keys={hits.map((hit) => hit.key)}
          more={results.moreRecords}
          busy={busy}
        >
          {groups.map((group) => (
            <li key={group.key} className="browse__group">
              <div className="browse__group-head">
                <BookCoverIcon className="browse__group-icon" />
                <span className="browse__group-title">{group.title}</span>
                {group.detail && <span className="browse__group-detail">{group.detail}</span>}
                {group.archive && <ReferencePill archive={group.archive} terms={terms} />}
              </div>

              <ul className="browse__hits">
                {group.hits.map((hit) => (
                  <RecordHit
                    key={hit.key}
                    hit={hit}
                    words={results.words}
                    match={results.match}
                    busy={busy}
                  />
                ))}
              </ul>
            </li>
          ))}
        </ResultList>
      )}

      <p className="browse__capped" hidden={results.capped === null}>{results.capped ?? ''}</p>
    </section>
  );
};

export default PlaceSection;
