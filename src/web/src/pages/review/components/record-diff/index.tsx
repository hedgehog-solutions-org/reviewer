import { Fragment } from 'preact';
import type { DiffRow as Row } from '@domain/record-diff';
import { useTranslator } from '@i18n/provider';
import type { DiffColumn } from './diff-side';
import DiffRow from './diff-row';

export { type DiffColumn, DiffSide } from './diff-side';
export { default as RecordDiffSingle } from './single';

interface Props {
  readonly rows: readonly Row[];
  readonly before: DiffColumn;
  readonly after: DiffColumn;
  readonly onlyChanged: boolean;
  readonly className?: string;
}

const Heading = ({ column }: { column: DiffColumn }) => {
  const i18n = useTranslator();

  return (
    <span className="record-diff__heading">
      {column.title}
      {column.absent && ' '}
      {column.absent && <span className="record-diff__absent">{i18n.t('diffRemoved')}</span>}
    </span>
  );
};

const RecordDiffView = ({
  rows, before, after, onlyChanged, className,
}: Props) => {
  const changed = rows.filter((row) => row.changed);
  const shown = onlyChanged && changed.length > 0 ? changed : rows;

  return (
    <div className={['record-diff record-diff--pair', className].filter(Boolean).join(' ')}>
      <span className="record-diff__corner" />
      <Heading column={before} />
      <Heading column={after} />
      {shown.map((row) => <Fragment key={row.key}><DiffRow row={row} /></Fragment>)}
    </div>
  );
};

export default RecordDiffView;
