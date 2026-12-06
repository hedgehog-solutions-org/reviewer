import { useRepositories } from '@contexts/repositories';
import { useTranslator } from '@i18n/provider';
import AddRepository from './add-repository';
import RepositoryItem from './repository-row';

const RepositoriesPanel = () => {
  const i18n = useTranslator();
  const { rows, loading, error } = useRepositories();
  const status = loading ? i18n.t('repositoriesLoading') : error;

  return (
    <section className="settings__section settings__section--repositories repositories">
      <h4 className="settings__heading">{i18n.t('repositoriesTitle')}</h4>

      <p
        className={error && !loading ? 'repositories__status repositories__status--error' : 'repositories__status'}
        hidden={!status}
      >
        {status}
      </p>

      <ul className="repositories__list" hidden={rows.length === 0}>
        {rows.map((row) => <RepositoryItem key={row.address} row={row} />)}
      </ul>
      <AddRepository />
    </section>
  );
};

export default RepositoriesPanel;
