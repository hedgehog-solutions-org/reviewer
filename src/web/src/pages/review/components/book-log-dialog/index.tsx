import { useLayoutEffect, useMemo, useRef } from 'preact/hooks';
import Dialog from '@components/dialog';
import { type BookLogSheet, useBookLog } from '@contexts/book-log';
import { useReview } from '@contexts/review';
import { useTranslator } from '@i18n/provider';
import BookLogModel from '@models/history/book-log-model';
import CommitModel from '@models/history/commit-model';
import HistoryModel from '@models/history/history-model';
import CommitPane from './commit-pane';
import CommitStrip from './commit-strip';
import LogEnd from './log-end';
import LogHead from './log-head';
import LogPane from './log-pane';
import LogRows from './log-rows';
import { rowId } from './log-row';
import shownList from './shown-list';
import useLogKeys from './use-log-keys';

const LogBox = ({ sheet }: { sheet: BookLogSheet }) => {
  const i18n = useTranslator();

  const {
    close, closeCommit, loadMore, openCommit, retry, select, show,
  } = useBookLog();

  const { document: book } = useReview();
  const scrollRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const model = useMemo(
    () => new BookLogModel(book, i18n, (iso) => HistoryModel.when(iso, i18n)),
    [book, i18n],
  );

  const commitModel = useMemo(
    () => new CommitModel(i18n, (iso) => HistoryModel.when(iso, i18n)),
    [i18n],
  );

  const { entries, commits, opened } = sheet;
  const rows = useMemo(() => entries.map((entry) => model.row(entry)), [entries, model]);

  const commitRows = useMemo(
    () => (commits?.commits ?? []).map((commit) => commitModel.row(commit)),
    [commits, commitModel],
  );

  const shown = shownList(sheet);
  const listed = shown.count > 0;
  const onKey = useLogKeys(shown, listRef);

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

  const press = (index: number) => {
    select(index);
    listRef.current?.focus({ preventScroll: true });
  };

  const openAt = (index: number) => {
    select(index);
    openCommit();
  };

  const title = i18n.t('logTitle', { book: book?.book.title ?? '' });
  let label = 'logList';

  if (shown.commits) {
    label = 'bookCommitsList';
  } else if (opened) {
    label = 'bookCommitEntriesList';
  }

  return (
    <Dialog
      title={title}
      className="book-log"
      boxClassName="book-log__box"
      hideTitle
      onCancel={close}
      onEscape={opened ? closeCommit : close}
      onKey={onKey}
    >
      <LogHead title={title} onClose={close} />
      {opened && <CommitStrip row={commitModel.row(opened)} onBack={closeCommit} />}
      <div ref={scrollRef} className="book-log__scroll" onScroll={(event) => loadMore(event.currentTarget)}>
        <ul
          ref={listRef}
          className="book-log__list"
          role="listbox"
          // WHY: the list is one stop of Tab; its rows are chosen with the arrows.
          tabIndex={0}
          aria-label={i18n.t(label)}
          // WHY: busy for the first page only; a later one is read while the rows are browsed.
          aria-busy={shown.loading && !listed}
          aria-activedescendant={shown.selected >= 0 ? rowId(shown.selected) : undefined}
          hidden={!listed}
        >
          <LogRows
            sheet={sheet}
            commits={shown.commits}
            selected={shown.selected}
            rows={rows}
            commitRows={commitRows}
            onPress={press}
            onOpen={openAt}
          />
        </ul>
        <LogEnd shown={shown} onRetry={retry} />
      </div>
      {shown.commits
        ? (
          <CommitPane
            commit={commits?.commits[shown.selected]}
            row={commitRows[shown.selected]}
            onOpen={openCommit}
          />
        )
        : (
          <LogPane
            entry={entries[shown.selected]}
            row={rows[shown.selected]}
            book={book}
            onShow={show}
          />
        )}
    </Dialog>
  );
};

const BookLogDialog = () => {
  const { sheet } = useBookLog();

  return sheet ? <LogBox sheet={sheet} /> : null;
};

export default BookLogDialog;
