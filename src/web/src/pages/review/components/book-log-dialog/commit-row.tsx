import { useLayoutEffect, useRef } from 'preact/hooks';
import type { CommitRow as Row } from '@models/history/commit-model';
import { rowId } from './log-row';
import Who from './who';

interface Props {
  readonly at: string;
  readonly row: Row;
  readonly index: number;
  readonly selected: boolean;
  onPress(index: number): void;
  onOpen(index: number): void;
}

const CommitRow = ({
  at, row, index, selected, onPress, onOpen,
}: Props) => {
  const classes = ['book-log__row', 'book-log__row--commit'];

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
    // WHY: a listbox's option is chosen and opened with the list's keys; the mouse clicks twice.
    // eslint-disable-next-line jsx-a11y/click-events-have-key-events
    <li
      ref={rowRef}
      id={rowId(index)}
      className={classes.join(' ')}
      role="option"
      aria-selected={selected}
      onClick={() => onPress(index)}
      onDblClick={() => onOpen(index)}
    >
      <time className="book-log__when" dateTime={at}>{row.when}</time>
      <Who name={row.who} email={row.email} />
      <span className={row.message === null ? 'book-log__text book-log__text--summary' : 'book-log__text'}>
        {row.message ?? row.summary}
      </span>
      <span className="book-log__changes">{row.changes}</span>
    </li>
  );
};

export default CommitRow;
