import BookSummary from '@components/book-summary';
import BookCover from '@components/icons/book-cover';
import Calendar from '@components/icons/calendar';
import Pin from '@components/icons/pin';
import { useTranslator } from '@i18n/provider';
import type { ResultBook } from '@typings/search-context';
import DownloadBar from './download-bar';
import ReferencePill from './reference-pill';

interface Props {
  book: ResultBook;
  terms: string;
  busy: boolean;
}

// WHY: a book found: where it is of (cut short when long), its years and its archive file.
const BookCard = ({ book, terms, busy }: Props) => {
  const i18n = useTranslator();
  const { place, years, archive } = book.facts;

  return (
    <li className="browse__item">
      <div className="browse__row">
        <span className="browse__tile browse__tile--book" aria-hidden="true">
          <BookCover className="browse__tile-icon" />
        </span>

        <BookSummary summary={book.summary}>
          <div className="book-summary__line book-summary__line--normal browse__facts">
            {place && <Pin className="browse__fact-icon" />}
            {place && <span className="browse__fact-place">{place}</span>}
            {years && <Calendar className="browse__fact-icon" />}
            {years && <span className="browse__fact-years">{years}</span>}
            {archive && <ReferencePill archive={archive} terms={terms} />}
          </div>
        </BookSummary>

        <DownloadBar title={i18n.t('downloadTitle')} result={book} busy={busy} />
      </div>

      <p className="browse__error" hidden={!book.error}>{book.error ?? ''}</p>
    </li>
  );
};

export default BookCard;
