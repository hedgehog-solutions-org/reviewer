import { useEffect, useRef, useState } from 'preact/hooks';
import ChevronDownIcon from '@components/icons/chevron-down';
import { tip } from '@components/tooltip/tip';
import { useReview } from '@contexts/review';
import { useTranslator } from '@i18n/provider';
import PanelModel from '../../models/panel-model';
import BookMenu from './book-menu';

const BookSwitcher = () => {
  const i18n = useTranslator();
  const { books, entry, locked } = useReview();
  const [open, setOpen] = useState(false);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const title = entry ? PanelModel.bookTitle(entry) : i18n.t('book');

  // WHY: an action that holds the transcript leaves no book to be chosen: the menu goes.
  useEffect(() => {
    if (locked) {
      setOpen(false);
    }
  }, [locked]);

  return (
    <span className="book-switcher">
      <button
        ref={buttonRef}
        className={open ? 'book-switcher__button book-switcher__button--open' : 'book-switcher__button'}
        type="button"
        aria-haspopup="menu"
        aria-expanded={open ? 'true' : 'false'}
        aria-label={entry ? i18n.t('bookNamed', { title }) : title}
        {...tip(title)}
        disabled={locked || books.length === 0}
        onClick={() => setOpen(!open)}
      >
        <span className="book-switcher__title">{title}</span>
        <ChevronDownIcon className="book-switcher__chevron" />
      </button>

      {open && <BookMenu anchorRef={buttonRef} onClose={() => setOpen(false)} />}
    </span>
  );
};

export default BookSwitcher;
