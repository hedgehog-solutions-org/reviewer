import BookDocument, { RecordKey } from '@domain/book';
import type { BookRecord } from '@typings/book';
import RecordValues from '@domain/record-values';
import { useTranslator } from '@i18n/provider';
import type { HistoryTarget } from '@models/history/item-lines';
import type { ChangeTarget } from '@typings/local-changes-model';
import type { ItemMarks } from '../../../models/drawn-marks';
import ValueField from '../value-field';
import LastLine from './last-line';
import MarkChip from './mark-chip';

interface Props {
  readonly bookId: string;
  readonly record: BookRecord;
  readonly marks: ItemMarks;
  readonly index: number;
  onChip(target: ChangeTarget): void;
  onLine(target: HistoryTarget): void;
}

const RecordHead = ({
  bookId, record, marks, index, onChip, onLine,
}: Props) => {
  const i18n = useTranslator();
  const values = new RecordValues(record);
  const type = BookDocument.headType(record);

  return (
    <div className="record__head">
      <LastLine block="record" line={marks.line} onOpen={onLine} />
      {'№ '}
      <ValueField
        bookId={bookId}
        recordId={record.id}
        recordIndex={index}
        fieldKey={RecordKey.No}
        placeholder={i18n.t('no')}
        text={values.get(RecordKey.No)}
      />
      {' · '}
      <ValueField
        bookId={bookId}
        recordId={record.id}
        recordIndex={index}
        fieldKey={RecordKey.Date}
        placeholder={i18n.t('date')}
        text={values.get(RecordKey.Date)}
      />
      {type && ` · ${i18n.type(type)}`}
      <MarkChip block="record" mark={marks.mark} onPress={() => onChip({ record: record.id })} />
    </div>
  );
};

export default RecordHead;
