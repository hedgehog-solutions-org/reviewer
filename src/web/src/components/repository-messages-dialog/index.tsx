import Dialog from '@components/dialog';
import { labelTip } from '@components/tooltip/tip';
import { useRepositoryMessages } from '@contexts/repository-messages';
import { useTranslator } from '@i18n/provider';
import MessageItem from './message-item';

// WHY: a panel at the side: the page it tells of stays in view behind it.
const Messages = () => {
  const i18n = useTranslator();
  const { rows, close } = useRepositoryMessages();

  return (
    <Dialog
      title={i18n.t('repositoryMessagesTitle')}
      className="repository-messages"
      boxClassName="repository-messages__box"
      hideTitle
      onCancel={close}
      onShade={close}
    >
      <header className="repository-messages__top">
        <h3 className="dialog__title repository-messages__heading">{i18n.t('repositoryMessagesTitle')}</h3>

        <button
          className="repository-messages__close"
          type="button"
          {...labelTip(i18n.t('close'))}
          onClick={close}
        >
          ×
        </button>
      </header>

      {rows.length === 0 && (
        <p className="repository-messages__none">{i18n.t('repositoryMessagesNone')}</p>
      )}

      <ul className="repository-messages__list" hidden={rows.length === 0}>
        {rows.map((row) => <MessageItem key={row.key} row={row} />)}
      </ul>
    </Dialog>
  );
};

const RepositoryMessagesDialog = () => {
  const { opened } = useRepositoryMessages();

  return opened && <Messages />;
};

export default RepositoryMessagesDialog;
