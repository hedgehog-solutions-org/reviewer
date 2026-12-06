import { useApp } from '@contexts/app';
import { useTranslator } from '@i18n/provider';
import RecentFolder from './recent-folder';

const Recent = () => {
  const i18n = useTranslator();
  const { state } = useApp();

  return (
    <aside className="home__sidebar recent" hidden={state.recent.length === 0}>
      <h2 className="recent__title">{i18n.t('recent')}</h2>

      <ul className="recent__list">
        {state.recent.map((folder) => <RecentFolder key={folder.path} folder={folder} />)}
      </ul>
    </aside>
  );
};

export default Recent;
