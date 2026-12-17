import type { BookCommit } from '@typings/history';
import { useTranslator } from '@i18n/provider';
import type { CommitRow } from '@models/history/commit-model';
import AccountText from '@models/search/account-text';

interface Props {
  readonly commit: BookCommit | undefined;
  readonly row: CommitRow | undefined;
  onOpen(): void;
}

const CommitPane = ({ commit, row, onOpen }: Props) => {
  const i18n = useTranslator();
  const message = row?.message ?? '';

  return (
    <section className="book-log__pane">
      <p className="book-log__line">
        {row && `${AccountText.of(row.who, row.email)} · ${row.when} · ${row.changes}`}
      </p>
      <p className="book-log__said" hidden={message === ''}>{message}</p>
      <p className="book-log__summary">{row?.summary}</p>
      <button
        className="dialog__button book-log__open"
        type="button"
        hidden={!commit}
        onClick={onOpen}
      >
        {i18n.t('bookCommitOpen')}
      </button>
    </section>
  );
};

export default CommitPane;
