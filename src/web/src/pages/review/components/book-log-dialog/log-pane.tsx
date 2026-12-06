import type BookDocument from '@domain/book';
import Enums from '@domain/enums';
import { HistoryAction, HistoryItem } from '@domain/history';
import type { LogEntry } from '@typings/history';
import { useTranslator } from '@i18n/provider';
import AccountText from '@models/search/account-text';
import type { LogRow } from '@models/history/book-log-model';
import DiffLines from '@models/history/diff-lines';
import EntryDetailBlock from '../entry-detail';
import { LogAbout } from './log-row';

interface Props {
  readonly entry: LogEntry | undefined;
  readonly row: LogRow | undefined;
  readonly book: BookDocument | null;
  onShow(): void;
}

const Detail = ({ entry, book }: { entry: LogEntry; book: BookDocument | null }) => {
  const i18n = useTranslator();
  const item = Enums.parse(HistoryItem, entry.item);
  const held = book?.entries.find((found) => found.record.id === entry.record);
  const part = entry.part ?? held?.part.id ?? null;
  const parts = book?.parts ?? [];

  return (
    <EntryDetailBlock
      entry={entry}
      suggested={Enums.parse(HistoryAction, entry.action) === HistoryAction.Suggested}
      labels={item ? DiffLines.labeller(item, part, parts, i18n) : (path) => path}
      values={DiffLines.values(i18n, parts)}
    />
  );
};

const LogPane = ({
  entry, row, book, onShow,
}: Props) => {
  const i18n = useTranslator();

  return (
    <section className="book-log__pane">
      <p className="book-log__line">
        {row && `${row.what} · `}
        {row && <LogAbout row={row} />}
        {row && ` · ${AccountText.of(row.who, row.email)} · ${row.when}`}
      </p>
      <div className="book-log__detail">{entry && <Detail entry={entry} book={book} />}</div>
      <button
        className="dialog__button book-log__show"
        type="button"
        hidden={!row?.inBook}
        onClick={onShow}
      >
        {i18n.t('logShow')}
      </button>
    </section>
  );
};

export default LogPane;
