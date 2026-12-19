import { useEffect } from 'preact/hooks';
import Dialog from '@components/dialog';
import { useTranslator } from '@i18n/provider';
import type { RepositoryBarState } from '../../hooks/use-repository-bar';
import type RepositoryBarModel from '../../models/repository-bar-model';
import type { BarNotice } from '../../models/repository-bar-model';

interface Props {
  readonly model: RepositoryBarModel;
  readonly bar: Omit<RepositoryBarState, 'model'>;
  onClose(): void;
}

const NoticeText = ({ notice, titled }: { notice: BarNotice; titled: boolean }) => {
  const i18n = useTranslator();

  return (
    <section className={`status__notice status__notice--${notice.kind}`}>
      {titled && <h4 className="status__label">{notice.label}</h4>}
      <p className="status__text">{notice.text}</p>
      {notice.note && (
        <figure className="status__note">
          <figcaption className="status__note-title">{i18n.t('noticeRemovedNote')}</figcaption>
          <blockquote className="status__note-text">{notice.note}</blockquote>
        </figure>
      )}
      {notice.lines.length > 0 && (
        <ul className="status__lines">
          {notice.lines.map((line, at) => (
            // eslint-disable-next-line react/no-array-index-key
            <li key={at} className="status__line">{line}</li>
          ))}
        </ul>
      )}
    </section>
  );
};

const StatusDialog = ({ model, bar, onClose }: Props) => {
  const i18n = useTranslator();
  const { notices } = model;
  const [only] = notices;
  const single = notices.length === 1 && only;
  const gone = notices.length === 0;

  // WHY: what it told of is over (a pull brought the book up to date): nothing is left to say.
  useEffect(() => {
    if (gone) {
      onClose();
    }
  }, [gone, onClose]);

  const act = (run: () => void) => () => {
    onClose();
    run();
  };

  const idle = bar.acting === null;

  return (
    <Dialog
      title={single ? single.label : i18n.t('noticesTitle')}
      className="status"
      boxClassName="status__box"
      onCancel={onClose}
    >
      <div className="status__notices">
        {notices.map((notice) => <NoticeText key={notice.kind} notice={notice} titled={!single} />)}
      </div>

      <div className="dialog__buttons status__buttons">
        <button className="dialog__button status__close" type="button" onClick={onClose}>
          {i18n.t('close')}
        </button>
        {model.offerKeepLocal && (
          <button
            className="dialog__button dialog__button--primary status__keep"
            type="button"
            disabled={!idle}
            onClick={act(bar.keepLocal)}
          >
            {i18n.t('keepLocal')}
          </button>
        )}
        {model.offerSignIn && (
          <button
            className="dialog__button dialog__button--primary status__sign-in"
            type="button"
            disabled={!idle}
            onClick={act(bar.signIn)}
          >
            {i18n.t('repositorySignIn')}
          </button>
        )}
        {model.offerPull && (
          <button
            className="dialog__button dialog__button--primary status__pull"
            type="button"
            disabled={!idle || !model.pullEnabled}
            onClick={act(bar.pull)}
          >
            {i18n.t('pull')}
          </button>
        )}
      </div>
    </Dialog>
  );
};

export default StatusDialog;
