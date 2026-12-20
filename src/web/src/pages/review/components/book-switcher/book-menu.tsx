import type { RefObject } from 'preact';
import Popover, { PopoverRole } from '@components/popover';
import { useIssueCount } from '@contexts/issues';
import { useReview } from '@contexts/review';
import { useTranslator } from '@i18n/provider';
import { countedBooks } from '@models/issue-slots';
import BookItem from './book-item';

interface Props {
  anchorRef: RefObject<HTMLButtonElement | null>;
  onClose(): void;
}

// WHY: the books of the folder, the open one ticked; the open book counts the issues it holds now.
const BookMenu = ({ anchorRef, onClose }: Props) => {
  const i18n = useTranslator();
  const { books, bookIndex, chooseBook } = useReview();
  const total = useIssueCount();

  return (
    <Popover
      anchorRef={anchorRef}
      label={i18n.t('book')}
      role={PopoverRole.Menu}
      className="book-switcher__menu"
      onClose={onClose}
    >
      {countedBooks(books, bookIndex, total).map((book, index) => (
        <BookItem
          key={book.id}
          book={book}
          open={index === bookIndex}
          onChoose={() => {
            onClose();

            if (index !== bookIndex) {
              chooseBook(index);
            }
          }}
        />
      ))}
    </Popover>
  );
};

export default BookMenu;
