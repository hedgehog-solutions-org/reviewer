import { useState } from 'preact/hooks';
import EmailChip from '@components/email-chip';
import { useTranslator } from '@i18n/provider';
import AccountText from '@models/search/account-text';
import HistoryModel, { type HistoryRow } from '@models/history/history-model';
import EntryDetailBlock from '../entry-detail';

interface Props {
  readonly row: HistoryRow;
  labels(path: string): string;
  values(path: string, value: unknown): string | null;
}

const EntryRow = ({ row, labels, values }: Props) => {
  const i18n = useTranslator();
  const [open, setOpen] = useState(false);
  const { entry, unfolds, suggested } = row;

  const said = (
    <>
      <time className="history__when" dateTime={entry.at}>{HistoryModel.when(entry.at, i18n)}</time>
      <span className="history__action">{HistoryModel.action(entry, i18n)}</span>
      <span className="history__who">{entry.by}</span>
    </>
  );

  return (
    <li className={suggested ? 'history__entry history__entry--suggestion' : 'history__entry'}>
      <div className="history__line">
        {unfolds ? (
          <button
            className="history__row history__row--fold"
            type="button"
            aria-expanded={open}
            onClick={() => setOpen(!open)}
          >
            {said}
          </button>
        ) : <div className="history__row">{said}</div>}
        {entry.email && (
          <EmailChip
            email={entry.email}
            className="history__email"
            label={AccountText.of(entry.by, entry.email)}
          />
        )}
      </div>
      {unfolds && (
        <EntryDetailBlock
          entry={entry}
          suggested={suggested}
          hidden={!open}
          labels={labels}
          values={values}
        />
      )}
    </li>
  );
};

export default EntryRow;
