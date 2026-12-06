import memo from '@components/memo';
import type { BookRecord, Field } from '@domain/book';
import RecordValues from '@domain/record-values';
import { useTranslator } from '@i18n/provider';
import ChangeTones from '@models/commit/change-tones';
import type { HistoryTarget } from '@models/history/item-lines';
import type { ChangeTarget } from '@models/commit/local-changes-model';
import type { ItemMarks } from '../../../models/drawn-marks';
import RecordLines from '../../../models/record-lines';
import EdgeMark from './edge-mark';
import DoneTick from './done-tick';
import RecordHead from './record-head';
import RecordLine from './record-line';

interface Props {
  readonly bookId: string;
  readonly record: BookRecord;
  readonly marks: ItemMarks;
  readonly fields: readonly Field[];
  readonly index: number;
  readonly selected: boolean;
  readonly done: boolean;
  readonly locked: boolean;
  readonly redrawn: number;
  onTick(index: number, done: boolean): void;
  onChip(target: ChangeTarget): void;
  onLine(target: HistoryTarget): void;
}

const RecordCardView = ({
  bookId, record, marks, fields, index, selected, done, locked, redrawn, onTick, onChip,
  onLine,
}: Props) => {
  const i18n = useTranslator();
  const values = new RecordValues(record);
  const tone = marks.mark ? ChangeTones.of(marks.mark.kind) : null;

  const className = ['record', done && 'record--done', selected && 'record--selected',
    tone && `record--tone-${tone}`, marks.line?.notReviewed && 'record--unreviewed']
    .filter(Boolean)
    .join(' ');

  return (
    <div className={className} data-record={index}>
      <EdgeMark block="record" edge={marks.edge} />
      <DoneTick
        done={done}
        locked={locked}
        redrawn={redrawn}
        onTick={(ticked) => onTick(index, ticked)}
      />
      <RecordHead
        bookId={bookId}
        record={record}
        marks={marks}
        index={index}
        onChip={onChip}
        onLine={onLine}
      />
      <p className="record__note" hidden={marks.note === null}>{marks.note ?? ''}</p>
      {RecordLines.of(fields, i18n.language).map((line) => (
        <RecordLine
          key={line.key}
          bookId={bookId}
          recordId={record.id}
          line={line}
          index={index}
          text={values.get(line.key)}
        />
      ))}
    </div>
  );
};

const RecordCard = memo(RecordCardView);

export default RecordCard;
