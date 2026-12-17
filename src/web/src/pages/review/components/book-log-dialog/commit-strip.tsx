import type { CommitRow } from '@models/history/commit-model';
import { useTranslator } from '@i18n/provider';
import AccountText from '@models/search/account-text';

interface Props {
  readonly row: CommitRow;
  onBack(): void;
}

const CommitStrip = ({ row, onBack }: Props) => {
  const i18n = useTranslator();

  return (
    <div className="book-log__opened">
      <button className="dialog__button book-log__back" type="button" onClick={onBack}>
        {`‹ ${i18n.t('bookCommitBack')}`}
      </button>
      <p className="book-log__line">
        {`${AccountText.of(row.who, row.email)} · ${row.when} · ${row.changes}`}
      </p>
      <p className="book-log__said" hidden={row.message === null}>{row.message}</p>
      <p className="book-log__summary">{row.summary}</p>
    </div>
  );
};

export default CommitStrip;
