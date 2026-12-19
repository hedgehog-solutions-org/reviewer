import { useTranslator } from '@i18n/provider';
import type { MessageRow } from '@models/repository-messages/message-rows';

interface Props {
  readonly row: MessageRow;
}

const MessageItem = ({ row }: Props) => {
  const i18n = useTranslator();

  const className = ['repository-messages__item', row.unseen && 'repository-messages__item--unseen',
    row.important && 'repository-messages__item--important'].filter(Boolean).join(' ');

  return (
    <li className={className}>
      <div className="repository-messages__tags">
        <span className="repository-messages__tag repository-messages__tag--important" hidden={!row.important}>
          {i18n.t('repositoryMessageImportant')}
        </span>
        <span className="repository-messages__tag repository-messages__tag--new" hidden={!row.unseen}>
          {i18n.t('repositoryMessageNew')}
        </span>
      </div>
      <h4 className="repository-messages__title">{row.title}</h4>
      <p className="repository-messages__text">{row.text}</p>
      <div className="repository-messages__head">
        <span className="repository-messages__repository">{row.repository}</span>
        <span className="repository-messages__date">{row.date}</span>
        <span className="repository-messages__by">
          {i18n.t('repositoryMessageFrom', { name: row.by })}
        </span>
      </div>
    </li>
  );
};

export default MessageItem;
