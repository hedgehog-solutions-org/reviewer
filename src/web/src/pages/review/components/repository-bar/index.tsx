import { useTranslator } from '@i18n/provider';
import { tip } from '@components/tooltip/tip';
import useRepositoryBar from '../../hooks/use-repository-bar';
import Actions from './actions';
import Counts from './counts';

const RepositoryBar = () => {
  const i18n = useTranslator();
  const bar = useRepositoryBar();
  const { model, acting } = bar;

  if (!model) {
    return <div className="topbar__repository repository-bar" hidden />;
  }

  const wide = model.removed || model.offerSignIn;
  const { notices, repositoryName } = model;

  const className = ['topbar__repository', 'repository-bar', wide && 'repository-bar--wide',
    acting !== null && 'repository-bar--busy'].filter(Boolean).join(' ');

  return (
    <div className={className} hidden={!model.visible}>
      <span className="repository-bar__name" hidden={repositoryName === null}>
        {repositoryName ?? ''}
      </span>
      <Counts incoming={model.incoming} outgoing={model.outgoing} />
      <span
        className={wide ? 'repository-bar__notice repository-bar__notice--wide' : 'repository-bar__notice'}
        hidden={notices.length === 0}
        {...tip(notices.join('\n'))}
      >
        {notices[0] ?? ''}
      </span>
      <span className="repository-bar__offline" {...tip(i18n.t('offlineTitle'))} hidden={!model.offline}>
        {i18n.t('offline')}
      </span>
      <Actions model={model} bar={bar} />
    </div>
  );
};

export default RepositoryBar;
