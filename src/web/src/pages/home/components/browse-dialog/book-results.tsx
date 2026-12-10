import { useRef } from 'preact/hooks';
import BookSummary from '@components/book-summary';
import { useSearch } from '@contexts/search';
import { useTranslator } from '@i18n/provider';
import useFirstNewFocus from '../../hooks/use-first-new-focus';
import DownloadBar from './download-bar';

interface Props {
  moreFocusedRef: { readonly current: boolean };
}

const BookResults = ({ moreFocusedRef }: Props) => {
  const i18n = useTranslator();

  const {
    books, busy, hasMore, status, isHeld, download, openHeld,
  } = useSearch();

  const listRef = useRef<HTMLUListElement>(null);
  useFirstNewFocus(listRef, books.map((row) => row.id), () => moreFocusedRef.current && !hasMore);

  return (
    <ul ref={listRef} className="browse__results" aria-busy={status?.loading ?? false}>
      {books.map((row) => (
        <li key={row.id} className="browse__item">
          <div className="browse__row">
            <BookSummary summary={row.summary} />

            <DownloadBar
              title={i18n.t('downloadTitle')}
              held={isHeld(row.id)}
              busy={busy}
              downloading={row.downloading}
              onOpen={() => openHeld(row.id)}
              onDownload={() => download(row.id)}
            />
          </div>

          <p className="browse__error" hidden={!row.error}>{row.error ?? ''}</p>
        </li>
      ))}
    </ul>
  );
};

export default BookResults;
