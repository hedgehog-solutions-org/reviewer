import { Fragment } from 'preact';
import type { HistoryEntry } from '@typings/history';
import { useTranslator } from '@i18n/provider';
import EntryDetail, { type DetailValue, DetailValueKind } from '../../models/entry-detail';
import MarkedWords from '../marked-words';

interface Props {
  readonly entry: HistoryEntry;
  readonly suggested: boolean;
  readonly hidden?: boolean;
  labels(path: string): string;
  values(path: string, value: unknown): string | null;
}

const Side = ({ value, side }: { value: DetailValue; side: string }) => {
  const classes = ['entry-detail__value', `entry-detail__value--${side}`];

  if (value.kind === DetailValueKind.Absent) {
    classes.push('entry-detail__value--absent');
  }

  return (
    <span className={classes.join(' ')}>
      {value.kind === DetailValueKind.Marked ? <MarkedWords text={value.text} /> : value.text}
    </span>
  );
};

const EntryDetailBlock = ({
  entry, suggested, hidden = false, labels, values,
}: Props) => {
  const i18n = useTranslator();
  const detail = EntryDetail.of(entry, suggested, labels, values, i18n);

  return (
    <div className="entry-detail" hidden={hidden}>
      {detail.version !== null && <p className="entry-detail__version">{detail.version}</p>}
      {detail.note !== null && <p className="entry-detail__note">{detail.note}</p>}
      {detail.rows.length > 0 && (
        <div className="entry-detail__diff">
          {detail.proposed !== null && <span className="entry-detail__proposed">{detail.proposed}</span>}
          {detail.rows.map((row) => (
            <Fragment key={row.key}>
              <span className="entry-detail__label">{row.label}</span>
              <Side value={row.before} side="before" />
              <span className="entry-detail__arrow">→</span>
              <Side value={row.after} side="after" />
            </Fragment>
          ))}
        </div>
      )}
    </div>
  );
};

export default EntryDetailBlock;
