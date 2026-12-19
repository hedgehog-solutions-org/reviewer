import { useState } from 'preact/hooks';
import { useTranslator } from '@i18n/provider';
import { tip } from '@components/tooltip/tip';
import useRepositoryBar from '../../hooks/use-repository-bar';
import Actions from './actions';
import Counts from './counts';
import StatusDialog from './status-dialog';

const RepositoryBar = () => {
  const i18n = useTranslator();
  const bar = useRepositoryBar();
  const { model, acting } = bar;
  const [statusShown, setStatusShown] = useState(false);

  if (!model) {
    return <div className="topbar__repository repository-bar" hidden />;
  }

  const { notices, repositoryName } = model;
  const [first] = notices;

  const className = ['topbar__repository', 'repository-bar',
    acting !== null && 'repository-bar--busy'].filter(Boolean).join(' ');

  return (
    <div className={className} hidden={!model.visible}>
      <span className="repository-bar__name" hidden={repositoryName === null}>
        {repositoryName ?? ''}
      </span>
      <Counts incoming={model.incoming} outgoing={model.outgoing} />
      <button
        className={first ? `repository-bar__notice repository-bar__notice--${first.kind}` : 'repository-bar__notice'}
        type="button"
        hidden={!first}
        {...tip(first ? i18n.t('noticeOpenTitle') : null)}
        // WHY: the value being edited keeps the focus; the dialog takes it when it opens.
        onMouseDown={(event) => event.preventDefault()}
        onClick={(event) => {
          // WHY: Safari does not focus a clicked button, and the dialog hands the focus back to it.
          event.currentTarget.focus();
          setStatusShown(true);
        }}
      >
        <span className="repository-bar__notice-label">{first?.label ?? ''}</span>
        <span className="repository-bar__notice-more" hidden={notices.length < 2}>
          {`+${notices.length - 1}`}
        </span>
      </button>
      <span className="repository-bar__offline" {...tip(i18n.t('offlineTitle'))} hidden={!model.offline}>
        {i18n.t('offline')}
      </span>
      <Actions model={model} bar={bar} />
      {statusShown && first && (
        <StatusDialog model={model} bar={bar} onClose={() => setStatusShown(false)} />
      )}
    </div>
  );
};

export default RepositoryBar;
