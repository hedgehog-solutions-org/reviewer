import Skeleton from '@components/skeleton';
import { useRepositories } from '@contexts/repositories';
import { useTranslator } from '@i18n/provider';
import AddRepository from './add-repository';
import RepositoryItem from './repository-row';

const RepositoriesPanel = () => {
  const i18n = useTranslator();
  const { rows, loading, error } = useRepositories();

  return (
    <section className="settings__section settings__section--repositories repositories">
      <h4 className="settings__heading">{i18n.t('repositoriesTitle')}</h4>

      {loading && (
        <Skeleton
          label={i18n.t('repositoriesLoading')}
          rows={1}
          lines={2}
          className="repositories__skeleton"
        />
      )}

      <p className="repositories__status repositories__status--error" hidden={loading || !error}>
        {error}
      </p>

      <ul className="repositories__list" aria-busy={loading} hidden={rows.length === 0}>
        {rows.map((row) => <RepositoryItem key={row.address} row={row} />)}
      </ul>
      <AddRepository />
    </section>
  );
};

export default RepositoriesPanel;
