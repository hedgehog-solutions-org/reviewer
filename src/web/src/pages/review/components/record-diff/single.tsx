import type { DiffRow } from '@domain/record-diff';
import { DiffSide } from './diff-side';
import DiffText from './diff-text';

interface Props {
  readonly rows: readonly DiffRow[];
  readonly side: DiffSide;
}

const RecordDiffSingle = ({ rows, side }: Props) => {
  const textOf = (row: DiffRow) => (side === DiffSide.Before ? row.before : row.after);

  return (
    <div className="record-diff record-diff--single">
      {rows.filter((row) => textOf(row) !== '').map((row) => [
        <span key={`${row.key}:label`} className="record-diff__label">{row.label}</span>,
        <span key={`${row.key}:value`} className="record-diff__value">
          <DiffText row={row} text={textOf(row)} />
        </span>,
      ])}
    </div>
  );
};

export default RecordDiffSingle;
