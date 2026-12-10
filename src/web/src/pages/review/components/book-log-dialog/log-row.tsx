import { useLayoutEffect, useRef } from 'preact/hooks';
import EmailChip from '@components/email-chip';
import Enums from '@domain/enums';
import { HistoryAction } from '@domain/history';
import type { LogEntry } from '@typings/history';
import AccountText from '@models/search/account-text';
import type { LogRow as Row } from '@models/history/book-log-model';
import { tip } from '@components/tooltip/tip';
import MarkedWords from '../marked-words';

export const LogAbout = ({ row }: { row: Row }) => {
  if (row.title === null) {
    return <>{row.about}</>;
  }

  return (
    <>
      {row.no !== null && `${row.no} · `}
      <MarkedWords text={row.title} />
    </>
  );
};

export const rowId = (index: number): string => `book-log-row-${index}`;

interface Props {
  readonly entry: LogEntry;
  readonly row: Row;
  readonly index: number;
  readonly selected: boolean;
  onPress(index: number): void;
}

const LogRow = ({
  entry, row, index, selected, onPress,
}: Props) => {
  const classes = ['book-log__row'];

  if (Enums.parse(HistoryAction, entry.action) === HistoryAction.Suggested) {
    classes.push('book-log__row--suggestion');
  }

  if (selected) {
    classes.push('book-log__row--selected');
  }

  const rowRef = useRef<HTMLLIElement>(null);

  useLayoutEffect(() => {
    if (selected) {
      rowRef.current?.scrollIntoView({ block: 'nearest' });
    }
  }, [selected]);

  return (
    // WHY: a listbox's option is chosen with the list's own keys; the click is the pointer's way.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events
    <li
      ref={rowRef}
      id={rowId(index)}
      className={classes.join(' ')}
      role="option"
      aria-selected={selected}
      onClick={() => onPress(index)}
    >
      <time className="book-log__when" dateTime={entry.at}>{row.when}</time>
      <span className="book-log__what">{row.what}</span>
      <span className="book-log__about"><LogAbout row={row} /></span>
      <span className="book-log__who">
        <span className="book-log__name" {...tip(row.who)}>{row.who}</span>
        {row.email !== null && (
          <EmailChip
            email={row.email}
            className="book-log__email"
            label={AccountText.of(row.who, row.email)}
            tabIndex={-1}
          />
        )}
      </span>
    </li>
  );
};

export default LogRow;
