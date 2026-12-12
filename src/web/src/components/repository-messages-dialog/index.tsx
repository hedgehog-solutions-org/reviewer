import Dialog from '@components/dialog';
import { useRepositoryMessages } from '@contexts/repository-messages';
import { useTranslator } from '@i18n/provider';
import MessageItem from './message-item';

const Messages = () => {
  const i18n = useTranslator();
  const { rows, close } = useRepositoryMessages();

  return (
    <Dialog
      title={i18n.t('repositoryMessagesTitle')}
      className="repository-messages"
      boxClassName="repository-messages__box"
      onCancel={close}
    >
      {rows.length === 0 && (
        <p className="repository-messages__none">{i18n.t('repositoryMessagesNone')}</p>
      )}

      <ul className="repository-messages__list" hidden={rows.length === 0}>
        {rows.map((row) => <MessageItem key={row.key} row={row} />)}
      </ul>

      <div className="dialog__buttons">
        <button className="dialog__button repository-messages__close" type="button" onClick={close}>
          {i18n.t('close')}
        </button>
      </div>
    </Dialog>
  );
};

const RepositoryMessagesDialog = () => {
  const { opened } = useRepositoryMessages();

  return opened && <Messages />;
};

export default RepositoryMessagesDialog;
