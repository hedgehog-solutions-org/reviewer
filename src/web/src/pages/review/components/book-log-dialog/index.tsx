import { useLayoutEffect, useMemo, useRef } from 'preact/hooks';
import Dialog from '@components/dialog';
import { type BookLogSheet, useBookLog } from '@contexts/book-log';
import { useReview } from '@contexts/review';
import { useSyncView } from '@contexts/sync';
import { useTranslator } from '@i18n/provider';
import BookLogModel from '@models/history/book-log-model';
import HistoryModel from '@models/history/history-model';
import { labelTip } from '@components/tooltip/tip';
import LogEnd from './log-end';
import LogPane from './log-pane';
import LogRow, { rowId } from './log-row';

const LogBox = ({ sheet }: { sheet: BookLogSheet }) => {
  const i18n = useTranslator();

  const {
    close, loadMore, retry, select, show,
  } = useBookLog();

  const { document: book } = useReview();
  const view = useSyncView();
  const scrollRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const model = useMemo(
    () => new BookLogModel(book, i18n, (iso) => HistoryModel.when(iso, i18n)),
    [book, i18n],
  );

  const rows = useMemo(
    () => sheet.entries.map((entry) => model.row(entry)),
    [sheet.entries, model],
  );

  const { entries, selected } = sheet;
  const listed = entries.length > 0;
  const progress = view?.progress;

  const count = progress && progress.records > 0
    ? i18n.t('logProgress', { accepted: progress.accepted, records: progress.records })
    : '';

  useLayoutEffect(() => {
    const list = listRef.current;

    if (listed && !list?.closest('.dialog')?.contains(document.activeElement)) {
      list?.focus({ preventScroll: true });
    }
  }, [listed]);

  useLayoutEffect(() => {
    // WHY: a list that does not fill its box cannot be scrolled: the next page is asked at once.
    if (scrollRef.current) {
      loadMore(scrollRef.current);
    }
  }, [sheet, loadMore]);

  const key = (event: KeyboardEvent) => {
    if (event.target !== listRef.current || event.ctrlKey || event.metaKey || event.altKey) {
      return;
    }

    const to = BookLogModel.move(selected, entries.length, event.key);

    if (to === null) {
      return;
    }

    event.preventDefault();
    select(to);
  };

  const press = (index: number) => {
    select(index);
    listRef.current?.focus({ preventScroll: true });
  };

  const title = i18n.t('logTitle', { book: book?.book.title ?? '' });

  return (
    <Dialog title={title} className="book-log" boxClassName="book-log__box" hideTitle onCancel={close} onKey={key}>
      <header className="book-log__head">
        <h3 className="dialog__title book-log__title">{title}</h3>
        <span className="book-log__count" hidden={count === ''}>{count}</span>
        <button
          className="book-log__close"
          type="button"
          {...labelTip(i18n.t('close'))}
          onClick={close}
        >
          ×
        </button>
      </header>
      <div
        ref={scrollRef}
        className="book-log__scroll"
        onScroll={(event) => loadMore(event.currentTarget)}
      >
        <ul
          ref={listRef}
          className="book-log__list"
          role="listbox"
          // WHY: the list is one stop of Tab; its rows are chosen with the arrows.
          tabIndex={0}
          aria-label={i18n.t('logList')}
          // WHY: busy for the first page only; a later one is read while the rows are browsed.
          aria-busy={sheet.loading && !listed}
          aria-activedescendant={selected >= 0 ? rowId(selected) : undefined}
          hidden={!listed}
        >
          {entries.map((entry, index) => (
            <LogRow
              // eslint-disable-next-line react/no-array-index-key
              key={index}
              entry={entry}
              row={rows[index]!}
              index={index}
              selected={index === selected}
              onPress={press}
            />
          ))}
        </ul>
        <LogEnd sheet={sheet} onRetry={retry} />
      </div>
      <LogPane entry={entries[selected]} row={rows[selected]} book={book} onShow={show} />
    </Dialog>
  );
};

const BookLogDialog = () => {
  const { sheet } = useBookLog();

  return sheet ? <LogBox sheet={sheet} /> : null;
};

export default BookLogDialog;
