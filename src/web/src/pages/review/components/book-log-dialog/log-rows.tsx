import type { BookLogSheet } from '@contexts/book-log';
import type { LogRow as Row } from '@models/history/book-log-model';
import type { CommitRow as Commit } from '@models/history/commit-model';
import CommitRow from './commit-row';
import LogRow from './log-row';

interface Props {
  readonly sheet: BookLogSheet;
  readonly commits: boolean;
  readonly selected: number;
  readonly rows: readonly Row[];
  readonly commitRows: readonly Commit[];
  onPress(index: number): void;
  onOpen(index: number): void;
}

const LogRows = ({
  sheet, commits, selected, rows, commitRows, onPress, onOpen,
}: Props) => {
  if (commits) {
    return (
      <>
        {sheet.commits?.commits.map((commit, index) => (
          <CommitRow
            key={commit.id}
            at={commit.at}
            row={commitRows[index]!}
            index={index}
            selected={index === selected}
            onPress={onPress}
            onOpen={onOpen}
          />
        ))}
      </>
    );
  }

  return (
    <>
      {sheet.entries.map((entry, index) => (
        <LogRow
          // eslint-disable-next-line react/no-array-index-key
          key={index}
          entry={entry}
          row={rows[index]!}
          index={index}
          selected={index === selected}
          onPress={onPress}
        />
      ))}
    </>
  );
};

export default LogRows;
