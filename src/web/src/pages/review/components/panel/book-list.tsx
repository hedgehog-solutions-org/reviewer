import { useIssueCount } from '@contexts/issues';
import { useReview } from '@contexts/review';
import { useTranslator } from '@i18n/provider';
import { countedBooks } from '@models/issue-slots';
import { labelTip } from '@components/tooltip/tip';
import PanelModel from '../../models/panel-model';

const BookList = () => {
  const i18n = useTranslator();

  const {
    books, bookIndex, spec, locked, chooseBook,
  } = useReview();

  const total = useIssueCount();

  return (
    <select
      className="panel__books"
      {...labelTip(i18n.t('book'))}
      value={String(bookIndex)}
      disabled={locked}
      onChange={(event) => chooseBook(Number(event.currentTarget.value))}
    >
      {countedBooks(books, bookIndex, total).map((book, index) => (
        <option key={book.id} value={String(index)} disabled={book.error}>
          {PanelModel.bookLabel(book, spec, i18n)}
        </option>
      ))}
    </select>
  );
};

export default BookList;
