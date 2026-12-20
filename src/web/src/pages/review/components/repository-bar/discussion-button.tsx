import ChatIcon from '@components/icons/chat';
import { useDiscussionBadge } from '@contexts/discussion';
import { useTranslator } from '@i18n/provider';
import { labelTip } from '@components/tooltip/tip';

interface Props {
  readonly shown: boolean;
}

const DiscussionButton = ({ shown }: Props) => {
  const i18n = useTranslator();
  const { summary, opened, toggle } = useDiscussionBadge();
  const count = summary?.count ?? 0;
  const unread = summary?.unread ?? 0;

  const said = unread > 0
    ? `${i18n.t('discussionOpenTitle')} · ${i18n.tc(unread, 'discussionUnread', { count: unread })}`
    : i18n.t('discussionOpenTitle');

  const className = ['repository-bar__button', 'repository-bar__button--icon',
    'repository-bar__button--discussion', unread > 0 && 'repository-bar__button--fresh',
    opened && 'repository-bar__button--on']
    .filter(Boolean).join(' ');

  return (
    <button
      className={className}
      type="button"
      hidden={!shown}
      {...labelTip(said)}
      aria-pressed={opened}
      // WHY: the value being edited keeps the focus: the action saves it first.
      onMouseDown={(event) => event.preventDefault()}
      onClick={toggle}
    >
      <ChatIcon className="repository-bar__icon" />
      <span className="repository-bar__talk-count" hidden={count === 0}>{count}</span>
      <span className="repository-bar__dot" hidden={unread === 0} />
    </button>
  );
};

export default DiscussionButton;
