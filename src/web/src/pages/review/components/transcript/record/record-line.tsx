import type { RecordLine as Line } from '../../../models/record-lines';
import ValueField from '../value-field';

interface Props {
  readonly bookId: string;
  readonly recordId: string;
  readonly line: Line;
  readonly index: number;
  readonly text: string;
}

const RecordLine = ({
  bookId, recordId, line, index, text,
}: Props) => (
  <div className={line.main ? 'record__line record__line--main' : 'record__line'}>
    {!line.main && <span className="record__label">{`${line.name}: `}</span>}
    <ValueField
      bookId={bookId}
      recordId={recordId}
      recordIndex={index}
      fieldKey={line.key}
      placeholder={line.placeholder}
      text={text}
    />
  </div>
);

export default RecordLine;
