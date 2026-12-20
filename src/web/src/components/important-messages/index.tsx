import { useLayoutEffect, useRef } from 'preact/hooks';
import Dialog from '@components/dialog';
import BellIcon from '@components/icons/bell';
import { useRepositoryMessages } from '@contexts/repository-messages';
import { useTranslator } from '@i18n/provider';
import type { MessageRow } from '@models/repository-messages/message-rows';

// WHY: what a repository marks important takes the whole page, in the brand's colour, until read.
const Alerts = ({ alerts }: { alerts: readonly MessageRow[] }) => {
  const i18n = useTranslator();
  const { acknowledge } = useRepositoryMessages();
  const doneRef = useRef<HTMLButtonElement>(null);

  useLayoutEffect(() => {
    doneRef.current?.focus();
  }, []);

  return (
    <Dialog
      title={i18n.t('repositoryMessagesImportantTitle')}
      className="important"
      boxClassName="important__box"
      hideTitle
      onCancel={acknowledge}
    >
      <ul className="important__list">
        {alerts.map((row) => (
          <li key={row.key} className="important__item">
            <p className="important__from">
              <BellIcon className="important__icon" />
              <span className="important__mark">{i18n.t('repositoryMessageImportant')}</span>
              <span className="important__repository">{row.repository}</span>
              <span className="important__date">{row.date}</span>
              <span className="important__by">{i18n.t('repositoryMessageFrom', { name: row.by })}</span>
            </p>
            <h3 className="important__title">{row.title}</h3>
            <p className="important__text">{row.text}</p>
          </li>
        ))}
      </ul>

      <div className="important__buttons">
        <button ref={doneRef} className="important__done" type="button" onClick={acknowledge}>
          {i18n.t('repositoryMessagesGotIt')}
        </button>
      </div>
    </Dialog>
  );
};

const ImportantMessages = () => {
  const { alerts } = useRepositoryMessages();

  return alerts.length > 0 && <Alerts alerts={alerts} />;
};

export default ImportantMessages;
