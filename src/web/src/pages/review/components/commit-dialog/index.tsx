import { useRef } from 'preact/hooks';
import Dialog from '@components/dialog';
import { useCommit } from '@contexts/commit';
import type { CommitSheet } from '@typings/commit-context';
import { useTranslator } from '@i18n/provider';
import { labelTip } from '@components/tooltip/tip';
import ChangeList from './change-list';
import MessageField from './message-field';
import Pane from './pane';
import PushButton from './push-button';
import Top from './top';
import useCommitFocus from './use-commit-focus';
import useListKeys from './use-list-keys';
import useShownInBook from './use-shown-in-book';

const CommitBox = ({ sheet }: { sheet: CommitSheet }) => {
  const i18n = useTranslator();
  const { close } = useCommit();
  const listRef = useRef<HTMLUListElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  useCommitFocus({ sheet, listRef, closeRef });
  const onKey = useListKeys(sheet, listRef);
  const title = i18n.t('commitTitle', { repository: sheet.repository });
  const { withdrawals } = sheet;

  return (
    <Dialog
      title={title}
      className="commit"
      boxClassName="commit__box"
      hideTitle
      onCancel={close}
      onKey={onKey}
      busy={sheet.busy}
    >
      <header className="commit__head">
        <h3 className="dialog__title commit__title">{title}</h3>
        <button
          ref={closeRef}
          className="commit__close"
          type="button"
          {...labelTip(i18n.t('close'))}
          onClick={close}
        >
          ×
        </button>
      </header>
      <Top sheet={sheet} />
      <div className="commit__middle">
        <div className="commit__scroll">
          <ChangeList sheet={sheet} listRef={listRef} />
        </div>
        <Pane sheet={sheet} />
      </div>
      <MessageField />
      <footer className="commit__foot">
        <p className="commit__withdrawn" hidden={withdrawals === 0}>
          {withdrawals > 0 ? i18n.tc(withdrawals, 'commitWithdrawn', { n: String(withdrawals) }) : ''}
        </p>
        <button className="dialog__button commit__cancel" type="button" onClick={close}>
          {i18n.t('cancel')}
        </button>
        <PushButton sheet={sheet} />
      </footer>
    </Dialog>
  );
};

const CommitDialog = () => {
  const { sheet } = useCommit();
  useShownInBook();

  return sheet ? <CommitBox sheet={sheet} /> : null;
};

export default CommitDialog;
