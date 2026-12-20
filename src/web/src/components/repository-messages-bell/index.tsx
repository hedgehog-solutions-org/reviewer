import BellIcon from '@components/icons/bell';
import { labelTip } from '@components/tooltip/tip';
import { useRepositoryMessages } from '@contexts/repository-messages';
import { useTranslator } from '@i18n/provider';

interface Props {
  readonly className: string;
  readonly hidden?: boolean;
}

const RepositoryMessagesBell = ({ className, hidden = false }: Props) => {
  const i18n = useTranslator();
  const { unseen, open } = useRepositoryMessages();

  const said = unseen > 0
    ? `${i18n.t('repositoryMessagesTitle')} · ${i18n.tc(unseen, 'repositoryMessagesUnseen', { count: unseen })}`
    : i18n.t('repositoryMessagesTitle');

  const classes = ['messages-bell', className, unseen > 0 && 'messages-bell--fresh']
    .filter(Boolean).join(' ');

  return (
    <button
      className={classes}
      type="button"
      hidden={hidden}
      {...labelTip(said)}
      // WHY: the value being edited keeps the focus; the dialog takes it when it opens.
      onMouseDown={(event) => event.preventDefault()}
      onClick={open}
    >
      <BellIcon className="messages-bell__icon" />
      <span className="messages-bell__dot" hidden={unseen === 0} />
    </button>
  );
};

export default RepositoryMessagesBell;
