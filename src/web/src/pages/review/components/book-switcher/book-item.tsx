import BookCoverIcon from '@components/icons/book-cover';
import CheckIcon from '@components/icons/check';
import LinkedIcon from '@components/icons/linked';
import WarningIcon from '@components/icons/warning';
import { useReview } from '@contexts/review';
import { useTranslator } from '@i18n/provider';
import type { BookEntry } from '@typings/book';
import PanelModel from '../../models/panel-model';

interface Props {
  book: BookEntry;
  open: boolean;
  onChoose(): void;
}

const Lead = ({ book }: { book: BookEntry }) => {
  if (book.error) {
    return <WarningIcon className="book-switcher__lead" />;
  }

  return book.repository
    ? <LinkedIcon className="book-switcher__lead" />
    : <BookCoverIcon className="book-switcher__lead" />;
};

// WHY: a book that cannot be opened is reached by the keys, so why is heard, but never chosen.
const BookItem = ({ book, open, onChoose }: Props) => {
  const i18n = useTranslator();
  const { spec } = useReview();
  const reason = PanelModel.bookReason(book, spec, i18n);

  return (
    <button
      className={open ? 'popover__item popover__item--on book-switcher__item' : 'popover__item book-switcher__item'}
      type="button"
      role="menuitemradio"
      aria-checked={open ? 'true' : 'false'}
      aria-label={PanelModel.bookLabel(book, spec, i18n)}
      aria-disabled={book.error ? 'true' : undefined}
      onClick={book.error ? undefined : onChoose}
    >
      <Lead book={book} />

      <span className="book-switcher__main">
        <span className="book-switcher__name">{PanelModel.bookTitle(book)}</span>
        <span className={reason ? 'book-switcher__note book-switcher__note--bad' : 'book-switcher__note'}>
          {reason ?? book.name}
        </span>
      </span>

      {reason === null && <span className="book-switcher__stat">{PanelModel.progress(book, i18n).text}</span>}
      {reason === null && book.issues > 0 && <span className="book-switcher__issues">{book.issues}</span>}
      <span className="book-switcher__check" aria-hidden="true">{open && <CheckIcon className="book-switcher__tick" />}</span>
    </button>
  );
};

export default BookItem;
